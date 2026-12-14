import type { Metadata } from "next";
import { allReleases } from "@/lib/releases";
import { GITHUB_REPO, SITE, url } from "@/lib/site";
import { InstallCommand } from "@/components/InstallCommand";
import { Buck } from "@/components/buck/Buck";
import { HeroInstall } from "@/components/HeroInstall";
import { LINUX_DOWNLOADS, MAC_DOWNLOADS, MICROSOFT_STORE, WINDOWS_INSTALLER } from "@/lib/platform";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbs, changelog, faqPage, installHowTo } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { renderMarkdown } from "@/lib/markdown";
import { PAYG_SUMMARY } from "@/lib/pricing";
import { Icon } from "@/components/Icon";
import { ArrowUpRight } from "lucide";
import { AdvertiserCallout } from "@/components/advertisers/AdvertiserCallout";

/** Kept rendered, and re-rendered at most once a minute so admin-panel publishing shows up. */
export const revalidate = 60;

const WINDOWS_COMMAND = `irm ${url("/install.ps1")} | iex`;
const LINUX_COMMAND = `curl -fsSL ${url("/install.sh")} | sh`;

/*
 * "Download" leads the title because it is the word in the query. Nobody searches for
 * "versions"; the people who land here typed "download <editor>" or "install <editor> on
 * linux", and a title that names neither loses to one that does.
 */
export const metadata: Metadata = pageMetadata({
  path: "/versions",
  title: { absolute: `Download ${SITE.name} for Windows, macOS and Linux - free AI code editor` },
  socialTitle: `Download ${SITE.name}`,
  description:
    "Download ADCode, the free AI code editor, for Windows (Setup or the Microsoft Store), macOS (Apple silicon and Intel) or Linux (AppImage or .deb). It keeps itself up to date. Release notes for every version.",
});

/** The install, as steps. Printed on the page and serialised as `HowTo` from this one list. */
const STEPS: readonly { name: string; text: string }[] = [
  {
    name: "Download ADCode",
    text: "On Windows, click Download for Windows to get ADCode-Setup-x64.exe, or install ADCode from the Microsoft Store. On a Mac, download the disk image for your chip: Apple silicon or Intel. On Linux, download the AppImage, or the .deb for Debian and Ubuntu.",
  },
  {
    name: "Run the installer",
    text: `On Windows, open ADCode-Setup-x64.exe; it installs for your account, with no administrator rights needed. If Windows says it protected your PC, choose More info, then Run anyway. On a Mac, open the disk image and drag ADCode into Applications. On Linux, open the .deb with your software installer, or make the AppImage executable and run it. Prefer a terminal? On Windows run ${WINDOWS_COMMAND}; on Linux run ${LINUX_COMMAND}.`,
  },
  {
    name: "Start ADCode",
    text: "Launch ADCode from the Start menu on Windows, from Applications on a Mac, or from your applications menu on Linux. Apple has not signed the Mac build, so the first time macOS stops it: open System Settings, then Privacy & Security, and choose Open Anyway. Then add a project folder and pick a coding agent, or the free models through OpenCode.",
  },
];

/*
 * Questions this page is the answer to. Rendered below *and* emitted as FAQPage from the
 * same array, because Google treats marked-up questions that are not visible on the page
 * as a structured-data violation.
 */
const INSTALL_FAQ: readonly { q: string; a: string }[] = [
  {
    q: "What do I need to run ADCode?",
    a: "64-bit Windows 10 or 11, a Mac with Apple silicon or an Intel chip, or a 64-bit x86 Linux desktop. Linux has an AppImage that runs on any distribution and a .deb for Debian and Ubuntu. There is no arm64 Linux build yet.",
  },
  {
    q: "I use ADCode 2.9. What happens to my settings and chats?",
    a: "ADCode 3 keeps its data in a new folder, so 2.9's settings and chats do not come across. Your earnings, credits and invite rewards live on your ADCode account, so sign in with the same account and they come back. If ADCode does not sign you in by itself, sign in from Settings with the account you used before.",
  },
  {
    q: "Is ADCode free to download?",
    a: `Yes. The editor is free, with no trial expiry. Sponsored cards help fund it, and half of eligible ad revenue is credited to you. AI pricing: ${PAYG_SUMMARY}. None of it is required to use the editor.`,
  },
  {
    q: "Is it safe to install ADCode?",
    a: "Every download comes from ADCode's public GitHub releases, built from the open source code. The Microsoft Store certifies and signs the package it distributes, so the Store install raises no SmartScreen warning. The Setup installer and the Mac disk images are not code-signed yet, so Windows and macOS ask you to confirm them the first time. The terminal commands are served from this site, and you can read them at /install.ps1 or /install.sh first; they refuse to install a release unless its checksum matches the one published with it.",
  },
  {
    q: "How does ADCode update?",
    a: "Installed from the Microsoft Store, ADCode is updated by the Store. Installed any other way, it checks ADCode's GitHub releases by itself on Windows, macOS and Linux and offers the new version when it is ready. The Mac app is not yet signed by Apple, so an update may not install by itself there; if it does not, download the new disk image and replace ADCode in Applications. ADCode 3.0 had no update feed, so if you have 3.0, download 3.1 from this page once by hand; it updates itself from then on.",
  },
  {
    q: "Why does my Mac say it cannot open ADCode?",
    a: "The Mac build is not yet signed by Apple, so macOS stops it the first time. Open System Settings, then Privacy & Security, and choose Open Anyway next to the message about ADCode. On older macOS you can instead right-click ADCode in Applications and choose Open. You only do this once.",
  },
];

export default async function VersionsPage() {
  const releases = await allReleases();
  const latest = releases[0] ?? null;

  return (
    <section className="public-glass-page">
      <JsonLd
        data={breadcrumbs([
          { name: "Home", path: "/" },
          { name: "Download", path: "/versions" },
        ])}
      />
      <JsonLd data={installHowTo(STEPS)} />
      <JsonLd data={faqPage(INSTALL_FAQ)} />
      {releases.length > 0 && <JsonLd data={changelog(releases.slice(0, 10))} />}
      <div className="marketplace-wrap">
        <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Download" }]} />
        <header className="public-glass-hero">
          <Buck mood="greeting" size={80} interactive greet="dancing" hoverMood="proud" reactTo=".public-glass-hero" label="Buck, ready to be installed. Tap him." />
          <span className="glass-kicker">ADCode desktop · free AI code editor</span>
          <h1>Download ADCode</h1>
          <p>The app is free, with no account needed to start. For AI beyond the free models, pick a plan or pay as you go. Windows has a Setup installer and the Microsoft Store; macOS has builds for Apple silicon and Intel; Linux has an AppImage and a .deb.</p>
          {latest !== null && <small>Latest release · {latest.version} · <time dateTime={latest.published}>{latest.published}</time></small>}
        </header>

        <section className="glass-card versions-install" aria-label="Download ADCode">
          <strong>Get ADCode for this computer</strong>
          <HeroInstall source="versions" advertise={false} />
        </section>

        <section className="install-terminal glass-card" aria-label="Every download">
          <div>
            <strong>Every download</strong>
            <p>The button above picks the right one for this computer. These are all of them.</p>
          </div>
          <dl>
            <div>
              <dt>Windows 10 and 11</dt>
              <dd><a href={WINDOWS_INSTALLER(GITHUB_REPO).url}>ADCode-Setup-x64.exe</a> · <a href={WINDOWS_INSTALLER(GITHUB_REPO).releaseUrl} rel="noreferrer">Release page</a></dd>
            </div>
            <div>
              <dt>Windows, Microsoft Store</dt>
              <dd><a href={MICROSOFT_STORE.pageUrl} rel="noreferrer">ADCode on the Microsoft Store</a> · signed by Microsoft and updated by the Store</dd>
            </div>
            <div>
              <dt>macOS, Apple silicon (M1 and later)</dt>
              <dd><a href={MAC_DOWNLOADS(GITHUB_REPO).appleSilicon}>ADCode-arm64.dmg</a></dd>
            </div>
            <div>
              <dt>macOS, Intel</dt>
              <dd><a href={MAC_DOWNLOADS(GITHUB_REPO).intel}>ADCode-x64.dmg</a></dd>
            </div>
            <div>
              <dt>Linux, any distribution</dt>
              <dd><a href={LINUX_DOWNLOADS(GITHUB_REPO).appImage}>ADCode-x86_64.AppImage</a></dd>
            </div>
            <div>
              <dt>Linux, Debian and Ubuntu</dt>
              <dd><a href={LINUX_DOWNLOADS(GITHUB_REPO).deb}>ADCode-amd64.deb</a></dd>
            </div>
          </dl>
        </section>

        {/*
          The terminal install, for people who prefer it.
          A file fetched by Invoke-WebRequest or curl carries no Mark of the Web, so
          Windows SmartScreen does not interpose the "Windows protected your PC" dialog
          that an unsigned installer otherwise earns. Combined with a per-user install,
          which needs no elevation, this is a clean install today on builds that are not
          code-signed.
        */}
        <section className="install-terminal glass-card" aria-label="Install from a terminal">
          <div>
            <strong>Or install from a terminal</strong>
            <p>One command per platform. Each verifies the download against its published checksum before installing it.</p>
          </div>
          <dl>
            <div>
              <dt>Windows, in PowerShell</dt>
              <dd><InstallCommand command={WINDOWS_COMMAND} placement="versions-windows" /></dd>
            </div>
            <div>
              <dt>Linux</dt>
              <dd><InstallCommand command={LINUX_COMMAND} placement="versions-linux" /></dd>
            </div>
            <div>
              <dt>macOS</dt>
              <dd>No terminal install yet. Use the disk image for your chip above.</dd>
            </div>
          </dl>
        </section>

        <section className="install-terminal glass-card" aria-label="Uninstall ADCode">
          <div>
            <strong>Uninstall ADCode</strong>
            <p>Close ADCode first, then remove it the way you installed it. Your projects and your account are left alone.</p>
          </div>
          <dl>
            <div>
              <dt>Windows, however you installed it</dt>
              <dd>Settings, Apps, Installed apps, ADCode, Uninstall</dd>
            </div>
            <div>
              <dt>macOS</dt>
              <dd>Drag ADCode from Applications to the Bin</dd>
            </div>
            <div>
              <dt>Linux, from the Debian package</dt>
              <dd><code>sudo apt remove adcode-studio</code></dd>
            </div>
            <div>
              <dt>Linux, AppImage installed by the command above</dt>
              <dd><code>rm -- &quot;$HOME/.local/bin/adcode&quot;</code></dd>
            </div>
          </dl>
        </section>

        {/* The same steps the HowTo data states, with the anchors its step URLs point at. */}
        <section className="install-terminal glass-card" aria-labelledby="install-steps-heading">
          <div>
            <strong id="install-steps-heading">How to install {SITE.name}, step by step</strong>
            <p>About two minutes, start to finish.</p>
          </div>
          <dl>
            {STEPS.map((step, index) => (
              <div key={step.name} id={`step-${String(index + 1)}`}>
                <dt>Step {index + 1} · {step.name}</dt>
                <dd>{step.text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="landing-faq" aria-labelledby="install-faq-heading">
          <h2 id="install-faq-heading">Install questions</h2>
          <dl>
            {INSTALL_FAQ.map((item) => (
              <div key={item.q}>
                <dt>{item.q}</dt>
                <dd>{item.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <AdvertiserCallout topic="download" />

        <section className="release-history">
          <div className="release-history-head"><span className="glass-kicker">Release history</span><a href={`https://github.com/${GITHUB_REPO}/releases`} rel="noreferrer">View source releases <Icon node={ArrowUpRight} /></a></div>
          {releases.length === 0 ? (
            <div className="glass-card release-empty"><h2>No published notes yet</h2><p>The downloads above always fetch the latest published release. Release notes will appear here after they are published.</p></div>
          ) : releases.map((release, index) => (
            <article className="glass-card release-card" key={`${release.version}-${release.publishedAt}`}>
              <div className="release-meta"><span>{index === 0 ? "Latest" : "Release"}</span><time dateTime={release.published}>{release.published}</time></div>
              {/* Release notes are written in markdown in the admin panel; printed raw, a crawler indexed the `###`. */}
              <div><h2>{release.version} · {release.title}</h2><div className="release-body" dangerouslySetInnerHTML={{ __html: renderMarkdown(release.body) }} />
                {release.highlights.length > 0 && <ul>{release.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}</ul>}
              </div>
            </article>
          ))}
        </section>
      </div>
    </section>
  );
}
