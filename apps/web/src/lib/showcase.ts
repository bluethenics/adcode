/**
 * Desktop screenshots retain the version of the app they were captured in.
 */
export interface ShowcaseShot {
  readonly id: "editor" | "git" | "models" | "updates";
  readonly version: string;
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
    version: "3.0",
    label: "Editor & LSP",
    src: "/images/adcode3/editor-lsp.png",
    width: 1920,
    height: 1080,
    alt: "ADCode 3.0 desktop app showing a thread workspace alongside the built-in code editor with live TypeScript Language Server diagnostics and sidebar earnings",
    caption: "Real TypeScript Language Server diagnostics right beside your agent thread.",
  },
  {
    id: "git",
    version: "3.0",
    label: "Git blame & history",
    src: "/images/adcode3/git-blame.png",
    width: 1920,
    height: 1080,
    alt: "ADCode 3.0 desktop app showing multi-tab files with inline Git blame and commit history",
    caption: "Inspect diffs, blame, and recent commits without leaving your thread.",
  },
  {
    id: "models",
    version: "3.0",
    label: "Free models & earnings",
    src: "/images/adcode3/free-models-cards.png",
    width: 1920,
    height: 1080,
    alt: "ADCode 3.0 settings showing OpenCode free models including Tagflow Code 27B and sponsored card frequency settings",
    caption: "OpenCode models, AI credits and sponsored card preferences.",
  },
  {
    id: "updates",
    version: "3.1",
    label: "Updates",
    src: "/images/adcode3/updates-3-1.png",
    width: 1920,
    height: 1080,
    alt: "ADCode 3.1 Settings, About, showing Check for Updates, Automatic updates and Tell me what changed",
    caption: "Choose when to update and whether to see release highlights in Settings → About.",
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
