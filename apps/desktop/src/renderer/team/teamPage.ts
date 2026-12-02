/**
 * Team: the people working on this project's GitHub repository, and what each is doing.
 *
 * Rebuilt 2 December 2026 around GitHub alone. There are no team chats and no invite codes:
 * the team is whoever can push to the repository, each person keeps chatting with their own
 * AI as always, and this page shows everyone's status from the repository's adcode-team
 * branch - who is working, on what, which files, what they finished, and notes. The agents
 * read the same thing before every message (main/team), so they work together too.
 *
 * One column, one question per state: open a project, put it on GitHub, start the team (or
 * join it), and then the team itself - people, your copy's Sync, a note box and the feed.
 */
import { ArrowUp, Check, Copy, ExternalLink, FolderOpen, GitMerge, Link2, LogOut, Plus, RefreshCw, Users } from "lucide";
import { githubRemoteFromInput, GITHUB_ADDRESS_HELP } from "../../shared/githubRepository.ts";
import type { TeamGitHubReadiness } from "../../shared/api.ts";
import type { TeamSnapshot } from "../../shared/team.ts";
import { isWebSurface } from "../surface.ts";
import { createIcon } from "../workbench/icons.ts";
import { combinePrompt, feedLine, initials, inviteText, personHue, personLine, repositoryLine, syncLine, type TeamOn } from "./teamPageModel.ts";

export interface TeamPageDeps {
  readonly confirm: (title: string, body: string, confirmLabel: string) => Promise<boolean>;
  readonly openProject: () => void;
  readonly openFolder: (root: string) => Promise<void>;
  /** Send a message to the chat (and show it). */
  readonly ask: (prompt: string) => void;
  readonly run: (command: string) => void;
  readonly copy: (text: string) => Promise<void>;
  readonly setKeepInStep: (on: boolean) => Promise<void>;
}

export interface TeamPage {
  readonly element: HTMLElement;
  shown(): void;
  hidden(): void;
  /** Put the cursor in the note box (Team: Leave a Note). */
  focusNote(): void;
  /** Open the Join a teammate's project box. */
  join(): void;
}

type Icon = Parameters<typeof createIcon>[0];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(label: string, icon: Icon | null, className: string, action: () => void): HTMLButtonElement {
  const node = el("button", className);
  node.type = "button";
  if (icon !== null) node.append(createIcon(icon));
  node.append(el("span", "", label));
  node.addEventListener("click", action);
  return node;
}

const POLL_MS = 20_000;
const POLL_LIVE_MS = 120_000;

export function createTeamPage(deps: TeamPageDeps): TeamPage {
  const element = el("section", "team-page");
  element.setAttribute("aria-label", "Team");
  const inner = el("div", "team-page-inner");
  const head = el("header", "team-head");
  const titles = el("div", "team-head-titles");
  const title = el("h1", "team-title", "Team");
  const subtitle = el("p", "team-subtitle");
  titles.append(title, subtitle);
  const headSide = el("div", "team-head-side");
  const liveBadge = el("span", "team-live");
  const refresh = button("", RefreshCw, "team-icon-button", () => void act(() => window.adcode.team.refresh()));
  refresh.title = "Check GitHub now";
  refresh.setAttribute("aria-label", "Check GitHub now");
  headSide.append(liveBadge, refresh);
  head.append(titles, headSide);
  const status = el("p", "team-status");
  status.setAttribute("role", "status");
  const body = el("div", "team-body");
  inner.append(head, status, body);
  element.append(inner);

  let snapshot: TeamSnapshot | null = null;
  let visible = false;
  let timer = 0;
  let busy = false;
  let joining = false;
  /** What is typed in the note box and who it is for, kept across redraws. */
  let noteDraft = "";
  let noteTo = "";
  /** What is typed in the join and connect boxes, kept the same way. */
  let joinDraft = "";
  let addressDraft = "";

  function say(text: string, tone: "error" | "info" = "error"): void {
    status.textContent = text;
    status.dataset["tone"] = tone;
    status.hidden = text === "";
  }
  say("");

  async function act(work: () => Promise<TeamSnapshot | void>, done?: string): Promise<void> {
    if (busy) return;
    busy = true;
    element.dataset["busy"] = "true";
    try {
      const next = await work();
      if (next !== undefined) { snapshot = next; draw(); }
      say(done ?? "", "info");
    } catch (error) {
      say((error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
    } finally {
      busy = false;
      delete element.dataset["busy"];
    }
  }

  async function load(): Promise<void> {
    try {
      snapshot = await window.adcode.team.state();
      draw();
    } catch (error) {
      say(error instanceof Error ? error.message : "Team could not load.");
    }
  }

  function schedule(): void {
    window.clearTimeout(timer);
    if (!visible) return;
    const live = snapshot?.state === "team" && snapshot.live;
    timer = window.setTimeout(() => {
      if (!visible || document.hidden || busy) { schedule(); return; }
      void window.adcode.team.refresh().then((next) => { snapshot = next; draw(); }).catch(() => undefined).finally(schedule);
    }, live ? POLL_LIVE_MS : POLL_MS);
  }

  /* ── Pieces ───────────────────────────────────────────────────────────── */

  function card(className = ""): HTMLElement {
    return el("div", `team-card ${className}`.trim());
  }

  function lead(heading: string, text: string, icon: Icon): HTMLElement {
    const box = el("div", "team-lead");
    const mark = el("span", "team-lead-icon");
    mark.append(createIcon(icon));
    box.append(mark, el("h2", "", heading), el("p", "team-lead-text", text));
    return box;
  }

  function joinBox(): HTMLElement {
    const box = card("team-join");
    box.append(el("h3", "", "Join a teammate's project"), el("p", "team-muted", isWebSurface()
      ? "Paste the GitHub address your teammate sent. ADCode opens the project from GitHub in this tab and joins you to the team."
      : "Paste the GitHub address your teammate sent. ADCode copies the project to a folder you pick and opens it here."));
    const row = el("div", "team-row");
    const input = el("input", "team-input");
    input.placeholder = "github.com/owner/project";
    input.setAttribute("aria-label", "The team's GitHub address");
    input.dataset["key"] = "join";
    input.value = joinDraft;
    input.addEventListener("input", () => { joinDraft = input.value; });
    const go = button("Copy and open", FolderOpen, "ad-btn team-primary", () => void cloneFrom(input.value));
    input.addEventListener("keydown", (event) => { if (event.key === "Enter") void cloneFrom(input.value); });
    row.append(input, go);
    box.append(row);
    // Opened by a button that is gone now: the box takes the focus. A redraw keeps whatever had it.
    queueMicrotask(() => { if (document.activeElement === document.body || document.activeElement === null) input.focus({ preventScroll: true }); });
    return box;
  }

  async function cloneFrom(raw: string): Promise<void> {
    if (!raw.trim()) { say("Paste the address first - it looks like github.com/owner/project."); return; }
    await act(async () => {
      const folder = await window.adcode.team.clone(raw.trim());
      if (folder === null) return;
      joining = false;
      await deps.openFolder(folder);
      // The new window's project is the team's: join it straight away.
      return window.adcode.team.enter();
    }, "You joined. Your AI now sees what your teammates are doing.");
  }

  function joinLink(): HTMLButtonElement {
    return button("Join a teammate's project instead", Link2, "team-link", () => { joining = true; draw(); });
  }

  function connectSteps(readiness: TeamGitHubReadiness): HTMLElement {
    const box = card("team-connect");
    box.dataset["state"] = readiness.state;
    const tracked = !["no-folder", "no-git", "not-repo", "untrusted"].includes(readiness.state);
    const steps = el("ol", "team-steps");
    const step = (heading: string, text: string, state: "done" | "current" | "todo", ...controls: HTMLElement[]) => {
      const item = el("li", "team-step");
      item.dataset["status"] = state;
      const mark = el("span", "team-step-mark");
      if (state === "done") mark.append(createIcon(Check));
      const text_ = el("div", "team-step-body");
      text_.append(el("strong", "", heading), el("p", "team-muted", text));
      if (controls.length > 0 && state === "current") { const row = el("div", "team-row"); row.append(...controls); text_.append(row); }
      item.append(mark, text_);
      steps.append(item);
    };
    const first: HTMLElement[] = [];
    if (readiness.state === "no-git") first.push(button("Download Git", ExternalLink, "ad-btn team-primary", () => { window.open("https://git-scm.com/downloads", "_blank", "noopener"); }), button("Check again", RefreshCw, "ad-btn", () => void act(() => window.adcode.team.refresh())));
    if (readiness.state === "not-repo") first.push(button("Start tracking", Plus, "ad-btn team-primary", () => void gitStep(() => window.adcode.git.init())));
    if (readiness.state === "untrusted") {
      first.push(button("Trust this folder", Check, "ad-btn team-primary", () => void gitStep(async () => {
        if (!await deps.confirm("Trust this folder?", "Git refuses repositories it cannot confirm you own, which is every repository on a FAT32 or USB drive. Trusting it lets Git - and its hooks - run here. Trust it only if you made it or know where it came from.", "Trust folder")) return null;
        return window.adcode.git.trust();
      })));
    }
    step("Track this folder with Git", tracked ? `${readiness.folder} is a Git repository.` : "Git records every change; GitHub stores them, and your teammates download them.", tracked ? "done" : "current", ...first);
    const name = (readiness.folder || "my-project").replace(/[^A-Za-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "") || "my-project";
    step("Make an empty repository on GitHub", "Opens github.com/new with this folder's name filled in. Leave README, .gitignore and licence off, then press Create repository.", tracked ? "current" : "todo",
      button("Open GitHub", ExternalLink, "ad-btn", () => { window.open(`https://github.com/new?name=${encodeURIComponent(name)}&visibility=private`, "_blank", "noopener"); }));
    const address = el("input", "team-input");
    address.placeholder = "https://github.com/you/project.git";
    address.setAttribute("aria-label", "GitHub repository address");
    address.dataset["key"] = "address";
    address.value = addressDraft;
    address.addEventListener("input", () => { addressDraft = address.value; });
    address.addEventListener("keydown", (event) => { if (event.key === "Enter") void connect(address.value); });
    step("Paste its address", "On the new repository's page, copy the HTTPS address and paste it here.", tracked ? "current" : "todo", address, button("Connect", Link2, "ad-btn team-primary", () => void connect(address.value)));
    box.append(el("p", "team-note", readiness.message), steps);
    return box;
  }

  async function gitStep(work: () => Promise<{ readonly ok: boolean; readonly message: string } | null>): Promise<void> {
    await act(async () => {
      const result = await work();
      if (result === null) return;
      if (!result.ok) throw new Error(result.message);
      return window.adcode.team.refresh();
    });
  }

  async function connect(raw: string): Promise<void> {
    if (!raw.trim()) { say("Paste the repository's address from GitHub first - it looks like https://github.com/you/project.git."); return; }
    if (githubRemoteFromInput(raw) === null) { say(GITHUB_ADDRESS_HELP); return; }
    await act(async () => {
      const next = await window.adcode.team.connectGitHub(raw.trim());
      addressDraft = "";
      return next;
    }, "Connected. Push your code from Source Control so teammates can download it.");
  }

  function avatar(id: string, name: string): HTMLElement {
    const node = el("span", "team-avatar", initials(name));
    node.style.setProperty("--hue", String(personHue(id)));
    node.setAttribute("aria-hidden", "true");
    return node;
  }

  function peopleList(team: TeamOn, now: number): HTMLElement {
    const list = el("ul", "team-people");
    list.setAttribute("aria-label", "People");
    for (const person of team.people) {
      const row = el("li", "team-person");
      row.dataset["presence"] = person.presence;
      const text = el("div", "team-person-text");
      const name = el("div", "team-person-name");
      name.append(el("span", "", person.name));
      if (person.me) name.append(el("span", "team-you", "you"));
      if (person.branch && person.branch !== team.branch) name.append(el("span", "team-branch", person.branch));
      text.append(name, el("div", "team-person-line", personLine(person, now)));
      const dot = el("span", "team-dot");
      dot.title = person.presence === "working" ? "Their AI is working" : person.presence === "here" ? "Here" : "Away";
      row.append(avatar(person.id, person.name), text, dot);
      list.append(row);
    }
    return list;
  }

  function copyRow(team: TeamOn, now: number): HTMLElement {
    const box = card("team-copy");
    const text = el("div", "team-copy-text");
    text.append(el("strong", "", "Your copy"), el("span", "team-muted", syncLine(team, now)));
    const sync = button(team.syncing ? "Syncing…" : "Sync", RefreshCw, "ad-btn", () => void act(() => window.adcode.team.sync(), ""));
    sync.disabled = team.syncing;
    sync.title = "Commit your changes, bring in your teammates', and push - never forced";
    const keep = el("label", "team-switch");
    const input = el("input");
    input.type = "checkbox";
    input.checked = team.keepInStep;
    input.addEventListener("change", () => { void deps.setKeepInStep(input.checked).then(() => load()); });
    keep.append(input, el("span", "", "Keep in step after each AI turn"));
    keep.title = "Before the AI starts: bring in what teammates pushed. After it finishes: commit and push its work. Files that look like secrets are never committed.";
    box.append(text, keep, sync);
    if (team.lastSync !== null && team.lastSync.left.length > 0) {
      box.append(el("p", "team-muted team-copy-left", `Not shared, because they look like secrets: ${team.lastSync.left.join(", ")}.`));
    }
    return box;
  }

  function conflictCard(team: TeamOn): HTMLElement | null {
    if (team.conflict === null) return null;
    const box = card("team-conflict");
    box.append(el("strong", "", "Your changes and a teammate's touch the same lines"),
      el("p", "team-muted", team.conflict.marked === true
        ? `${team.conflict.files.join(", ")}. Both versions are in those files between <<<<<<< and >>>>>>> markers. Nothing was pushed: keep what both meant, remove the markers, then Sync.`
        : `${team.conflict.files.join(", ")}. Nothing was lost and nothing was pushed: your work is committed here, theirs is on GitHub.`));
    const conflict = team.conflict;
    box.append(button("Ask the AI to combine them", GitMerge, "ad-btn team-primary", () => deps.ask(combinePrompt(conflict))));
    return box;
  }

  function noteBox(team: TeamOn): HTMLElement {
    const form = el("form", "team-note-box");
    const input = el("input", "team-input");
    input.placeholder = "Leave a note - your teammates and their AIs read it";
    input.maxLength = 600;
    input.value = noteDraft;
    input.dataset["key"] = "note";
    input.setAttribute("aria-label", "Note for the team");
    input.addEventListener("input", () => { noteDraft = input.value; });
    const to = el("select", "team-select");
    to.setAttribute("aria-label", "Who the note is for");
    to.dataset["key"] = "to";
    to.append(new Option("Everyone", ""));
    for (const person of team.people) if (!person.me) to.append(new Option(person.name, person.id));
    to.value = team.people.some((person) => person.id === noteTo) ? noteTo : "";
    to.addEventListener("change", () => { noteTo = to.value; });
    const send = el("button", "team-send");
    send.type = "submit";
    send.setAttribute("aria-label", "Send note");
    send.append(createIcon(ArrowUp));
    form.append(input, to, send);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      void act(async () => {
        const next = await window.adcode.team.note(text, to.value || null);
        noteDraft = "";
        return next;
      }, "Noted on GitHub.");
    });
    return form;
  }

  function feedList(team: TeamOn, now: number): HTMLElement {
    const box = el("section", "team-feed");
    box.append(el("h3", "team-section", "Activity"));
    if (team.feed.length === 0) { box.append(el("p", "team-muted", "Nothing yet. When anyone's AI finishes something, or someone leaves a note, it shows here.")); return box; }
    const list = el("ol", "team-feed-list");
    for (const item of team.feed.slice(0, 40)) {
      const line = feedLine(item, now);
      const row = el("li", "team-feed-item");
      row.dataset["kind"] = item.kind;
      if (item.toMe) row.dataset["toMe"] = "true";
      const top = el("div", "team-feed-top");
      top.append(el("strong", "", line.who), el("span", "team-muted", line.verb), el("span", "team-feed-ago", line.ago));
      row.append(top);
      if (line.text) row.append(el("p", "team-feed-text", line.text));
      if (line.files) row.append(el("p", "team-feed-files", line.files));
      list.append(row);
    }
    box.append(list);
    return box;
  }

  function footer(team: TeamOn): HTMLElement {
    const row = el("div", "team-footer");
    row.append(
      button("Add people on GitHub", Users, "team-link", () => { window.open(`https://github.com/${team.repository}/settings/access`, "_blank", "noopener"); }),
      button("Copy invite", Copy, "team-link", () => void deps.copy(inviteText(team.repository)).then(() => say("Invite copied - send it to your teammate.", "info"))),
      button("Leave team", LogOut, "team-link team-link-quiet", () => void (async () => {
        if (!await deps.confirm("Leave this team?", "Your status file is removed from the team branch. Your code, your commits and everyone else's status stay as they are. You can join again any time.", "Leave team")) return;
        await act(() => window.adcode.team.leave(), "You left the team.");
      })()),
    );
    return row;
  }

  /* ── The page ─────────────────────────────────────────────────────────── */

  function draw(): void {
    const now = Date.now();
    const current = snapshot;
    element.dataset["state"] = current?.state ?? "loading";
    liveBadge.hidden = true;
    refresh.hidden = current?.state !== "team";
    subtitle.textContent = "";
    const parts: HTMLElement[] = [];
    if (current === null) {
      parts.push(el("p", "team-muted", "Checking GitHub…"));
    } else if (joining) {
      parts.push(joinBox(), button("Back", null, "team-link", () => { joining = false; draw(); }));
    } else if (current.state === "no-folder") {
      parts.push(lead("Build one project together", "Open the project you want to work on with other people - or join one a teammate already started.", Users));
      const row = el("div", "team-row team-center");
      row.append(button("Open a project", FolderOpen, "ad-btn team-primary", deps.openProject), button("Join a teammate's project", Link2, "ad-btn", () => { joining = true; draw(); }));
      parts.push(row);
    } else if (current.state === "not-github" && isWebSurface()) {
      parts.push(lead("Open the project from GitHub", "On the web, a team is a GitHub repository: everyone who can push to it is on the team, and each person's AI works in their own copy.", Users));
      const box = card("team-connect");
      box.append(el("p", "team-note", current.readiness.message));
      const row = el("div", "team-row");
      row.append(button("Open from GitHub", FolderOpen, "ad-btn team-primary", () => deps.run("github.openRepository")));
      box.append(row);
      parts.push(box, joinLink());
    } else if (current.state === "not-github") {
      parts.push(lead("Put this project on GitHub", "A team is a GitHub repository: everyone who can push to it is on the team, and each person's AI works in their own copy.", Users), connectSteps(current.readiness), joinLink());
    } else if (current.state === "no-identity" && isWebSurface()) {
      parts.push(lead("Connect GitHub", "On the web your GitHub account is your name on the team: it labels your row and your commits.", Users));
      const row = el("div", "team-row team-center");
      row.append(button("Connect GitHub", Link2, "ad-btn team-primary", () => deps.run("github.openRepository")), button("Check again", RefreshCw, "ad-btn", () => void act(() => window.adcode.team.refresh())));
      parts.push(row);
    } else if (current.state === "no-identity") {
      parts.push(lead("Tell Git who you are", "Your name labels your commits and your row on the team. Git keeps it on this computer.", Users));
      const row = el("div", "team-row team-center");
      row.append(button("Set name and email", Check, "ad-btn team-primary", () => deps.run("git.setIdentity")), button("Check again", RefreshCw, "ad-btn", () => void act(() => window.adcode.team.refresh())));
      parts.push(row);
    } else {
      const team = current;
      subtitle.textContent = repositoryLine(team);
      if (team.joined) {
        liveBadge.hidden = false;
        liveBadge.textContent = team.live ? "Live" : team.checkedAt === null ? "" : `Checked ${new Date(team.checkedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
        liveBadge.dataset["live"] = String(team.live);
        liveBadge.title = team.live ? "Changes arrive the moment a teammate saves" : "Read from GitHub every 20 seconds while this page is open, and before each AI turn";
      }
      if (team.error !== null) parts.push(el("p", "team-warning", team.error));
      if (!team.exists) {
        parts.push(lead("Work on this project together", "Start a team and everyone who can push to this repository can join. Each of you keeps chatting with your own AI; every AI sees what the others are doing and which files they are changing, and finished work flows to everyone through GitHub.", Users));
        const row = el("div", "team-row team-center");
        row.append(button("Start the team", Plus, "ad-btn team-primary", () => void act(() => window.adcode.team.enter(), "Team started. Send your teammates the invite.")));
        parts.push(row, el("p", "team-muted team-center", `Adds an adcode-team branch to github.com/${team.repository} holding one small status file per person. Nothing else is stored anywhere.`), joinLink());
      } else if (!team.joined) {
        const names = team.people.map((person) => person.name);
        parts.push(lead("This project has a team", names.length === 0 ? "Nobody is on it right now." : `${names.slice(0, 4).join(", ")}${names.length > 4 ? ` and ${String(names.length - 4)} more` : ""} ${names.length === 1 ? "is" : "are"} on it. Join to see what they are doing - and so your AI works with theirs.`, Users));
        const row = el("div", "team-row team-center");
        row.append(button("Join the team", Plus, "ad-btn team-primary", () => void act(() => window.adcode.team.enter(), "You joined. Your AI now sees what your teammates are doing.")));
        parts.push(row);
        if (team.people.length > 0) parts.push(peopleList(team, now));
      } else {
        parts.push(peopleList(team, now));
        if (team.people.length === 1) {
          const alone = card("team-alone");
          alone.append(el("strong", "", "Bring in your teammates"), el("p", "team-muted", `Add them as collaborators on GitHub, then send them the invite. They press Join a teammate's project in their Team page.`));
          const row = el("div", "team-row");
          row.append(button("Add people on GitHub", ExternalLink, "ad-btn team-primary", () => { window.open(`https://github.com/${team.repository}/settings/access`, "_blank", "noopener"); }),
            button("Copy invite", Copy, "ad-btn", () => void deps.copy(inviteText(team.repository)).then(() => say("Invite copied - send it to your teammate.", "info"))));
          alone.append(row);
          parts.push(alone);
        }
        const conflict = conflictCard(team);
        if (conflict !== null) parts.push(conflict);
        parts.push(copyRow(team, now), noteBox(team), feedList(team, now), footer(team));
      }
    }
    /*
     * The page redraws whenever GitHub has news - every 20 seconds, or the moment a teammate
     * saves - so whatever the person was typing in keeps its focus and caret across it.
     */
    const active = document.activeElement;
    const key = active instanceof HTMLElement && body.contains(active) ? active.dataset["key"] : undefined;
    const caret = active instanceof HTMLInputElement ? [active.selectionStart, active.selectionEnd] as const : null;
    body.replaceChildren(...parts);
    if (key !== undefined) {
      const again = body.querySelector<HTMLElement>(`[data-key="${key}"]`);
      again?.focus({ preventScroll: true });
      if (again instanceof HTMLInputElement && caret !== null && caret[0] !== null && caret[1] !== null) again.setSelectionRange(caret[0], caret[1]);
    }
  }

  window.adcode.team.onChanged(() => { if (visible) void load(); });
  draw();

  return {
    element,
    shown() {
      visible = true;
      void load().finally(schedule);
    },
    hidden() {
      visible = false;
      window.clearTimeout(timer);
    },
    focusNote() {
      element.querySelector<HTMLInputElement>(".team-note-box .team-input")?.focus();
    },
    join() {
      joining = true;
      draw();
    },
  };
}
