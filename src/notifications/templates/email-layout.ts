/**
 * Shared HTML shell for alert emails: a table-based layout with inline
 * styles, since most email clients (Outlook in particular) ignore `<style>`
 * blocks and modern CSS layout — tables + inline styles are what actually
 * renders consistently across clients.
 */

export interface EmailRow {
  label: string;
  value: string;
}

export interface EmailLayoutOptions {
  /** Short badge text in the header, e.g. "Success" or "Failed". */
  statusLabel: string;
  /** Header accent color as a CSS hex value. */
  accentColor: string;
  title: string;
  rows: EmailRow[];
  footerNote?: string;
}

export function renderEmailLayout(options: EmailLayoutOptions): string {
  const rowsHtml = options.rows
    .map(
      (row) => `
        <tr>
          <td style="padding:10px 16px;border-bottom:1px solid #edf0f2;color:#5b6470;font-size:13px;font-family:Arial,Helvetica,sans-serif;width:180px;vertical-align:top;">${escapeHtml(row.label)}</td>
          <td style="padding:10px 16px;border-bottom:1px solid #edf0f2;color:#1a1f26;font-size:13px;font-family:Arial,Helvetica,sans-serif;font-weight:600;word-break:break-word;">${escapeHtml(row.value)}</td>
        </tr>`,
    )
    .join('');

  const footerNoteHtml = options.footerNote
    ? `<p style="margin:20px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#8a94a0;line-height:1.5;">${escapeHtml(options.footerNote)}</p>`
    : '';

  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background-color:#f4f6f8;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f6f8;padding:24px 0;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #e3e7eb;">
            <tr>
              <td style="background-color:${options.accentColor};padding:20px 24px;">
                <span style="display:inline-block;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">UIA Payments Sync &middot; ${escapeHtml(options.statusLabel)}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <h1 style="margin:0 0 16px;font-family:Arial,Helvetica,sans-serif;font-size:18px;color:#1a1f26;">${escapeHtml(options.title)}</h1>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #edf0f2;border-radius:6px;overflow:hidden;">
                  ${rowsHtml}
                </table>
                ${footerNoteHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px;background-color:#fafbfc;border-top:1px solid #edf0f2;">
                <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#a3adb8;">Automated notification from the UIA Payments Sync service. Do not reply to this email.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/** Escapes untrusted values (e.g. an upstream error message) before interpolating into HTML. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
