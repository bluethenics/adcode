import type { Metadata } from "next";
import { allReleases } from "@/lib/releases";
import { GITHUB_REPO, SITE, url } from "@/lib/site";
import { InstallCommand } from "@/components/InstallCommand";
import { Buck } from "@/components/buck/Buck";
import { HeroInstall } from "@/components/HeroInstall";
import { LINUX_DOWNLOADS, MAC_DOWNLOADS, MICROSOFT_STORE, WINDOWS_INSTALLER } from "@/lib/platform";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import Link from "@/components/IntentLink";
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
    "Get ADCode for Windows from the Microsoft Store and download macOS or Linux packages from GitHub. Find updates for existing Windows Setup and Portable installs.",
});

/** The install, as steps. Printed on the page and serialised as `HowTo` from this one list. */
const STEPS: readonly { name: string; text: string }[] = [
  {
    name: "Download ADCode",
    text: "Get ADCode for Windows from the Microsoft Store. On GitHub, choose the macOS disk image for Apple silicon or Intel, or the Linux AppImage or Debian package.",
  },
  {
    name: "Run the installer",
    text: "On Windows, choose Install in the Microsoft Store. On a Mac, open the disk image and drag ADCode into Applications. On Linux, open the .deb with your software installer or make the AppImage executable and run it.",
  },
  {
    name: "Start ADCode",
    text: "Launch ADCode from the Start menu on Windows, from Applications on a Mac, or from your applications menu on Linux. If macOS blocks the unsigned app, see the Mac instructions below. Add a project folder and pick a coding agent or the free models available through OpenCode.",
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
    a: "Use 64-bit Windows 10 or 11, a Mac with Apple silicon or an Intel chip, or a Linux desktop with an x86_64 processor and glibc 2.34 or later. Linux users can choose an AppImage or a .deb for Debian and Ubuntu. There is no arm64 Linux build yet.",
  },
  {
    q: "I use ADCode 2.9. What happens to my settings and chats?",
    a: "On the same computer, 3.1 looks for your previous sign-in, sponsored card choices and usage sharing opt-out. Open Settings → Projects → Import projects and their threads and select folders marked ADCode 2.9 to copy saved chats. The old files stay in place. If you need to sign in again, use the same account to see your earnings, credits and invite rewards.",
  },
  {
    q: "Is ADCode free to download?",
    a: `Yes. The editor is free, with no trial expiry. Sponsored cards help fund it, and half of eligible ad revenue is credited to you. AI pricing: ${PAYG_SUMMARY}. None of it is required to use the editor.`,
  },
  {
    q: "Is it safe to install ADCode?",
    a: "For Windows, use ADCode by bluethenics on the Microsoft Store. Mac and Linux downloads come from ADCode's public GitHub releases. Windows Setup, Portable and Mac disk images lack a verified publisher signature. The terminal installers check the download against the release checksum before installation.",
  },
  {
    q: "How does ADCode update?",
    a: "The Microsoft Store updates its own installations. Windows Setup 3.0 needs one manual download of Setup 3.1. From 3.1, Setup, AppImage and .deb installations check for updates and download them by default. You choose when to install. Use Settings → About to change this. Close Portable before replacing its file. If a Mac update fails, replace ADCode in Applications using the latest disk image.",
  },
  {
    q: "Why does my Mac say it cannot open ADCode?",
    a: "The Mac build is unsigned. If macOS cannot verify the developer, confirm you downloaded the correct disk image from the official ADCode GitHub release. Only if you trust the file, open System Settings → Privacy & Security and choose Open Anyway for ADCode. If macOS reports malware or damage, stop and contact support.",
  },
];

export default async function VersionsPage() {
  const releases = await allReleases();

  return (
    <section className="public-glass-page downloads-page">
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
          <div className="download-heading">
            <h1>Download ADCode</h1>
            <Buck mood="greeting" size={64} interactive greet="dancing" hoverMood="proud" reactTo=".public-glass-hero" label="Buck, ready to be installed. Tap him." />
          </div>
          <p>Free to start without an account. <Link href="/docs/whats-new-3-1">What’s new in 3.1</Link></p>
        </header>

        <section className="glass-card versions-install" aria-label="Download ADCode">
          <HeroInstall source="versions" advertise={false} />
        </section>

        <section className="install-terminal glass-card" id="downloads" aria-label="Every download">
          <div>
            <strong>Every download</strong>
            <p>Use the Microsoft Store for Windows. Mac and Linux downloads come from the <a href={WINDOWS_INSTALLER(GITHUB_REPO).releaseUrl} rel="noreferrer">latest GitHub release</a>.</p>
          </div>
          <dl>
            <div>
              <dt>Windows 10 and 11, x64</dt>
              <dd><a href={MICROSOFT_STORE.pageUrl} rel="noreferrer">Get ADCode from the Microsoft Store</a> · updates managed by the Store</dd>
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
              <dt>Linux, x86_64 with glibc 2.34 or later</dt>
              <dd><a href={LINUX_DOWNLOADS(GITHUB_REPO).appImage}>ADCode-x86_64.AppImage</a></dd>
            </div>
            <div>
              <dt>Debian and Ubuntu, x86_64 with glibc 2.34 or later</dt>
              <dd><a href={LINUX_DOWNLOADS(GITHUB_REPO).deb}>ADCode-amd64.deb</a></dd>
            </div>
          </dl>
        </section>

        <section className="install-terminal glass-card" aria-label="Existing Windows installations">
          <div>
            <strong>Already using Windows Setup or Portable?</strong>
            <p>Keep using the same edition to update through GitHub. These files are unsigned. If you installed from the Store, use its Library to check for updates.</p>
          </div>
          <dl>
            <div>
              <dt id="windows-setup">Windows Setup</dt>
              <dd><a href={WINDOWS_INSTALLER(GITHUB_REPO).url}>ADCode-Setup-x64.exe</a> · install over 3.0 once to restore automatic updates.</dd>
            </div>
            <div>
              <dt id="portable">Windows Portable</dt>
              <dd><a href={WINDOWS_INSTALLER(GITHUB_REPO).portableUrl}>ADCode-Portable-x64.exe</a> · close ADCode and replace the previous file.</dd>
            </div>
          </dl>
        </section>

        <section className="install-terminal glass-card" aria-label="Install from a terminal">
          <div>
            <strong>Or install from a terminal</strong>
            <p>These commands download Windows Setup or the Linux package from GitHub and verify the published checksum before installation. For the Windows Store edition, use the Store link above.</p>
          </div>
          <dl>
            <div>
              <dt>Windows Setup, in PowerShell</dt>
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
              <dd><code>sudo apt remove adcode</code></dd>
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

        <section className="release-history" id="release-history">
          <div className="release-history-head"><span className="glass-kicker">Release history</span><a href={`https://github.com/${GITHUB_REPO}/releases`} rel="noreferrer">View source releases <Icon node={ArrowUpRight} /></a></div>
          {releases.length === 0 ? (
            <div className="glass-card release-empty"><h2>No published notes yet</h2><p>The downloads above always fetch the latest published release. Release notes will appear here after they are published.</p></div>
          ) : releases.map((release, index) => (
            <article className="glass-card release-card" id={`release-${release.version}`} key={`${release.version}-${release.publishedAt}`}>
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
