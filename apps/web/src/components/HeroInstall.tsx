"use client";

import Link from "@/components/IntentLink";
import { useEffect, useState } from "react";
import { detectPlatform, installCommand, installRoute, LINUX_DOWNLOADS, MAC_DOWNLOADS, MICROSOFT_STORE, WINDOWS_INSTALLER, type Platform } from "@/lib/platform";
import { installLinkFor, SEND_SUBJECT, SEND_TEXT, sendInstallLink } from "@/lib/sendToDesktop";
import { GITHUB_REPO, SITE } from "@/lib/site";
import { trackWebsiteEvent } from "@/lib/websiteAnalytics";
import { inviteLine } from "@/lib/invite";
import { Icon } from "@/components/Icon";
import { ArrowDown, ArrowDownRight, ArrowRight, ArrowUpRight, Check, Copy } from "lucide";

/**
 * Puts the invite on the clipboard as the download starts, where the editor's welcome
 * looks for it. Fire and forget: a blocked clipboard must never block the download, and
 * the page shows the code to paste either way.
 */
function carryInvite(invite: string | undefined): void {
  if (invite === undefined) return;
  try {
    void navigator.clipboard?.writeText(inviteLine(invite)).catch(() => undefined);
  } catch {
    // No clipboard API: the code on the page is the fallback.
  }
}

/**
 * The one thing the page asks a visitor to do, chosen for the machine they are on.
 *
 * - **Windows** gets one button: the Setup installer, with the Microsoft Store beside it. Setup
 *   is not code-signed yet, so the steps say what SmartScreen will show. After the click the
 *   button turns into the steps that remain, because a download that finished in a tray nobody
 *   looked at is where installs are lost.
 * - **Linux** gets the AppImage, which runs on any distribution, and the .deb beside it.
 * - **macOS** gets the disk image for the chip the browser suggests and the other beside it,
 *   then how to open an app Apple has not signed.
 * - **Phones** - most of the visitors a post brings - cannot run a desktop editor, so they
 *   get a way to send the link to their computer instead of a page of commands.
 *
 * The terminal command is still one click away on Windows and Linux for people who prefer
 * it. Before hydration it renders the neutral choice, so first paint is honest and only
 * gets more specific once JavaScript runs.
 */
export function HeroInstall({ source = "hero", advertise = true, tour, invite, secondaryLink, compact = false }: { source?: string; advertise?: boolean; tour?: string; invite?: string; secondaryLink?: { href: string; label: string }; compact?: boolean }) {
  const [platform, setPlatform] = useState<Platform>("unknown");
  useEffect(() => setPlatform(detectPlatform(navigator.userAgent, navigator.maxTouchPoints)), []);
  useEffect(() => {
    // The download panel changes height after detection, and a streamed page can miss the initial fragment.
    if (source !== "versions" || window.scrollY !== 0) return;
    const id = window.location.hash.slice(1);
    if (id !== "portable" && !id.startsWith("release-")) return;
    const frame = requestAnimationFrame(() => {
      if (window.scrollY !== 0) return;
      const target = document.getElementById(id) ?? document.getElementById("release-history");
      target?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [source, platform]);

  const route = installRoute(platform);
  const trackAdvertise = (): void => trackWebsiteEvent("advertise_click", 0, undefined, source);
  /*
   * With a tour, the button beside the install is "See how it works" and advertising gets
   * its own pill under the buttons. The hero used to put "Advertise to developers" there: 30
   * days of home-page visits (to 2026-10-07) produced 11 advertiser clicks against 7 install
   * clicks, from a page whose job is to install the editor, and a median visit of under five
   * seconds has no time to choose between two audiences beside one button.
   *
   * It then shrank to a line of small print, and advertisers said they could not find it.
   * So it is a real control again, but a different kind: Download stays the one filled
   * button, and the advertiser pill is labelled for its audience and drawn in the money
   * colour, so each reader sees which one is theirs.
   */
  const secondary = secondaryLink !== undefined ? (<a href={secondaryLink.href} className="marketplace-secondary" data-tracked onClick={() => trackWebsiteEvent("web_app_open", 0, undefined, source)}>{secondaryLink.label} <Icon node={ArrowUpRight} /></a>) : tour !== undefined ? (
    <a href={tour} className="marketplace-secondary">See how it works</a>
  ) : advertise ? (
    <a href="/#advertise" className="marketplace-secondary" data-tracked onClick={trackAdvertise}>
      Advertise to developers <Icon node={ArrowDownRight} />
    </a>
  ) : null;
  const advertiseNote = advertise && tour !== undefined ? <AdvertisePill onClick={trackAdvertise} /> : null;

  if (route === "store") return <WindowsInstall source={source} secondary={secondary} advertiseNote={advertiseNote} invite={invite} compact={compact} />;
  if (route === "download") return <LinuxInstall source={source} secondary={secondary} advertiseNote={advertiseNote} invite={invite} />;
  if (route === "mac") return <MacInstall source={source} intel={platform === "macos-intel"} secondary={secondary} advertiseNote={advertiseNote} invite={invite} />;
  if (route === "send") return <SendToDesktop source={source} advertise={advertise} invite={invite} secondaryLink={secondaryLink} />;

  return (
    <div className="hero-install">
      <div className="marketplace-hero-actions">
        <Link href="/versions" className="marketplace-primary install-cta">
          Download ADCode <Icon node={ArrowDown} />
        </Link>
        {secondary}
      </div>
      {advertiseNote}
    </div>
  );
}

/** The advertiser's way in: one link, labelled for its audience, with the price on it. */
function AdvertisePill({ onClick }: { onClick: () => void }) {
  return (
    <a href="/#advertise" className="hero-advertise" data-tracked onClick={onClick}>
      <span className="hero-advertise-label">For advertisers</span>
      <span className="hero-advertise-text">Reach developers while they build</span>
      <span className="hero-advertise-cta">Start a campaign from $1 <Icon node={ArrowRight} /></span>
    </a>
  );
}

function WindowsLogo() {
  return (
    <svg className="install-cta-logo" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M0 2.2 6.5 1.3v6.2H0zM7.3 1.2 16 0v7.5H7.3zM0 8.3h6.5v6.3L0 13.7zM7.3 8.3H16V16l-8.7-1.2z" fill="currentColor" />
    </svg>
  );
}

function WindowsInstall({ source, secondary, advertiseNote, invite, compact }: { source: string; secondary: React.ReactNode; advertiseNote: React.ReactNode; invite: string | undefined; compact: boolean }) {
  const [started, setStarted] = useState(false);
  const [terminal, setTerminal] = useState(false);
  const installer = WINDOWS_INSTALLER(GITHUB_REPO);

  return (
    <div className="hero-install" data-started={started}>
      <div className="marketplace-hero-actions">
        <a
          href={installer.url}
          className="marketplace-primary install-cta"
          data-tracked
          onClick={() => {
            carryInvite(invite);
            trackWebsiteEvent("download_click", 0, undefined, source);
            setStarted(true);
          }}
        >
          <WindowsLogo />
          <span className="install-cta-label">
            Download for Windows
            <small>Free · Windows 10 &amp; 11 · x64</small>
          </span>
        </a>
        {secondary}
      </div>

      {started ? (
        <ol className="install-next" aria-live="polite">
          <li><span><strong>Open ADCode-Setup-x64.exe</strong> from your browser&apos;s downloads. Windows may warn about an unknown publisher: choose <strong>More info</strong>, then <strong>Run anyway</strong>.</span></li>
          <li><span><strong>Coming from 2.9?</strong> ADCode checks for your account and preferences on this computer. Choose which <a href="/docs/adcode-3-moving-from-2-9">projects and chats to copy</a> in Settings.</span></li>
          <li><span><strong>Open ADCode {installer.version}.</strong> Check for updates or change automatic downloads under <strong>Settings → About</strong>.</span></li>
          <li className="install-next-fallback">
            Download didn&apos;t start? <a href={installer.releaseUrl} target="_blank" rel="noreferrer">Open the release page</a>.
          </li>
        </ol>
      ) : (
        <p className="hero-install-note">
          {compact ? "Windows 10 & 11 · x64." : "Windows 10 and 11. Windows may ask you to confirm the download."}{" "}
          Or get it from the{" "}
          <a href={MICROSOFT_STORE.pageUrl} target="_blank" rel="noreferrer" data-tracked onClick={() => trackWebsiteEvent("download_click", 0, undefined, `${source}-store`)}>Microsoft Store</a>.{" "}
          <button type="button" className="install-link-button" aria-expanded={terminal} onClick={() => setTerminal((open) => !open)}>
            {terminal ? "Hide the terminal command" : "Prefer a terminal?"}
          </button>
        </p>
      )}

      {terminal && !started && <TerminalCommand platform="windows" source={source} />}
      {advertiseNote}
    </div>
  );
}

function LinuxInstall({ source, secondary, advertiseNote, invite }: { source: string; secondary: React.ReactNode; advertiseNote: React.ReactNode; invite: string | undefined }) {
  const [terminal, setTerminal] = useState(false);
  const downloads = LINUX_DOWNLOADS(GITHUB_REPO);

  return (
    <div className="hero-install">
      <div className="marketplace-hero-actions">
        <a
          href={downloads.appImage}
          className="marketplace-primary install-cta"
          data-tracked
          onClick={() => {
            carryInvite(invite);
            trackWebsiteEvent("download_click", 0, undefined, `${source}-linux`);
          }}
        >
          <span className="install-cta-label">
            Download for Linux
            <small>Free · AppImage · x86_64</small>
          </span>
        </a>
        {secondary}
      </div>
      <p className="hero-install-note">
        Make the AppImage executable and run it. On Debian or Ubuntu, the{" "}
        <a href={downloads.deb} data-tracked onClick={() => trackWebsiteEvent("download_click", 0, undefined, `${source}-linux-deb`)}>.deb package</a>{" "}
        installs it like any other app.{" "}
        <button type="button" className="install-link-button" aria-expanded={terminal} onClick={() => setTerminal((open) => !open)}>
          {terminal ? "Hide the terminal command" : "Prefer a terminal?"}
        </button>
      </p>
      {terminal && <TerminalCommand platform="linux" source={source} />}
      {advertiseNote}
    </div>
  );
}

/**
 * Apple silicon first: a browser on a current Intel Mac reports the same thing as one on
 * Apple silicon, so only an old macOS version is a reliable sign of Intel (platform.ts).
 */
function MacInstall({ source, intel, secondary, advertiseNote, invite }: { source: string; intel: boolean; secondary: React.ReactNode; advertiseNote: React.ReactNode; invite: string | undefined }) {
  const [started, setStarted] = useState(false);
  const downloads = MAC_DOWNLOADS(GITHUB_REPO);
  const primary = intel ? { href: downloads.intel, chip: "Intel" } : { href: downloads.appleSilicon, chip: "Apple silicon" };
  const other = intel ? { href: downloads.appleSilicon, chip: "Apple silicon" } : { href: downloads.intel, chip: "Intel" };

  return (
    <div className="hero-install" data-started={started}>
      <div className="marketplace-hero-actions">
        <a
          href={primary.href}
          className="marketplace-primary install-cta"
          data-tracked
          onClick={() => {
            carryInvite(invite);
            trackWebsiteEvent("download_click", 0, undefined, `${source}-mac`);
            setStarted(true);
          }}
        >
          <span className="install-cta-label">
            Download for Mac
            <small>Free · {primary.chip}</small>
          </span>
        </a>
        {secondary}
      </div>
      {started ? (
        <ol className="install-next" aria-live="polite">
          <li><span><strong>Open the disk image</strong> and drag ADCode into Applications.</span></li>
          <li><span><strong>Open ADCode once.</strong> Apple has not signed this build, so macOS stops it. Open <strong>System Settings</strong>, then <strong>Privacy &amp; Security</strong>, and choose <strong>Open Anyway</strong>. On older macOS, right-click ADCode and choose <strong>Open</strong>.</span></li>
          <li><span><strong>That is the only time.</strong> ADCode opens normally after that.</span></li>
        </ol>
      ) : (
        <p className="hero-install-note">
          On a Mac with an {other.chip} chip? <a href={other.href} data-tracked onClick={() => trackWebsiteEvent("download_click", 0, undefined, `${source}-mac`)}>Download the {other.chip} version</a>.
          Apple has not signed these builds, so the first open needs <strong>Open Anyway</strong> in Privacy &amp; Security.
        </p>
      )}
      {advertiseNote}
    </div>
  );
}

/**
 * A phone cannot install a desktop editor, so it gets a way to send the link to the
 * reader's computer - share sheet or clipboard (sendToDesktop.ts), or email.
 *
 * Counted when it worked - the sheet was used or the link copied - not when the button was
 * pressed, so a dismissed sheet or a blocked clipboard is not a sent link. The email link
 * counts on the click: whether the message went is the mail app's to know.
 */
function SendToDesktop({ source, advertise, invite, secondaryLink }: { source: string; advertise: boolean; invite: string | undefined; secondaryLink: { href: string; label: string } | undefined }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  // An invite has to survive the hop from phone to computer, so the link sent is the invite.
  const link = invite === undefined ? installLinkFor(SITE.origin) : `${SITE.origin}/i/${invite}?utm_source=send-to-desktop`;
  const body = `${SEND_TEXT}\n\nInstall it here: ${link}`;

  async function send(): Promise<void> {
    const outcome = await sendInstallLink(navigator, link);
    if (outcome === "shared" || outcome === "copied") trackWebsiteEvent("send_to_desktop", 0, undefined, source);
    if (outcome === "copied" || outcome === "failed") setState(outcome);
  }

  return (
    <div className="hero-install">
      <div className="marketplace-hero-actions">
        <button type="button" className="marketplace-primary install-cta" onClick={() => void send()}>
          <span className="install-cta-label">
            {state === "copied" ? "Link copied" : "Send to my computer"}
            <small>ADCode runs on Windows, macOS and Linux</small>
          </span>
        </button>
        <a
          className="marketplace-secondary"
          href={secondaryLink?.href ?? (`mailto:?subject=${encodeURIComponent(SEND_SUBJECT)}&body=${encodeURIComponent(body)}`)}
          data-tracked
          onClick={() => trackWebsiteEvent(secondaryLink ? "web_app_open" : "send_to_desktop", 0, undefined, source)}
        >
          {secondaryLink?.label ?? "Email me the link"}
        </a>
      </div>
      {state === "failed" && <p className="hero-install-note" role="status">Sharing was blocked. The link is {link}</p>}
      {advertise && <AdvertisePill onClick={() => trackWebsiteEvent("advertise_click", 0, undefined, source)} />}
    </div>
  );
}

function TerminalCommand({ platform, source }: { platform: "windows" | "linux"; source: string }) {
  const command = installCommand(platform, SITE.origin)!;
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const isWindows = platform === "windows";

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy(): Promise<void> {
    setFailed(false);
    try {
      await navigator.clipboard.writeText(command);
      trackWebsiteEvent("install_copy", 0, undefined, source);
      setCopied(true);
    } catch {
      // A denied clipboard permission. The command is selectable either way.
      setFailed(true);
    }
  }

  return (
    <div className="hero-quick-install">
      <div className="hero-quick-install-card">
        <div className="hero-install-command">
          <span className="hero-install-prompt" aria-hidden="true">{isWindows ? "PS>" : "$"}</span>
          <code>{command}</code>
          <button type="button" onClick={() => void copy()} aria-label={`Copy ${isWindows ? "PowerShell" : "terminal"} install command`} aria-live="polite" data-copied={copied}>
            <span aria-hidden="true" className="hero-install-copy-icon"><Icon node={copied ? Check : Copy} /></span>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      {failed && <p className="hero-install-note" role="status">Copy was blocked. Select the command above and copy it manually.</p>}
      <p className="hero-install-note">
        Paste into {isWindows ? "PowerShell" : "your shell"} and press <kbd>Enter</kbd>. It verifies the
        download against its published checksum. <Link href="/docs/installing-adcode">What this does</Link>
      </p>
    </div>
  );
}
