import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CheckIcon } from "lucide-react";
import { T, useGT } from "gt-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import {
  requestCommunity,
  activeMembers,
  roomPreview,
  type CommunityCall,
  type ProjectRoom,
  type SharedProject,
} from "./community";

type RoomProps = {
  initial: ProjectRoom;
  project: SharedProject;
  call: CommunityCall;
  onInsert: ((text: string) => void) | undefined;
  onLeave: () => void;
};

export function CommunityRoom({ initial, project, call, onInsert, onLeave }: RoomProps) {
  const [room, setRoom] = useState(initial);
  const [message, setMessage] = useState("");
  const [step, setStep] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [closing, setClosing] = useState(false);
  const gt = useGT();
  const clipboard = useCopyToClipboard();
  const { id, key } = project;
  const connected = room.open && !call.busy;
  const host = room.self.role === "owner";
  const log = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const latestMessage = room.messages.at(-1)?.id;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Scroll after new messages reach the DOM only when the reader was already at the end.
  useLayoutEffect(() => {
    const list = log.current;
    if (latestMessage && list && atEnd.current) list.scrollTop = list.scrollHeight;
  }, [latestMessage]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- sync the visible room's presence and messages with its relay, never the user's files or chat.
  useEffect(() => {
    if (!connected) return;
    let disposed = false;
    let pending = false;
    const update = async () => {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const next = await requestCommunity({ action: "heartbeat", id, ...(key ? { key } : {}) });
        if (!disposed) {
          setRoom(next);
          setStale(false);
        }
      } catch {
        if (!disposed) setStale(true);
      } finally {
        pending = false;
      }
    };
    const timer = window.setInterval(() => void update(), 8000);
    document.addEventListener("visibilitychange", update);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [connected, id, key]);
  const labels = { todo: gt`To do`, doing: gt`In progress`, done: gt`Done`, blocked: gt`Blocked` };
  const states = ["todo", "doing", "done", "blocked"] as const;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="wrap-anywhere font-medium">{room.title}</h3>
        <Button
          size="sm"
          variant="outline"
          disabled={call.busy}
          onClick={() =>
            void call.run(async () => {
              setRoom(await requestCommunity({ action: "room", ...project }));
              setStale(false);
            })
          }
        >
          <T>Refresh</T>
        </Button>
      </div>
      {stale ? (
        <p role="alert" className="text-sm">
          <T>Room updates paused. Refresh to reconnect.</T>
        </p>
      ) : null}
      {!room.open ? (
        <p className="text-sm">
          <T>This room has ended.</T>
        </p>
      ) : null}
      <p className="wrap-anywhere text-sm">{room.task}</p>
      <div className="space-y-1">
        <h4 className="text-sm font-medium">
          <T>Here now</T>
        </h4>
        {activeMembers(room).map((member) => (
          <p key={member.uid} className="wrap-anywhere text-xs text-muted-foreground">
            {[member.name, member.lane.task].filter(Boolean).join(" · ")}
          </p>
        ))}
      </div>
      <div className="space-y-2">
        <h4 className="text-sm font-medium">
          <T>Shared plan</T>
        </h4>
        {room.plan.map((item) => (
          <div key={item.id} className="space-y-1 border-b pb-2">
            <p className="wrap-anywhere text-sm">{item.title}</p>
            <div className="flex flex-wrap gap-1">
              {states.map((status) => (
                <Button
                  key={status}
                  size="compact"
                  variant={status === item.status ? "outline" : "ghost"}
                  aria-pressed={status === item.status}
                  disabled={call.busy || !room.open}
                  onClick={() =>
                    void call.run(async () =>
                      setRoom(
                        await requestCommunity({
                          action: "updateStep",
                          ...project,
                          step: item.id,
                          status,
                        }),
                      ),
                    )
                  }
                >
                  {status === item.status ? <CheckIcon aria-hidden="true" /> : null}
                  {labels[status]}
                </Button>
              ))}
            </div>
          </div>
        ))}
        {room.open ? (
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (step.trim())
                void call.run(async () => {
                  setRoom(
                    await requestCommunity({ action: "step", ...project, title: step.trim() }),
                  );
                  setStep("");
                });
            }}
          >
            <Input
              aria-label={gt`New step`}
              placeholder={gt`New step`}
              maxLength={200}
              disabled={call.busy}
              value={step}
              onChange={(event) => setStep(event.target.value)}
            />
            <Button type="submit" size="sm" disabled={call.busy || step.trim().length < 3}>
              <T>Add</T>
            </Button>
          </form>
        ) : null}
      </div>
      <div className="space-y-2">
        <h4 className="text-sm font-medium">
          <T>Room chat</T>
        </h4>
        <div
          role="log"
          ref={log}
          className="max-h-52 space-y-1 overflow-y-auto"
          onScroll={(event) => {
            const list = event.currentTarget;
            atEnd.current = list.scrollHeight - list.clientHeight - list.scrollTop < 24;
          }}
        >
          {room.messages.slice(-30).map((entry) => (
            <p className="wrap-anywhere text-sm whitespace-pre-wrap" key={entry.id}>
              <strong>{entry.name}</strong> {entry.text}
            </p>
          ))}
        </div>
        {room.open ? (
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (message.trim())
                void call.run(async () => {
                  setRoom(
                    await requestCommunity({ action: "post", ...project, message: message.trim() }),
                  );
                  atEnd.current = true;
                  setMessage("");
                });
            }}
          >
            <Input
              aria-label={gt`Message the room`}
              placeholder={gt`Message the room`}
              maxLength={4000}
              disabled={call.busy}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            <Button type="submit" size="sm" disabled={call.busy || !message.trim()}>
              <T>Send to room</T>
            </Button>
          </form>
        ) : null}
      </div>
      {preview === null ? (
        <Button variant="outline" size="sm" onClick={() => setPreview(roomPreview(room))}>
          <T>Review context for my agent</T>
        </Button>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            <T>
              Review the plan, names and last 10 messages. Remove private details and instructions
              you don’t trust.
            </T>
          </p>
          <Textarea
            aria-label={gt`Room context`}
            rows={5}
            value={preview}
            onChange={(event) => setPreview(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {onInsert ? (
              <Button size="sm" disabled={!preview.trim()} onClick={() => onInsert(preview)}>
                <T>Add to draft</T>
              </Button>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => clipboard.copyToClipboard(preview)}>
              {clipboard.isCopied ? gt`Copied` : gt`Copy`}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPreview(null)}>
              <T>Cancel</T>
            </Button>
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={call.busy}
          onClick={() =>
            void call.run(async () => {
              if (room.open && !host) await requestCommunity({ action: "leave", ...project });
              onLeave();
            })
          }
        >
          {room.open && !host ? gt`Leave room` : gt`Back to project`}
        </Button>
        {room.open && host ? (
          <Button
            size="sm"
            variant={closing ? "destructive" : "ghost"}
            disabled={call.busy}
            onClick={() => {
              if (!closing) setClosing(true);
              else
                void call.run(async () => {
                  setRoom(await requestCommunity({ action: "close", ...project }));
                });
            }}
          >
            {closing ? gt`End for everyone` : gt`End room`}
          </Button>
        ) : null}
        {closing && room.open ? (
          <Button variant="ghost" size="sm" onClick={() => setClosing(false)}>
            <T>Cancel</T>
          </Button>
        ) : null}
      </div>
    </>
  );
}
