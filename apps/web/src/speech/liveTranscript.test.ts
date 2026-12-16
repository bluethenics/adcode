import { expect, it } from "vite-plus/test";
import { editLiveTranscript } from "./liveTranscript";

it.each([
  [
    "Open the data base now",
    "Open the server now",
    "Open the database now and check.",
    "Open the server now and check.",
  ],
  ["please op", "please inspect", "Please open the file", "please inspect the file"],
  ["hello world", "hello planet", "Hello, world. Next one", "hello planet. Next one"],
  ["open foo dot ts", "open foo.ts", "Open foo.ts and run it.", "open foo.ts and run it."],
  ["get hub", "GitHub", "GitHub repository", "GitHub repository"],
  [
    "Please open the file",
    "Please inspect the file",
    "Please, inspect the file and save.",
    "Please inspect the file and save.",
  ],
  ["Open the file.", "Open the file!", "Open the file and save.", "Open the file! and save."],
  ["Check the app now", "Check ADCode now", "Check the ad code now.", "Check ADCode now."],
  ["send to Sam", "send to Samuel", "Send to Sam’s inbox", "send to Samuel’s inbox"],
  ["hold on", "hold on.", "Hold on! Then go", "hold on. Then go"],
  ["show the file", "", "Show the file. Keep this.", "Keep this."],
  ["打开文档", "打开页面", "打开文档然后检查。", "打开页面然后检查。"],
  ["เปิดภาพ.", "เปิดไฟล์.", "เปิดภาพ.และตรวจสอบ", "เปิดไฟล์.และตรวจสอบ"],
  ["Open photo.", "Open file.", "Open file.Then check it.", "Open file.Then check it."],
  ["Open foo", "Open bar", "Open foo.ts and run", "Open bar.ts and run"],
  ["Open foo.", "Open foo.js", "Open foo.ts and run", "Open foo.js and run"],
  ["Open foo.ts", "Open foo.js", "Open foo and run", "Open foo.js and run"],
  ["Version 2.9", "Version 3.1", "Version 2.9.0 is here", "Version 3.1.0 is here"],
])(
  "preserves corrections to %s when recognition revises the same words",
  (heard, typed, next, result) => {
    const apply = editLiveTranscript(heard, typed);
    expect(apply?.(heard)).toBe(typed);
    expect(apply?.(next)).toBe(result);
  },
);

it("keeps multiple corrections when the second one is earlier in the transcript", () => {
  const first = editLiveTranscript("Open the file", "Open the folder");
  const update = "Open the file and list";
  const displayed = first!(update);
  const second = editLiveTranscript(update, displayed.replace("Open", "Inspect"));
  expect(second?.("Open the file and list the changes.")).toBe(
    "Inspect the folder and list the changes.",
  );
});
