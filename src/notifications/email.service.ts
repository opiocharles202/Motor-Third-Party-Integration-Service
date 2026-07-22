import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { SmtpConfig } from '../config/smtp.config';
import { SyncRunSummary } from '../payments-sync/payments-sync.service';
import {
  renderSyncFailureEmail,
  SyncFailureContext,
} from './templates/sync-failure.template';
import { renderSyncSuccessEmail } from './templates/sync-success.template';

/**
 * Sends the two sync-run alert emails (success/failure) over SMTP.
 *
 * A notification failure (bad SMTP creds, transient network issue) is
 * always logged and never thrown — this must never be mistaken for, or
 * turn into, a sync job failure. The job's own success/failure is
 * determined entirely by `PaymentsSyncService`; this class only reports it.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly smtp: SmtpConfig;
  private readonly transporter: nodemailer.Transporter;

  constructor(private readonly configService: ConfigService) {
    this.smtp = this.configService.getOrThrow<SmtpConfig>('smtp');
    this.transporter = nodemailer.createTransport({
      host: this.smtp.host,
      port: this.smtp.port,
      secure: this.smtp.secure,
      // When not using implicit TLS (secure=false, typically port 587),
      // still require the connection to upgrade via STARTTLS rather than
      // silently falling back to a plaintext session.
      requireTLS: !this.smtp.secure,
      auth: { user: this.smtp.user, pass: this.smtp.password },
    });
  }

  async sendSyncSuccessEmail(summary: SyncRunSummary): Promise<void> {
    const { subject, html } = renderSyncSuccessEmail(summary);
    await this.send(subject, html);
  }

  async sendSyncFailureEmail(context: SyncFailureContext): Promise<void> {
    const { subject, html } = renderSyncFailureEmail(context);
    await this.send(subject, html);
  }

  private async send(subject: string, html: string): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: `"${this.smtp.fromName}" <${this.smtp.user}>`,
        to: this.smtp.user,
        subject,
        html,
      });
      this.logger.log(`Sent alert email: "${subject}"`);
    } catch (err) {
      this.logger.error(
        `Failed to send alert email "${subject}"`,
        err instanceof Error ? err.stack : String(err),
      );
    }
  }
}
