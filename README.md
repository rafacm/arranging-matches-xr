# The Quest – Hello WebXR

A minimal [three.js](https://threejs.org) + [React Three Fiber](https://r3f.docs.pmnd.rs) + [@react-three/xr](https://pmndrs.github.io/xr/docs) app for testing hands, controllers and clicking objects on a Meta Quest 3.

## Run it

```sh
npm install
npm run dev
```

Vite prints a `Network:` URL such as `https://192.168.1.34:5173/`.

## Open it on the Quest 3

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

## AR: two-room anchor test

**Enter AR** opens an experiment for planting objects in your home that reappear in later sessions (`src/anchor-test/`). Scan your rooms first (Quest **Settings → Physical Space → Space Setup**) and allow the spatial-data prompt.

- A **panel floats above your left hand**: mode, marker counts, detected walls/planes and the last message, with **Play mode**, **Scan room** and **Clear all** buttons.
- **Plant mode:** aim the right controller / hand at a real surface (a white ring shows where) and pull the trigger / pinch to plant a marker. It's saved as a persistent anchor. Click a marker to delete it. Each marker shows its distance and whether a wall is in the way.
- **Play mode:** markers stay hidden until you are within 3 m with no scanned wall in between; then they pop in. Click one to collect it.
- Exit AR, re-enter (or walk to the other room) to see whether markers come back. The panel shows how many were `found`, are still `searching`, or were `not found` (retried every few seconds).

## Where to go next

Everything lives in `src/App.tsx`. Interactions use ordinary R3F pointer events (`onClick`, `onPointerEnter`, …) and work the same for mouse, controllers and hands.
