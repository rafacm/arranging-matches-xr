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
