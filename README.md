# Flip Lanes

Ek chhota browser game. Screen par do lanes hain: upar cyan (neela) aur neeche orange. Aap ka player ek lane mein hota hai, aur shape aane par ek tap se lane flip karni hoti hai.

Repo: `flip-lanes-2026-12-17` (private)

## Game kya hai

- Upar wali lane cyan hai. Is mein aapka player cyan circle hai aur khatra cyan triangle (spike) hai.
- Neeche wali lane orange hai. Is mein aapka player orange square hai aur khatra orange diamond hai.
- Khatra sirf usi lane mein laga hai jis mein aap hon, jab woh aap tak pahunchta hai. Doosri lane wale khatre se aap ko kuch nahi hota.
- Har khatra jo aap bach kar guzar jaate hain, us se score ek barh jaata hai.
- Mirror pattern: 3 khatre bachne ke baad kabhi kabhi doosri lane mein bhi khatra aata hai, aur wo bhi bachna hota hai.
- Jaise score barhta hai, game tez hota jaata hai.

## Kaise khelein

- Flip karne ke liye screen par kahin bhi tap karein (phone par), ya mouse se click karein, ya Space, Up arrow ya Enter dabaayein.
- Pause: Esc ya P. Browser se bahar jaane par game khud pause ho jaata hai.
- Start screen par Settings se sound, reduced motion aur high contrast badal sakte hain.
- Mute button upar HUD mein hai.
- Game over par Retry ka button hai. Game ek second se kam mein dobara shuru ho jaata hai.
- Best score aur daily streak is browser mein save hote hain (kisi server par nahi).

## Locally kaise chalayein

Sabse aasan tareeqa: `index.html` file ko browser mein double click karke khol dein.

Agar aap ek chhota local server chahte hain, to folder ke andar yeh command chalayein:

```
python3 -m http.server 8080
```

Phir browser mein `http://localhost:8080` kholein.

## Files

- `index.html` - game ka page, saari CSS isi mein hai, start, pause, game over, settings aur error screens.
- `js/logic.js` - game ka asli logic (collision, score, speed, streak, save/load). Browser aur Node dono mein chalta hai.
- `js/game.js` - canvas par drawing, input, screens, sound (WebAudio se bane hue tones), juice (shake, particles).
- `js/platform.js` - portal ke liye khali stubs (gameplay start/stop, ad breaks). Abhi koi SDK ya ad nahi hai.
- `terms.html` - Terms and Conditions (starting template).
- `privacy.html` - Privacy Policy (starting template).
- `tests/logic.test.js` - logic ke 20 tests. Chalaane ke liye: `node tests/logic.test.js`
- `tests/smoke.js` - game.js ka chhota smoke test (fake DOM ke saath, real browser nahi). Chalaane ke liye: `node tests/smoke.js`
- `tests/check.js` - syntax, file size, external requests aur required files ka check. Chalaane ke liye: `node tests/check.js`
- `CHECKLIST.md` - pre-submission checklist, kya pass hua aur kya abhi verify nahi hua.

## Size (naap kar dekha gaya)

- First load kul: 34.2 KB (`node tests/check.js` se naapa gaya), limit 300 KB.
- Koi external font, script, image ya stylesheet nahi hai. Sab kuch same folder se load hota hai.
- Sound file nahi hai, sounds code se bante hain.

## Tests

- `node tests/logic.test.js`: 20 tests, sab pass hue.
- `node tests/smoke.js`: 7 checks, sab pass hue (fake DOM, real browser nahi).
- `node tests/check.js`: syntax, size aur files ka check.

Note: real browser aur real phone par testing abhi NAHI hui. Sandbox mein headless Chromium nahi chalta. Is ke liye ek insaan ko browser aur phone par khel kar dekhna hoga.

## About aur credits

- Game ka idea aur design: research reports (15912 aur 15944) par based hai, aur saara code is project ke liye likha gaya hai.
- Koi copyrighted image, font ya music is mein nahi hai. Sab graphics code se draw hote hain.
- Repo: github.com/mohdsohailbaig786-lab/flip-lanes-2026-12-17 (private)

## Legal note

`terms.html` aur `privacy.html` ek starting template hain, legal advice nahi. Inhe publish karne se pehle ek insaan ko review karna chahiye. Contact line abhi placeholder hai: publish se pehle apna email ya form link add karein.

## Agle kadam (CrazyGames / Poki par submit karne ke liye)

1. Browser aur phone par khud khel kar dekhein (portrait aur landscape, notch wale phone par bhi).
2. Contact line terms aur privacy mein apni asli details se badlein.
3. Ek dost ya 10 log jo ghar ke bahar hon, unhe khilaayein aur pehle 30 second ka observe karein.
4. Portal ke rules dekhein. Poki ke rules CrazyGames se sakht hain, dono ke liye 16:9 aur portrait dono ka layout check karein.
5. Portal ka SDK aur ads baad mein add karne hon to `js/platform.js` ke stubs ko real SDK se badalna hoga, aur privacy policy pehle update karni hogi.
6. Repo ko public karke GitHub Pages par live karna ek alag faisla hai (is ke liye member ki haan chahiye).
