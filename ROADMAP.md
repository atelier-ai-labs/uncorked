# Uncorked roadmap 🍷

**Last reviewed:** 2026-11-30. This file follows the Atelier AI Labs roadmap standard (v1.0).

## Vision

Uncorked is a wine journal on my phone. I photograph a label, the app works out the wine and fills in the
details, and I add my own rating and notes. Corky, the built-in sommelier, knows what's in my cellar. It started
because I kept forgetting which bottles I liked, and most wine apps want you to join a social network before
you can write anything down.

Where it's heading: a shared experience with friends (the "Tasting Circle") while personal cellars stay private
by default, a Corky that can take actions for me, and a real Android app. How it's built is in
[README.md](README.md).

## Current state

- Personal project, not in the app stores, installed as a standalone Android app on a Pixel.
- Working today: label scanning with Gemini (with a shared catalog so a bottle is only analyzed once), review
  before saving, the cellar with search and stats, and Corky chat with cellar tools.
- In Cellar / Tasted / Wishlist tabs, the one-tap Uncork tasting sheet and flavor tag chips shipped on
  2026-11-19 (c996d06).
- Security: row-level security on every table, private photos behind expiring links, catalog writes only
  through a confirmed database function, and per-person AI rate limits enforced in the database.
- Standalone Android preview `.apk` (EAS build) and `expo-updates` over-the-air updates on the `preview`
  channel shipped and verified on Pixel on 2026-11-26.
- The Golden U-Chalice app icon, splash screen and in-app brand mark shipped on 2026-11-28 (#18).
- Next major objective: not decided yet. Nothing below is approved work until it's marked `planned`.

## Roadmap

Items marked `planned` are approved work, `done` items have shipped, and `blocked` items wait on what their
**Depends on** names. Anything not ready for approval lives in Future ideas below.

### Social & friends ("Tasting Circle")

#### UNC-005 — Corky multi-palate pairing

- **Status:** blocked
- **Priority:** P3
- **Goal:** Ask Corky "Jake and Sarah are coming over for pasta night—which bottle on my rack matches
  everyone's palate?" and get an answer from your bottles on hand and your friends' ratings.

**Requirements:**
- A `get_friends_palates` tool that cross-references `bottles_on_hand > 0` with friends' rating profiles.

**Done when:**
- Asking Corky for a bottle for named friends answers from bottles on hand that suit everyone's ratings.
- If a friend has no ratings yet, Corky says so instead of guessing.
- typecheck passes.

**Depends on:** profiles and friendships (parked in Future ideas)

#### UNC-001 — Profiles and friendships

- **Status:** deferred
- **Priority:** P3
- **Goal:** People can have a profile and add friends, while personal cellars stay private by default.

**Requirements:**
- public.profiles (id, username, display_name, avatar_url, favorite_styles).
- public.friendships (requester_id, addressee_id, status: 'pending' | 'accepted').

#### UNC-002 — Tasting feed

- **Status:** deferred
- **Priority:** P3
- **Goal:** A chronological feed of the bottles your friends have uncorked, with their 0.0–5.0 ratings and
  tasting notes.

**Depends on:** UNC-001

#### UNC-003 — "Drank together" tagging

- **Status:** deferred
- **Priority:** P3
- **Goal:** Tag friends when logging a bottle, and prompt them to add their own rating and notes to the same
  wine so scores can be compared side by side.

**Requirements:**
- shared_with uuid[] or a public.shared_tastings table.
- Tagged friends rate the exact same wine_id.

**Depends on:** UNC-001

#### UNC-004 — Send bottle recommendations

- **Status:** deferred
- **Priority:** P3
- **Goal:** One-tap "Recommend to a Friend" on any bottle sends the wine and a personal note to the friend's
  "Recommended by Friends / Wishlist" tab.

**Depends on:** UNC-001

### Corky actions and effortless bottle tracking

#### UNC-006 — Conversational bottle uncorking

- **Status:** done
- **Priority:** P3
- **Goal:** Tell Corky "Just finished that 2024 Saracosa, smooth with cherry notes, 4.4" (or send a photo of
  the empty bottle), and confirm a card that logs it.

**Requirements:**
- Corky finds the bottle with `search_user_cellar`.
- An in-chat confirmation card (`Confirm & Save` / `Cancel`) runs `public.uncork_bottle` atomically.
- The same confirmation cards for wishlist additions and quick stock changes.

**Done when:**
- Telling Corky about a finished bottle (or sending a photo of it) shows a confirmation card for the right
  cellar bottle.
- Confirm & Save logs the tasting and lowers bottles on hand by one; Cancel changes nothing.
- typecheck passes.

**Out of scope:** Corky changing anything without a confirmation tap.

#### UNC-007 — Morning-after check-in

- **Status:** canceled
- **Priority:** P3
- **Goal:** When Corky recommends a cellar bottle for dinner, it asks next session whether you opened it, with
  one-tap answers (🍾 Yep, score it! / Still on the rack).

**Done when:**
- After Corky recommends a cellar bottle, the next session asks whether it was opened.
- 'Yep, score it!' opens the tasting sheet; 'Still on the rack' changes nothing.
- typecheck passes.

#### UNC-008 — Clickable bottle cards in chat

- **Status:** done
- **Priority:** P3
- **Goal:** Corky's replies show interactive cellar bottle cards that open `WineDetailModal`.

**Done when:**
- Corky's replies mention a cellar bottle showing a tappable card (modal).
- All tests pass.

**References:** #6 (built by Verre's coding agent, work order #1, 2026-11-22)

### Wishlist and wine shop mode

#### UNC-009 — Wishlist / "Want to try" status

- **Status:** done
- **Priority:** P2
- **Goal:** Snap a bottle at a shop or restaurant without logging a tasting yet.

**Done when:**
- Bottles have a `cellar` / `tasted` / `wishlist` status, with In Cellar / Tasted / Wishlist tabs, a one-tap
  Uncork tasting sheet and flavor tag chips.

**References:** c996d06 (2026-11-19), `supabase/migrations/20261120002857_add_cellar_status_and_flavor_tags.sql`

#### UNC-010 — Restaurant wine menu scanner

- **Status:** done
- **Priority:** P3
- **Goal:** Photograph a restaurant wine list, and Corky highlights the top 3 best-value matches for your taste
  and meal.

**Requirements:**
- Reads every bottle and price on the menu and compares them with your palate profile.

**Done when:**
- A photo of a wine list returns up to 3 picks, each with its name, price and why it fits my palate and meal.
- A blurry or unreadable photo gets a clear 'couldn't read it' message.
- typecheck passes.

### Cellar analytics and drinking-window alerts

#### UNC-011 — Peak drinking window tracker

- **Status:** done
- **Priority:** P3
- **Goal:** Highlight cellar bottles (`bottles_on_hand > 0`) entering their `drinking_window`, separately from
  bottles meant for long aging.

**Done when:**
- The cellar shows which bottles on hand are in, or entering, their drinking window.
- Bottles meant for long aging are listed separately.
- typecheck passes.

#### UNC-012 — Palate dashboard

- **Status:** done
- **Priority:** P3
- **Goal:** A visual breakdown of your most-logged regions, a varietal radar chart, and best value-for-money
  bottles (`rating` vs. `price_paid`).

**Done when:**
- A palate screen shows my top regions, a varietal radar chart and my best value-for-money bottles.
- With only a few logged bottles it shows a friendly empty state, not an error.
- typecheck passes.

### Native release and polish

#### UNC-013 — Standalone Android `.apk`

- **Status:** done
- **Priority:** P3
- **Goal:** Install Uncorked on the Pixel as a standalone app instead of through Expo Go.

**Requirements:**
- Built with `eas build -p android --profile preview` (configured in `eas.json`).

**Done when:**
- `eas build -p android --profile preview` produces an installable .apk.
- It installs and signs in on the Pixel without Expo Go.

**References:** EAS build `8c47facf-9b71-4467-8086-41f4a9091d6d` (2026-11-26)

#### UNC-014 — Over-the-air updates

- **Status:** done
- **Priority:** P4
- **Goal:** JavaScript and UI updates reach the installed app without a rebuild.

**Requirements:**
- `expo-updates`.

**Depends on:** UNC-013

**Done when:**
- A JavaScript-only change, published as an update, reaches the installed app on its next launch without a rebuild.

**References:** EAS update group `6c4a1995-27ad-467e-a059-a3bcae0cb781` (2026-11-26)

#### UNC-017 — Password confirmation and show/hide toggle

- **Status:** done
- **Goal:** Add a confirmation field and show/hide toggle to the password input.

**Done when:**
- A 'confirm password' field appears under the password input on sign-up.
- The fields must match before submitting.
- A button or icon toggles password visibility while typing.

#### UNC-015 — Hardware-backed token storage

- **Status:** deferred
- **Priority:** P4
- **Goal:** Store the sign-in token with hardware encryption on the device.

**Requirements:**
- Optional move from AsyncStorage to expo-secure-store.

#### UNC-016 — Wishlist for bottles I want to try

- **Status:** canceled
- **Priority:** P2
- **Goal:** A wishlist for bottles I want to try

**Done when:**
- I can add a bottle to it and see the list

#### UNC-018 — Fix email sign-in link

- **Status:** planned
- **Goal:** Fix the email login link so confirmation opens the Uncorked app with the redirect configured.

**Done when:**
- Tapping the confirmation email opens the Uncorked app instead of a blank 127.0.0.1 page
- Includes uncorked:// scheme in app.json and emailRedirectTo in the signUp call

## Future ideas

- **Profiles and friendships:** People can have a profile and add friends, while personal cellars stay private by default.
- **Tasting feed:** A chronological feed of the bottles your friends have uncorked, with their 0.0–5.0 ratings and tasting notes.
- **"Drank together" tagging:** Tag friends when logging a bottle, and prompt them to add their own rating and notes to the same wine so scores can be compared side by side.
- **Send bottle recommendations:** One-tap "Recommend to a Friend" on any bottle sends the wine and a personal note to the friend's "Recommended by Friends / Wishlist" tab.
- **Hardware-backed token storage:** Store the sign-in token with hardware encryption on the device.
