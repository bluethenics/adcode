import { describe, expect, it, vi } from "vite-plus/test";

import {
  ACCOUNT_BANNED_COPY,
  BAN_HEADER,
  appealMailto,
  createBanWatch,
  isBanRefusal,
  requestUrl,
  sameOrigin,
  watchFetch,
  type AccountBanState,
  type Standing,
} from "../src/accountBan.ts";

const API = "https://adcode.bluethenics.com";
const refusal = () => new Response("{}", { status: 403, headers: { [BAN_HEADER]: "banned" } });

describe("noticing a ban in any API answer", () => {
  it("recognises the API's refusal by its header, not a bare 403", () => {
    const response = refusal();
    expect(isBanRefusal(response.status, response.headers)).toBe(true);
    expect(isBanRefusal(403, new Headers())).toBe(false);
    expect(isBanRefusal(200, new Headers({ [BAN_HEADER]: "banned" }))).toBe(false);
    expect(BAN_HEADER).toBe(ACCOUNT_BANNED_COPY.header);
  });

  it("reports a refusal from the API's origin only, and hands the response back untouched", async () => {
    const onBanned = vi.fn();
    const inner = vi.fn(async () => refusal()) as unknown as typeof fetch;
    const watched = watchFetch(inner, sameOrigin(API), onBanned);
    const response = await watched(`${API}/v1/me`);
    expect(response.status).toBe(403);
    expect(onBanned).toHaveBeenCalledTimes(1);
    await watched("https://example.com/page");
    expect(onBanned).toHaveBeenCalledTimes(1);
  });

  it("reads the URL from every form fetch takes", () => {
    expect(requestUrl("https://a.test/x")).toBe("https://a.test/x");
    expect(requestUrl(new URL("https://a.test/y"))).toBe("https://a.test/y");
    expect(requestUrl({ url: "https://a.test/z" })).toBe("https://a.test/z");
    expect(requestUrl(42)).toBeNull();
  });
});

function harness(initial: Standing, uid: { value: string | null } = { value: "u1" }) {
  const published: AccountBanState[] = [];
  const timers: Array<() => void> = [];
  let standing = initial;
  const watch = createBanWatch({
    check: async () => standing,
    publish: (state) => published.push(state),
    uid: () => uid.value,
    now: () => 1000,
    later: (run) => {
      timers.push(run);
      return () => undefined;
    },
  });
  return {
    watch,
    published,
    timers,
    uid,
    setStanding: (next: Standing) => {
      standing = next;
    },
  };
}

describe("the ban watch", () => {
  it("shows the ban the moment a refusal is seen, and only once", () => {
    const { watch, published } = harness("active");
    watch.noteBanned();
    watch.noteBanned();
    expect(published).toEqual([{ banned: true, uid: "u1", since: 1000 }]);
  });

  it("asks again while banned, and lifts the ban when the account is unbanned", async () => {
    const { watch, published, timers, setStanding } = harness("banned");
    watch.noteBanned();
    expect(timers).toHaveLength(1);
    setStanding("active");
    await watch.recheck();
    expect(published.at(-1)).toEqual({ banned: false });
  });

  it("keeps the ban up when the server cannot be reached", async () => {
    const { watch, setStanding } = harness("banned");
    watch.noteBanned();
    setStanding("unknown");
    expect((await watch.recheck()).banned).toBe(true);
  });

  it("does not follow the person to a different account", async () => {
    const { watch, uid, setStanding } = harness("banned");
    watch.noteBanned();
    uid.value = "u2";
    setStanding("active");
    watch.accountChanged();
    await Promise.resolve();
    await Promise.resolve();
    expect(watch.state()).toEqual({ banned: false });
  });
});

describe("the appeal", () => {
  it("writes to support with the account id and nothing secret", () => {
    const link = appealMailto("abc123");
    expect(link.startsWith(`mailto:${ACCOUNT_BANNED_COPY.support}`)).toBe(true);
    expect(decodeURIComponent(link)).toContain("Account ID: abc123");
    expect(decodeURIComponent(appealMailto(null))).toContain("(not shown)");
  });
});
