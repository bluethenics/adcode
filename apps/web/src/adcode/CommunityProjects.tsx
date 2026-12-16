import { useState } from "react";
import { T, useGT } from "gt-react";
import type { AdcodeCommunityResponse } from "@t3tools/contracts";
import { ArrowLeftIcon, DownloadIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { randomUUID } from "~/lib/utils";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { CommunityRoom } from "./CommunityRoom";
import {
  inviteProject,
  requestCommunity,
  type ProjectDetails,
  type ProjectRoom,
  type SharedFile,
  type SharedProject,
  type CommunityCall,
  type CommunityProfile,
} from "./community";

type Props = { call: CommunityCall; onInsert: ((draft: string) => void) | undefined };
type Selection = { ref: SharedProject; details: ProjectDetails };

function NewProject({
  call,
  back,
  show,
}: {
  call: CommunityCall;
  back: () => void;
  show: (project: Selection) => void;
}) {
  const gt = useGT();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [name, setName] = useState("");
  const [files, setFiles] = useState<readonly SharedFile[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const choose = async (selected: File[]) => {
    setConfirmed(false);
    if (selected.length > 400 || selected.reduce((size, entry) => size + entry.size, 0) > 2_000_000)
      throw Error("invalid");
    const next: SharedFile[] = [];
    const names = new Set<string>();
    for (const item of selected) {
      const path = item.name;
      if (
        item.size > 200_000 ||
        path.startsWith(".") ||
        names.has(path.toLowerCase()) ||
        !/\.(?:md|txt|html|css|js|jsx|ts|tsx|py|json|rs|java|kt|swift|go|rb|c|cpp|h|yml|yaml|vue|svelte|toml|csv)$/i.test(
          path,
        )
      )
        throw Error("invalid");
      const content = new TextDecoder("utf-8", { fatal: true }).decode(await item.arrayBuffer());
      if (content.includes("\0")) throw Error("invalid");
      names.add(path.toLowerCase());
      next.push({ path, content });
    }
    setFiles(next);
  };
  const ready =
    title.trim().length >= 3 && name.trim() && description.trim().length >= 10 && confirmed;
  return (
    <>
      <Button size="sm" variant="ghost" disabled={call.busy} onClick={back}>
        <ArrowLeftIcon />
        <T>Back</T>
      </Button>
      <h3 className="font-medium">
        <T>Share a private project</T>
      </h3>
      <p className="text-xs text-muted-foreground">
        <T>
          Share a brief or choose specific text files (2 MB total). Anyone with the invite can copy
          the project. Review each file for private data.
        </T>
      </p>
      <div className="space-y-2" onChangeCapture={() => setConfirmed(false)}>
        <Input
          aria-label={gt`Display name`}
          placeholder={gt`Display name`}
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
        />
        <Input
          aria-label={gt`Title`}
          placeholder={gt`Title`}
          maxLength={80}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Textarea
          aria-label={gt`Project brief`}
          placeholder={gt`Project brief (10–500 characters)`}
          maxLength={500}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <Input
          type="file"
          multiple
          aria-label={gt`Choose project files`}
          disabled={call.busy}
          onChange={(event) => {
            const selected = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (selected.length) void call.run(() => choose(selected));
          }}
        />
        {files.length ? (
          files.map((file) => (
            <details key={file.path} className="text-xs">
              <summary className="cursor-pointer wrap-anywhere">{file.path}</summary>
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap">{file.content}</pre>
            </details>
          ))
        ) : (
          <p className="text-xs text-muted-foreground">
            <T>With no files selected, the brief becomes README.md.</T>
          </p>
        )}
        {files.length ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setConfirmed(false);
              setFiles([]);
            }}
          >
            <T>Clear files</T>
          </Button>
        ) : null}
      </div>
      <label className="flex gap-2 text-sm">
        <Checkbox
          disabled={call.busy}
          checked={confirmed}
          onCheckedChange={(value) => setConfirmed(!!value)}
        />
        <T>I reviewed the brief, display name and selected files for sharing.</T>
      </label>
      <Button
        disabled={call.busy || !ready}
        onClick={() =>
          void call.run(async () => {
            const details = await requestCommunity({
              action: "share",
              name: name.trim(),
              title: title.trim(),
              description: description.trim(),
              files: files.length ? files : [{ path: "README.md", content: description.trim() }],
            });
            show({ details, ref: { id: details.id } });
          })
        }
      >
        <T>Create private invite</T>
      </Button>
    </>
  );
}

async function exportProject(ref: SharedProject) {
  const { default: Zip } = await import("jszip");
  const data = await requestCommunity({ action: "copy", ...ref });
  if (data.id !== ref.id) throw Error("invalid");
  const zip = new Zip();
  const names = new Set<string>();
  for (const file of data.files) {
    if (names.has(file.path.toLowerCase())) throw Error("invalid");
    names.add(file.path.toLowerCase());
    zip.file(file.path, file.content);
  }
  const url = URL.createObjectURL(await zip.generateAsync({ type: "blob" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "project-" + data.id + "-v" + data.version + ".zip";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function Project({
  call,
  onInsert,
  selection,
  back,
}: Props & { selection: Selection; back: () => void }) {
  const { details, ref } = selection;
  const gt = useGT();
  const [person, setPerson] = useState("");
  const [task, setTask] = useState("");
  const [starting, setStarting] = useState(false);
  const [code, setCode] = useState(details.shareCode);
  const [room, setRoom] = useState<ProjectRoom | null>(null);
  const [proposal, setProposal] = useState("");
  const [action, setAction] = useState<"rotate" | "withdraw" | null>(null);
  const clipboard = useCopyToClipboard();
  if (room)
    return (
      <CommunityRoom
        initial={room}
        project={ref}
        call={call}
        onInsert={onInsert}
        onLeave={() => {
          setStarting(false);
          setRoom(null);
        }}
      />
    );
  return (
    <>
      <Button size="sm" variant="ghost" disabled={call.busy} onClick={back}>
        <ArrowLeftIcon />
        <T>Back</T>
      </Button>
      <div className="space-y-1">
        <h3 className="wrap-anywhere font-medium">{details.title}</h3>
        <p className="wrap-anywhere text-sm">{details.description}</p>
        <p className="wrap-anywhere text-xs text-muted-foreground">
          {details.ownerName} · v{details.version} · {details.stars} ★
        </p>
        {details.helpWanted ? <p className="wrap-anywhere text-sm">{details.helpWanted}</p> : null}
      </div>
      {details.readme ? (
        <details className="text-sm">
          <summary className="cursor-pointer">
            <T>Project brief</T>
          </summary>
          <pre className="max-h-56 overflow-auto text-xs whitespace-pre-wrap">{details.readme}</pre>
        </details>
      ) : null}
      <details className="text-sm">
        <summary className="cursor-pointer">
          <T>Files</T> ({details.fileCount})
        </summary>
        <ul className="max-h-40 overflow-auto">
          {details.paths.map((path) => (
            <li key={path} className="wrap-anywhere text-xs">
              {path}
            </li>
          ))}
        </ul>
      </details>
      <div>
        <Button
          variant="outline"
          size="sm"
          disabled={call.busy}
          onClick={() => void call.run(() => exportProject(ref))}
        >
          <DownloadIcon />
          <T>Download a copy</T>
        </Button>
        <p className="mt-1 text-xs text-muted-foreground">
          <T>
            Review downloaded files before opening or running them. The creator can see remix
            activity.
          </T>
        </p>
      </div>
      {code ? (
        <div className="space-y-2">
          <Input
            readOnly
            value={code}
            aria-label={gt`Invite code`}
            onFocus={(event) => event.target.select()}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => clipboard.copyToClipboard(code)}>
              {clipboard.isCopied ? gt`Copied` : gt`Copy invite`}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={call.busy}
              onClick={() => setAction("rotate")}
            >
              <T>Replace invite</T>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={call.busy}
              onClick={() => setAction("withdraw")}
            >
              <T>Stop sharing</T>
            </Button>
          </div>
          {action ? (
            <div className="flex flex-wrap gap-2">
              <p className="w-full text-sm">
                {action === "rotate"
                  ? gt`The old invite will stop working. Existing copies remain.`
                  : gt`This removes the shared project. Existing copies remain.`}
              </p>
              <Button
                variant="destructive"
                size="sm"
                disabled={call.busy}
                onClick={() =>
                  void call.run(async () => {
                    if (action === "rotate") {
                      setCode((await requestCommunity({ action: "rotate", id: ref.id })).shareCode);
                      setAction(null);
                    } else {
                      await requestCommunity({ action: "withdrawProject", id: ref.id });
                      back();
                    }
                  })
                }
              >
                <T>Confirm</T>
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setAction(null)}>
                <T>Cancel</T>
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="space-y-2">
        <h4 className="text-sm font-medium">
          <T>Room chat</T>
        </h4>
        <Input
          aria-label={gt`Display name`}
          placeholder={gt`Display name`}
          maxLength={40}
          value={person}
          onChange={(event) => setPerson(event.target.value)}
        />
        {code ? (
          <Input
            aria-label={gt`Room task`}
            placeholder={gt`Room task`}
            maxLength={200}
            value={task}
            onChange={(event) => setTask(event.target.value)}
          />
        ) : null}
        {starting ? (
          <p className="text-sm" role="alert">
            <T>
              A new room replaces this project’s chat and plan. Join the current room to keep them.
            </T>
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {code ? (
            <Button
              size="sm"
              disabled={!person.trim() || task.trim().length < 3 || call.busy}
              variant={starting ? "destructive" : "default"}
              onClick={() => {
                if (!starting) {
                  setStarting(true);
                  return;
                }
                void call.run(async () => {
                  setRoom(
                    await requestCommunity({
                      action: "open",
                      id: ref.id,
                      name: person.trim(),
                      task: task.trim(),
                    }),
                  );
                  setStarting(false);
                });
              }}
            >
              {starting ? gt`Start new room` : gt`Start room`}
            </Button>
          ) : null}
          {starting ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={call.busy}
              onClick={() => setStarting(false)}
            >
              <T>Cancel</T>
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            disabled={!person.trim() || call.busy}
            onClick={() =>
              void call.run(async () =>
                setRoom(await requestCommunity({ action: "join", ...ref, name: person.trim() })),
              )
            }
          >
            <T>Join room</T>
          </Button>
        </div>
      </div>
      {!code ? (
        <div className="space-y-2">
          <h4 className="text-sm font-medium">
            <T>Suggest an improvement</T>
          </h4>
          <p className="text-xs text-muted-foreground">
            <T>
              Send a note with your display name. If accepted, it becomes a Markdown file in this
              project.
            </T>
          </p>
          <Textarea
            aria-label={gt`Suggestion`}
            value={proposal}
            maxLength={4000}
            onChange={(event) => setProposal(event.target.value)}
          />
          <Button
            size="sm"
            disabled={call.busy || !person.trim() || proposal.trim().length < 3}
            onClick={() =>
              void call.run(async () => {
                const note = proposal.trim();
                await requestCommunity({
                  action: "proposal",
                  ...ref,
                  baseVersion: details.version,
                  name: person.trim(),
                  title: note.slice(0, 90),
                  message: note,
                  changes: [
                    {
                      path: "suggestions/" + randomUUID() + ".md",
                      before: null,
                      after: note,
                    },
                  ],
                });
                setProposal("");
                return gt`Suggestion sent.`;
              })
            }
          >
            <T>Send suggestion</T>
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function CommunityProjects({ call, onInsert }: Props) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const [invite, setInvite] = useState("");
  const [items, setItems] = useState<AdcodeCommunityResponse<"projects"> | null>(null);
  const [selection, show] = useState<Selection | null>(null);
  const [sharing, setSharing] = useState(false);
  const open = (ref: SharedProject | null) =>
    call.run(async () => {
      if (!ref) throw Error("invalid");
      const details = await requestCommunity({ action: "project", ...ref });
      if (details.id !== ref.id) throw Error("access");
      show({ ref, details });
      setInvite("");
    });
  if (selection)
    return (
      <Project
        call={call}
        onInsert={onInsert}
        selection={selection}
        back={() => {
          show(null);
          call.clear();
        }}
      />
    );
  if (sharing)
    return (
      <NewProject
        call={call}
        back={() => setSharing(false)}
        show={(project) => {
          setSharing(false);
          show(project);
        }}
      />
    );
  return (
    <>
      <Button size="sm" disabled={call.busy} onClick={() => setSharing(true)}>
        <T>Share a private project</T>
      </Button>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void open(inviteProject(invite));
        }}
      >
        <Input
          type="password"
          autoComplete="off"
          aria-label={gt`Invite code`}
          placeholder={gt`Invite code`}
          value={invite}
          onChange={(event) => setInvite(event.target.value)}
        />
        <Button type="submit" variant="outline" disabled={call.busy || !invite.trim()}>
          <T>Open invite</T>
        </Button>
      </form>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void call.run(async () =>
            setItems(await requestCommunity({ action: "projects", query, sort: "trending" })),
          );
        }}
      >
        <Input
          aria-label={gt`Search projects`}
          placeholder={gt`Search projects`}
          maxLength={60}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button type="submit" disabled={call.busy}>
          <T>Browse</T>
        </Button>
      </form>
      {items?.length === 0 ? (
        <p className="text-sm">
          <T>No matching projects</T>
        </p>
      ) : null}
      {items?.map((item) => (
        <div key={item.id} className="space-y-1 border-b pb-3">
          <h3 className="wrap-anywhere text-sm font-medium">{item.title}</h3>
          <p className="wrap-anywhere text-xs text-muted-foreground">
            {item.ownerName} · {item.stars} ★
          </p>
          <p className="wrap-anywhere text-sm">{item.description}</p>
          <Button
            size="sm"
            variant="outline"
            disabled={call.busy}
            onClick={() => void open({ id: item.id })}
          >
            <T>Open project</T>
          </Button>
        </div>
      ))}
    </>
  );
}

export function CommunityProfileView({ call, onInsert }: Props) {
  const gt = useGT();
  const [me, setMe] = useState<CommunityProfile | null>(null);
  const [selected, show] = useState<Selection | null>(null);
  const [review, inspect] = useState<AdcodeCommunityResponse<"review"> | null>(null);
  const [withdraw, setWithdraw] = useState<string | null>(null);
  const refresh = async () => {
    setMe(await requestCommunity({ action: "profile" }));
  };
  const decide = async (accept: boolean) => {
    if (!review) return;
    await requestCommunity({ action: "decide", id: review.id, accept });
    inspect(null);
    await refresh();
  };
  if (selected)
    return (
      <Project
        selection={selected}
        onInsert={onInsert}
        call={call}
        back={() => {
          show(null);
          void call.run(refresh);
        }}
      />
    );
  if (review)
    return (
      <>
        <Button variant="ghost" size="sm" onClick={() => inspect(null)} disabled={call.busy}>
          <ArrowLeftIcon />
          <T>Back</T>
        </Button>
        <h3 className="wrap-anywhere font-medium">
          {review.artifactTitle} · {review.title}
        </h3>
        <p className="wrap-anywhere text-sm">
          {review.authorName} · {review.message}
        </p>
        {review.changes.map((change) => (
          <div key={change.path}>
            <h4 className="wrap-anywhere text-sm font-medium">{change.path}</h4>
            {change.before !== null ? (
              <>
                <p className="text-xs text-muted-foreground">
                  <T>Before</T>
                </p>
                <pre className="max-h-56 overflow-auto text-xs whitespace-pre-wrap">
                  {change.before}
                </pre>
              </>
            ) : null}
            {change.after !== null ? (
              <>
                <p className="text-xs text-muted-foreground">
                  <T>After</T>
                </p>
                <pre className="max-h-56 overflow-auto text-xs whitespace-pre-wrap">
                  {change.after}
                </pre>
              </>
            ) : (
              <p>
                <T>Delete file</T>
              </p>
            )}
          </div>
        ))}
        {review.status === "open" ? (
          <div className="flex flex-wrap gap-2">
            <Button disabled={call.busy} onClick={() => void call.run(() => decide(true))}>
              <T>Accept changes in shared project</T>
            </Button>
            <Button
              disabled={call.busy}
              variant="outline"
              onClick={() => void call.run(() => decide(false))}
            >
              <T>Decline</T>
            </Button>
          </div>
        ) : null}
      </>
    );
  if (!me)
    return (
      <>
        <p className="text-sm text-muted-foreground">
          <T>
            See your creator level, badges, shared projects and activity from this ADCode account.
          </T>
        </p>
        <Button size="sm" disabled={call.busy} onClick={() => void call.run(refresh)}>
          <T>Load profile</T>
        </Button>
      </>
    );
  const data = me.profile;
  const stats = [
    [gt`Points`, data.points],
    [gt`Streak (days)`, data.totals.streakDays],
    [gt`Installs`, data.totals.installs],
    [gt`Stars`, data.totals.stars],
    [gt`Remixes`, data.totals.remixes],
    [gt`Accepted suggestions`, data.totals.acceptedImprovements],
  ] as const;
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h3 className="wrap-anywhere font-medium">
          {data.name} · {data.level.name}
        </h3>
        <Button
          disabled={call.busy}
          size="sm"
          variant="outline"
          onClick={() => void call.run(refresh)}
        >
          <T>Refresh</T>
        </Button>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary className="cursor-pointer text-sm">
          <T>Badges</T> ({data.badges.filter((item) => item.earned).length}/{data.badges.length})
        </summary>
        {data.badges.map((item) => (
          <p className="mt-1 text-xs" key={item.id}>
            {item.earned ? "✓ " : ""}
            {item.name} · {item.detail}
          </p>
        ))}
      </details>
      {me.artifacts.length > 0 ? (
        <div className="space-y-2">
          <h4 className="text-sm font-medium">
            <T>My projects</T>
          </h4>
          {me.artifacts.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2">
              <span className="wrap-anywhere text-sm">
                {item.title} · v{item.version}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={call.busy}
                onClick={() =>
                  void call.run(async () =>
                    show({
                      ref: { id: item.id },
                      details: await requestCommunity({ action: "project", id: item.id }),
                    }),
                  )
                }
              >
                <T>Open project</T>
              </Button>
            </div>
          ))}
        </div>
      ) : null}
      {me.plugins.length > 0 ? (
        <div className="space-y-2">
          <h4 className="text-sm font-medium">
            <T>My plugins</T>
          </h4>
          {me.plugins.map((plugin) => (
            <div key={plugin.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="wrap-anywhere text-sm">
                {plugin.name} · {plugin.id} · {plugin.version}
              </span>
              {withdraw === plugin.id ? (
                <>
                  <p className="text-xs text-muted-foreground">
                    <T>Existing copies will remain available to their owners.</T>
                  </p>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={call.busy}
                    onClick={() =>
                      void call.run(async () => {
                        await requestCommunity({ action: "withdrawPrompt", id: plugin.id });
                        setWithdraw(null);
                        await refresh();
                      })
                    }
                  >
                    <T>Withdraw plugin</T>
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setWithdraw(null)}>
                    <T>Cancel</T>
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setWithdraw(plugin.id)}>
                  <T>Stop sharing</T>
                </Button>
              )}
            </div>
          ))}
        </div>
      ) : null}
      {me.inbox.length + me.sent.length > 0 ? (
        <div className="space-y-2">
          <h4 className="text-sm font-medium">
            <T>Suggestions</T>
          </h4>
          {[...me.inbox, ...me.sent].map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2">
              <span className="wrap-anywhere text-sm">
                {item.artifactTitle} · {item.title} · {item.status}
              </span>
              {me.inbox.includes(item) ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={call.busy}
                  onClick={() =>
                    void call.run(async () =>
                      inspect(await requestCommunity({ action: "review", id: item.id })),
                    )
                  }
                >
                  <T>Review</T>
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className="space-y-2">
        <h4 className="text-sm font-medium">
          <T>Activity</T> ({me.unread})
        </h4>
        {me.unread ? (
          <Button
            size="sm"
            variant="outline"
            disabled={call.busy}
            onClick={() =>
              void call.run(async () => {
                await requestCommunity({ action: "read" });
                await refresh();
              })
            }
          >
            <T>Mark all read</T>
          </Button>
        ) : null}
        {me.activity.map((entry) => (
          <p className="wrap-anywhere text-xs" key={entry.id}>
            {entry.read ? "" : "● "}
            {entry.text}
          </p>
        ))}
      </div>
    </>
  );
}
