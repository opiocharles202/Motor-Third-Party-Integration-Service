/**
 * Installs this worker as a Windows Service: `npm run build && npm run service:install`,
 * from an elevated (Administrator) shell — node-windows needs administrative
 * privileges to register a service.
 *
 * Wraps `dist/main.js` (build first) via node-windows/winsw, runs it with
 * this project's root as its working directory (so ConfigModule's default
 * `.env` lookup at process.cwd() still finds it), auto-restarts it on crash,
 * and starts it on boot. See windows-service.config.ts for where the
 * generated wrapper files land.
 */
import { Service } from 'node-windows';
import {
  PROJECT_ROOT,
  SERVICE_DAEMON_DIR,
  SERVICE_DESCRIPTION,
  SERVICE_NAME,
  SERVICE_SCRIPT,
} from './windows-service.config';

const svc = new Service({
  name: SERVICE_NAME,
  description: SERVICE_DESCRIPTION,
  script: SERVICE_SCRIPT,
  workingDirectory: PROJECT_ROOT,
});

svc.on('invalidinstallation', () => {
  console.error(
    'An existing service installation is missing files. Run "npm run service:uninstall" first, then retry.',
  );
  process.exitCode = 1;
});

svc.on('alreadyinstalled', () => {
  console.log(`Service "${SERVICE_NAME}" is already installed.`);
});

svc.on('install', () => {
  console.log(`Service "${SERVICE_NAME}" installed — starting it now.`);
  svc.start();
});

svc.on('start', () => {
  console.log(`Service "${SERVICE_NAME}" started.`);
});

svc.on('error', (err: unknown) => {
  console.error('Service install error:', err);
  process.exitCode = 1;
});

console.log(`Installing service "${SERVICE_NAME}" for ${SERVICE_SCRIPT} ...`);
svc.install(SERVICE_DAEMON_DIR);
