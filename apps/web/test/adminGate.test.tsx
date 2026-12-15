import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as cache from "../src/lib/adminCache";
import type { AuthState } from "../src/components/AuthContext";

/**
 * The admin gate has two different refusals to tell apart.
 *
 * "Not an admin account" is an answer. An API that did not answer is not, and reading
 * the failure as `isAdmin: false` told the founding administrator she was not one while
 * every admin endpoint would still have accepted her. These render the real `AdminShell`
 * with a stubbed auth state, so the copy and the retry are checked where they are used.
 */

const auth = vi.hoisted(() => ({ current: {} as AuthState }));

vi.mock("../src/components/AuthProvider", () => ({
  useAuth: () => auth.current,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ push: () => undefined }),
}));

const { AdminShell } = await import("../src/components/AdminShell");
const { default: AdminPage } = await import("../src/app/admin/page");

const signedIn = {
  uid: "preview",
  email: "bluethenics01@gmail.com",
  emailVerified: true,
} as unknown as AuthState["user"];

function setAuth(overrides: Partial<AuthState>): void {
  auth.current = {
    user: signedIn,
    loading: false,
    configured: true,
    token: async () => null,
    isAdmin: false,
    adminLoading: false,
    adminError: null,
    retryAdmin: () => undefined,
    banned: false,
    ...overrides,
  };
}

const render = (): string =>
  renderToStaticMarkup(
    <AdminShell title="Overview" subtitle="Every queue, at a glance">
      <p>Admin content</p>
    </AdminShell>,
  );

describe("the admin gate", () => {
  beforeEach(() => setAuth({}));

  it("shows a banned account the banned page, never the panel, with a way to appeal", () => {
    setAuth({ banned: true, isAdmin: true });
    const markup = render();
    expect(markup).toContain("This account has been banned");
    expect(markup).toContain("mailto:adcode.support@gmail.com");
    expect(markup).toContain("Check again");
    expect(markup).not.toContain("Admin content");
  });

  it("offers a retry when the server could not answer, rather than calling the account a non-admin", () => {
    setAuth({ adminError: "server-error" });
    const markup = render();

    expect(markup).toContain("Couldn&#x27;t check your access");
    expect(markup).toContain("bluethenics01@gmail.com");
    expect(markup).toContain("Try again");
    expect(markup).not.toContain("Not an admin account");
  });

  it("says the request never left the browser when the network failed", () => {
    setAuth({ adminError: "offline" });
    expect(render()).toContain("The request never reached it");
  });

  it("still refuses a real non-admin with the correct explanation", () => {
    setAuth({ adminError: null, isAdmin: false });
    const markup = render();

    expect(markup).toContain("Not an admin account");
    expect(markup).toContain("isn&#x27;t on the administrator list");
    expect(markup).not.toContain("Couldn&#x27;t check your access");
  });

  it("does not render the panel while the answer is still on its way", () => {
    setAuth({ adminLoading: true });
    expect(render()).toContain("Checking your access");
  });
});

describe("admin overview reporting", () => {
  const counts = { creativesWaiting: 0, withdrawalsPending: 0, reportsOpen: 0, advertisers: 0, noticesActive: 0, pendingWithdrawalMicros: "0" };
  const growth = {
    developers: 42, joined7d: 9, joined30d: 15, active1d: 3, active7d: 23, active30d: 31,
    adsShown: 50, adsShown7d: 15, adsShown30d: 38, clicks: 1, creditedMicros: "0", daily: [], asOf: 42,
  };

  function overview(failed: boolean) {
    setAuth({ isAdmin: true });
    const resource = vi.spyOn(cache, "useCachedResource").mockReturnValueOnce({
      value: { overview: counts, growth, status: null, subscribers: null, adHealth: null },
      failed, asOf: 42, refreshing: false, fromCache: false, refresh: async () => {},
    });
    try {
      return renderToStaticMarkup(<AdminPage />);
    } finally {
      resource.mockRestore();
    }
  }

  it("does not count active developers as returning or mark a partial queue as clear", () => {
    const html = overview(false);
    expect(html).toContain("Return count unavailable");
    expect(html).toContain("Partial counts");
    expect(html).not.toContain("All clear");
  });

  it("marks a saved overview after a failed refresh", () => {
    const html = overview(true);
    expect(html).toContain("Showing the last available figures");
    expect(html).toContain("Saved counts");
    expect(html).not.toContain("Inbox zero");
  });
});
