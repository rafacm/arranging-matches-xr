import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Billboard, Text } from '@react-three/drei'
import { XRPlaneModel, XRSpace, useXRHitTest, useXRPlanes } from '@react-three/xr'
import { DoubleSide, Group, MathUtils, Matrix4, Mesh, Object3D, Quaternion, Vector3 } from 'three'
import { REVEAL_DISTANCE, isBehindWall, noRaycast, useGuardedHover, type HoverGuard } from './shared'

export type Mode = 'plant' | 'play'
export type SurfaceHit = { position: Vector3; normal: Vector3 }

// ---------------------------------------------------------------------------
// Scanned room planes (from Space Setup). Walls are registered for the
// line-of-sight check; everything is drawn faintly in plant mode only.
// ---------------------------------------------------------------------------

const planeKeys = new WeakMap<XRPlane, number>()
let lastPlaneKey = 0
const keyOf = (plane: XRPlane) => {
  if (!planeKeys.has(plane)) planeKeys.set(plane, ++lastPlaneKey)
  return planeKeys.get(plane)!
}

export function RoomPlanes({ walls, show }: { walls: RefObject<Set<Mesh>>; show: boolean }) {
  const planes = useXRPlanes()
  return (
    <>
      {planes.map((plane) => (
        <XRSpace key={keyOf(plane)} space={plane.planeSpace}>
          <PlaneMesh plane={plane} walls={walls} show={show} />
        </XRSpace>
      ))}
    </>
  )
}

function PlaneMesh({ plane, walls, show }: { plane: XRPlane; walls: RefObject<Set<Mesh>>; show: boolean }) {
  const ref = useRef<Mesh>(null)
  const isWall = plane.semanticLabel?.toLowerCase() === 'wall'
  useEffect(() => {
    const mesh = ref.current
    if (!isWall || mesh == null) return
    walls.current.add(mesh)
    return () => {
      walls.current.delete(mesh)
    }
  }, [isWall, walls])
  return (
    <XRPlaneModel ref={ref} plane={plane} raycast={noRaycast} visible={show} renderOrder={-1}>
      <meshBasicMaterial
        color={isWall ? '#3b6ef5' : '#00a699'}
        transparent
        opacity={0.12}
        side={DoubleSide}
        depthWrite={false}
      />
    </XRPlaneModel>
  )
}

// ---------------------------------------------------------------------------
// Reticle: hit test along the right controller / hand ray against the real
// room. The latest hit is written to `hitRef` for placement.
// ---------------------------------------------------------------------------

const hitMatrix = new Matrix4()
const zAxis = new Vector3(0, 0, 1)

export function Reticle({
  space,
  hitRef,
  visible,
}: {
  space: XRSpace
  hitRef: RefObject<SurfaceHit | null>
  visible: boolean
}) {
  const ref = useRef<Group>(null)
  useXRHitTest((results, getWorldMatrix) => {
    if (results.length === 0 || !getWorldMatrix(hitMatrix, results[0])) {
      hitRef.current = null
      return
    }
    const hit = hitRef.current ?? { position: new Vector3(), normal: new Vector3() }
    hit.position.setFromMatrixPosition(hitMatrix)
    hit.normal.setFromMatrixColumn(hitMatrix, 1).normalize() // hit pose's +Y is the surface normal
    hitRef.current = hit
  }, space)

  useFrame(() => {
    const reticle = ref.current
    if (reticle == null) return
    const hit = hitRef.current
    reticle.visible = visible && hit != null
    if (hit == null) return
    reticle.position.copy(hit.position).addScaledVector(hit.normal, 0.005)
    reticle.quaternion.setFromUnitVectors(zAxis, hit.normal)
  })

  return (
    <group ref={ref} raycast={noRaycast}>
      <mesh raycast={noRaycast}>
        <ringGeometry args={[0.04, 0.055, 32]} />
        <meshBasicMaterial color="white" side={DoubleSide} />
      </mesh>
    </group>
  )
}

// ---------------------------------------------------------------------------
// A planted marker, positioned by its anchor.
//  plant mode: always visible, with a debug label (distance + line of sight)
//  play mode:  hidden until the head is within REVEAL_DISTANCE and no scanned
//              wall is in between; then it pops in and stays.
// ---------------------------------------------------------------------------

const headPosition = new Vector3()
const markerPosition = new Vector3()

export function MarkerView({
  anchor,
  label,
  color,
  mode,
  walls,
  guard,
  onDelete,
}: {
  anchor: XRAnchor
  label: number
  color: string
  mode: Mode
  walls: RefObject<Set<Mesh>>
  guard: HoverGuard
  onDelete: () => void
}) {
  const camera = useThree((s) => s.camera)
  const root = useRef<Object3D>(null)
  const body = useRef<Group>(null)
  const spinner = useRef<Mesh>(null)
  const hover = useGuardedHover(guard)
  const [revealed, setRevealed] = useState(false)
  const [collected, setCollected] = useState(false)
  const [info, setInfo] = useState({ distance: 0, blocked: false })
  const lastInfo = useRef(0)

  useEffect(() => {
    setRevealed(false)
    setCollected(false)
  }, [mode])

  useFrame((_, delta) => {
    if (root.current == null || body.current == null || spinner.current == null) return
    root.current.getWorldPosition(markerPosition)
    camera.getWorldPosition(headPosition)
    const distance = markerPosition.distanceTo(headPosition)
    const blocked = isBehindWall(headPosition, markerPosition, walls.current)
    const inSight = distance < REVEAL_DISTANCE && !blocked

    if (mode === 'play' && !revealed && inSight) setRevealed(true)
    const show = mode === 'plant' || revealed || inSight

    const target = show ? (hover.hovered ? 1.15 : 1) : 0
    const scale = MathUtils.damp(body.current.scale.x, target, 6, delta)
    body.current.scale.setScalar(scale)
    body.current.visible = scale > 0.01
    spinner.current.rotation.y += delta * (collected ? 8 : 0.8)

    const now = performance.now()
    if (now - lastInfo.current > 250) {
      lastInfo.current = now
      setInfo({ distance: Math.round(distance * 10) / 10, blocked })
    }
  })

  const status = info.blocked ? 'behind a wall' : info.distance < REVEAL_DISTANCE ? 'in sight' : 'too far'
  const caption = mode === 'plant' ? `#${label} · ${info.distance} m · ${status}` : collected ? 'Found!' : ''

  return (
    <XRSpace ref={root} space={anchor.anchorSpace}>
      <group ref={body} scale={0}>
        <mesh
          ref={spinner}
          {...hover.handlers}
          onClick={(e) => {
            e.stopPropagation()
            if (mode === 'plant') onDelete()
            else if (revealed) setCollected(true)
          }}
        >
          <boxGeometry args={[0.15, 0.15, 0.15]} />
          <meshStandardMaterial
            color={collected ? '#ffd700' : color}
            emissive={hover.hovered ? '#444' : '#000'}
            metalness={collected ? 0.8 : 0.1}
            roughness={0.3}
          />
        </mesh>
        {caption !== '' && (
          <Billboard position={[0, 0.16, 0]}>
            <Text fontSize={0.035} color="white" outlineWidth={0.003} outlineColor="black" raycast={noRaycast}>
              {caption}
            </Text>
          </Billboard>
        )}
      </group>
    </XRSpace>
  )
}

// ---------------------------------------------------------------------------
// Control panel that floats above the left controller / hand, facing you.
// Point at it with the right ray (or poke it with your right index finger).
// ---------------------------------------------------------------------------

const panelOffset = new Vector3(0, 0.17, 0)
const panelTarget = new Vector3()
const lookTarget = new Vector3()
const smoothed = new Quaternion()

export function WristPanel({ space, children }: { space: XRSpace; children: ReactNode }) {
  const camera = useThree((s) => s.camera)
  const anchorRef = useRef<Object3D>(null)
  const panel = useRef<Group>(null)
  useFrame(() => {
    if (anchorRef.current == null || panel.current == null) return
    anchorRef.current.getWorldPosition(panelTarget).add(panelOffset)
    panel.current.position.copy(panelTarget)
    smoothed.copy(panel.current.quaternion)
    panel.current.lookAt(camera.getWorldPosition(lookTarget))
    panel.current.quaternion.slerp(smoothed, 0.6) // damp jitter a little
  })
  return (
    <>
      <XRSpace ref={anchorRef} space={space} />
      <group ref={panel}>{children}</group>
    </>
  )
}

export function PanelBackground({ guard, height }: { guard: HoverGuard; height: number }) {
  const hover = useGuardedHover(guard)
  return (
    <mesh position={[0, 0, -0.002]} {...hover.handlers}>
      <planeGeometry args={[0.3, height]} />
      <meshBasicMaterial color="#111318" transparent opacity={0.85} />
    </mesh>
  )
}

export function PanelButton({
  label,
  position,
  guard,
  onClick,
  disabled = false,
}: {
  label: string
  position: [number, number, number]
  guard: HoverGuard
  onClick: () => void
  disabled?: boolean
}) {
  const hover = useGuardedHover(guard)
  return (
    <mesh
      position={position}
      {...hover.handlers}
      onClick={(e) => {
        e.stopPropagation()
        if (!disabled) onClick()
      }}
    >
      <planeGeometry args={[0.088, 0.03]} />
      <meshBasicMaterial color={disabled ? '#3a3f4a' : hover.hovered ? '#5584ff' : '#3b6ef5'} />
      <Text position={[0, 0, 0.001]} fontSize={0.011} color="white">
        {label}
      </Text>
    </mesh>
  )
}
