// oxlint-disable effecttsgo/global-date -- The brief's "updated 5m ago" ages are measured against the wall clock.
import { OrchestratorMcpFailure } from "@t3tools/contracts";
import { teamBrief } from "@adcode/team";
import * as Effect from "effect/Effect";

import * as McpToolAccess from "../../McpToolAccess.ts";
import { unavailable } from "../../threadAccess.ts";
import { workspaceOfCaller } from "../memory/handlers.ts";
import { teamAction } from "../../../team/TeamHost.ts";
import { TeamToolkit } from "./tools.ts";

const invalid = (message: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message });

const handlers = {
  adcode_team_status: McpToolAccess.readsAsCaller(() =>
    workspaceOfCaller.pipe(
      Effect.flatMap(({ root }) =>
        Effect.tryPromise({
          try: () => teamAction({ cwd: root, action: "status" }),
          catch: () => unavailable(),
        }),
      ),
      Effect.map((result) => {
        if (result.status !== "team") {
          return { team: result.message ?? "Team is not available in this project." };
        }
        if (!result.joined) {
          return {
            team: "The person has not joined this repository's team, so there is nothing to read.",
          };
        }
        const brief = teamBrief(
          {
            people: result.people,
            feed: result.feed.map(({ toName, ...item }) => ({
              ...item,
              ...(toName === undefined ? {} : { toName }),
            })),
          },
          result.repository ?? "",
          Date.now(),
        );
        return {
          team:
            brief ?? "Nobody else is on this team yet, so there is nothing to avoid or build on.",
        };
      }),
    ),
  ),
  adcode_team_note: McpToolAccess.actsAsCaller((input) =>
    workspaceOfCaller.pipe(
      Effect.flatMap(({ root }) =>
        Effect.tryPromise({
          try: () =>
            teamAction({
              cwd: root,
              action: "note",
              text: input.text,
              ...(input.to === undefined ? {} : { to: input.to }),
            }),
          catch: () => unavailable(),
        }),
      ),
      Effect.flatMap((result) =>
        result.status === "team"
          ? Effect.succeed({ posted: true })
          : Effect.fail(invalid(result.message ?? "The note could not be posted.")),
      ),
    ),
  ),
} satisfies McpToolAccess.Handlers<typeof TeamToolkit.tools>;

export const layer = McpToolAccess.toLayer(TeamToolkit, handlers);
