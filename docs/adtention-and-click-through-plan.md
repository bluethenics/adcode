# Adtention (test mode) and honest click-through — the plan, for the owner's yes

29 Nov 2026, branch `claude/ads-adtention-clicks-0a70a4` (cut from `fix/cli-agent-images`, 90fec961).
**Approved by the owner on 29 Nov 2026 ("Yes, build all") and built on this branch.** The plan is
kept as approved; "As built", at the end, records where the build differs and why.

## What Adtention is (read from `@adtention/sdk` 0.4.0 on npm, README and types)

- **One plain-text sponsor line** for an app's *wait states* ("a coding-agent status line, a CLI
  spinner"). No SDK draws anything: we get `text` (already stripped of control bytes) and a
  `clickUrl` that 302s through `api.adtention.ai`. A click is engagement only, never billed.
- **What leaves:** the `publisherId`, one of six categories (`web3 | web | devops | data |
  systems | general`), an optional `subject`, a nonce. **Never the prompt.** `classify(text)` and
  `classifyFiles(names)` run locally and return only the category.
- **An impression is counted when the line is served**, not when it is seen: at most one billable
  serve per ~15 s per subject, plus a daily cap. There is **no test flag and no test key** in the
  SDK (and their dashboard says the test key is unavailable).
- **`subject` is ignored on our account** until Adtention approves multi-tenant mode. So today
  every ADCode user shares one account-wide 15-second window: at most ~4 billable lines a minute
  across all of ADCode, whatever we do.
- The `publisherId` is public by Adtention's design; we keep it a Worker secret anyway, as asked.

## Every surface where an Adtention line could show

| # | Surface | Fit | Recommendation |
|---|---|---|---|
| S1 | **Desktop chat, the "Thinking / working" row** while the model answers or runs tools | Exactly what Adtention is built for: a wait state, one line | **Yes** — the only surface in phase 1 |
| S2 | **Web version chat**, same working row (same renderer code) | Same | **Yes**, comes with S1 |
| S3 | ADCode CLI (`apps/cli`), the spinner while the model answers | Terminal-native, their sweet spot | Later, a separate change (CLI has its own card runtime and release) |
| S4 | Sponsor strip above the composer (via `/sponsored/chat`) | A one-line text ad in a 64 px box looks thin next to Imprezia's card, and the sponsored page has no sign-in to ask our server with | No for now |
| S5 | Phone link foot card | Same page as S4 | No for now |
| S6 | Under AI replies (`layout: "reply"`) | Not a wait state | No |
| S7 | Sponsored notifications | They ask no partner today; a toast for one line of text is heavy | No |
| S8 | CLI agents' own terminals (Claude Code, Codex inside ADCode) | Not our UI; Adtention sells its own status-line plugin there | No |

## Part 1 — Adtention, test mode

1. **Server route `POST /v1/adtention/line`** (`services/api/src/adtentionAds.ts`), signed-in only.
   Body: `{ surface: "desktop" | "web", category }` — nothing else; an unknown category becomes
   `general`. Key: `ADTENTION_PUBLISHER_ID` as a Worker secret (`wrangler secret put`), read in
   `apps/web/src/lib/apiHandler.ts` like Gravity's, never in any client. Rate limit 4 a minute per
   account (one line per 15 s is all Adtention bills anyway). Uses the SDK's `AdtentionClient`
   with `serveOnly: true` (it can never create an account), no `subject`.
2. **Test mode = `ADTENTION_LIVE = false` in code, and in test mode the route never calls
   Adtention.** It answers with a fixed line marked as a test ("ADtention test line - no real ad
   is served yet", no link). Reason: with no test key, *any* real serve is a live, billable
   impression, and owner/staff seeing their own ads is exactly the traffic that got Zeekend
   suspended. The real SDK path is fully covered by tests with a fake `fetch`. Going live is a
   one-line change after your yes and Adtention's approval.
3. **Only a fresh serve is shown.** The SDK's `SponsorSlot` hands back a *cached* line within the
   15 s window; showing that to a second person would be an unbilled view the advertiser never
   sees in their numbers. So the route uses `serve()` directly, shows a line only when Adtention
   created an impression for it, and otherwise answers "no line". Fill will be low until
   multi-tenant mode — that is honest, and it is said in the admin panel.
4. **Desktop side (`apps/desktop/src/main/adtentionAds.ts`)**, asked beside the model call like
   Gravity, never blocking it. The category is chosen **on the machine** with the SDK's
   `classify()` over the message and `classifyFiles()` over the project's top-level file names;
   only the category word goes to ADCode's server. Asked only when sponsored cards are on, the
   window is visible, and the turn is still running.
5. **The line in the working row** (renderer): `Sponsored · <text> · Open ↗`, plain text via
   `textContent` (no HTML, no script in the editor window), the "Sponsored" label always visible,
   opened in the browser only from a real click. Shown once per message, removed when the answer
   finishes. Dropped if it arrives after the turn ended (it was served but would not be seen; with
   the 5 s timeout this is rare).
6. **How it fits Gravity and Imprezia.** No line while `adFloor.gravity` is set (Gravity's card
   never shares the screen) or while a direct ADCode advertiser card has the floor (`yieldTo`).
   Imprezia/Zeekend keep the strip and the split in `sponsoredNetworks.ts` unchanged — Adtention
   is not a strip network and takes none of their slots. A new `adFloor.adtention` flag lets the
   notification centre hold back a sponsored toast while the line shows, so at most two ads (the
   strip card and the line) are ever on screen, never three.
7. **No user pay for Adtention lines** in test mode (they are not partner cards with `slot_` ids).
   Whether people earn for them is your call when it goes live.
8. **Admin > Ad networks: an Adtention panel** — test mode / live, whether the secret is set,
   lines served and clicks in the last 24 h and 7 days, and the shared-window warning while
   `subject` is ignored. Privacy page, Settings text, help, feature row and web doc updated.

## Part 2 — more clicks for advertisers, honestly

What exists today: the ad box above the composer (Imprezia's banner, then its chat card; Zeekend
off since the suspension; Gravity in test mode), sponsored notifications (direct ADCode advertisers),
the Phone link foot card, and the admin's "Seen, 24 h / 7 days" per partner. **Clicks are not
counted per network anywhere ADCode can see** — only inside each partner's own dashboard.

9. **Clicks per network in the admin, with CTR.** The sponsored page reports a click
   (`POST /v1/sponsored/clicks`, `{ slotId, network, layout }`) when a person clicks a card's link
   — a capture listener on the card box that counts only trusted (`isTrusted`) clicks, once per
   card, rate-limited per address, counts only, never money. Admin shows "Clicks, 24 h / 7 days"
   and "CTR" beside "Seen" for each partner. Needs a new migration (`network_clicks` table +
   summary function) that **you** apply to production. *Effect:* you can see which partner and
   which placement actually earns clicks before changing the split.
10. **Faster fill in the ad box: ask Imprezia's chat card first.** Its 320x50 banner has filled
    essentially nothing since 25 Nov, but each ask still waits up to 4 s for it before trying the
    chat card. Skipping it makes the card arrive up to 4 s sooner after the reply — while the
    person is still looking at the chat — and the chat card is chosen *from the exchange*, so it
    is also more relevant than the banner, which ignores the message. *Effect:* more cards
    delivered in the moment of attention, more relevant ones. (Reversible by one constant.)
11. **Cache the partner list for a minute.** Every card frame fetches `/v1/sponsored/networks`
    with `no-store`; a 60 s browser cache saves one round trip per card. *Effect:* ~100-300 ms
    faster fill; no change in what is shown.
12. **Let a card stay long enough to be read (minimum 20 s on screen).** Today a new reply replaces
    the card at once, even one the person is reading or pointing at. A new card now waits until the
    old one has been on screen 20 s, and never replaces a card under the pointer. *Effect:* fewer
    cards yanked mid-read; more time per card is the most direct honest lever on CTR.
13. **Guard against accidental clicks.** A click in the first 600 ms after a card appears (a card
    sliding in under a moving pointer) opens nothing and counts nothing. *Effect:* slightly fewer
    raw clicks, but every counted click is intended — that is what advertisers pay for, and what
    keeps ADCode clear of "looks automated" reviews.
14. **A clearer call to action in our own ad box design.** Zeekend's banner keeps its button; the
    Adtention line gets an explicit "Open ↗"; the strip gets a little more room (max-height 180 →
    220 px) so Imprezia's chat card is never clipped below its button. *Effect:* the action is
    always visible.

**Ruled out, and why:** auto-opening or auto-rotating cards faster, "click to earn" or any pay
for clicks, hiding the "Sponsored" label, styling ads like chat messages, sending more of the
project to partners for "relevance" (a privacy change you have not asked for), and re-asking a
partner about an exchange it already heard (the Zeekend suspension).

## What stays yours

- `wrangler secret put ADTENTION_PUBLISHER_ID` on the website's Worker, and Adtention's approval
  of multi-tenant mode (`subject`) before going live.
- Applying the click-count migration to production.
- Saying when Adtention goes live (`ADTENTION_LIVE`), and whether its lines pay users.
- Deploying the site and releasing the desktop app.

## As built (29-30 Nov 2026)

Everything above is in, with these differences:

- **A bug fixed on the way: Gravity was asked after the answer, not beside it.** On
  `fix/cli-agent-images` the `startGravityAd` call in `apps/desktop/src/main/ai.ts` sat inside the
  turn loop, after `runTurn` had returned, so Gravity was asked only once the model had finished,
  and again after every stop-hook round. It now starts once per message, before the model call
  (`startSponsorAsks`), with ADtention noted beside it. *Effect:* Gravity cards are ready when the
  reply ends instead of several seconds later.
- **ADtention is asked by the chat, not by main.** Main only notes the message; the working row
  asks for the line 1.5 s after it appears, and only if the window is visible, the row is on
  screen for that conversation, and no Gravity card, sponsored notification or direct ADCode card
  is up. ADtention bills at serve time, so a line is never served that nobody would see, and a
  turn that ends within a second asks nothing.
- **Change 12 (20 s minimum) defers the ask; it does not hold an arrived card off screen.** A card
  frame kept invisible but in the layout would still pass the partners' visibility checks
  (IntersectionObserver ignores opacity): an unseen, counted impression. So the next reply's card
  is not requested until the one on show has had 20 s and the pointer is off it; a newer waiting
  reply replaces an older waiting one.
- **Change 13 lives in two places:** the sponsored page (`watchCardClicks` stops the click before
  the partner's SDK hears it) and the ADtention line (`clickTooSoon`). Scripted (untrusted) clicks
  are never counted.
- **Clicks:** `POST /v1/sponsored/clicks` into `network_clicks` (migration 20261129120000, not
  applied). The page gives each card a random `card_` id; ADtention clicks use its impression id.
  Gravity's views are counted by its own SDK, so the admin shows Gravity clicks only.
- **ADtention lines served are counted by the server where they are served** (network
  `adtention`, layout `working`, card id `slot_adt_...`). `cardNetwork` refuses those ids, so no
  report can add to them and they can never be claimed for pay. Test lines are not counted.
- **Help:** the line is governed by the existing Sponsored cards switch, which already belongs to
  one help entry (a setting may have only one owner), so the ADtention line, the 20 s rule and the
  click guard are documented in `adcode.ads.chatSponsored` and the admin side in `ads.networks`,
  with new search keywords, both web guides, the Settings description and the privacy page.

### Still the owner's

- `wrangler secret put ADTENTION_PUBLISHER_ID` (apps/web), ADtention's approval of multi-tenant
  mode, then `ADTENTION_LIVE = true` in `services/api/src/adtentionAds.ts`.
- Apply migration `20261129120000_network_clicks.sql` to production.
- Decide whether ADtention lines pay users (they pay nothing now).
- Deploy the site and release the desktop app.

### Verification (30 Nov 2026)

This worktree's `npm ci` failed on the FAT32 volume (tar write errors while several sessions
installed at once), so checks ran against the main checkout's packages through scratch configs:

- Types: root and `apps/desktop` projects clean. `apps/web` clean apart from 9 errors that come
  only from resolving website packages outside this worktree (package subpath exports, one
  `../node_modules` import); none is in a file this change touches.
- Firewall: 0 errors (35 warnings, all existing orphans).
- Tests: every file this change touches or could affect, 263 tests in 23 files, all pass
  (Adtention, clicks, impressions, Gravity, strip, sponsored page, admin, help, docs seed, feature
  catalogue and command coverage). The full suite was not run: vitest workers could not start
  inside vitest's fixed 60 s limit on the overloaded disk, so files had to run one at a time.
- Desktop build: succeeds, and the bundle contains the new route call and working-row line.
- Smoke: did not complete. The first run stopped at the Feature Guide step (palette did not open
  in its 1 s window); three later runs stopped at `View > All Features…` because the Team panel
  (`floating-shared-projects`, the Team on GitHub feature) was open over the whole window and
  covered the menu bar. Nothing in this change opens or styles that panel, but a smoke run on the
  base commit was not done to prove it.
