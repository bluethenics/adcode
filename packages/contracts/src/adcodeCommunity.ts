import { Schema as S } from "effect";

const text = (limit: number) => S.String.check(S.isMaxLength(limit));
const id = S.String.check(S.isPattern(/^[a-z0-9]{12,40}$/));
const pluginId = S.String.check(S.isPattern(/^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/));
const version = S.String.check(S.isPattern(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/));
const project = { id, key: S.optionalKey(S.String.check(S.isPattern(/^[a-f0-9]{32,64}$/))) };
const author = { name: text(40) };
const projectPath = text(240).check(
  S.isPattern(
    /^(?!.*(?:^|\/)(?:\.\.?|\.git|\.adcode|__proto__|con|prn|aux|nul|com\d|lpt\d)(?:\.|\/|$))(?!.*[. ](?:\/|$))[^<>:"|?*\\\u0000-\u001f/]+(?:\/[^<>:"|?*\\\u0000-\u001f/]+)*$/i,
  ),
);
const file = S.Struct({ path: projectPath, content: text(200_000) });
const files = S.Array(file).check(S.isMinLength(1), S.isMaxLength(400));
const listing = { query: text(60), sort: S.Literals(["new", "trending", "top"]) };
const change = S.Struct({
  path: projectPath,
  before: S.NullOr(text(200_000)),
  after: S.NullOr(text(200_000)),
});

export const AdcodeCommunityRequest = S.Union([
  S.Struct({ action: S.Literal("profile") }),
  S.Struct({ action: S.Literal("read") }),
  S.Struct({ action: S.Literals(["plugins", "projects"]), ...listing }),
  S.Struct({ action: S.Literal("plugin"), id: pluginId }),
  S.Struct({ action: S.Literal("install"), id: pluginId, version }),
  S.Struct({ action: S.Literals(["uninstall", "withdrawPrompt"]), id: pluginId }),
  S.Struct({ action: S.Literal("withdrawProject"), id }),
  S.Struct({
    action: S.Literal("publishPrompt"),
    ...author,
    id: pluginId,
    title: text(60),
    description: text(300),
    prompt: text(4000),
    version,
    remixOf: S.optionalKey(pluginId),
  }),
  S.Struct({
    action: S.Literal("share"),
    ...author,
    title: text(80),
    description: text(500),
    files,
  }),
  S.Struct({
    action: S.Literals(["project", "room", "leave", "close", "copy", "rotate"]),
    ...project,
  }),
  S.Struct({ action: S.Literal("open"), id, ...author, task: text(200) }),
  S.Struct({ action: S.Literal("join"), ...project, ...author }),
  S.Struct({ action: S.Literal("post"), ...project, message: text(4000) }),
  S.Struct({ action: S.Literal("step"), ...project, title: text(200) }),
  S.Struct({
    action: S.Literal("updateStep"),
    ...project,
    step: text(96),
    status: S.Literals(["todo", "doing", "done", "blocked"]),
  }),
  S.Struct({ action: S.Literal("heartbeat"), ...project }),
  S.Struct({
    action: S.Literal("proposal"),
    ...project,
    ...author,
    baseVersion: S.Number,
    title: text(100),
    message: text(4000),
    changes: S.Array(change).check(S.isMinLength(1), S.isMaxLength(200)),
  }),
  S.Struct({ action: S.Literal("review"), id }),
  S.Struct({ action: S.Literal("decide"), id, accept: S.Boolean }),
]);
export type AdcodeCommunityRequest = typeof AdcodeCommunityRequest.Type;

const publisher = { ownerName: S.String, description: S.String, stars: S.Number };
const plugin = { id: pluginId, name: S.String, version, ...publisher, installs: S.Number };
const manifest = S.Struct({
  id: pluginId,
  name: S.String,
  version,
  description: S.String,
  contributes: S.Struct({
    actions: S.Array(S.Struct({ id: S.String, title: S.String, prompt: S.String, uses: S.String })),
    slashCommands: S.Array(
      S.Struct({ id: S.String, hint: S.String, prompt: S.String, kind: S.String }),
    ),
    skills: S.Array(S.Struct({ name: S.String, description: S.String, body: S.String })),
  }),
});
const artifact = {
  ...publisher,
  id,
  title: S.String,
  version: S.Number,
  fileCount: S.Number,
  shareCode: S.NullOr(S.String),
  visibility: S.Literals(["public", "private"]),
  helpWanted: S.String,
};
const improvement = {
  id,
  artifactTitle: S.String,
  authorName: S.String,
  title: S.String,
  message: S.String,
  status: S.String,
  files: S.Number,
};
const room = S.Struct({
  artifactId: id,
  title: S.String,
  open: S.Boolean,
  task: S.String,
  selfId: S.String,
  self: S.Struct({ role: S.String }),
  members: S.Array(
    S.Struct({
      uid: S.String,
      name: S.String,
      present: S.Boolean,
      lastSeen: S.Number,
      lane: S.Struct({ task: S.String, status: S.String }),
    }),
  ),
  plan: S.Array(
    S.Struct({ id: S.String, title: S.String, status: S.String, ownerUid: S.NullOr(S.String) }),
  ),
  messages: S.Array(S.Struct({ id: S.String, name: S.String, text: S.String, at: S.Number })),
});
const profile = S.Struct({
  profile: S.Struct({
    name: S.String,
    points: S.Number,
    level: S.Struct({ name: S.String, next: S.NullOr(S.String), toNext: S.Number }),
    totals: S.Struct({
      installs: S.Number,
      stars: S.Number,
      remixes: S.Number,
      streakDays: S.Number,
      acceptedImprovements: S.Number,
    }),
    badges: S.Array(
      S.Struct({ id: S.String, name: S.String, detail: S.String, earned: S.Boolean }),
    ),
  }),
  unread: S.Number,
  activity: S.Array(S.Struct({ id: S.Number, text: S.String, at: S.Number, read: S.Boolean })),
  plugins: S.Array(S.Struct(plugin)),
  artifacts: S.Array(S.Struct(artifact)),
  inbox: S.Array(S.Struct(improvement)),
  sent: S.Array(S.Struct(improvement)),
});
const done = S.Struct({ ok: S.Boolean });
const detail = S.Struct({ ...artifact, readme: S.String, paths: S.Array(S.String) });
export const AdcodeCommunityResponses = {
  profile,
  read: done,
  withdrawPrompt: done,
  withdrawProject: done,
  plugins: S.Array(S.Struct(plugin)),
  projects: S.Array(S.Struct(artifact)),
  plugin: S.Struct({ ...plugin, manifest }),
  install: S.Struct({ manifest }),
  uninstall: done,
  publishPrompt: S.Struct({ ...plugin, manifest }),
  share: detail,
  project: detail,
  room,
  join: room,
  open: room,
  leave: room,
  close: room,
  post: room,
  step: room,
  updateStep: room,
  heartbeat: room,
  copy: S.Struct({ id, version: S.Number, files }),
  rotate: S.Struct({ shareCode: S.String }),
  proposal: S.Struct(improvement),
  review: S.Struct({ ...improvement, changes: S.Array(change) }),
  decide: S.Struct(improvement),
} satisfies Record<AdcodeCommunityRequest["action"], S.Top>;

export type AdcodeCommunityResponse<Action extends AdcodeCommunityRequest["action"]> =
  (typeof AdcodeCommunityResponses)[Action]["Type"];
