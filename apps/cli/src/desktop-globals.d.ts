/**
 * The desktop modules the terminal app reuses (the tool runner, the sandbox path checks) ask
 * whether they run inside Electron. Electron's typings declare this; the CLI never loads them.
 */
declare namespace NodeJS {
  interface ProcessVersions {
    readonly electron?: string;
  }
}
