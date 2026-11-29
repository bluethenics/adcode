import { describe, expect, it } from "vitest";
import { claudeUserLine, cliPicturesFor, cliPrompt, latestImages, NO_PICTURES, type CliPictureSaver } from "../src/cliAgents.ts";
import { codexTurnParams } from "../src/codexAppServer.ts";
import type { ImageBlock, ProviderRequest } from "../src/types.ts";

const picture: ImageBlock = { type: "image", mediaType: "image/png", data: "iVBORw0KGgo=" };

function request(withPicture: boolean): ProviderRequest {
  return {
    model: "default",
    maxTokens: 1000,
    messages: [{ role: "user", content: [...(withPicture ? [picture] : []), { type: "text", text: "What is wrong in this screenshot?" }] }],
  } as unknown as ProviderRequest;
}

describe("pictures in coding-CLI chats", () => {
  it("finds the pictures on the newest message", () => {
    expect(latestImages(request(true))).toEqual([picture]);
    expect(latestImages(request(false))).toEqual([]);
  });

  it("names saved pictures in the prompt instead of the bare word [image]", async () => {
    const save: CliPictureSaver = async (images, cwd) => images.map((_, index) => `${cwd}/.adcode/attachments/${index}.png`);
    const pictures = await cliPicturesFor(request(true), "/project", save);
    expect(pictures).toEqual({ paths: ["/project/.adcode/attachments/0.png"], inline: 0, lost: 0 });
    const prompt = cliPrompt(request(true), false, pictures);
    expect(prompt).toContain("/project/.adcode/attachments/0.png");
    expect(prompt).toContain("Open it with your file-reading tool");
    expect(prompt).not.toBe("[image]\nWhat is wrong in this screenshot?");
  });

  it("says a picture was lost when it could not be saved, rather than pretending", async () => {
    const pictures = await cliPicturesFor(request(true), "/project", async () => { throw new Error("disk full"); });
    expect(pictures).toEqual({ paths: [], inline: 0, lost: 1 });
    expect(cliPrompt(request(true), false, pictures)).toContain("could not be passed to you");
  });

  it("adds nothing when there are no pictures", async () => {
    expect(await cliPicturesFor(request(false), "/project", undefined)).toBe(NO_PICTURES);
    expect(cliPrompt(request(false), false)).toBe("What is wrong in this screenshot?");
  });

  it("sends pictures inline to Claude Code's kept process as image blocks", async () => {
    const pictures = await cliPicturesFor(request(true), "/project", undefined, true);
    expect(pictures.inline).toBe(1);
    const line = JSON.parse(claudeUserLine(cliPrompt(request(true), false, pictures), latestImages(request(true))));
    expect(line.message.content[0]).toEqual({ type: "image", source: { type: "base64", media_type: "image/png", data: picture.data } });
    expect(line.message.content[1].type).toBe("text");
  });

  it("hands Codex the saved pictures as local images", () => {
    const params = codexTurnParams("thread-1", "look", undefined, ["/project/.adcode/attachments/0.png"]);
    expect(params["input"]).toEqual([{ type: "text", text: "look", text_elements: [] }, { type: "localImage", path: "/project/.adcode/attachments/0.png" }]);
  });
});
