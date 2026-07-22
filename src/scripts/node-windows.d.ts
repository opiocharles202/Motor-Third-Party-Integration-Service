// @types/node-windows omits a couple of members the actual runtime API
// exposes (see node_modules/node-windows/lib/daemon.js). Augment them here
// rather than casting to `any` at every call site.
//
// The `export {}` makes this file a module rather than a global script —
// required for `declare module 'node-windows'` below to merge with (instead
// of replacing) the existing @types/node-windows ambient declarations.
export {};

declare module 'node-windows' {
  interface ServiceConfig {
    workingDirectory?: string;
  }

  interface Service {
    directory(dir?: string): string;
  }
}
