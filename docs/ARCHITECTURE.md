# Lineup: how it is built

A static web app for GitHub Pages. No server, no accounts, no build step, no tracking. Plain ES modules, CSS and vendored files.
Main device: iPhone (16 Pro Max first), Safari. Second: Android Chrome. Desktop is mainly a layout editor.

## Who it serves

| Goal (`settings().goal`) | What they want | Starts on |
|---|---|---|
| `mine` | Learn to take better photos themselves | Shoot, all styles |
| `posts` | Arrange photos for Instagram | Create |

A desktop always starts on Create. Every feature stays reachable whatever the goal.

## Rules

- **Never lose quality.** The capture or import blob is stored untouched. Guides are never drawn into a photo. Re-encoding happens only when a layout is exported or a photo is cropped or edited, always in one pass from the original. An edit is stored next to the original as `edited: { blob, thumb, w, h, crop, light }`.
- **Everything stays on the device.** No network requests except the app's own files. The CSP in `index.html` enforces this.
- **Relative URLs only** (`assets/…`, `js/…`): the app is served from `/<repo>/`. In JS, resolve files with `new URL('../../x', import.meta.url)` or a path relative to `index.html`.
- Plain words for beginners, sentence case, no exclamation marks, no jargon without a short explanation. Say what to do, not what is wrong. Use "photo", "post", "slide", "guide", "save".
- Accessible: real buttons and labels, 44px targets, visible focus, state never shown by colour alone, reduced motion respected.
- iPhone: file pickers and the share sheet only open directly from a tap, so prepare files before the tap. No `history.pushState` while the camera is live.

## Look

A printed 35mm film box: white card (`--table`, `--print`), square-cornered prints (`--r-print`), and two inks. **Green** (`--marker`) is what you can do and what is chosen: the main button, the selected thing, ready to shoot. **Red** needs attention: the arrow that says move (`--move`), deleting (`--stop`). Anything drawn on a photo or on black uses `--pick`, the lighter green. Guides are white with a dark rim. State always has a shape, icon or position as well, because many people can't tell red from green. The camera and the photo editor are neutral grey and black, so nothing tints how a photo looks.

The patterns come from the film box too: perforations, the checkered code on a cartridge, and box stripes. They sit at edges and in empty space, never behind text or on a photo. One typeface, Archivo, with narrower width for headings. No all-caps labels, no decorative cards or gradients, no numbered markers unless it is a real sequence. Tokens and shared classes are in `css/base.css`; views add their own rules only in their own CSS file, with a prefix (`gd-`, `cam-`, `ph-`, `st-`). Must work in light and dark mode.

## Files and owners

| Area | Files |
|---|---|
| Foundation | `index.html`, `css/base.css`, `js/main.js`, `js/ui.js`, `js/icons.js`, `js/settings.js`, `js/store.js`, `js/images.js`, `js/overlays.js`, `js/data/*`, `sw.js` |
| Guide | `js/guide/{welcome,shoot,shot,learn,principle,settings}.js`, `css/guide.css` |
| Camera | `js/camera/*` (`view.js` is the route), `js/vision.js`, `css/camera.css` |
| Photos | `js/photos/{library,photo,critique,crop,shared}.js`, `css/photos.css` |
| Light and color | `js/photos/looks.js` (looks and controls, plain data), `develop.js` (the screen), `develop-gl.js` (WebGL2 drawing), `develop-render.js` (full size, in tiles) |
| Studio | `js/studio/*` (`home.js`, `editor.js` are routes), `css/studio.css` |

Read the foundation source before writing: the exported functions are documented there.

## View contract

```js
export async function render(root, { id, query }) { root.append(...); return () => { /* stop timers, streams, listeners, object URLs */ }; }
```

Routes: `#/welcome`, `#/shoot`, `#/shot/:styleId`, `#/camera/:styleId?mode=handoff&overlay=spiral&flip=1`, `#/photos`, `#/photos?pick=1`, `#/photo/:id?fresh=1` (just taken, so show the critique first), `#/create`, `#/create/:draftId`, `#/create/new?photos=id1,id2`, `#/learn`, `#/learn/:principleId`, `#/settings`.
`document.body.classList.add('immersive')` hides the tabs (camera, editor on phones).

## Vision contract (`js/vision.js`)

```js
await loadVision({ objects: false })   // lazy, local files, safe to call twice; rejects if unsupported
detect(source, { objects })            // → { faces:[{x,y,w,h,score,eyes:[x,y]|null}], objects:[{label,score,x,y,w,h}] }  fractions 0-1
measure(source, box?)                  // → { brightness, contrast, clippedLight, clippedDark, sharpness, subject: brightness|null }  0-1
```

```js
await outline(source, [x, y])          // → { data, w, h } soft mask of the thing at that point, or null. Fetches a 30 MB model on first use
```

Works on a video, image or canvas. The app must stay fully usable when `loadVision` fails: guides, level and manual tips still work.

## Example photos

Every guide of every style has its own photo that was framed that way: `shots: { guide: photoId }` in `js/data/styles.js`, and `photoFor(style, guide)` to look it up. The first one is the style's cover. Photos live in `assets/ref/` with alt text, a `note` on what to look at, the subject's place (`focus`) and credits in `refs.json`. `tests/content.test.mjs` fails when a photo is missing, used twice, or its subject is not on the guide.

## Focus and brightness

`session.setBrightness(stops)` and `session.focusAt(x, y)` return true when the camera does it (Chrome on Android). Safari has neither. There the live picture gets a CSS filter, and `applyLight` in `js/camera/view.js` saves an edit from the full-size file right after the shot. If that fails, the original photo is still there.
