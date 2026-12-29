# Arranging Matches

A hello-world project for kicking the tires of [three.js](https://threejs.org), [React Three Fiber](https://r3f.docs.pmnd.rs) and [@react-three/xr](https://pmndrs.github.io/xr/docs) on the Meta Quest 3 and 3S: hands, controllers, passthrough, table detection and grabbing things.

To make it fun, the AR mode is a matchstick riddle. Nine matches on your real table form four triangles: remove three and still make four equal triangles, by picking the matches up with your hands or controllers.

![The nine matches forming four triangles on the table, next to the match box and the Reset button](docs/screenshot.png)

## Try it

Open **https://arranging-matches-xr.vercel.app** in the Quest Browser and tap **Enter AR** (the riddle) or **Enter VR** (the hello-world scene). On a computer you can play the riddle right on the page with the mouse (see below).

The site is deployed on [Vercel](https://vercel.com): every push to `main` deploys to production, and other branches get preview URLs.

## Run it locally

```sh
npm install
npm run dev
```

Vite prints a `Network:` URL such as `https://192.168.1.34:5173/`.

## Open your local dev server on the Quest

WebXR only works on a secure origin (HTTPS or `localhost`), so the dev server uses a self-signed certificate.

1. Make sure the Quest and your computer are on the same Wi-Fi network.
2. In the Quest Browser, open the `Network:` URL (`https://…:5173`).
3. Accept the certificate warning (**Advanced → Proceed**).
4. Tap **Enter VR** (virtual scene) or **Enter AR** (passthrough / mixed reality).

If the page won't load, check that macOS's firewall allows incoming connections for Node.

### Alternative: USB cable, no certificate warning

With developer mode enabled on the Quest and `adb` installed:

```sh
npm run dev:http
adb reverse tcp:5173 tcp:5173
```

Then open `http://localhost:5173` in the Quest Browser.

## What to try

| Input | How to click |
| --- | --- |
| Controllers | Point the ray and pull the trigger |
| Hands | Point the ray and pinch your thumb and index finger |
| Hands (touch) | Poke an object with your index fingertip |
| Desktop | Mouse click; drag to orbit |

- The **cubes** change color on each click.
- The **sphere** counts clicks.
- The green line shows the last click and which pointer type made it (`ray`, `touch`, `grab`, `mouse`).

Put the controllers down to switch to hand tracking; pick them up to switch back.

## AR: matchstick riddle

**Enter AR** opens a spatial riddle on your real table (`src/matches/`). Nine giant matches form a big triangle split into 4 small ones. **Remove 3 matches and still make 4 equal triangles.**

<details><summary>Solution</summary>

Think in 3D: stand the remaining 6 matches up into a pyramid on a triangle (a tetrahedron), which has 4 equal triangular faces.

</details>

- The board goes on the nearest table from Space Setup (or in front of you if there is none) and faces you. **Reset** puts the matches back and places the board again.
- **Pick up a match** with a pinch (hands) or the grip button or trigger (controllers). Matches move and rotate freely and stay where you let go.
- **Match ends snap together** when released close to each other; yellow dots show where they will connect. The game counts triangles made of 3 joined matches.
- **Drop a match in the matchbox** to remove it; take it out again to undo.
- Hints appear after 2 and 4 minutes. Solving it plays a tune and fires confetti.
- In dev, run `solveMatchPuzzle()` in the browser console to preview the win, and `matchScreenPositions()` to get each match's ends in screen pixels (handy for scripting mouse drags).

### On a computer (mouse or touchscreen)

The page outside a headset plays the same riddle (`src/matches/screen.tsx`):

| Do this | To |
| --- | --- |
| Drag the middle of a match | Slide it across the table (into the box, or back out) |
| Drag near one end of a match | Swing that end up around the other end, to stand the match up |
| Drop a swung end on another match's end | Join them, even if it is a bit out of reach |
| Drag the background, or right-drag | Look around the table |
| Scroll wheel, or pinch | Zoom |

**Enter VR** still shows the hello-world scene. The puzzle logic is tested with `npm test`.

## Where to go next

`src/App.tsx` picks the scene; the hello-world scene is `src/HelloScene.tsx`. Interactions use ordinary R3F pointer events (`onClick`, `onPointerEnter`, …) and work the same for mouse, controllers and hands.
