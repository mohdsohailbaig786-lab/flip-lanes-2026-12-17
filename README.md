# Flip Lanes

Ek chhota browser game. Screen par do lanes hain: upar cyan (neela) aur neeche orange. Aap ka player ek lane mein hota hai, aur shape aane par ek tap se lane flip karni hoti hai.

Repo: `flip-lanes-2026-12-17` (private)

## Game kya hai

- Upar wali lane cyan hai. Is mein aapka player cyan circle hai aur khatra cyan triangle (spike) hai.
- Neeche wali lane orange hai. Is mein aapka player orange square hai aur khatra orange diamond hai.
- Khatra sirf usi lane mein laga hai jis mein aap hon, jab woh aap tak pahunchta hai. Doosri lane wale khatre se aap ko kuch nahi hota.
- Har khatra jo aap bach kar guzar jaate hain, us se score ek barh jaata hai.
- Kuch der ke liye (mirror phase) khatre doosri lane mein aate hain. Neeche detail hai.
- Jaise score barhta hai, game tez hota jaata hai.

## Naye extras (is version mein)

- Tap buffer: agar aap ne doosri lane ke khali hone se thoda pehle tap kiya, to woh tap 120 ms tak yaad rehta hai aur lane khali hote hi flip ho jaata hai. Sirf ek tap yaad rehta hai.
- Near miss bonus: agar aap khatre ke bahut kareeb (12 px ke andar) se lane badal kar nikle, to score mein +1 milta hai. Screen par "+1 CLOSE" likha aata hai aur ek ring dikhta hai. Har khatre ka bonus sirf ek baar milta hai. Speed sirf bachne wale khatron se badhti hai.
- Daily run: start screen par "Daily run" ka button hai. Aaj ki date (UTC) se ek hi seed banta hai, to aaj sab ko same khatre milte hain. Aaj ka best alag save hota hai.
- Shield: har 10 khatre bachne par ek shield milta hai (ek se zyada nahi rakhe ja sakte). Shield ek hit ko rok leta hai, aur uske baad khatra hat jaata hai. Shield hone par player ke gird ek ring dikhta hai aur HUD par "Shield ready" likha aata hai.
- Mirror phase: game ke 25 second par ek mirror phase shuru hota hai, jo 5 second chalta hai, aur phir har 25 second par wapas aata hai. Phase se 1 second pehle "Mirror soon" aata hai. Phase ke dauran naye khatre doosri lane mein aate hain, aur upar ek dhaari patti par "MIRROR" likha hota hai. Fairness test se check hota hai ki bot ke liye har khatra bachna mumkin hai.
- Ghost of best run: aap ka best run dobara chalta hai, aur uska player ek dashed outline (dhaanchi) ki shakal mein dikhta hai. Ye sirf guide hai, aap ko rokta nahi.
- Comfort settings: Settings mein screen shake aur "Sparks and flash" (chingari aur white flash) alag se band ho sakte hain. Ghost bhi band ho sakta hai.
- Har cheez ka matlab sirf rang se nahi hai: shape, text ya ring bhi hai.
- Reduced motion on ho to shake nahi hota, aur particles, pop aur flash kam ho jaate hain.

Skip kiye gaye: unlocks aur missions. Inse game mein naya save data aur naye screens aate, aur abhi time ki kami hai. Ye ek alag kaam hoga.

## Kaise khelein

- Flip karne ke liye screen par kahin bhi tap karein (phone par), ya mouse se click karein, ya Space, Up arrow ya Enter dabaayein.
- Pause: Esc ya P. Browser se bahar jaane par game khud pause ho jaata hai.
- Start screen par Settings se sound, reduced motion, high contrast, screen shake, sparks and flash, aur ghost badal sakte hain.
- Mute button upar HUD mein hai.
- Game over par Retry ka button hai, aur usi mode (normal ya daily) mein naya run shuru hota hai.
- Best score, daily run best, ghost aur streak is browser mein save hote hain (kisi server par nahi).

## Locally kaise chalayein

Sabse aasan tareeqa: `index.html` file ko browser mein double click karke khol dein.

Agar aap ek chhota local server chahte hain, to folder ke andar yeh command chalayein:

```
python3 -m http.server 8080
```

Phir browser mein `http://localhost:8080` kholein.

## Files

- `index.html` - game ka page, saari CSS isi mein hai, start, pause, game over, settings aur error screens.
- `js/logic.js` - game ka asli logic (collision, score, speed, tap buffer, near miss, daily seed, ghost replay, shield, mirror phase, streak, save/load). Browser aur Node dono mein chalta hai.
- `js/game.js` - canvas par drawing, input, screens, sound (WebAudio se bane hue tones), juice (shake, particles, pop).
- `js/platform.js` - portal ke liye khali stubs (gameplay start/stop, ad breaks). Abhi koi SDK ya ad nahi hai. Ads aur SDK ki jagah yahi hai.
- `terms.html` - Terms and Conditions (starting template).
- `privacy.html` - Privacy Policy (starting template).
- `tests/logic.test.js` - logic ke 42 tests (fairness, daily, ghost, shield, mirror phase, storage). Chalaane ke liye: `node tests/logic.test.js`
- `tests/smoke.js` - game.js ka chhota smoke test (fake DOM ke saath, real browser nahi). Chalaane ke liye: `node tests/smoke.js`
- `tests/check.js` - syntax, file size, external requests aur required files ka check. Chalaane ke liye: `node tests/check.js`
- `CHECKLIST.md` - pre-submission checklist, kya pass hua aur kya abhi verify nahi hua.

## Size (naap kar dekha gaya)

- Pehle (extras se pehle): 34.2 KB.
- Ab first load kul: 49.5 KB (`node tests/check.js` se naapa gaya), limit 150 KB (pehle 300 KB tha, ab 150 KB rakha gaya hai).
- Koi external font, script, image ya stylesheet nahi hai. Sab kuch same folder se load hota hai.
- Sound file nahi hai, sounds code se bante hain.

## Tests

- `node tests/logic.test.js`: 42 tests, sab pass hue. Inmein seeded runs hain (same seed par same result), fairness tests hain (bot 30 seeds par 90 second zinda rehta hai, 10 seeds par do khatron ke beech kam se kam 0.5 second ka gap rehta hai, aur 20 seeds par mirror phases ke saath 150 second zinda rehta hai), aur failing storage ke tests hain.
- `node tests/smoke.js`: 7 checks, sab pass hue (fake DOM, real browser nahi).
- `node tests/check.js`: syntax, size aur files ka check.

Note: real browser aur real phone par testing abhi NAHI hui. Sandbox mein headless Chromium nahi chalta. Tap buffer ka 120 ms, near miss ka 12 px, aur mirror phase ka 25 second wala time sirf andaaze hain. Ye sab khud khel kar tune karna hoga.

## About aur credits

- Game ka idea aur design: research reports (15912 aur 15944) par based hai, aur saara code is project ke liye likha gaya hai.
- Koi copyrighted image, font ya music is mein nahi hai. Sab graphics code se draw hote hain.
- Repo: github.com/mohdsohailbaig786-lab/flip-lanes-2026-12-17 (private)

## Legal note

`terms.html` aur `privacy.html` ek starting template hain, legal advice nahi. Inhe publish karne se pehle ek insaan ko review karna chahiye. Contact line abhi placeholder hai: publish se pehle apna email ya form link add karein. Privacy policy mein daily best, ghost aur naye settings ka zikr hai.

## Agle kadam (CrazyGames / Poki par submit karne ke liye)

1. Browser aur phone par khud khel kar dekhein (portrait aur landscape, notch wale phone par bhi). Tap buffer, near miss aur mirror phase ka feel check karein.
2. Contact line terms aur privacy mein apni asli details se badlein.
3. Ek dost ya 10 log jo ghar ke bahar hon, unhe khilaayein aur pehle 30 second ka observe karein.
4. Portal ke rules dekhein. Poki ke rules CrazyGames se sakht hain, dono ke liye 16:9 aur portrait dono ka layout check karein.
5. CrazyGames ke liye: developer account banayein, build ki zip (ye folder) upload karein, aur unke test tool mein game chalaakar dekhein. Portal ka SDK aur ads baad mein add karne hon to `js/platform.js` ke stubs ko real SDK se badalna hoga, aur privacy policy pehle update karni hogi.
6. Repo ko public karke GitHub Pages par live karna ek alag faisla hai (is ke liye member ki haan chahiye).
