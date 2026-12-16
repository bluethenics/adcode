import { PinIcon } from "lucide-react";
import { useGT } from "gt-react";
import { Button } from "~/components/ui/button";
import { usePromptLibrary } from "./promptLibrary";

export function PromptShortcuts({ onInsert }: { onInsert: (text: string) => void }) {
  const gt = useGT();
  const packs = usePromptLibrary();
  const pins = packs?.flatMap((pack) =>
    pack.prompts
      .filter((prompt) => prompt.pinned)
      .map((prompt) => ({
        key: pack.id + ":" + (prompt.slot ?? "main"),
        title: prompt.title,
        text: prompt.text,
      })),
  );
  if (!pins?.length) return null;
  return (
    <div
      role="group"
      aria-label={gt`Pinned prompts`}
      className="mb-1.5 flex max-w-full items-center gap-1.5 overflow-x-auto py-0.5"
    >
      <PinIcon aria-hidden="true" className="ms-1 size-3.5 shrink-0 text-muted-foreground" />
      {pins.map(({ key, title, text }) => (
        <Button
          type="button"
          variant="outline"
          size="compact"
          key={key}
          title={title}
          onClick={() => onInsert(text)}
        >
          <span className="max-w-44 truncate">{title}</span>
        </Button>
      ))}
    </div>
  );
}
