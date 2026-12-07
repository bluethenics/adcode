import type { ReactNode } from "react";
import { Files, GitBranch, Lock, MessageSquare, Search } from "lucide";
import { Icon } from "@/components/Icon";
import type { PreviewTheme } from "@/components/SponsoredToastPreview";
import { WEB_VERSION_URL } from "@/lib/site";
import "./editorFrame.css";

export type Placement = "desktop" | "browser";

export const PLACEMENT_NAMES: Record<Placement, string> = {
  desktop: "Desktop app",
  browser: "Browser editor",
};

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "web.bluethenics.com";
  }
}

/* One token per span, so the colours follow the editor theme from CSS alone. */
type Token = readonly [kind: "k" | "s" | "f" | "p" | "t" | "", text: string];
const CODE: readonly (readonly Token[])[] = [
  [["k", "import"], ["p", " { "], ["", "bundle, upload"], ["p", " } "], ["k", "from"], ["", " "], ["s", '"./build"'], ["p", ";"]],
  [],
  [["k", "export async function"], ["", " "], ["f", "deploy"], ["p", "("], ["", "env"], ["p", ": "], ["t", "Env"], ["p", ") {"]],
  [["", "  "], ["k", "const"], ["", " build "], ["p", "= "], ["k", "await"], ["", " "], ["f", "bundle"], ["p", "("], ["s", '"./src"'], ["p", ");"]],
  [["", "  "], ["k", "await"], ["", " "], ["f", "upload"], ["p", "("], ["", "build, env.bucket"], ["p", ");"]],
  [["", "  "], ["k", "return"], ["", " "], ["f", "verify"], ["p", "("], ["", "env.url"], ["p", ");"]],
  [["p", "}"]],
];

/**
 * The editor a sponsored card appears in, drawn around a real card.
 *
 * Used wherever an advertiser sees their card in place: the landing page, the card
 * playground, the builder's review step and a campaign's page. The card sits in the
 * bottom-right corner, where the editor's notification layer draws it, but in normal
 * flow rather than positioned over the code: when the frame is wide the code and the
 * card sit side by side, when it is narrow the card goes below the code, and either way
 * the frame grows to fit the card instead of the card spilling over the frame.
 *
 * The colours are the desktop app's Dark and Light editor tokens, so a light-theme
 * preview shows the card the way a developer in the light theme sees it.
 */
export function EditorFrame({
  kind,
  theme,
  children,
  file = "deploy.ts",
}: {
  kind: Placement;
  theme: PreviewTheme;
  children: ReactNode;
  file?: string;
}) {
  return (
    <div className="ef" data-kind={kind} data-theme={theme}>
      <div className="ef-top" aria-hidden="true">
        <span className="ef-dots"><i /><i /><i /></span>
        {kind === "browser" ? (
          <span className="ef-url"><Icon node={Lock} size={11} />{hostOf(WEB_VERSION_URL)}</span>
        ) : (
          <span className="ef-title">{file} - ADCode</span>
        )}
      </div>
      <div className="ef-window">
        <div className="ef-rail" aria-hidden="true">
          <span data-active="true"><Icon node={Files} size={15} strokeWidth={1.6} /></span>
          <span><Icon node={Search} size={15} strokeWidth={1.6} /></span>
          <span><Icon node={GitBranch} size={15} strokeWidth={1.6} /></span>
          <span><Icon node={MessageSquare} size={15} strokeWidth={1.6} /></span>
        </div>
        <div className="ef-editor">
          <div className="ef-tabs" aria-hidden="true">
            <span data-active="true">{file}</span>
            <span>bucket.ts</span>
          </div>
          <div className="ef-stage">
            <pre className="ef-code" aria-hidden="true">
              {CODE.map((tokens, line) => (
                <span className="ef-line" key={line}>
                  <span className="ef-ln">{line + 1}</span>
                  {tokens.map(([tone, text], index) => (tone === "" ? text : <span key={index} className={`ef-${tone}`}>{text}</span>))}
                  {"\n"}
                </span>
              ))}
            </pre>
            <div className="ef-toast">{children}</div>
          </div>
        </div>
      </div>
      <div className="ef-status" aria-hidden="true">
        <span><Icon node={GitBranch} size={11} />main</span>
        <span>TypeScript</span>
        <span>Ln 6, Col 26</span>
      </div>
    </div>
  );
}
