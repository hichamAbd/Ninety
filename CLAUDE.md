# Ninety: notes for future sessions

## What it is

A home-screen web app for the owner's iPhone: a guide to a good night's sleep. It works out tonight's bedtime backwards from his wake-up time, in whole sleep cycles, and the steps before it (last coffee, last big meal, lights and screens down). Main action: open it and see tonight's bedtime on the ring.

Live at https://hichamabd.github.io/Ninety/ (single branch `gh-pages`; pushing to it publishes). Listed on his Shelf (repo `hichamAbd/Shelf`).

The owner is not a developer and works from an iPhone with no Mac. Write to him in short, plain messages, and give a link for every fact about what a phone or GitHub allows.

## Decisions from the interview (2026-12-11, do not ask again)

- **Name** Ninety (for the 90-minute cycle). **Language** English (en-GB spelling). 24-hour times.
- **Look "Night chart"**: navy sleep-lab chart in dark mode (`#0e1a2c`, ice-blue accent `#7fd6e8`), "chart paper" in light mode (`#eef2f6`, deep teal `#0b7a90`); follows the phone's setting, no switch. One typeface: Fira Sans 300/400/500 (bundled, Latin subset, woff, OFL in `fonts/`), tabular figures. Icon: a ring split in five arcs with a centre dot (`icons/icon.svg`).
- **Pages (v4, v7)**: a tab bar at the bottom with four pages: **Tonight** (the home below), **Naps**, **Today** and **Nights** (v7). Opens on Tonight (on Nights when coming back from the shortcut). Tabs don't touch history; sheets do.
- **Tonight, top to bottom** (owner approved this order):
  1. **Top choice (v2)**: "Wake up at" / "Go to bed at" and a big time (drawn in Fira Sans, 24-hour; the native time input sits invisibly on top so a tap opens the phone's picker). Opens on "Wake up at" with the usual wake-up (weekday or weekend). "Go to bed at" starts from now rounded up to 5 min in the evening/night (from 3 h before the usual bedtime), else the usual bedtime. A picked time is **for tonight only** (`ninety.tonight`: `{mode, time, setAt}`, `resolveTonight()` in `js/plan.js`): the ring, card and steps all follow it; it ends by itself once its wake-up has passed; it survives reopening the app that night; "Back to your usual wake-up (07:00)" clears it. Under the time: "Thursday night, up Friday (weekend time)" or "…, tonight only". **Now** button (v4) next to the time: sets "Go to bed at" to the current minute (switching mode if needed), since waking "now" has no plan.
  2. **The ring (v2, "cycle arcs")** (`js/dial.js`): a 12-hour clock face with hour ticks; one thick arc per cycle from bedtime to wake-up (like the icon), a dotted bit before them for falling asleep, "bed 23:15" and "up 07:00" written at the two ends, a small dot on the tick ring = now. Centre: the answer ("Lights out 23:15" with a wake-up picked, "Wake up 06:40" with a bedtime picked) and "5 cycles, 7 h 30 of sleep". The arcs appear one after another on load or change (off with reduced motion). Version 1 had a hypnogram-style sleep chart; the owner found it hard to read and chose these arcs (2026-12-11).
  3. Cycle buttons 3 to 7 (v3; only counts whose night fits under 11 h 40 on the 12-hour ring, `fittingCycles()`), each showing the other time (bedtimes with a wake-up picked, wake-up times with a bedtime picked); the choice is remembered. Summary line ("5 cycles: 7 h 30 asleep, 7 h 45 in bed"; adds "Under the 7 hours adults need." below 7 h). The v1 "Going to bed now?" sheet was replaced by "Go to bed at".
  4. **A card that follows the time of day** (followed by a hint button to Today when today's list has a warning) (`moment()` in `js/plan.js`): morning (first 2 h after waking: get daylight) → last coffee countdown → last big meal → lights and screens down → "Bed in…" → "Time for bed" (15 min after bedtime) → "Past your bedtime" (keep the wake-up; next cycle start down to 3 cycles) → "Awake in the night?" (can't-sleep advice). Each has a "Why" link to its sheet.
  5. **Tonight's steps**: a timeline (last coffee, last big meal, lights and screens down, lights out, wake up), done / next / upcoming; each row opens its "why" sheet.
  6. **Usual wake-up times**: weekdays and weekend (Friday and Saturday nights use the weekend time). A warning when they are more than an hour apart.
  7. **Guide**: Why whole cycles, Why a fixed wake-up time, Can't sleep?, Put these times on your iPhone (Health Sleep schedule steps with his times: a web app can't ring an alarm), Add Ninety to your Home Screen (hidden from the home screen).
- **Naps page (own tab since v4; owner asked for a separate page)**: "Lie down at" (now rounded up to 5 min, with a Now button; a time up to 3 h ago counts as today), lengths 10 min / 20 min / 1 cycle (cycle length) / Other (stepper 5–180, remembered as `napMin`), "Set a timer for" = nap + 5 min to fall asleep, wake-up time. Advice (`NAP_ADVICE` in `js/guide.js`, logic `napPlan()` in `js/plan.js`): timing (noon–3 pm best; warn when the nap ends less than 8 h before the bedtime that follows; "your night has started" after bedtime), length (≤20 short, ≤30 fine, 35–80 may wake groggy, ±10 min of a cycle good, longer warns), coffee nap (only for ≤20 min; warns when past tonight's last-coffee time), whether to nap at all (skip naps if sleeping badly; same time each day). "Add this nap to today's list" puts it on Today (with Undo).
- **Today page (v4)**: at the top (v5), a **Target wake-up** card: the same setting as Tonight's "Wake up at" (a change there is the tonight-only pick; the usual time clears it), no Now button, applied when the picker closes; a note says whose time it is ("Friday morning, your usual weekday time" / "…, tonight only" / "…, from going to bed at 22:55") and "Back to your usual wake-up" when overridden. Then a list of what happened today, **today only** (`ninety.today`; a day runs 04:00 to 03:59, `dayKey()`; it starts empty again the next day, nothing to back up). Items: when he woke up, coffees (time + Small "espresso, tea or cola" / Regular "a cup of coffee, a can of energy drink" / Strong "a large or double coffee"), naps (start + length, same length choice as the Naps page), big meals (v6, time only: "a main meal, not a snack"). Add buttons in a 2 × 2 grid: + Coffee, + Meal, + Nap, + Woke up. Add forms are sheets with a time field + Now. Remove has Undo. **Advice only** (owner's choice): the bedtime never moves. `todayNotes()` in `js/plan.js`, texts `TODAY_ADVICE` in `js/guide.js`: woke ≥1 h late = warn (less sleepy), ≥1 h early = info (cycle start before bedtime), else good; the worst coffee (`coffeeTone()`: small warns within 4 h; regular warns within 4 h, info to 8.8 h; strong warns within 8.8 h, info to 12 h); each nap (warn if it ends less than 8 h before bed, during the night, or longer than a cycle; info from 35 min); the latest big meal (warn within the "last big meal" setting, 3 h by default). Summary: "Nothing today should get in the way of 23:15"; "Tonight may take longer to fall asleep: go to bed at 23:15 if sleepy, otherwise wait for the next cycle start (00:45) rather than lying awake, keep 07:00" (from wake-up, coffee or nap warnings); or, when only a late meal warns, "A late meal may make your night more broken" (the study links late eating to night waking, not to falling asleep later). The Tonight hint follows the same two cases. Not chosen: alcohol, a history of past days.
- **Nights page (v7, owner asked for Apple Health reading; chose a fourth tab, "Last night" and "Last night's stages", and "show them, I tap to use them" for his own numbers)**: a web app can't read HealthKit, so the **Ninety Sleep** iPhone shortcut (paste code in `js/shortcut.js`, built by `python3 tools/shortcut.py`, pasted with his Paste helper) finds Health sleep samples from the last 2 days, copies them as `NINETY-SLEEP 1` then `START|END|VALUE` lines (ISO 8601) and opens `webapp://hichamabd.github.io/Ninety/`. **Get from Health** opens `shortcuts://run-shortcut?name=Ninety%20Sleep` and sets `ninety.pending` (10 min) so the return shows **Paste from Health** first; Paste uses `navigator.clipboard.readText()` (iOS shows a Paste bubble), else a paste box. Parser `js/nights.js`: English, French ("Sommeil paradoxal", "principal", "profond", "Éveillé", "Au lit"…) and HealthKit numbers 0–5; overlapping sources resolved per moment (awake > REM > deep > core > asleep > in bed); the latest stretch with breaks under 3 h and at least 3 h asleep (so not an afternoon nap). Page: asleep total vs plan (cycles × cycle length), fell asleep (vs lights out), woke up (vs usual), awake in the night; Health-style lanes (Awake, REM, Core, Deep; or Awake/Asleep without stages) and totals with % of sleep; "Your numbers" with tap-to-use buttons and Undo: time to fall asleep (first In bed/Awake record to sleep, under 2 h) → `latencyMin`, cycle length (median REM onset to onset, ≥3 REM periods, 60–140 min) → `cycleMin`, and today's wake-up → Today list. "How good are the Watch's stages?" sheet (Sensors 2024 study: total sleep close, deep −43 min, core +45 min). Only the last night is kept (`ninety.night`, Forget with Undo). **Not yet confirmed on his iPhone**: the French label stored for the "Sleep" type in Find Health Samples, the day unit (16), whether `webapp://` reopens the app, and what "Value" gives for sleep samples (unknown words are shown in a sheet so he can report them).
- **Evening guide content he chose**: last coffee and last meal, dim lights and screens. Not chosen: a guided wind-down exercise, a room check.
- **Defaults** (Settings, steppers): cycles 5 (3–7), cycle 90 min (70–120), fall asleep 15 min, last coffee 9 h before bed, last big meal 3 h, lights down 60 min. Wake-up 07:00 weekdays, 08:00 weekend until first launch asks.
- **First launch**: asks the two wake-up times, then shows the plan.
- **Remembers, on the phone only**: settings, one localStorage key `ninety.settings`. Nothing he'd hate to lose, so no GitHub save.
- **Later version (owner's words: "we'll do them later")**: a "last nights" history (v7 keeps only the last night). He cancelled the morning check-in for now.

## The rules behind the steps (sources in `js/guide.js`)

- Regularity beats duration as a health predictor (Windred et al., Sleep 2023); within about an hour (NPR 2026).
- Adults 7 h or more (AASM/SRS 2015).
- Cycles: median 96 min, first cycle shorter, large differences between people (Cajochen et al., Sleep Health 2024). Waking at a cycle's end is less groggy (CDC NIOSH).
- Coffee: 8.8 h before bed for 107 mg (Gardiner et al., Sleep Med Rev 2023); 100 mg up to 4 h fine, 400 mg disturbs within 12 h (trial in Sleep).
- Meal: within 3 h of bed linked to night waking (Nutrients 2020), fatty food within 3 h to more waking; one lab study found no change. Stated as mixed.
- Evening light delays melatonin in 99% of people, ~90 min shorter (Gooley 2011); NIOSH: dim light 2 h before bed to shift earlier.
- Can't sleep: get up after about 20 min, back when sleepy, fixed wake-up (AASM BBTI 2025).
- Watch stages: total sleep close to a sleep lab, deep under-counted by 43 min and core over-counted by 45 min (Sensors 2024, Apple Watch Series 8); Apple's own validation paper.
- Naps: 10 min helps (Brooks & Lack 2006); 20 min or a full cycle, deep sleep after about 1 h (CDC NIOSH); 20–30 min ideal (Sleep Foundation); noon to 3 pm, same time daily (NPR 2024); 8 h or more before bed (Sleep Foundation); helps after a short night (Sleep Foundation); coffee + short nap beat coffee alone, incidents 9% vs 34% of placebo (Reyner & Horne 1997), caffeine absorbed within about 45 min (Psychopharmacology 2012); fewer naps in insomnia treatment (AASM patient guide).

## House rules (from his app-builder skill)

- Light and dark follow the phone; no tracking, ads, accounts or cookies; no outside requests (fonts bundled); a content security policy in `index.html` allows only the app's own files.
- Offline: `sw.js`, cache-first, cache `ninety-vN`; `version.json` is never cached.
- No zoom (viewport tag, `touch-action: manipulation`, `js/platform.js` cancels pinch); no text selection by long press except in inputs.
- Add to Home Screen button only in a browser tab; Check for updates in Settings next to the version.
- Storage keys and cache names start with `ninety` (all his apps share hichamabd.github.io).
- Public repo: no personal details in code or commits.

## Code map

- `index.html`, `css/app.css`, `js/platform.js` (runs first), `js/app.js` (screens, sheets, settings, first launch, updates, install), `js/plan.js` (all timing logic, pure), `js/dial.js` (the ring SVG), `js/guide.js` (texts and sources), `js/nights.js` (reads the shortcut's sleep text, pure), `js/shortcut.js` (the shortcut's paste code, generated by `tools/shortcut.py`: never edit by hand).
- `?now=2026-12-11T21:30` in the address fakes the time (for tests and screenshots).

## Every change

1. Bump `APP_VERSION` in `js/app.js`, `CACHE` in `sw.js` and `version` + `notes` (one plain line) in `version.json`, all to the same number.
2. `npm test` (logic and the sleep parser, needs Node 20+) and `python3 tests/browser_test.py` (headless Chromium: times of day, 390 and 320 px, light and dark, sheets, settings, install button, update check). Look at the screenshots.
3. Push to `gh-pages`, then check `gh api repos/hichamAbd/Ninety --jq .has_pages` and the latest "pages build and deployment" run.
4. If the name, purpose or address changes, update the Shelf entry.

## Log

- 2026-12-18, version 7: Nights tab, last night from Apple Health through the Ninety Sleep shortcut.
- 2026-12-11, version 1: first version.
- 2026-12-15, version 6: big meals on the Today list, with their own advice.
- 2026-12-13, version 5: target wake-up time on the Today page, shared with Tonight.
- 2026-12-13, version 4: tabs (Tonight, Naps, Today), Now buttons, Today list with advice.
- 2026-12-13, version 3: richer Naps page (lengths, timer, advice), 3 to 7 cycles for the night.
- 2026-12-11, version 2: "Wake up at / Go to bed at" choice at the top (tonight only), ring redrawn as one arc per cycle.
