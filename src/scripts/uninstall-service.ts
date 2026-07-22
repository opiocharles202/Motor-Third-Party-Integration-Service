/**
 * Uninstalls the Windows Service created by install-service.ts:
 * `npm run service:uninstall`, from an elevated (Administrator) shell.
 * Stops the service, then removes the winsw wrapper files.
 */
import { Service } from 'node-windows';
import {
  PROJECT_ROOT,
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

// node-windows resolves the wrapper files' directory from the script's own
// path by default (dist/daemon) — point it back at the <PROJECT_ROOT>/daemon
// directory install-service.ts actually used.
svc.directory(PROJECT_ROOT);

svc.on('alreadyuninstalled', () => {
  console.log(`Service "${SERVICE_NAME}" was not installed.`);
});

svc.on('uninstall', () => {
  console.log(`Service "${SERVICE_NAME}" uninstalled.`);
});

svc.on('error', (err: unknown) => {
  console.error('Service uninstall error:', err);
  process.exitCode = 1;
});

console.log(`Uninstalling service "${SERVICE_NAME}" ...`);
svc.uninstall();
