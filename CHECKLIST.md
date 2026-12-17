# Pre-submission checklist (Flip Lanes)

Source: 10-point pre-submission checklist from research report 15944, section 13b.
Status is honest. "Not verified" means the code exists or the rule is planned, but no real browser or phone has checked it.

Real browser and real phone testing was NOT done. Headless Chromium does not start in the build sandbox, and no DOM library is installed. The smoke test (`tests/smoke.js`) uses a fake DOM only.

| # | Item | Status | Evidence / note |
|---|------|--------|-----------------|
| 1 | Build under 20 MB, one folder, no external requests, first screen within 10 s on a mid phone with slow connection | Partly verified | Size verified: first load 49.5 KB (50,686 bytes), limit 150 KB (`tests/check.js`). Before the extras it was 34.2 KB. No external URLs, fonts or scripts (`tests/check.js`). Load time on a real slow connection NOT verified. |
| 2 | First tap starts the game and the audio; gameplayStart fires on first input, not on load | Not verified in browser | Code: audio is created or resumed on the first click or key press (`ensureAudio`). gameplayStart is called only when a run starts or resumes, never on load. Smoke test starts a run through the start button and a key press with the fake DOM only. Real audio on a phone NOT verified. |
| 3 | First 10 s teach the mirror by play, with no text block | Not verified | Design: first hazard waits for a quiet start. The first mirror phase comes at 25 s, with a 1 s "Mirror soon" warning and a "MIRROR" band while it lasts. Needs a human playtest to see if the first 10 s teach it well. |
| 4 | Portrait and landscape; buttons clear of notches and overlay | Not verified | Layout math tested (`tests/logic.test.js`: 360 px wide fits in portrait and landscape). Notch and overlay on real devices NOT checked. |
| 5 | The two lanes differ in shape or icon, not colour alone | Pass | Top lane: cyan circle player and cyan spikes. Bottom lane: orange square player and orange diamonds. Shape differs in both cases (`js/game.js`). New cues (shield ring, mirror band, near-miss ring, "+1 CLOSE" text, ghost dashed outline) also use shape or text, not colour alone. |
| 6 | Pause and menu call gameplayStop; no SDK event during an ad; audio muted during ads | Partly verified | Code calls gameplayStop on pause, menu and game over (`js/platform.js` stubs, `js/game.js`). Pause also runs on Esc, P, window blur and tab hide. There are no ads in this version, so the ad mute rule is not applicable yet. Calls in a real browser NOT verified. |
| 7 | Rewarded button optional, beside a standard continue button of equal or larger size, not green, clapperboard icon, no reward if an ad is blocked | Not applicable (N/A) | No rewarded button in this version. `rewardedBreak` stub returns false. |
| 8 | All text English; fonts bundled; no clone; nothing aimed at kids; PEGI-12 safe | Partly verified | Text is English in all pages, with Hinglish only in README and CHECKLIST. Fonts: system fonts only, no font file bundled. No clone of another game. Content is simple shapes, no violence or gore. PEGI-12 rating NOT formally checked. |
| 9 | localStorage in try/catch; game plays if it fails | Pass | `tests/logic.test.js` "failing storage never throws" tests pass, including the daily and ghost storage. `tests/smoke.js` "game still runs when storage throws" passes. Code uses try/catch in all storage helpers. |
| 10 | Ten people outside the family played; first 30 s watched; top quit point fixed; build number logged | Not done | No playtest yet. Needs people outside the family. Build number not logged yet. |

## Extras added in this version (checked by tests, not by a real browser)

- Tap buffer (120 ms): tested in `tests/logic.test.js`.
- Near-miss bonus (+1 when a flip clears a hazard by under 12 px): tested. Feel NOT checked by a player.
- Daily run (same seed for everyone on one UTC date, best kept per day): tested, including failing storage.
- Comfort settings (screen shake, sparks and flash, ghost): default on, can be turned off, reduced motion respected. Tested in logic. Visual result NOT checked in a real browser.
- Ghost of best run (replay of taps, saved only after the replay matches the score): replay determinism tested on seeds 1, 7 and 4242.
- Shield (one every 10 dodges, holds one, absorbs one hit): tested. Always on, no setting, because it changes the rules and ghost replay needs it to match.
- Mirror phase (5 s every 25 s from 25 s, 1 s warning): tested for timing and spawn lane. Always on, no setting, for the same reason.
- Fairness: bot survives 90 s on 30 seeds, gaps of at least 0.5 s on 10 seeds, survives 150 s with mirror phases on 20 seeds, and daily dates are checked. Passing a bot is not proof of human fairness; a human playtest is still needed.

Skipped: unlocks and missions. They would add new stored data and new screens, and there was not enough time to test them properly. Not added.

## Test results (last run)

- `node tests/logic.test.js`: 42 of 42 pass.
- `node tests/smoke.js`: 7 of 7 pass (fake DOM, not a real browser).
- `node tests/check.js`: syntax OK, first load 49.5 KB (limit 150 KB), no external references, all required files present, start screen links to terms and privacy.

## Still open before publishing

- Real browser test (desktop Chrome or Firefox, and mobile Safari or Chrome on a phone).
- Real phone test in portrait and landscape, with a notch.
- Human playtest with 10 people outside the family, including whether the mirror phase is understood without text.
- Contact line in `terms.html` and `privacy.html` replaced with a real contact.
- Legal pages reviewed by a person (these are a starting template, not legal advice).
- Privacy and terms now mention the new local data (daily best, ghost, settings). Check them again before any upload.
