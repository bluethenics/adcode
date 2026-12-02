/**
 * Team on GitHub, as the window sees it (main/team/teamService.ts builds it).
 *
 * One snapshot answers everything the Team page draws: whether the open project can be a
 * team at all and the next step when it cannot, and otherwise the people, what each is
 * doing, the feed, and how this copy stands with GitHub.
 */
import type { TeamFeedItem, TeamPersonView } from "@adcode/collab";

/**
 * Is the open project ready to be a team project - and if not, which step is next
 * (main/teamGitHub.ts). Here rather than in api.ts so the two never import each other.
 */
export type TeamGitHubReadiness =
  | { readonly state: "no-folder" | "no-git" | "not-repo" | "untrusted" | "no-remote"; readonly folder: string; readonly message: string }
  | { readonly state: "other-remote"; readonly folder: string; readonly remotes: readonly string[]; readonly message: string }
  | { readonly state: "ready"; readonly folder: string; readonly repository: string; readonly remote: string; readonly message: string };

export interface TeamSyncView {
  readonly at: number;
  readonly pulled: number;
  readonly pushed: number;
  /** Files left out of the commit because they look like secrets. */
  readonly left: readonly string[];
}

export type TeamSnapshot =
  /** Signed out of nothing, nothing open: Team needs a project folder. */
  | { readonly state: "no-folder" }
  /** The folder is not on GitHub yet; `readiness` says which step is next. */
  | { readonly state: "not-github"; readonly readiness: TeamGitHubReadiness }
  /** Git does not know who this person is, so there is no name to show teammates. */
  | { readonly state: "no-identity"; readonly repository: string }
  | {
    readonly state: "team";
    readonly repository: string;
    /** The repository has a team (an adcode-team branch). */
    readonly exists: boolean;
    /** This person has a file in it. */
    readonly joined: boolean;
    readonly me: { readonly id: string; readonly name: string };
    readonly people: readonly TeamPersonView[];
    readonly feed: readonly TeamFeedItem[];
    /** This copy's branch. */
    readonly branch: string;
    /** The ADCode doorbell is connected: updates arrive the moment a teammate saves. */
    readonly live: boolean;
    readonly keepInStep: boolean;
    readonly syncing: boolean;
    readonly lastSync: TeamSyncView | null;
    /** The last Sync stopped because teammates' changes and these touched the same lines. */
    readonly conflict: {
      readonly files: readonly string[];
      readonly branch: string;
      /** The web version: both versions are in the files between conflict markers, nothing was pushed. */
      readonly marked?: boolean;
    } | null;
    /** GitHub could not be reached, or refused: the words to show. */
    readonly error: string | null;
    readonly checkedAt: number | null;
  };

export type TeamSnapshotState = TeamSnapshot["state"];

export interface TeamApi {
  /** What the Team page draws for the project open in this window. */
  state(): Promise<TeamSnapshot>;
  /** Fetch from GitHub now. */
  refresh(): Promise<TeamSnapshot>;
  /** Start the team on this repository, or join the one it has. */
  enter(): Promise<TeamSnapshot>;
  /** Take this person's file off the team branch. */
  leave(): Promise<TeamSnapshot>;
  /** Leave a note for the team, or for one person (`to`: their id). */
  note(text: string, to: string | null): Promise<TeamSnapshot>;
  /** Commit, bring in teammates' work, push. */
  sync(): Promise<TeamSnapshot>;
  /** Connect the open folder to a GitHub repository by its address. */
  connectGitHub(address: string): Promise<TeamSnapshot>;
  /** Ask for a folder and clone a teammate's repository into it; returns the new folder. */
  clone(address: string): Promise<string | null>;
  /** Something about a project's team changed (its folder is passed); ask for state() again. */
  onChanged(listener: (root: string) => void): () => void;
}
