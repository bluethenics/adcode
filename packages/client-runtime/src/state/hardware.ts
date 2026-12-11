import { WS_METHODS } from "@t3tools/contracts";
import type { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import { createEnvironmentRpcCommand } from "./runtime.ts";

export function createHardwareEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    list: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:hardware:list",
      tag: WS_METHODS.hardwareList,
    }),
    read: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:hardware:read",
      tag: WS_METHODS.hardwareRead,
    }),
    save: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:hardware:save",
      tag: WS_METHODS.hardwareSave,
    }),
    patch: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:hardware:patch",
      tag: WS_METHODS.hardwarePatch,
    }),
    createFromTemplate: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:hardware:create-from-template",
      tag: WS_METHODS.hardwareCreateFromTemplate,
    }),
    verify: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:hardware:verify",
      tag: WS_METHODS.hardwareVerify,
    }),
    exportDesign: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:hardware:export",
      tag: WS_METHODS.hardwareExport,
    }),
  };
}
