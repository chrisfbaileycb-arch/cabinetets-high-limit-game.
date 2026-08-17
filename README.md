# Cabinet — High Limit Game

A free-to-play slot cabinet prototype: 5×3 reels, 20 paylines, four-tier linked
jackpots, Hold & Win with locking respins, free spins, a buy-feature rail, and a
piggy vault. Built to test **how the game feels and how its economy behaves**
before any of it is wired to a real backend or a real payment processor.

Open `index.html` in a browser. No build step, no dependencies, no network calls.

> **Credits have no cash value.** Nothing here pays out money, nothing can be
> withdrawn, and every purchase is simulated — no payment is taken and no
> payment SDK is wired up.

## Layout

| Path | What it is |
|---|---|
| `index.html` | The built game — self-contained, ~82KB. This is the one to host or paste into a sandbox. |
| `src/cabinet.html` | **The source of truth.** Readable and heavily commented; every design decision is explained where it lives. |
| `src/triplay-spin-lab.html` | A separate timing prototype for a slot + Lotería + bocce hybrid. |
| `tests/` | Four headless Chromium suites, 94 checks. |
| `tools/` | `build.mjs` (wrap + minify) and `minify.mjs`. |

`src/cabinet.html` is a fragment on purpose — no `<html>`/`<head>`/`<body>` — so
it can be embedded. `tools/build.mjs` supplies the document shell, so the shell
exists in exactly one place.

```bash
npm install          # esbuild + playwright
npm run build        # src/cabinet.html -> index.html
```

## Running the suites

They drive a real browser against a served copy, so serve the repo root first:

```bash
npm run serve        # http://127.0.0.1:4500
npm run test:smoke   # 16 checks — render, bet controls, a full round, persistence
npm run test:econ    # 39 checks — store tiers, perks, VIP, rescue, wheel, reload
npm run test:ads     # 27 checks — entry gate, rewarded video, rotation, skip lock
npm run test:feel    # 12 checks — presets, knobs, measured timing spread
```

The suites use whichever Chromium `npm install` pulled down. If you are on a
machine that keeps its browser somewhere else — a container with a pre-baked
Chromium, a CI image — point them at it instead:

```bash
CHROMIUM_PATH=/path/to/chrome npm run test:smoke
```

A build that fails any of them should not ship. Several of these exist because
something was genuinely broken and only measurement caught it — see below.

## How it is put together

**The spin is decided before anything moves.** `resolveSpin()` computes the whole
round up front and returns the payload shape a real server would. Swap it for
`POST /api/game/spin` and the presentation layer does not change. Nothing about
the animation influences the outcome, which is the property a real cabinet needs.

**The reels run on an explicit state machine.** A transition table, and a
`dispatch()` that refuses illegal events and logs the refusal rather than
silently applying it. The suites assert that no refusal ever fires.

**Every credit enters through one funnel.** `events.emit('CREDITS_PURCHASED',
{ amount })` for anything that lands in the balance, and
`events.emit('PURCHASE_COMPLETE', { tier })` for anything paid. A native wrapper
swaps Play Billing or RevenueCat in at those two emit sites; nothing downstream
changes, and there is exactly one place to audit when the numbers look wrong.

**Audio is synthesised**, so no assets ship. `SFX_FILES` maps each cue to the
file it stands in for, so a sound designer can replace them one at a time. Voice
callouts use the browser's speech synthesis as a stand-in for recorded VO.

**Dev tooling is gated.** The feel bench (live pacing sliders, three presets, and
a ruler drawing the measured beats of the last spin) and the state readout are
hidden from players. Reveal with `?dev=1`, or press and hold the machine name for
1.5 seconds — a gesture that works on a phone and that no player finds by
accident.

`?tier=free` / `?tier=vip` skips the entry gate for testing.

## Access and economy

An entry gate picks the tier before the reels boot: **Play Free** starts the FREE
tier with 10,000 credits and is ad-supported; **Ad-Free VIP ($2.99)** starts with
15,000 and never shows an ad again.

Free routes sit *above* the paid ones in the store, deliberately — a daily
allotment, a rewarded video, and a daily wheel — because a player who never
spends should see a way forward first. Below them: Starter Hook ($0.99, one time
only), Stack Pack ($4.99), High Roller VIP ($19.99), and Crack the Vault ($2.99)
when the vault is full.

Two constraints on the monetisation surface, recorded because they are easy to
lose in a later refactor:

- **A paid button never wears the colour of a game action.** Purchases use the
  store's red; SPIN and COLLECT stay green. Dressing a purchase as gameplay is
  the specific pattern that gets social-casino apps flagged in review.
- **The ad close button is locked for 5 seconds and an early click does nothing**
  — but the countdown is visible throughout, and the reward is stated *before*
  it is earned rather than after.

The near-miss rescue offer ($0.99 / 500 credits) appears only on a dry-out that
costs real momentum: two scatters on screen, a half-full cash meter, or
mid-feature. Never on an ordinary empty balance.

## Numbers that are still placeholders

These were set to be *playable*, not to hit a target RTP. They need a real Monte
Carlo before they mean anything.

| Constant | Note |
|---|---|
| `HOLD_HIT_RATE` | 0.04 — grid fills ~0.04% of features. At 0.11 it was **7.2%**, and a full grid takes the Grand, which made the buy-feature wildly +EV. |
| Strip weights | Free spins ~0.6% of spins, Hold & Win ~0.2%. At the original weights free spins fired every 30 spins. |
| `VAULT.rate` / `capacity` | 10% of every bet banked, 750-credit capacity. Decides how often the $2.99 crack is offered. |
| `WHEEL_PRIZES` / `WHEEL_WEIGHTS` | 100–2,500 credits, weighted low. Untuned. |
| `AD_REWARD` | 500 credits per completed view. Untuned against real eCPM. |

## The ad rotator

`AD_ROTATOR` takes arbitrary MP4/WebM sources, titles and CTA links, so the
inventory can be first-party rather than an ad network.

The `sources` arrays ship **empty on purpose**. Under a strict CSP — published
artifacts, sandboxed frames — remote media is blocked, so each slot falls back to
a rendered card that keeps the same clock, countdown and CTA. That keeps the
mechanic testable everywhere. A native wrapper with real URLs plays the video
instead; nothing else changes.

## Where this is going

The next real step is moving `resolveSpin()` server-side, at which point the
balance stops living in `localStorage`, receipts get verified against Play
Billing, and the placeholder numbers above get replaced by simulated ones. Until
then this is a feel-and-economy prototype, and the suites are what keep it honest.
