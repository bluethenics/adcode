/**
 * What the install bar that follows a reader down the home page offers, per machine.
 *
 * The hero and the closing section were the only install buttons, with a long page between
 * them. The bar repeats the hero's choice in one line - the Store on Windows, the AppImage on
 * Linux, the download page on a Mac (which needs a chip and Open Anyway explained) - and on a
 * phone, which cannot run a desktop editor, it sends the link to the
 * reader's computer in one tap (sendToDesktop.ts). Pure, so the routing is tested rather than
 * eyed.
 */
import { installRoute, LINUX_DOWNLOADS, MICROSOFT_STORE, type Platform } from "./platform";

export interface StickyInstallAction {
  /**
   * `store` opens the Windows listing. `download` starts a file. `send` shares or copies the install link and falls back to the
   * hero if the phone allows neither. `link` opens another page.
   */
  kind: "store" | "download" | "send" | "link";
  label: string;
  detail: string;
  href: string;
}

export function stickyInstallAction(platform: Platform, repo: string): StickyInstallAction {
  switch (installRoute(platform)) {
    case "store":
      return { kind: "store", label: "Get it from Microsoft Store", detail: "Windows 10 & 11 · x64", href: MICROSOFT_STORE.pageUrl };
    case "download":
      return { kind: "download", label: "Download for Linux", detail: "GitHub · AppImage", href: LINUX_DOWNLOADS(repo).appImage };
    case "mac":
      return { kind: "link", label: "Get ADCode for Mac", detail: "Apple silicon and Intel", href: "/versions" };
    case "send":
      return { kind: "send", label: "Send to my computer", detail: "It runs on Windows, macOS and Linux", href: "#earn" };
    default:
      return { kind: "link", label: "Get ADCode", detail: "Free · Windows, macOS and Linux", href: "/versions" };
  }
}
