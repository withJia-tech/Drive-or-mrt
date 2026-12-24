# Architect decisions — Calculator 4b

Answers to the open questions in section 8 of the handoff, plus the one
decision section 10 asked to close. Each records what was decided, why, and
what it costs.

---

## The decision section 10 asked for

**Q2 — where do the heuristic constants live?**

**Decided: externalised to `data/*.json`, with a tested inline mirror.**

The recommendation in the handoff was right, but it is in direct conflict with
an acceptance criterion, and that conflict is worth naming rather than
quietly resolving.

Section 7 says *"Single file, no build step, no external dependency beyond
Google Fonts."* Section 10 says externalise the constants. Both cannot hold.
Externalising is the one that survives, because the reason for it — a PM
revising a petrol price without a developer — is a product capability, while
"single file" is an implementation preference. What actually mattered in that
criterion is preserved in full:

| Criterion intent | Still true? |
|---|---|
| No build step | Yes — no bundler, no transpiler, no npm install to deploy |
| No runtime dependencies | Yes — the only external request is Google Fonts |
| Deploys to static hosting unchanged | Yes — `git push`, nothing else |
| Literally one file | **No.** Four files, all plain text |

**How a non-developer changes an assumption now:** open
`data/fare-defaults.json` in GitHub's web editor, change the number, commit.
Pages redeploys. No local toolchain, no developer, and the change is visible
in the repository history as a diff — which is what "auditable" has to mean if
it is to mean anything.

**The cost, stated honestly:** two extra network requests, and a page that now
depends on a fetch succeeding. That is mitigated, not ignored — see the mirror
below.

### The mirror, and what it actually protects against

`defaults.js` holds a copy of both JSON files. If the
fetch fails, the calculator runs on the copy and says so in the colophon
rather than rendering blank or, worse, rendering wrong numbers silently.

Two copies of the same constants is exactly the arrangement that rots, so it
is under test. `test/data-drift.test.js` deep-compares them and fails with a
message naming which file to fix. **Verified:** changing `petrolPrice` in the
JSON alone takes the suite from 40 passing to 1 failing, with the message
`data/fare-defaults.json and defaults.js have drifted
apart`.

**A claim that was tested and turned out false.** The mirror was originally
justified partly as "keeps the page working when opened straight off disk."
It does not. Chromium blocks ES module imports over `file://` as a CORS
violation, so `defaults.js` never loads and the fallback never runs — the page
is inert before any fetch is attempted. The mirror's real value is narrower
and still worth having: a partial deploy, a renamed path, a 404, a dropped
connection. Local development needs `python3 -m http.server`, like any other
ES-module project.

---

## The remaining questions

**Q1 — shared CSS extraction timing.**
**Decided: tokens only, as recommended.** `shared/tokens.css` holds values and
nothing else; the moment it grows a component selector it stops being a token
file. Component CSS stays inside the calculator. With one calculator built
there is no evidence yet about which components are genuinely shared —
extracting now would be guessing at an interface. Revisit at four.

**Q3 — is `calc.js` worth extracting for testability?**
**Decided: yes.** It is the highest-value split in the build. Rules D1–D10 are
now 40 unit tests that run in under a second with no framework and no
dependencies, on the layer the handoff itself describes as *"a defect, not a
disagreement."* The self-containment lost is the same self-containment already
given up for Q2, so the marginal cost is zero.

The heuristics in 5.2 deliberately have **no** tests. You cannot unit-test a
guess; you can only label it, which the assumptions panel does instead.

**Q4 — versioning of assumptions.**
**Decided: date-based version stamped into every shared string.** Share output
ends with `estimates only, assumptions 2026.08`. A date-shaped version is
readable by the person receiving the message, which a semver would not be, and
it makes staleness self-evident: a result stamped `2026.08` read in 2027 flags
itself. The colophon also carries `last reviewed`, addressing the section 9.2
item about stale petrol prices being visible rather than silently wrong.

**Q5 — suite navigation.**
**Deferred, with a reason.** Generating an index from a manifest is the right
answer for six calculators, but this build ships one, and the other four are
not in this repository. Hardcoding links to pages that do not exist would ship
four broken links. Revisit when the suite is co-located.

**Q6 — analytics.**
**Not built, recommendation recorded.** Nothing was added, because adding a
third-party script to a page whose entire trust proposition is "we tell you
what we assumed" needs a deliberate decision rather than a default. When it is
wanted, Plausible or Umami on the free tier, and the three events named in
section 9.2 are the right three.

**Q7 (H7) — the $5 verdict threshold.**
**Left as specified, deliberately.** D9 specifies a flat $5; H7 notes the
proportional alternative `max(5, 0.15 x driveTotal)` as a fix path. Those
conflict, and D9 is the specification while H7 is a note, so the flat value
ships. It now lives in `data/fare-defaults.json` alongside a caveat recording
the alternative, so changing it is a one-line data edit rather than a
refactor. The boundary is exclusive at both edges and tested: exactly $5 apart
reads as "too close to call."

---

## Things found while building

**Three "Cheapest" badges at once.** `[hidden]` gets `display: none` from the
UA stylesheet, which any author `display` rule outranks. Every toggle in the
page sets `hidden` on something also styled `flex`, `block` or `inline-block`,
so the attribute was being silently ignored — three winner badges, and a
`$0.00` ERP row that was supposed to be suppressed. Fixed with a single
`[hidden] { display: none !important; }` and a regression check asserting
exactly one badge is visible. Worth knowing because it is invisible in code
review and only shows up on screen.

**Collapsible headers are `<button>`, not `<div role="button">`.** Section 9.2
lists `role="button"`, `tabindex` and Enter/Space handling as three separate
items of missing work. Using the real element delivers all three and cannot be
forgotten later. Keyboard toggling is verified.

**Grab journey time had no rule.** The handoff gives assumed speeds for
driving (H3) and MRT (H4) but a three-way comparison needs three times. Grab
uses the drive speed without the parking buffer, since nobody hunts for a
space in a Grab. Recorded in `data/fare-defaults.json` as `grabDerivation` so
it is an auditable assumption rather than a silent one.

**Six categories, five rates.** Section 2 specifies six destination types; H1
lists five values. Resolved as five auto-filling categories plus "Somewhere
else", which fills nothing and focuses the rate field. A test asserts exactly
one category opts out of auto-fill.

**`destType` required or not.** Section 4 marks it `REQUIRED`; the validation
rule below says it is "strongly encouraged but not blocking". The validation
rule is the more specific statement, so only `distance` and `parkHours` gate
the button. The progress strip still tracks destination type, so it reads as
incomplete without nagging.

---

---

## Revision: design port, and the original agentic decision

**The visual design is Mizuno's, ported from her artifact.** The first build
used an editorial serif treatment; it was replaced wholesale by the maximalist
neo-brutalist design — Bricolage Grotesque, coral and cobalt, hard offset
shadows, emoji-led option cards. The engineering underneath is unchanged: the
same `calc.js`, the same `data/*.json`, the same tests. That is the point of
having the split — a total visual rewrite touched no arithmetic and broke no
test.

Three things changed in the model as a result, all adopted from the artifact:

- **Destination categories.** Six categories now map H1's five rates properly:
  HDB, heartland mall, CBD/Orchard, public hospital, private hospital, and
  "Other" which auto-fills nothing. Public and private hospitals are split,
  which matters — $3.00 against $5.50 is the difference between a $9 and a
  $16.50 visit, and the product exists to surface exactly that.
- **Journey times are return figures.** Every cost in the calculator is a
  return figure, so a one-way time printed beside a return cost invited the
  wrong comparison. There is now a test asserting the doubling holds.
- **A "if you price the walk" line.** Shown as a soft secondary row. H8 still
  holds: the MRT headline is fare-only, and a test asserts it.

**Superseded product decision.** The earlier build concluded that no agent was
warranted because the calculations themselves are deterministic. The product
direction has since been clarified: this is a bounded personal utility agent
whose value is decision compression—interpreting a trip, asking one useful
question and explaining the deterministic result—not replacing arithmetic
with inference.

The original technical insight still holds. `parkRate × parkHours` remains in
`calc.js`; the agent cannot invent or modify fares, durations or rankings. The
agent has no booking/purchasing tools, external communications, durable memory,
hidden reward function or opaque reinforcement learning. Better data remains
the primary accuracy upgrade.

This superseding decision is implemented in `agent.js` and locked by
`test/agent.test.js`.

## Things kept from the original build

Two additions to the artifact, both small, both removable if unwanted:

- **An "estimates only" disclaimer** in the colophon. The artifact did not
  carry one. The tool prices hospital trips, and section 9.2 lists it as a
  production requirement, so it ships.
- **An assumptions disclosure** in the results, collapsed by default, listing
  every heuristic and its logic ID. This is the mechanism that makes
  "assumptions in the open" true rather than merely claimed.

Two corrections to the artifact's own code, both a11y:

- Card headers were `<div>` with a click handler — not reachable by keyboard.
  They are `<button>` now.
- Collapsed cards used `max-height: 0` alone, which hides content visually but
  leaves every field inside it in the tab order, so keyboard focus vanished
  into a closed panel. Adding `visibility: hidden` fixes it.

The footer's prev/next links pointed at `#`. They are now marked "soon"
rather than rendering as working links to calculators that do not exist.

## Revision: detect the phone's location (H9)

**The problem it solves.** The one figure a user must supply is the one-way
distance, and it is the one figure they are least likely to know standing at
the door. On a phone, the device already knows where it is, so a **Use my
location** button reads the GPS position and fills the distance in.

**How, without breaking the "no external service" line.** Reading position is
the Web Geolocation API — a browser capability, not a third-party request, so
the trust proposition ("we tell you what we assumed, and call nothing home")
holds. Turning two coordinates into a distance is arithmetic: the haversine
great-circle distance times a flat winding factor, both in `geo.js`. That put
the new maths on the *deterministic* side of the split, so it is unit-tested
like D1-D10 rather than only labelled — `test/geo.test.js`.

**What stays a heuristic, and is treated as one.** Two things are guesses: the
landmark coordinates and the 1.35 winding factor that stands in for real roads.
They live in `data/landmarks.json` with a caveat and an upgrade path, mirrored
in `defaults.js` and guarded by the same drift test as the other data files.
The estimate is labelled at every surface — the field helper, and an H9 row in
the assumptions panel — and the field stays editable, so the guess never
hardens into a claimed fact. The upgrade path is a routing service or an on-map
pin; it changes only where the two coordinates come from, not the arithmetic.

**Scope held deliberately.** Locating yourself feeds the distance, and the Grab
fare is already derived from distance (H2), so the taxi estimate updates for
free. The MRT/bus fare is *not* estimated from distance and was not made to be:
it stays a figure the user enters from the transit app, and its helper note now
says so. No reverse geocoding, no address search, no map tiles — each would be
the external dependency this build exists without.

**Progressive enhancement, verified.** With no permission, a blocked prompt, a
timeout or an unsupported device, the button reports the reason and the field
is still typeable — the calculator is exactly what it was before. Geolocation
needs a secure context, which the live HTTPS site and `localhost` both are.

## Verification

- `node --test` — 60 unit tests, all passing.
- 15 browser assertions for "use my location" driven through Chromium at 390px
  with a mocked GPS fix: the picker reveals only after a location is obtained,
  the distance auto-fills a plausible km, a nearer landmark yields a shorter
  distance than a far one, the Grab card reads "Estimated", the assumptions
  panel carries the H9 provenance, a manual edit clears the stale geo note, and
  a denied permission shows a legible fallback with the field still usable. No
  app-resource load failures or uncaught page errors (Google Fonts is blocked
  by this sandbox and filtered by request URL, as below).
- 48 browser assertions against the acceptance criteria in section 7, driven
  through Chromium at 360px. All pass. Google Fonts is blocked by this build
  sandbox and is filtered by request URL rather than by console text, so a
  genuine failed request would still fail the run.
- Fallback path exercised by removing `data/` and reloading: identical totals,
  and the colophon reports it is running on built-in assumptions.

Not verified, and needing a real device: clipboard write on iOS Safari. The
handler has an explicit failure branch with a `prompt()` escape hatch, but a
headless browser is not evidence that it behaves on the platform where it is
most likely to fail. The same caveat applies to the real geolocation prompt on
iOS and Android — the GPS fix above is mocked, which exercises the wiring and
the maths but not the platform permission UI or fix accuracy.


---

## Revision: live data via one key-holding proxy (2026-10-19)

**Decided by owner: yes, one tiny proxy.** "Live" (train/bus disruptions, traffic) needs LTA DataMall, which requires an `AccountKey`. A key shipped in app code is public, so a minimal free-tier proxy holds the key and passes data through.

Bounds: no accounts, no storage of user trips or location, no tracking. The app must still work with the proxy down, falling back to today's labelled estimates. This narrows the plan's Decision 9 ("strictly zero-dependency") to "one optional dependency with a fallback".

## Revision: feasibility-first arrive-by rule (2026-10-19)

**Decided by owner: train if on time.** For an arrive-by trip, if the MRT arrives with the buffer intact, recommend it and give a leave-by time. Drive or Grab only when the train would be late, choosing the cheaper of the on-time options. If nothing is on time, recommend the shortest journey, leaving now, flagged `none_on_time`.

This replaces the earlier `recommendForSchedule` rule (latest departure wins), which recommended driving even with two hours of slack. Probe, 8.9 km trip, now 12:00, arrive by 14:00: old rule → drive; new rule → MRT, leave by 13:18.

Found while testing: a blank arrival time was parsed as 1 Jan 1970 (`new Date(null)`), making every mode look late. Fixed in `asDate`.

Still open: leave-now / depart-at keeps the "MRT if within 15 min of the fastest" rule. Escalation reasons (rain, luggage, kids) are not wired yet. Neither the rule nor a timing input is in the UI yet.

## Revision: credible journey times (brainstorm 2026-10-20)

Owner: SMRT times are predictable; drive times are good; Grab varies with the wait. So the risk to leave-by times is our MRT model (road distance ÷ 25 km/h), not the trains.

**Built:**
- **Your own train time.** `scheduleDurations(input, speeds, { mrtMinutes })` uses a family-typed door-to-door MRT time when given, otherwise the estimate. It returns `sources.mrt` (`yours` / `estimate`) so the UI can label which one is used.
- **Grab wait as a range.** New assumption `grabWaitWorstMin: 15` beside the typical `grabBufferMin: 6`. Arrive-by plans use the worst wait. A Grab that makes it only on a typical day is listed in `gambles`. If nothing is safe but a lucky Grab, the reason is `grab_gamble` and the advice is to leave now. An on-time train still wins outright. `grabBufferMin` keeps its name to avoid churning the UI and tests.

**Station time table — not built.** No official station-to-station dataset was found on data.gov.sg. OneMap (Singapore Land Authority) offers free public-transport routing behind a token; it is a candidate source via the approved proxy. Owner decision pending.

## Revision: OneMap train times and the location promise (2026-10-20)

**Owner decisions:**
- One-off trips get a real public-transport time from **OneMap** (Singapore Land Authority) through the small server.
- Location is handled "like Google Maps or Grab". The old promise "location never leaves the device" becomes: **sent to OneMap only to plan the train route, never stored.** The page says so next to "Use my current location", and only when the server is switched on (`PROXY_URL` in `transit.js`). With it off, location still stays on the phone.

**Precedence:** the family's own train time, then OneMap, then the 25 km/h estimate. The MRT card says which: "OneMap time" or "Time estimated".

**Host: Vercel now, portable later.** The server is one web-standard handler (`proxy/handler.js`) with thin Vercel adapters (`proxy/api/`).
- Vercel Hobby fits the family test and the widget. The owner already has an account, and the connector lets Claude deploy and read logs.
- It blocks push alerts ("NEL down, drive today"), which need checks every few minutes; Hobby cron runs once a day.
- A secondary source says Hobby is non-commercial only.
- Moving to Cloudflare Workers (cron every minute, free) means adding one file: `export default { fetch: (req, env) => handle(req, env) }`.

**Not verified yet:** OneMap and LTA response shapes, the `arriveBy` parameter, the token lifetime, rate limits and terms of use. All come from secondary sources, and the test fixtures say so. Replace them with real recorded responses once the owner's credentials exist.

**Known gap:** when a OneMap time is used, the MRT "walk" cost line still uses the 10-minute walk assumption, not OneMap's walking minutes.

## Revision: value of time is contextual — learn from her choices, show-only (2026-10-20)

**Correction from the owner.** Value of time should matter to the decision. In the code until now it did not: the verdict was cash only (`selectWinner`), and the hourly rate only priced the walk on a soft line (H8). The owner's example shows why one $/hr figure is wrong. Mornings: she drives or takes a Grab even when the MRT is cheaper, because inertia is high. Work → dinner or home: she overrides toward the MRT, because the ride is decompression time. So value of time is learned per situation, from what she actually does.

**Decided:**
- **One tap after the verdict:** "Which did you take? MRT / Drive / Grab". Stored on the phone only (`tripLog.js`). Records are rebuilt from a whitelist, so they never contain coordinates. Capped at 500.
- **Situation** = time-of-day band + trip direction (from saved Home / Work) + weekday/weekend + trip-purpose chip (`habits.js`, Singapore time). Bands and thresholds are labelled assumptions in `data/fare-defaults.json` → `habits`.
- **Pattern** = at least 3 of the last 5 trips in the same situation went the same way. If the exact situation has too few trips, it backs off to a broader one; if it has enough trips but they're mixed, there's no pattern.
- **Show-only.** The pattern line appears under the verdict, labelled "Your pattern", only when it differs from the verdict. **The verdict itself does not change.** Letting patterns change the verdict is a later in-app experiment: per-trip random assignment recorded in `variant`, compared within the same person (N-of-1), because a family is too small for an A/B test between people.
- **Memory starts now.** This reverses plan Decision 3 ("no memory until validated"), deliberately, on the owner's word. It stays on the phone and is always visible.

**Tension, kept visible:** the owner wants value of time to change the verdict, and also chose show-only for now. Both hold: show now, test changing the verdict later.

**Also fixed:** "Parking at a this destination" wording; saved Home / Work can be picked as destinations (parking rate is asked, never guessed).

## Revision: type any place; clearer location help; your car set once (2026-10-20)

Owner, after trying it on an iPhone:
- **Location "blocked".** This isn't caused by the owner's network settings. A web page can't borrow Google Maps' or Apple Maps' location; it gets the phone's own GPS only if the browser is allowed to ask. The blocked message now gives the iPhone fix (Settings → Privacy & Security → Location Services → Safari Websites → While Using the App; open in Safari, not inside another app). There's also a new fallback: **type where you're starting.**
- **Destinations are typed, not picked.** Saved Home/Work and the built-in landmarks match instantly on the phone (each typed word must start a word). OneMap place search, through `/api/search` on our server (no login needed, per secondary sources), adds anything else. Offline or server down: on-phone matches only. Searched hospitals get hospital parking (private for known private hospitals); everything else asks for the rate instead of guessing.
- **Your car, set once.** Petrol price and km/L are remembered on the phone after the first edit. ERP is not remembered: it depends on route and time.
- **Server switched on.** `PROXY_URL = https://driveormrt.vercel.app`. Search works now. `/api/route` answers "not configured" until the OneMap login is in Vercel, and the app falls back silently. The privacy line now says what is sent and when.

Not verified: real OneMap search responses (this sandbox can't reach onemap.gov.sg), and a real iPhone.

## Revision: learn why she chooses, step 1 — punctuality (2026-10-20)

Owner's challenge: decisions aren't purely about cost, and Calendar travel alerts don't make anyone punctual. So we measure outcomes, not compliance.
- **Arrive-by on screen.** With a time set, the headline uses the feasibility-first rule: "Take the MRT · leave by 13:34". The cost cards stay below. A time that has passed is said so, never read as tomorrow.
- **"I'm leaving now"** records when she actually left, against the suggested leave-by.
- **Personal slip:** the median minutes late over the last trips in the same situation (at least 3; capped 0–30). It's added to the 10-minute buffer and said in plain words. Leaving early adds nothing.
- **Next-open card** about her last chosen trip: "Arrived early / on time / late" (only if it had an arrive-by time) and "Same choice again?". Asked once, skippable, older trips never chased.
- Trip records are now v2: one record per trip, filled in over time (`upsert`), whitelisted, no coordinates. v1 records still read.
- Next: step 2 (reasons + value-of-time insights), step 3 (car ownership, Cash ↔ All-in).

## Revision: learn why she chooses, step 2 — reasons and value of time (2026-10-20)

- **Why, only on overrides.** After an "I took" tap that goes against the verdict, optional chips: Comfort · Faster · Carrying things · Weather · Tired · Habit. Changing her tap back to the verdict clears them.
- **What her time seems worth** (`valueOfTimeBounds`). Counted, not inferred. Each choice is compared with each alternative she was shown:
  - paid more to arrive sooner → a lower bound
  - took cheaper but slower → an upper bound
  - paid more *and* was slower → "not about money or minutes"
  - cheaper and faster → says nothing
  Costs are return totals and minutes one way, so minutes are doubled. Needs 3 informative trips in a situation (same back-off). Crossing bounds are reported as "isn't about money or minutes here".
- **"What your trips say" panel**, show-only: value of time per situation, top reasons, usual slip, arrive-by on-time rate, "would choose differently". When train times are estimates it adds a caveat that the $/hr figures are rough.

## Revision: learn why she chooses, step 3 — your car's true cost (2026-10-20)

- **One-time setup** under "Your car": price paid including COE, years kept (10), value at the end, insurance, road tax, servicing and tyres, season parking, and km a year. The price must be hers. Other blanks are prefilled from `fare-defaults.json` → `car` (H10): labelled, dated and sourced, with the COE hint from LTA's January 2026 results. The car block lives in the existing assumptions file, not a new one: it's already loaded, mirrored and drift-tested.
- **Two lenses, switchable** (owner choice), remembered per phone:
  - **This trip (cash):** petrol, parking, ERP and wear (servicing and tyres per km). Wear does grow with each trip.
  - **All-in:** adds a per-km share of fixed costs, (depreciation + insurance + road tax + season parking) × 12 ÷ km a year. Labelled: "includes costs you pay whether or not you drive today".
  The lens flows through `computeAll` (`driveExtra`), so the winner, verdict and share text stay consistent. Trips are always **logged at cash cost**, whatever the lens.
- **"Your car this year"**: fixed costs since 1 January (Singapore time) plus the logged drive trips, per trip, against what the same trips would have cost by MRT or Grab.
- **Moved "Your car" out of "Enter distance manually"**, where location users would never have found it.

## QA and remediation (2026-10-20)

Full report: `docs/QA_REPORT.md`. Seven defects were confirmed and fixed, each with a regression test that failed first. The reported "$5 instead of $7" was a stale result, not arithmetic. Decisions taken along the way:
- **Results update live.** Any edit while a result is showing recalculates it. If the edit leaves something missing or invalid, the result is marked out of date instead.
- **Inputs are refused, not coerced.** `FIELD_RULES` in `calc.js` sets plausible ranges; the page shows what to fix. `toNumber` stays as an internal safety net.
- **A typed distance can finish without a destination.** The parking type and rate are then asked for, never assumed to be $0.
- **The "Why this call" wording moved to `verdict.js`** (pure, tested). It follows the actual cheapest mode and the actual largest driving cost.
- **Browser tests live in `e2e/`, not `test/`.** Node's test runner picks up everything under `test/`, and the fast `unit` check shouldn't need a browser.

## Guardrails: untested code can't go live (2026-10-21)

Why: PR #4 merged and deployed before the QA fixes were on it, so the live site carried seven known defects. Nothing was checking: the only workflow ran *after* a merge, targeted GitHub Pages (never enabled) and failed every time, and Vercel deploys `main` regardless.
- **Every PR runs `unit` and `browser`** (`.github/workflows/ci.yml`). Playwright is pinned to 1.56.1, the version the suite was verified on, and installed with `--no-save`, so there's still no lockfile. BLOCKED cases don't fail the run.
- **`main` requires both checks** through a GitHub ruleset with an empty bypass list, so it also binds merges Claude makes on the owner's behalf. Vercel needs no change: it only deploys what reaches `main`.
- **Claude Code hooks** (`.claude/settings.json`): a `git push` runs `node --test` first and is blocked if it fails. The browser suite stays in CI because it takes about a minute.
- **The GitHub Pages workflow was removed.**
- Not added: multi-agent review or AI evals. The engine is deterministic rules, and ordinary tests cover it.

## Revision: meet people where they decide, Phase A (2026-10-21)

Why: the owner won't open a calculator website unless it's fun. She decides how to travel at three moments: when scheduling the activity (days ahead), hours before, and at the door. The calendar is present at all three. The objective is adoption.
- **The calendar is the touchpoint, through files and links, not permissions.** An `.ics` travel block (Apple, Outlook, most Android calendars) and a Google Calendar template link (Android, where `.ics` often won't open). Both are built on the phone. No calendar reading, which would need Google OAuth and app review for public use. No push server: the event's alarm at the leave-by time is the reminder.
- **The block is marked busy** (`TRANSP:OPAQUE`) so the travel time can't be double-booked.
- **"Arrive by" takes a day.** Blank means today, as before. A past day or time is said so, never moved forward.
- **A trip's situation is when it happens.** With an arrive-by time, the context (band, weekday or weekend) comes from that time, not the moment of planning.
- **The "how did it go" card waits for the trip.** `pendingOutcome` measures age from the arrive-by time when there is one. A trip planned for later no longer hides one that already happened.
- **"I'm leaving now" is hidden when the leave-by time is more than 2 hours away.** A tap days early would have skewed the learned slip.
- **The share link carries only a place name**, never home or coordinates; saved places are left out. Incoming `?to=` is plain text, stripped of `<>` and control characters, capped at 80 characters, and removed from the address bar after use.
- **Offline is network first.** The online app is always the latest deploy; the cache is only a fallback. `/api/*` and other sites are never cached.
- **The weekly review reminder** (`weeklyReviewIcs`, tested) gets its button in Phase B, with the `#review` page it opens. A reminder that opens nothing useful would teach people to ignore it.
- Not done: reading the calendar, push notifications, accounts.

## Revision: one trip, one result (2026-12-24)

A determinism audit (2026-11-12) found that the cost maths was fixed but results around it depended on timing or unwritten rules. Owner decisions, each with a regression test that failed first:
- **D8: a planned trip uses the train time for the planned moment.** The route request now carries the arrive-by time, and changing that time asks again. Before, a Saturday trip planned late on a Wednesday used Wednesday's late-night trains. Checked on the live site (2026-12-24): OneMap accepts the planned time and returned a different route for it. Whether it treats the time as arrive-by or depart-at is not confirmed.
- **D9: the leave-by time appears once.** The plan waits for the train time, 4 seconds at most, and says so. The calendar and "I took" buttons are hidden meanwhile. Before, the time could change after it had been saved to a calendar.
- **D10: a quote is not a trip.** Same split ride-hailing apps use. Comparing gives a quote, which is not remembered. Tapping "I took" or "I'm leaving now" makes it a trip, with the prices shown at that moment. A different destination, distance or arrive-by time starts a new one; another tap on the same trip corrects it. Before, the second trip in a sitting overwrote the first.
- **D11: money is judged as shown, in whole cents.** Equal prices on screen are a tie (MRT, then Drive, then Grab), and a gap shown as $5.00 is always a close call.
- **A blocked P0 means not done.** The browser suite prints it on its last line. The run itself stays green, because a sandbox can't fix a missing iPhone.
- **Written down, unchanged:** when parking equals petrol, parking is named first; when driving wins, petrol is.
- **The push hook** now recognises a push with options or extra spaces. It is still only a convenience; the gate is a ruleset on `main`, which does not exist yet.
- **D12: place search sends the OneMap login.** Found on the live site, not by the audit: OneMap answers 401 without one, so only the built-in landmarks could be found. The tests had passed on an assumption that search needs no login.
- **Known, not fixed:** LTA refuses our key (401) for train alerts. The app doesn't use alerts yet.
