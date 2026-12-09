import { describe, expect, it } from "vite-plus/test";
import { githubRepositoryName, githubRepositoryParts } from "../src/githubRepository.ts";

describe("githubRepositoryName", () => {
  it("reads every way git writes a github.com remote, as one lower-case name", () => {
    for (const remote of [
      "https://github.com/Ada/Engine.git",
      "https://ada@github.com/Ada/Engine",
      "git@github.com:Ada/Engine.git",
      "ssh://git@github.com/Ada/Engine/",
      "HTTPS://GITHUB.COM/Ada/Engine",
    ]) {
      expect(githubRepositoryName(remote)).toBe("ada/engine");
    }
  });

  it("keeps the case the owner wrote in the parts", () => {
    expect(githubRepositoryParts("git@github.com:Ada/Engine.git")).toEqual({
      owner: "Ada",
      name: "Engine",
    });
  });

  it("refuses other hosts, look-alikes and dot paths", () => {
    expect(githubRepositoryName("https://gitlab.com/ada/engine.git")).toBeNull();
    expect(githubRepositoryName("https://github.com.evil.example/ada/engine")).toBeNull();
    expect(githubRepositoryName("https://github.com/ada/..")).toBeNull();
    expect(githubRepositoryName("")).toBeNull();
  });
});
