import { useState, type ReactNode } from "react";
import { T, useGT } from "gt-react";
import type { AdcodeCommunityResponse } from "@t3tools/contracts";
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  PinIcon,
  PinOffIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Textarea } from "~/components/ui/textarea";
import { randomUUID } from "~/lib/utils";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useAdcodeStore, type CommunityDraft } from "./store";
import { promptPack, requestCommunity, useCommunityCall, type CommunityCall } from "./community";
import { savePrompts, usePromptLibrary, type PromptPack, type PromptText } from "./promptLibrary";
import { CommunityProjects, CommunityProfileView } from "./CommunityProjects";

type Props = { draft: CommunityDraft; onClose: () => void };
type Tab = "saved" | "plugins" | "projects" | "profile";
type UsePrompt = (value: string) => void;

function PromptPreview({
  prompt,
  onInsert,
  remix,
  edit,
  togglePin,
  actions,
}: {
  prompt: PromptText;
  onInsert: UsePrompt | undefined;
  remix?: (updated: PromptText) => void;
  edit?: (updated: PromptText) => void;
  togglePin?: () => void;
  actions?: ReactNode;
}) {
  const gt = useGT();
  const [preview, setPreview] = useState<string | null>(null);
  const text = preview ?? prompt.text;
  const clipboard = useCopyToClipboard();
  return (
    <div className="space-y-2">
      <label className="block space-y-1 text-sm font-medium">
        <span className="wrap-anywhere">{prompt.title}</span>
        <Textarea
          value={text}
          readOnly={!!togglePin}
          onChange={(event) => setPreview(event.target.value)}
          rows={3}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        {onInsert ? (
          <Button size="sm" disabled={!text.trim()} onClick={() => onInsert(text)}>
            <T>Add to draft</T>
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          disabled={!text.trim()}
          onClick={() => clipboard.copyToClipboard(text)}
        >
          <CopyIcon />
          {clipboard.isCopied ? gt`Copied` : gt`Copy`}
        </Button>
        {edit ? (
          <Button variant="outline" size="sm" onClick={() => edit({ ...prompt, text })}>
            <T>Edit</T>
          </Button>
        ) : null}
        {togglePin ? (
          <Button size="sm" variant="ghost" aria-pressed={!!prompt.pinned} onClick={togglePin}>
            {prompt.pinned ? <PinOffIcon /> : <PinIcon />}
            {prompt.pinned ? gt`Unpin from chat` : gt`Pin to chat`}
          </Button>
        ) : null}
        {remix ? (
          <Button size="sm" variant="ghost" onClick={() => remix({ ...prompt, text })}>
            <T>Remix</T>
          </Button>
        ) : null}
        {actions}
      </div>
    </div>
  );
}

function Studio({
  call,
  available,
  save,
  back,
  initial,
}: {
  call: CommunityCall;
  available: boolean;
  save: (pack: PromptPack) => void;
  back: () => void;
  initial: PromptText & { id?: string; remixOf?: string };
}) {
  const gt = useGT();
  const [title, setTitle] = useState(initial.title);
  const [text, setText] = useState(initial.text);
  const [publishing, setPublishing] = useState(false);
  const [id, setId] = useState("");
  const [version, setVersion] = useState("1.0.0");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [approved, setApproved] = useState(false);
  const valid = title.trim().length >= 3 && text.trim().length >= 10;
  const canPublish =
    valid &&
    !!name.trim() &&
    description.trim().length >= 10 &&
    /^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/.test(id) &&
    /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version);
  const saveLocal = () => {
    const entry = {
      title: title.trim(),
      text: text.trim(),
      ...(initial.id && initial.pinned ? { pinned: true } : {}),
    };
    save({
      id: initial.id ?? "local:" + randomUUID(),
      title: entry.title,
      version: "",
      plugin: false,
      prompts: [entry],
    });
    back();
  };
  const publish = async () => {
    if (!canPublish || !approved) return;
    await requestCommunity({
      action: "publishPrompt",
      id,
      version,
      name: name.trim(),
      title: title.trim(),
      description: description.trim(),
      prompt: text.trim(),
      ...(initial.remixOf ? { remixOf: initial.remixOf } : {}),
    });
    back();
    return gt`Published. Manage your plugin in Profile.`;
  };
  return (
    <>
      <Button variant="ghost" size="sm" disabled={call.busy} onClick={back}>
        <ArrowLeftIcon />
        <T>Back</T>
      </Button>
      <h3 className="font-medium">
        <T>Prompt studio</T>
      </h3>
      <div className="space-y-2" onChangeCapture={() => setApproved(false)}>
        <Input
          aria-label={gt`Title`}
          placeholder={gt`Title`}
          value={title}
          maxLength={60}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Textarea
          aria-label={gt`Prompt`}
          placeholder={gt`Prompt`}
          rows={5}
          maxLength={4000}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {!valid ? (
          <p className="text-xs text-muted-foreground">
            <T>Use at least 3 characters for the title and 10 for the prompt.</T>
          </p>
        ) : null}
        {publishing ? (
          <>
            <Input
              aria-label={gt`Public display name`}
              placeholder={gt`Public display name`}
              maxLength={40}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Input
              aria-label={gt`Description`}
              placeholder={gt`Description (10–300 characters)`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={300}
            />
            <div className="flex gap-2">
              <Input
                aria-label={gt`Plugin ID`}
                placeholder={gt`Plugin ID`}
                value={id}
                onChange={(event) => setId(event.target.value)}
                maxLength={48}
              />
              <Input
                aria-label={gt`Version`}
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                maxLength={17}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              <T>
                Choose a unique ID with 3–48 lowercase letters, digits or hyphens. Use a higher
                version to update your own plugin.
              </T>
            </p>
          </>
        ) : null}
      </div>
      {publishing ? (
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={approved} onCheckedChange={(value) => setApproved(!!value)} />
          <T>
            I reviewed the prompt and display name. Anyone can read, copy and remix this plugin.
          </T>
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {publishing ? (
          <Button
            disabled={!canPublish || !approved || call.busy}
            onClick={() => void call.run(publish)}
          >
            <T>Publish plugin</T>
          </Button>
        ) : (
          <Button
            disabled={!valid || call.busy}
            onClick={() =>
              void call.run(async () => {
                saveLocal();
              })
            }
          >
            <T>Save on this device</T>
          </Button>
        )}
        {available ? (
          <Button
            variant="outline"
            disabled={call.busy}
            onClick={() => {
              setPublishing(!publishing);
              setApproved(false);
            }}
          >
            {publishing ? gt`Keep private` : gt`Review for publishing`}
          </Button>
        ) : null}
      </div>
    </>
  );
}

function PluginDirectory({
  call,
  onInsert,
  save,
  back,
  remix,
}: {
  call: CommunityCall;
  onInsert: UsePrompt | undefined;
  save: (pack: PromptPack) => void;
  back: () => void;
  remix: (prompt: PromptText, id: string) => void;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const [list, setList] = useState<AdcodeCommunityResponse<"plugins"> | null>(null);
  const [selected, setSelected] = useState<PromptPack | null>(null);
  const search = () =>
    call.run(async () =>
      setList(await requestCommunity({ action: "plugins", query, sort: "trending" })),
    );
  if (selected)
    return (
      <>
        <Button size="sm" variant="ghost" onClick={() => setSelected(null)} disabled={call.busy}>
          <ArrowLeftIcon />
          <T>Plugins</T>
        </Button>
        <h3 className="wrap-anywhere font-medium">
          {selected.title} · {selected.version}
        </h3>
        <p className="text-xs text-muted-foreground">
          {selected.prompts.length
            ? gt`Only the listed prompts are installed. Review them before use. Scripts, hooks and servers stay disabled.`
            : gt`This plugin has no compatible chat prompts.`}
        </p>
        {selected.prompts.length ? (
          <Button
            disabled={call.busy}
            onClick={() =>
              void call.run(async () => {
                const { manifest } = await requestCommunity({
                  action: "install",
                  id: selected.id,
                  version: selected.version,
                });
                const pack = promptPack(manifest);
                if (JSON.stringify(pack) !== JSON.stringify(selected)) throw Error("conflict");
                save(pack);
                back();
                return gt`Prompts saved on this device.`;
              })
            }
          >
            <DownloadIcon />
            <T>Install prompts</T>
          </Button>
        ) : null}
        {selected.prompts.map((prompt) => (
          <PromptPreview
            key={prompt.slot ?? prompt.title}
            prompt={prompt}
            onInsert={onInsert}
            remix={(updated) => remix(updated, selected.id)}
          />
        ))}
      </>
    );
  return (
    <>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}
      >
        <Input
          aria-label={gt`Search plugins`}
          placeholder={gt`Search plugins`}
          value={query}
          maxLength={60}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button type="submit" disabled={call.busy}>
          <T>Browse</T>
        </Button>
      </form>
      {list === null ? (
        <p className="text-sm text-muted-foreground">
          <T>Browse community prompts for your next chat. Nothing runs on install.</T>
        </p>
      ) : null}
      {list?.length === 0 ? (
        <p className="text-sm">
          <T>No matching plugins</T>
        </p>
      ) : null}
      {list?.map((item) => (
        <div className="space-y-1 border-b pb-3" key={item.id}>
          <h3 className="wrap-anywhere text-sm font-medium">{item.name}</h3>
          <p className="wrap-anywhere text-xs text-muted-foreground">
            {item.ownerName} · {item.version} · {item.stars} ★
          </p>
          <p className="wrap-anywhere text-sm">{item.description}</p>
          <Button
            size="sm"
            variant="outline"
            disabled={call.busy}
            onClick={() =>
              void call.run(async () =>
                setSelected(
                  promptPack((await requestCommunity({ action: "plugin", id: item.id })).manifest),
                ),
              )
            }
          >
            <T>Preview prompts</T>
          </Button>
        </div>
      ))}
    </>
  );
}

export default function CommunityDialog({ draft, onClose }: Props) {
  const gt = useGT();
  const available = useAdcodeStore((state) => state.available);
  const [tab, setTab] = useState<Tab>("saved");
  const [editor, setEditor] = useState<(PromptText & { id?: string; remixOf?: string }) | null>(
    null,
  );
  const packs = usePromptLibrary();
  const [removing, setRemoving] = useState<string | null>(null);
  const call = useCommunityCall();
  const change = (next: Tab) => {
    call.clear();
    setEditor(null);
    setTab(next);
    setRemoving(null);
  };
  const persist = (id: string, pack?: PromptPack) => {
    try {
      savePrompts(id, pack);
    } catch {
      throw Error("storage");
    }
  };
  const save = (pack: PromptPack) => persist(pack.id, pack);
  const onInsert = draft.insert
    ? (text: string) =>
        void call.run(async () => {
          if (!draft.insert?.(text)) throw Error("changed");
          onClose();
        })
    : undefined;
  const tabs: Record<Tab, string> = {
    saved: gt`Saved`,
    plugins: gt`Plugins`,
    projects: gt`Projects`,
    profile: gt`Profile`,
  };
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            <T>Prompt library</T>
          </DialogTitle>
          <DialogDescription>
            {tab === "projects" && !editor
              ? gt`Share a project or join a room by invite.`
              : tab === "profile" && !editor
                ? gt`Manage your projects, plugins and contributions.`
                : draft.insert
                  ? gt`Add a prompt to your draft, then review it before sending.`
                  : gt`Keep reusable prompts on this device.`}
          </DialogDescription>
          {available && !editor ? (
            <div className="flex flex-wrap gap-1">
              {(Object.keys(tabs) as Tab[]).map((key) => (
                <Button
                  key={key}
                  aria-pressed={key === tab}
                  size="sm"
                  variant={key === tab ? "default" : "ghost"}
                  disabled={call.busy}
                  onClick={() => change(key)}
                >
                  {tabs[key]}
                </Button>
              ))}
            </div>
          ) : null}
          {call.failure ? (
            <p role="alert" className="text-sm text-destructive-foreground">
              {call.failure}
            </p>
          ) : null}
          {call.notice ? (
            <p role="status" className="text-sm text-muted-foreground">
              {call.notice}
            </p>
          ) : null}
          {call.busy ? (
            <p role="status" className="text-xs text-muted-foreground">
              <T>Working…</T>
            </p>
          ) : null}
        </DialogHeader>
        <DialogPanel>
          {editor ? (
            <Studio
              call={call}
              available={available}
              initial={editor}
              save={save}
              back={() => change("saved")}
            />
          ) : tab === "plugins" ? (
            <PluginDirectory
              call={call}
              save={save}
              onInsert={onInsert}
              back={() => change("saved")}
              remix={(prompt, remixOf) => setEditor({ ...prompt, remixOf })}
            />
          ) : tab === "projects" ? (
            <CommunityProjects call={call} onInsert={onInsert} />
          ) : tab === "profile" ? (
            <CommunityProfileView call={call} onInsert={onInsert} />
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setEditor({ title: "", text: "" })}>
                  <PlusIcon />
                  <T>New prompt</T>
                </Button>
                <Menu>
                  <MenuTrigger render={<Button size="sm" variant="outline" />}>
                    <T>Templates</T>
                    <ChevronDownIcon />
                  </MenuTrigger>
                  <MenuPopup align="start">
                    <MenuItem
                      onClick={() =>
                        setEditor({
                          title: gt`Design review`,
                          text: gt`Review the main user task on desktop and mobile. Check the reading order, contrast, keyboard navigation, and empty and error states. Explain the three most useful improvements before changing anything.`,
                        })
                      }
                    >
                      <T>Design review</T>
                    </MenuItem>
                    <MenuItem
                      onClick={() =>
                        setEditor({
                          title: gt`Continue unfinished work`,
                          text: gt`Compare the current result with my last request. Resume at the first unfinished step, verify the result and tell me what still needs my input.`,
                        })
                      }
                    >
                      <T>Continue unfinished work</T>
                    </MenuItem>
                    <MenuItem
                      onClick={() =>
                        setEditor({
                          title: gt`Batch checks`,
                          text: gt`Group independent read-only checks in a single script where practical. Keep each result separate, report failures and ask before making changes.`,
                        })
                      }
                    >
                      <T>Batch checks</T>
                    </MenuItem>
                  </MenuPopup>
                </Menu>
              </div>
              {!packs ? (
                <p role="alert">
                  <T>Could not load saved prompts on this device.</T>
                </p>
              ) : null}
              {packs?.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  <T>
                    Save instructions you use often, then add them to any chat from the attachment
                    menu.
                  </T>
                </p>
              ) : null}
              {packs?.map((pack) => (
                <div className="space-y-3 border-b pb-4" key={pack.id}>
                  {pack.plugin ? (
                    <h3 className="wrap-anywhere text-sm font-medium">
                      {pack.title} · {pack.version}
                    </h3>
                  ) : null}
                  {pack.prompts.map((prompt, index) => (
                    <div key={prompt.slot ?? prompt.title}>
                      <PromptPreview
                        prompt={prompt}
                        onInsert={onInsert}
                        actions={
                          index === pack.prompts.length - 1 ? (
                            removing === pack.id ? (
                              <>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  disabled={call.busy}
                                  onClick={() =>
                                    void call.run(async () => {
                                      persist(pack.id);
                                      setRemoving(null);
                                      if (pack.plugin)
                                        await requestCommunity({
                                          action: "uninstall",
                                          id: pack.id,
                                        });
                                    })
                                  }
                                >
                                  <T>Remove from this device</T>
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setRemoving(null)}
                                >
                                  <T>Cancel</T>
                                </Button>
                              </>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setRemoving(pack.id)}
                              >
                                <Trash2Icon />
                                <T>Remove</T>
                              </Button>
                            )
                          ) : null
                        }
                        togglePin={() =>
                          void call.run(async () => {
                            save({
                              ...pack,
                              prompts: pack.prompts.map((item) =>
                                item === prompt ? { ...item, pinned: !item.pinned } : item,
                              ),
                            });
                          })
                        }
                        {...(pack.plugin
                          ? { remix: (updated) => setEditor({ ...updated, remixOf: pack.id }) }
                          : { edit: (updated) => setEditor({ ...updated, id: pack.id }) })}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
