/** `node:os` for the browser host: a fixed home, and no machine details to report. */
export const homedir = (): string => "/home/adcode";
export const tmpdir = (): string => "/tmp";
export const hostname = (): string => "browser";
export const arch = (): string => "wasm";
export const platform = (): string => "linux";
export const type = (): string => "Browser";
export const release = (): string => "";
export const cpus = (): { model: string; times: { user: number; nice: number; sys: number; idle: number; irq: number } }[] => [{ model: "browser", times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 } }];
export const totalmem = (): number => 0;
export const freemem = (): number => 0;
export const uptime = (): number => 0;
export const networkInterfaces = (): Record<string, never[]> => ({});
export const userInfo = () => ({ username: "adcode", uid: 1000, gid: 1000, shell: null, homedir: homedir() });
export const EOL = "\n";
export default { homedir, tmpdir, hostname, arch, platform, type, release, cpus, totalmem, freemem, uptime, networkInterfaces, userInfo, EOL };
