/// <reference path="./node-windows.d.ts" />
import * as path from 'path';

export const SERVICE_NAME = 'UIA Payments Sync';
export const SERVICE_DESCRIPTION =
  'Nightly UIA payments background sync worker (cron-only, no inbound HTTP).';

export const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
export const SERVICE_SCRIPT = path.join(PROJECT_ROOT, 'dist', 'main.js');

// node-windows appends its own "daemon" subfolder to whatever directory we
// give it, so this resolves to <PROJECT_ROOT>/daemon. Deliberately outside
// dist/ so `nest build` (deleteOutDir: true) never wipes the generated
// winsw.exe/xml and stdout/stderr logs out from under a running service.
export const SERVICE_DAEMON_DIR = PROJECT_ROOT;
