import { createHardwareEnvironmentAtoms } from "@t3tools/client-runtime/state/hardware";

import { connectionAtomRuntime } from "../connection/runtime";

export const hardwareEnvironment = createHardwareEnvironmentAtoms(connectionAtomRuntime);
