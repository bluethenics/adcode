import { app } from "electron";
import { initializeLaunchProfile } from "./launchProfile.ts";
import { wipeLocalDataIfAsked } from "./localDataWipe.ts";

// Run before modules capture storage paths and before acquiring the instance lock.
const profile = initializeLaunchProfile(app, process.argv, process.env);
// A child launch must share the explicit profile and its single-instance lock.
if (profile !== null) process.env["ADCODE_USER_DATA_DIR"] = profile;
// After an account deletion the person may ask to clear this computer (localDataWipe.ts). Done here,
// before anything opens a file in the folder.
try { wipeLocalDataIfAsked(app.getPath("userData")); } catch { /* A wipe must never stop the app starting. */ }
