import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Text } from '@react-three/drei'
import { FONT } from '../font'
import { defaultApply, useHandle } from '@react-three/handle'
import { XRSpace, useXR, useXRPlanes } from '@react-three/xr'
import { Color, DoubleSide, Group, InstancedMesh, Object3D, Vector3 } from 'three'
import { BOX_CENTER, BOX_INNER, MATCH_LENGTH, MATCH_RADIUS } from './puzzle'

// ---------------------------------------------------------------------------
// A giant match. Grab it with a pinch, the controller grip, the trigger (ray)
// or the mouse. Moves and rotates freely while held.
// ---------------------------------------------------------------------------

export type MatchCallbacks = {
  register: (id: number, object: Object3D | null) => void
  onGrab: (id: number) => void
  /** `ends` overrides the ends read from the object (see ScreenControls' magnet). */
  onMove: (id: number, object: Object3D, ends?: [Vector3, Vector3]) => void
  onRelease: (id: number, object: Object3D, ends?: [Vector3, Vector3]) => void
}

export function MatchStick({ id, register, onGrab, onMove, onRelease }: { id: number } & MatchCallbacks) {
  const ref = useRef<Group>(null)
  const [hovered, setHovered] = useState(0)
  const [held, setHeld] = useState(false)

  useLayoutEffect(() => {
    register(id, ref.current)
    return () => register(id, null)
  }, [id, register])

  useHandle(ref, {
    scale: false,
    multitouch: false,
    // Poking with a fingertip should not drag matches around by accident. The mouse and
    // touchscreens ("screen-…" pointers) are handled by ScreenControls instead.
    filter: (event) => event.pointerType !== 'touch' && !event.pointerType.startsWith('screen-'),
    apply: (state, target) => {
      defaultApply(state, target)
      if (state.first) {
        setHeld(true)
        onGrab(id)
      }
      if (state.last) {
        setHeld(false)
        onRelease(id, target)
      } else {
        onMove(id, target)
      }
    },
  })

  const highlight = held || hovered > 0
  const stickLength = MATCH_LENGTH - 0.022
  return (
    <group ref={ref} onPointerEnter={() => setHovered((h) => h + 1)} onPointerLeave={() => setHovered((h) => Math.max(0, h - 1))}>
      {/* wooden stick along local X */}
      <mesh rotation={[0, 0, Math.PI / 2]} position={[-0.011, 0, 0]}>
        <cylinderGeometry args={[MATCH_RADIUS * 0.8, MATCH_RADIUS * 0.8, stickLength, 12]} />
        <meshStandardMaterial color={highlight ? '#ffe0a8' : '#e8c48a'} roughness={0.8} />
      </mesh>
      {/* red head */}
      <mesh position={[MATCH_LENGTH / 2 - 0.013, 0, 0]} scale={[1.6, 1, 1]}>
        <sphereGeometry args={[MATCH_RADIUS * 1.25, 16, 12]} />
        <meshStandardMaterial color={highlight ? '#ff6b5a' : '#c62f22'} roughness={0.6} emissive={highlight ? '#401010' : '#000'} />
      </mesh>
      {/* invisible, fatter grab area so small hands can catch it easily */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.022, 0.022, MATCH_LENGTH + 0.02, 8]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
    </group>
  )
}

// ---------------------------------------------------------------------------
// Board (a dark mat), the matchbox and the reset button.
// ---------------------------------------------------------------------------

export function Board() {
  return (
    <mesh position={[0.1, -0.006, -0.03]} receiveShadow>
      <boxGeometry args={[0.9, 0.012, 0.56]} />
      <meshStandardMaterial color="#262b36" roughness={0.95} />
    </mesh>
  )
}

export function MatchBox({ count, needed }: { count: number; needed: number }) {
  const wall = 0.006
  const height = 0.045
  const outerLength = BOX_INNER.length + 2 * wall
  const outerDepth = BOX_INNER.depth + 2 * wall
  const color = '#d9412b'
  return (
    <group position={BOX_CENTER}>
      <mesh position={[0, BOX_INNER.bottom / 2, 0]}>
        <boxGeometry args={[outerLength, BOX_INNER.bottom, outerDepth]} />
        <meshStandardMaterial color="#f2d16b" />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={`x${side}`} position={[(side * (outerLength - wall)) / 2, height / 2, 0]}>
          <boxGeometry args={[wall, height, outerDepth]} />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
      {[-1, 1].map((side) => (
        <mesh key={`z${side}`} position={[0, height / 2, (side * (outerDepth - wall)) / 2]}>
          <boxGeometry args={[outerLength, height, wall]} />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
      <Text font={FONT} position={[0, height / 2, outerDepth / 2 + 0.001]} fontSize={0.016} color="white">
        {`MATCHES  ${count} / ${needed}`}
      </Text>
    </group>
  )
}

export function Button3D({ label, position, onClick }: { label: string; position: [number, number, number]; onClick: () => void }) {
  const [hovered, setHovered] = useState(false)
  return (
    <mesh
      position={position}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
    >
      <boxGeometry args={[0.1, 0.04, 0.012]} />
      <meshStandardMaterial color={hovered ? '#5584ff' : '#3b6ef5'} />
      <Text font={FONT} position={[0, 0, 0.007]} fontSize={0.016} color="white">
        {label}
      </Text>
    </mesh>
  )
}

// ---------------------------------------------------------------------------
// Puts the board on the nearest scanned table (AR) and turns it towards you.
// Without a table (or on the desktop) it goes ~half a meter in front of you,
// a bit below eye level; on the desktop the camera (and its orbit) aims at it. Changing `placeKey` places it again.
// ---------------------------------------------------------------------------

const MAX_TABLE_DISTANCE = 2.5
const head = new Vector3()
const forward = new Vector3()
const candidate = new Vector3()

export function PlacedBoard({ placeKey, children }: { placeKey: number; children: ReactNode }) {
  const group = useRef<Group>(null)
  const camera = useThree((s) => s.camera)
  const get = useThree((s) => s.get)
  const inSession = useXR((s) => s.session != null)
  const tables = useXRPlanes('table')
  const tableSpaces = useRef(new Map<XRPlane, Object3D>())
  const placed = useRef(false)
  const startedAt = useRef(0)

  useEffect(() => {
    placed.current = false
    startedAt.current = performance.now()
    if (group.current) group.current.visible = false
  }, [placeKey, inSession])

  useFrame(() => {
    const board = group.current
    if (placed.current || board == null) return
    const waited = performance.now() - startedAt.current
    if (inSession && waited < 400) return // let the head pose and planes arrive

    camera.getWorldPosition(head)
    let best: Vector3 | undefined
    let bestDistance = MAX_TABLE_DISTANCE
    for (const [plane, space] of tableSpaces.current) {
      const center = polygonCenter(plane)
      space.localToWorld(candidate.copy(center))
      const distance = Math.hypot(candidate.x - head.x, candidate.z - head.z)
      if (distance < bestDistance) {
        bestDistance = distance
        best = candidate.clone()
      }
    }
    if (best == null && inSession && waited < 1500) return // tables may still be loading

    if (best == null) {
      camera.getWorldDirection(forward)
      forward.y = 0
      if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1)
      forward.normalize()
      best = head.clone().addScaledVector(forward, 0.55)
      best.y = head.y - 0.55
    }
    board.position.copy(best)
    board.position.y += 0.012 // sit on top of the table surface
    board.rotation.set(0, Math.atan2(head.x - best.x, head.z - best.z), 0)
    board.visible = true
    placed.current = true

    if (!inSession) {
      // Desktop preview: look down at the board.
      const middle = new Vector3(0.1, 0.05, -0.05).applyEuler(board.rotation).add(board.position)
      camera.position.copy(middle).add(new Vector3(0, 0.62, 0.72).applyEuler(board.rotation))
      camera.lookAt(middle)
      const controls = get().controls as unknown as { target: Vector3; update: () => void } | null
      if (controls) {
        controls.target.copy(middle)
        controls.update()
      }
    }
  })

  return (
    <>
      {tables.map((plane, i) => (
        <XRSpace
          key={i}
          space={plane.planeSpace}
          ref={(object) => {
            if (object) tableSpaces.current.set(plane, object)
            else tableSpaces.current.delete(plane)
          }}
        />
      ))}
      <group ref={group} visible={false}>
        {children}
      </group>
    </>
  )
}

function polygonCenter(plane: XRPlane) {
  const center = new Vector3()
  for (const point of plane.polygon) center.add(new Vector3(point.x, point.y, point.z))
  return center.divideScalar(Math.max(1, plane.polygon.length))
}

// ---------------------------------------------------------------------------
// Confetti burst for the win.
// ---------------------------------------------------------------------------

const CONFETTI = 150
const CONFETTI_COLORS = ['#ff5a5f', '#ffb400', '#00a699', '#3b6ef5', '#b15cff', '#ffffff'].map((c) => new Color(c))

export function Confetti({ burstKey, origin }: { burstKey: number; origin: Vector3 }) {
  const mesh = useRef<InstancedMesh>(null)
  const particles = useMemo(
    () => Array.from({ length: CONFETTI }, () => ({ position: new Vector3(), velocity: new Vector3(), spin: new Vector3() })),
    [],
  )
  const age = useRef(Infinity)
  const dummy = useMemo(() => new Object3D(), [])

  // Colors must exist before the first render so the shader is built with them.
  useLayoutEffect(() => {
    particles.forEach((_, i) => mesh.current?.setColorAt(i, CONFETTI_COLORS[i % CONFETTI_COLORS.length]))
  }, [particles])

  useEffect(() => {
    if (burstKey === 0 || mesh.current == null) return
    particles.forEach((p) => {
      p.position.copy(origin)
      const angle = Math.random() * Math.PI * 2
      const speed = 0.3 + Math.random() * 0.6
      p.velocity.set(Math.cos(angle) * speed, 1 + Math.random() * 1.2, Math.sin(angle) * speed)
      p.spin.set(Math.random() * 10, Math.random() * 10, Math.random() * 10)
    })
    age.current = 0
  }, [burstKey, origin, particles])

  useFrame((_, delta) => {
    const m = mesh.current
    if (m == null) return
    age.current += delta
    m.visible = age.current < 4
    if (!m.visible) return
    particles.forEach((p, i) => {
      p.velocity.y -= 2.5 * delta
      p.velocity.multiplyScalar(1 - 0.8 * delta)
      p.position.addScaledVector(p.velocity, delta)
      dummy.position.copy(p.position)
      dummy.rotation.set(p.spin.x * age.current, p.spin.y * age.current, p.spin.z * age.current)
      dummy.updateMatrix()
      m.setMatrixAt(i, dummy.matrix)
    })
    m.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, CONFETTI]} visible={false} raycast={() => null}>
      <planeGeometry args={[0.015, 0.025]} />
      <meshBasicMaterial side={DoubleSide} />
    </instancedMesh>
  )
}
