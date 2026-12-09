/**
 * The one reading of "is this remote a github.com repository". It accepts the https form with
 * or without credentials, `git@github.com:` and `ssh://git@github.com/`, in any letter case.
 */
const GITHUB_REMOTE =
  /^(?:https:\/\/(?:[^/@\s]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9_-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i;

/** The owner and repository of a github.com remote, as written; null for anything else. */
export function githubRepositoryParts(
  remote: string,
): { readonly owner: string; readonly name: string } | null {
  const match = GITHUB_REMOTE.exec(remote.trim());
  if (match === null || match[1] === undefined || match[2] === undefined) return null;
  if (match[2] === "." || match[2] === "..") return null;
  return { owner: match[1], name: match[2] };
}

/** `owner/repo`, lower-cased - the identity a shared project is keyed by - or null. */
export function githubRepositoryName(remote: string): string | null {
  const parts = githubRepositoryParts(remote);
  return parts === null ? null : `${parts.owner}/${parts.name}`.toLowerCase();
}
