/**
 * ADCode 3.0 product screenshots shown in the homepage showcase.
 *
 * Captured directly from the ADCode 3.0 desktop app (with no personal info or hostnames) so
 * visitors see the real minimal obsidian workspace, built-in TypeScript LSP editor, inline Git
 * blame, and OpenCode free models + sponsored card controls.
 */
export interface ShowcaseShot {
  readonly id: "editor" | "git" | "models";
  readonly label: string;
  readonly src: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly caption: string;
}

export const ADCODE3_SHOTS: readonly ShowcaseShot[] = [
  {
    id: "editor",
    label: "Editor & LSP",
    src: "/images/adcode3/editor-lsp.png",
    width: 1920,
    height: 1080,
    alt: "ADCode 3.0 desktop app showing a thread workspace alongside the built-in code editor with live TypeScript Language Server diagnostics and sidebar earnings",
    caption: "Real TypeScript Language Server diagnostics right beside your agent thread.",
  },
  {
    id: "git",
    label: "Git blame & history",
    src: "/images/adcode3/git-blame.png",
    width: 1920,
    height: 1080,
    alt: "ADCode 3.0 desktop app showing multi-tab files with inline Git blame and commit history",
    caption: "Inspect diffs, blame, and recent commits without leaving your thread.",
  },
  {
    id: "models",
    label: "Free models & earnings",
    src: "/images/adcode3/free-models-cards.png",
    width: 1920,
    height: 1080,
    alt: "ADCode 3.0 settings showing OpenCode free models including Tagflow Code 27B and sponsored card frequency settings",
    caption: "Free built-in OpenCode models, AI credits, and sponsored card cadence controls.",
  },
];

export interface ShowcaseVideo {
  readonly poster: string;
  readonly webm: string;
  readonly mp4: string;
  readonly width: number;
  readonly height: number;
}

const shotTake: ShowcaseVideo = {
  poster: "/images/adcode3/editor-lsp.png",
  webm: "/videos/hero-dark.webm",
  mp4: "/videos/hero-dark.mp4",
  width: 1920,
  height: 1080,
};

/** Used by advertiser hero stage and legacy references; points to the real ADCode 3.0 screenshot. */
export const showcase: { light: ShowcaseVideo; dark: ShowcaseVideo; alt: string } = {
  light: shotTake,
  dark: shotTake,
  alt: "ADCode 3.0 desktop workspace showing an agent thread beside the built-in TypeScript LSP editor",
};
