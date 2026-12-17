import { Canvas } from '@react-three/fiber'
import { XR, createXRStore, useXR } from '@react-three/xr'
import { HelloScene } from './HelloScene'
import { AnchorTest } from './anchor-test/AnchorTest'

// Hands and controllers are rendered by default. Each one gets pointers:
//  - controllers: a ray (pull the trigger to click) and a grab pointer
//  - hands: a ray (pinch to click), a grab pointer and a touch pointer (poke with your index finger)
// Anchors, hit testing and plane/mesh detection are requested by default too.
// In dev on a desktop browser without WebXR, a Quest 3 emulator is injected automatically.
const store = createXRStore()

const sessionIds = new WeakMap<XRSession, number>()
let lastSessionId = 0
function sessionId(session: XRSession) {
  if (!sessionIds.has(session)) sessionIds.set(session, ++lastSessionId)
  return sessionIds.get(session)!
}

function Scenes() {
  const mode = useXR((s) => s.mode)
  const session = useXR((s) => s.session)
  // AR (passthrough) runs the anchor test; VR and the desktop show the hello-world scene.
  // Keyed by session so all anchor state starts fresh with every AR session.
  if (mode === 'immersive-ar' && session != null) {
    return <AnchorTest key={sessionId(session)} />
  }
  return <HelloScene />
}

export function App() {
  return (
    <>
      <div className="buttons">
        <button onClick={() => store.enterVR()}>Enter VR</button>
        <button onClick={() => store.enterAR()}>Enter AR</button>
      </div>
      <Canvas camera={{ position: [0, 1.6, 0.6], fov: 60 }}>
        <XR store={store}>
          <Scenes />
        </XR>
      </Canvas>
    </>
  )
}
