import type { EnvironmentId, ProviderThreadId, ThreadId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { ChevronDownIcon, PlugIcon } from "lucide-react";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { McpSignInAction } from "./McpSignInAction";

/** `plugin:small-business:slack` reads as "slack" from "small-business". */
function pluginServerParts(server: string) {
  const [, plugin, ...rest] = server.split(":");
  const name = rest.join(":");
  return name === "" || plugin === undefined ? { name: server, plugin: null } : { name, plugin };
}

/**
 * Servers bundled in installed plugins, in one folded box: most go unused, so none of them
 * earns a row of its own, but each can still be signed in from here.
 */
export function McpPluginSignInBox({
  environmentId,
  threadId,
  providerThreadId,
  servers,
  noticeAt,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly providerThreadId: ProviderThreadId;
  readonly servers: ReadonlyArray<string>;
  readonly noticeAt: number;
}) {
  const gt = useGT();
  const count = servers.length;

  return (
    <div
      data-v2-item-type="system_notice"
      className="min-w-0 rounded-lg border border-border/60 bg-card"
    >
      <Collapsible>
        <CollapsibleTrigger className="group flex w-full min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:text-foreground">
          <PlugIcon aria-hidden className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-left">
            {count === 1
              ? gt`1 plugin service can be connected`
              : gt`${{ count }} plugin services can be connected`}
          </span>
          <span className="shrink-0 text-xs">
            <T>Set up</T>
          </span>
          <ChevronDownIcon
            aria-hidden
            className="size-3.5 shrink-0 transition-transform group-data-panel-open:rotate-180"
          />
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <ul className="flex max-h-64 min-w-0 flex-col overflow-y-auto border-t border-border/60 px-3 py-1">
            {servers.map((server) => {
              const { name, plugin } = pluginServerParts(server);
              return (
                <li key={server} className="flex min-w-0 items-center gap-2 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    <span className="text-foreground">{name}</span>
                    {plugin === null ? null : (
                      <span className="text-muted-foreground"> · {plugin}</span>
                    )}
                  </span>
                  <McpSignInAction
                    environmentId={environmentId}
                    threadId={threadId}
                    providerThreadId={providerThreadId}
                    server={server}
                    noticeAt={noticeAt}
                  />
                </li>
              );
            })}
          </ul>
        </CollapsiblePanel>
      </Collapsible>
    </div>
  );
}
