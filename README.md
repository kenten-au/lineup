# Lineup

A web app that helps beginners take better photos. It opens on the camera, draws guides on the picture, shows with arrows where to move, can press the button for you, and lets you arrange the results into Instagram posts. Plain HTML, CSS and JavaScript: no account, no server, no build step.

## Who it is for

- **People who want to take better photos.** Follow the arrows, or say what you are taking (a selfie, food, a view) for help that fits. How to is behind a button.
- **People who want good photos of themselves.** Set up the shot, hand over the phone, and Lineup shows the other person what to do.
- **People who want the professional look.** Light and color points the light at the subject, darkens the rest without crushing it, and explains what each look does.
- **People making Instagram posts.** Arrange photos into posts and slides. This also works well on a desktop.

## How Auto shoot decides

Auto shoot is off until you tap its button. Then the photo is taken when all of this has been true for about a second (longer for scenery):

- the coach has nothing left to correct, and the subject it needs is in the picture
- the phone is steady, by its motion sensor and by the picture itself
- the picture is as sharp as it can get

A green line fills up around the picture meanwhile. Afterwards Lineup checks the photo, and if it is blurred it takes another and keeps the sharper one. The next photo waits for a new view or pose. The normal button always works, and "Auto detect" waits until it knows what it is looking at or you tap something. How you hold the phone is up to you: upright, sideways and tilted are all fine. With rotation lock on, a photo taken sideways is saved the right way up by changing only its orientation note, not the picture. The rules are in `js/camera/auto.js`.

Auto detect works out the kind of picture from the live view: people, groups, pets, food, drinks, a full table, views, buildings, night and close-ups of plants. The button at the top then says "Looks like ..." and the outline and the coaching change with it. A tap on something says that this is what counts, and a kind picked from the menu always wins. The rules are in `js/camera/guess.js`. Things come from an object detector, places from a small picture model (`mobilenet_v3_small`, 4 MB, Apache 2.0, runs on the device) with our own weights on top (`js/camera/scene-weights.js`). In cross-checks on professional photos left out of the training, it found about 80% of buildings, 93% of night pictures, 93% of views and 7 of 9 flowers.

Auto shoot also picks the zoom (0.5x, 1x, 2x or 5x) that makes the subject the right size, and only asks you to walk when no step fits. It never uses 0.5x for a single face, because that bends it, and never goes past 2x on a phone with one lens. Pick a zoom yourself and it keeps yours. The rules are in `js/camera/zoom.js`.

## Run it on your computer

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>. Opening `index.html` directly will not work, because the app uses JavaScript modules.

Cameras only work on `https://` or `localhost`. To use a phone's camera, publish the app first.

## Publish on GitHub Pages

1. Run `node tests/content.test.mjs --write`. This updates the offline file list and version in `sw.js`. Do it after every change, or people keep seeing the old version.
2. Push the project to a GitHub repository.
3. In the repository, open Settings, then Pages. Choose "Deploy from a branch", your main branch and the root folder.
4. Open the address GitHub shows, on your phone.

All paths are relative, so it works from `https://name.github.io/repository/`.

## Privacy

Photos and layouts are stored in your browser, on your device. The app only loads its own files, and the content security policy in `index.html` blocks requests to other sites. GitHub, as the host, can see that the page was visited, as with any website.

The first time someone opens Light and color, the app fetches its own subject finder (30 MB) once and keeps it for offline use.

A browser can clear stored data when space runs low or a site isn't used for a while. Save the photos you want to keep to your phone.

## What depends on the phone

| | iPhone (Safari) | Android (Chrome) |
|---|---|---|
| Permissions | Camera and motion are both asked at the opening, after one tap on Start. iPhone may ask again each time Lineup opens | Camera and motion, asked once at the first opening |
| Install | Share, then Add to Home Screen | Browser menu, then Install or Add to Home screen |
| Home Screen storage | Separate from Safari's, so photos don't carry over | Shared with Chrome |
| Focus and brightness | Safari has no control for web pages, so the phone focuses by itself and Lineup applies the brightness to the full-size photo after the shot. The subject decides how much: from -0.5 to +0.4 stops, with limits taken from about 500 professional photos. Without a subject the whole picture counts, with its own limit for each kind: night and light and shadow stay dark, and a dim view gets a little brighter | Set on the camera itself where Chrome offers it |
| Flash, lenses and photo size | Limited to what Safari offers web pages | Varies by phone and browser |
| Saving | Save to phone, then Save Image | Share sheet or Downloads |
| Sharing | Share opens the phone's own menu: Messages, Discord, AirDrop and so on | The same |

A web page can't use Night mode, Portrait mode or the other processing in the phone's own camera app. You can take those photos there and import them.

## Test

```sh
npm install
npx playwright install chromium
npm test
npm run e2e
```

`npm test` checks the coaching rules, the arrows and signs, after-shot feedback, layouts and offline list. On a busy computer, `SLOW=3` waits longer and `ONLY=aim` runs one part. `npm run e2e` walks the whole app in a browser with a simulated camera: first run, shooting, feedback, import, layout and export. Real camera quality, flash, lenses and permission prompts still need a check on a real phone.

## Project map

| Path | What it holds |
|---|---|
| `js/main.js` | Routes and tabs |
| `js/overlays.js` | The guide shapes |
| `js/data/` | Styles, ideas and example photo loading |
| `js/guide/` | Welcome, Shoot, occasions, Learn and Settings |
| `js/data/moments.js` | The occasions: which shots, which guides and which finish each one uses |
| `js/camera/`, `js/vision.js` | Camera, its menus, live coaching and Auto |
| `js/photos/` | Library, feedback after a shot, crop, and light and color |
| `js/studio/` | Post and slide layouts |
| `sw.js` | Offline support |
| `docs/ARCHITECTURE.md` | Rules and contracts between the parts |

## Credits

- Icons: [Lucide](https://lucide.dev), ISC licence
- Typeface: Archivo, SIL Open Font License 1.1 (`assets/fonts/LICENSE-Archivo.txt`)
- Face, object and subject detection: MediaPipe, Apache License 2.0 (`vendor/mediapipe/LICENSE`). Changed in one place: `vision_bundle.mjs` drops its usage logs instead of sending them to Google
- Example photos: authors, licences and sources are in `assets/ref/refs.json` and in the app under Settings, Credits. They are CC0, which covers copyright but not the consent of recognisable people. Replace those with your own photos before selling the app
