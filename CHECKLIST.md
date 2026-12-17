# Pre-submission checklist (Flip Lanes)

Source: 10-point pre-submission checklist from research report 15944, section 13b.
Status is honest. "Not verified" means the code exists or the rule is planned, but no real browser or phone has checked it.

Real browser and real phone testing was NOT done. Headless Chromium does not start in the build sandbox, and no DOM library is installed. The smoke test (`tests/smoke.js`) uses a fake DOM only.

| # | Item | Status | Evidence / note |
|---|------|--------|-----------------|
| 1 | Build under 20 MB, one folder, no external requests, first screen within 10 s on a mid phone with slow connection | Partly verified | Size verified: first load 34.2 KB (`tests/check.js`). No external URLs, fonts or scripts (`tests/check.js`). Load time on a real slow connection NOT verified. |
| 2 | First tap starts the game and the audio; gameplayStart fires on first input, not on load | Not verified in browser | Code: audio is created or resumed on the first click or key press (`ensureAudio`). gameplayStart is called only when a run starts or resumes, never on load. Smoke test starts a run through the start button and a key press with the fake DOM only. Real audio on a phone NOT verified. |
| 3 | First 10 s teach the mirror by play, with no text block | Not verified | Design: first hazard waits 1.0 s, mirror starts after 3 dodges. Needs a human playtest. |
| 4 | Portrait and landscape; buttons clear of notches and overlay | Not verified | Layout math tested (`tests/logic.test.js`: 360 px wide fits in portrait and landscape). Notch and overlay on real devices NOT checked. |
| 5 | The two lanes differ in shape or icon, not colour alone | Pass | Top lane: cyan circle player and cyan spikes. Bottom lane: orange square player and orange diamonds. Shape differs in both cases (`js/game.js`). |
| 6 | Pause and menu call gameplayStop; no SDK event during an ad; audio muted during ads | Partly verified | Code calls gameplayStop on pause, menu and game over (`js/platform.js` stubs, `js/game.js`). There are no ads in this version, so the ad mute rule is not applicable yet. Calls in a real browser NOT verified. |
| 7 | Rewarded button optional, beside a standard continue button of equal or larger size, not green, clapperboard icon, no reward if an ad is blocked | Not applicable (N/A) | No rewarded button in this version. `rewardedBreak` stub returns false. |
| 8 | All text English; fonts bundled; no clone; nothing aimed at kids; PEGI-12 safe | Partly verified | Text is English in all pages. Fonts: system fonts only, no font file bundled. No clone of another game. Content is simple shapes, no violence or gore. PEGI-12 rating NOT formally checked. |
| 9 | localStorage in try/catch; game plays if it fails | Pass | `tests/logic.test.js` "failing storage never throws" test passes. `tests/smoke.js` "game still runs when storage throws" passes. Code uses try/catch in all storage helpers. |
| 10 | Ten people outside the family played; first 30 s watched; top quit point fixed; build number logged | Not done | No playtest yet. Needs people outside the family. Build number not logged yet. |

## Test results (last run)

- `node tests/logic.test.js`: 20 of 20 pass.
- `node tests/smoke.js`: 7 of 7 pass (fake DOM, not a real browser).
- `node tests/check.js`: syntax OK, first load 34.2 KB, no external references, all required files present, start screen links to terms and privacy.

## Still open before publishing

- Real browser test (desktop Chrome or Firefox, and mobile Safari or Chrome on a phone).
- Real phone test in portrait and landscape, with a notch.
- Human playtest with 10 people outside the family.
- Contact line in `terms.html` and `privacy.html` replaced with a real contact.
- Legal pages reviewed by a person (these are a starting template, not legal advice).
