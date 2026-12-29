import { Canvas } from '@react-three/fiber'
import { PointerEvents, XR, createXRStore, noEvents, useXR } from '@react-three/xr'
import { HelloScene } from './HelloScene'
import { MatchPuzzle } from './matches/MatchPuzzle'
import { unlockAudio } from './matches/sounds'

// Hands and controllers are rendered by default. Each one gets pointers:
//  - controllers: a ray (trigger) and a grab pointer (grip button)
//  - hands: a ray (pinch at a distance), a grab pointer (pinch up close) and a touch pointer (index finger)
// In dev on a desktop browser without WebXR, a Quest 3 emulator is injected automatically.
const store = createXRStore()

const REPO_URL = 'https://github.com/rafacm/arranging-matches-xr'
// On narrow screens the help starts folded so it does not cover the scene.
const OPEN_HELP = window.innerWidth > 900

function Scenes() {
  const mode = useXR((s) => s.mode)
  // VR shows the hello-world scene; AR (passthrough) and the desktop preview show the matchstick riddle.
  return mode === 'immersive-vr' ? <HelloScene /> : <MatchPuzzle />
}

export function App() {
  return (
    <>
      <div className="buttons">
        <button
          onClick={() => {
            unlockAudio()
            store.enterVR()
          }}
        >
          Enter VR
        </button>
        <button
          onClick={() => {
            unlockAudio()
            store.enterAR()
          }}
        >
          Enter AR
        </button>
      </div>
      {/* Outside a headset; in an immersive session the page itself is not visible. */}
      <details className="help" open={OPEN_HELP}>
        <summary>How to play with a mouse</summary>
        <ul>
          <li>
            <b>Drag a match</b> to slide it, or drop it into the box
          </li>
          <li>
            <b>Drag near an end</b> to stand the match up
          </li>
          <li>
            <b>Drop that end on another match's end</b> to join them
          </li>
          <li>
            <b>Drag the background</b> to look around, <b>scroll</b> to zoom
          </li>
        </ul>
      </details>
      <a className="repo-link" href={REPO_URL} target="_blank" rel="noreferrer">
        <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
          <path
            fill="currentColor"
            d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
          />
        </svg>
        GitHub
      </a>
      {/* noEvents + PointerEvents: the mouse uses the same pointer system as hands and
          controllers, which grabbing (@react-three/handle) needs on the desktop. */}
      <Canvas events={noEvents} camera={{ position: [0, 1.6, 0.6], fov: 60 }} onPointerDown={unlockAudio}>
        <PointerEvents />
        <XR store={store}>
          <Scenes />
        </XR>
      </Canvas>
    </>
  )
}
