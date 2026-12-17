import { Suspense, useState } from 'react'
import { type ThreeEvent } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
import { Grid, OrbitControls, Text } from '@react-three/drei'
import { FONT } from './font'

const COLORS = ['#ff5a5f', '#ffb400', '#00a699', '#3b6ef5', '#b15cff']

type Log = (msg: string) => void

function describe(e: ThreeEvent<PointerEvent | MouseEvent>, target: string) {
  const type = 'pointerType' in e ? String(e.pointerType) : 'mouse'
  return `${type} click on ${target}`
}

function useHover() {
  // Several pointers (two hands, two controllers) can hover at once, so count them.
  const [count, setCount] = useState(0)
  return {
    hovered: count > 0,
    handlers: {
      onPointerEnter: () => setCount((c) => c + 1),
      onPointerLeave: () => setCount((c) => Math.max(0, c - 1)),
    },
  }
}

type CubeProps = { position: [number, number, number]; name: string; startColor: number; log: Log }

function ColorCube({ position, name, startColor, log }: CubeProps) {
  const [index, setIndex] = useState(startColor)
  const { hovered, handlers } = useHover()
  return (
    <mesh
      position={position}
      scale={hovered ? 1.15 : 1}
      {...handlers}
      onClick={(e) => {
        e.stopPropagation()
        setIndex((i) => (i + 1) % COLORS.length)
        log(describe(e, name))
      }}
    >
      <boxGeometry args={[0.2, 0.2, 0.2]} />
      <meshStandardMaterial color={COLORS[index]} emissive={hovered ? '#333' : '#000'} />
    </mesh>
  )
}

function CounterSphere({ position, log }: { position: [number, number, number]; log: Log }) {
  const [count, setCount] = useState(0)
  const { hovered, handlers } = useHover()
  return (
    <group position={position}>
      <mesh
        {...handlers}
        onClick={(e) => {
          e.stopPropagation()
          setCount((c) => c + 1)
          log(describe(e, 'sphere'))
        }}
      >
        <sphereGeometry args={[0.12, 32, 32]} />
        <meshStandardMaterial color={hovered ? '#ffffff' : '#cfd8e3'} metalness={0.3} roughness={0.3} />
      </mesh>
      <Text font={FONT} position={[0, 0.22, 0]} fontSize={0.06} color="white" anchorY="bottom">
        {`clicks: ${count}`}
      </Text>
    </group>
  )
}

export function HelloScene() {
  const inSession = useXR((s) => s.session != null)
  const [last, setLast] = useState('nothing yet')

  return (
    <>
      <color attach="background" args={['#111318']} />
      <Grid infiniteGrid cellColor="#2a2f3a" sectionColor="#3b6ef5" fadeDistance={20} />

      <ambientLight intensity={0.6} />
      <directionalLight position={[2, 4, 2]} intensity={1.5} />

      {!inSession && <OrbitControls target={[0, 1.2, -0.8]} />}

      <Suspense fallback={null}>
        <Text font={FONT} position={[0, 1.75, -1.2]} fontSize={0.1} color="white">
          Hello, WebXR!
        </Text>
        <Text font={FONT} position={[0, 1.6, -1.2]} fontSize={0.04} color="#aab4c3" maxWidth={1.2} textAlign="center">
          Pull the trigger, pinch, or poke the objects with your finger
        </Text>
        <Text font={FONT} position={[0, 0.95, -0.8]} fontSize={0.04} color="#7fd1b9">
          {`last: ${last}`}
        </Text>

        <ColorCube position={[-0.35, 1.2, -0.8]} name="left cube" startColor={0} log={setLast} />
        <CounterSphere position={[0, 1.2, -0.8]} log={setLast} />
        <ColorCube position={[0.35, 1.2, -0.8]} name="right cube" startColor={3} log={setLast} />
      </Suspense>
    </>
  )
}
