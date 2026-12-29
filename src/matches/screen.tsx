import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { MOUSE, Matrix4, Object3D, Raycaster, Ray, TOUCH, Vector2, Vector3 } from 'three'
import { MATCH_LENGTH, MATCH_RADIUS, endpointsFromTransform, type Puzzle } from './puzzle'
import type { MatchCallbacks } from './parts'

// ---------------------------------------------------------------------------
// Mouse and touchscreen controls for the puzzle outside a headset:
//  - drag the middle of a match: slide it across the table, at its height
//  - drag near an end: swing that end around the other one (stand it up)
//  - drag the background (or right-drag anywhere): look around; wheel: zoom
// Hands and controllers keep using @react-three/handle in MatchStick.
// ---------------------------------------------------------------------------

const X_AXIS = new Vector3(1, 0, 0)
/** Grabbing further than this from the middle swings the match instead of sliding it. */
const END_ZONE = MATCH_LENGTH / 4
/** A swung end aims at another match's end when the pointer passes this close to it. */
const MAGNET = 0.035
/** How far off a match's length such an end may be; the solver makes up the difference. */
const MAX_STRETCH = MATCH_LENGTH * 0.6

type Drag = { id: number; object: Object3D; pointerId: number } & (
  | { kind: 'slide'; height: number; offset: Vector3 }
  | { kind: 'swing'; pivot: Vector3; end: Vector3; grabbedB: boolean; aimed?: [Vector3, Vector3] }
)

type Props = { puzzle: { current: Puzzle }; objects: { current: Map<number, Object3D> } } & Omit<MatchCallbacks, 'register'>

export function ScreenControls({ puzzle, objects, onGrab, onMove, onRelease }: Props) {
  const camera = useThree((s) => s.camera)
  const canvas = useThree((s) => s.gl.domElement)
  const get = useThree((s) => s.get)

  useEffect(() => {
    // The canvas parent's capture phase runs before the scene's pointer events and the
    // orbit controls (both listen on the canvas), so a grabbed match can keep them out.
    const host = canvas.parentElement ?? canvas
    const raycaster = new Raycaster()
    const ndc = new Vector2()
    const toLocal = new Matrix4()
    let drag: Drag | undefined

    const rayFrom = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      return raycaster
    }
    const setControlsEnabled = (enabled: boolean) => {
      const controls = get().controls as unknown as { enabled: boolean } | null
      if (controls) controls.enabled = enabled
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || drag) return
      const entries = [...objects.current.entries()]
      const hit = rayFrom(e).intersectObjects(entries.map(([, o]) => o), true)[0]
      const entry = hit && entries.find(([, o]) => isAncestor(o, hit.object))
      if (!entry) return // background: leave it to the orbit controls
      e.stopPropagation()
      e.preventDefault()

      const [id, object] = entry
      const board = object.parent!
      const alongMatch = object.worldToLocal(hit.point.clone()).x
      const grabbed = board.worldToLocal(hit.point.clone())
      onGrab(id)
      if (Math.abs(alongMatch) > END_ZONE) {
        const [a, b] = endpointsFromTransform(object.position, object.quaternion)
        const grabbedB = alongMatch > 0
        drag = { id, object, pointerId: e.pointerId, kind: 'swing', pivot: grabbedB ? a : b, end: grabbedB ? b : a, grabbedB }
      } else {
        drag = { id, object, pointerId: e.pointerId, kind: 'slide', height: grabbed.y, offset: object.position.clone().sub(grabbed) }
      }
      setControlsEnabled(false)
      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', onPointerUp)
      window.addEventListener('pointercancel', onPointerUp)
    }

    const onPointerMove = (e: PointerEvent) => {
      if (drag == null || e.pointerId !== drag.pointerId) return
      const { object } = drag
      // The pointer ray in the board's own coordinates, where the puzzle lives.
      const ray = rayFrom(e).ray.clone().applyMatrix4(toLocal.copy(object.parent!.matrixWorld).invert())

      if (drag.kind === 'slide') {
        const t = (drag.height - ray.origin.y) / ray.direction.y
        if (!(t > 0 && t < 20)) return // pointing above the horizon
        const point = ray.at(t, new Vector3())
        object.position.set(point.x + drag.offset.x, object.position.y, point.z + drag.offset.z)
      } else {
        // Over another match's end: aim at it, even if it is a bit out of reach. Releasing
        // joins the two exactly and the solver evens the lengths out.
        const target = magnetTarget(puzzle.current, drag.id, ray, drag.pivot)
        const end = target ?? pointOnSphere(ray, drag.pivot, MATCH_LENGTH, drag.end)
        if (end.y < MATCH_RADIUS) keepAboveTable(end, drag.pivot)
        if (!target) drag.end.copy(end)
        const [a, b] = drag.grabbedB ? [drag.pivot.clone(), end] : [end, drag.pivot.clone()]
        drag.aimed = target ? [a, b] : undefined
        object.position.copy(a).add(b).multiplyScalar(0.5)
        object.quaternion.setFromUnitVectors(X_AXIS, b.clone().sub(a).normalize())
      }
      onMove(drag.id, object, drag.kind === 'swing' ? drag.aimed : undefined)
    }

    const stopListening = () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
    }

    const onPointerUp = (e: PointerEvent) => {
      if (drag == null || e.pointerId !== drag.pointerId) return
      const { id, object } = drag
      const aimed = drag.kind === 'swing' ? drag.aimed : undefined
      drag = undefined
      stopListening()
      setControlsEnabled(true)
      onRelease(id, object, aimed)
    }

    host.addEventListener('pointerdown', onPointerDown, { capture: true })
    return () => {
      host.removeEventListener('pointerdown', onPointerDown, { capture: true })
      stopListening()
      setControlsEnabled(true)
    }
  }, [camera, canvas, get, puzzle, objects, onGrab, onMove, onRelease])

  return (
    <OrbitControls
      makeDefault
      enablePan={false}
      rotateSpeed={0.6}
      minDistance={0.3}
      maxDistance={2}
      maxPolarAngle={Math.PI * 0.47} // stay above the table
      mouseButtons={{ LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }}
      touches={{ ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_ROTATE }}
    />
  )
}

/** The end of another match on the board nearest the pointer ray, if it is close and reachable. */
function magnetTarget(p: Puzzle, matchId: number, ray: Ray, pivot: Vector3) {
  let best: Vector3 | undefined
  let bestDistance = MAGNET
  for (const m of p.matches) {
    if (m.inBox || m.id === matchId) continue
    for (const id of [m.a, m.b]) {
      const joint = p.joints.get(id)!
      const reach = joint.distanceTo(pivot)
      // Not the corner it pivots on, nor so far off that the match would have to stretch a lot.
      if (reach < MATCH_LENGTH / 2 || Math.abs(reach - MATCH_LENGTH) > MAX_STRETCH) continue
      const distance = ray.distanceToPoint(joint)
      if (distance < bestDistance) {
        bestDistance = distance
        best = joint.clone()
      }
    }
  }
  return best
}

function isAncestor(ancestor: Object3D, object: Object3D | null) {
  for (let o = object; o; o = o.parent) if (o === ancestor) return true
  return false
}

/**
 * Where the ray meets the sphere around `center`. Of the two crossings, the one
 * nearest `previous` keeps the motion continuous; a miss takes the sphere's edge.
 */
function pointOnSphere(ray: Ray, center: Vector3, radius: number, previous: Vector3) {
  const toOrigin = ray.origin.clone().sub(center)
  const b = toOrigin.dot(ray.direction)
  const disc = b * b - (toOrigin.lengthSq() - radius * radius)
  if (disc < 0) {
    const closest = ray.at(-b, new Vector3())
    return closest.sub(center).setLength(radius).add(center)
  }
  const s = Math.sqrt(disc)
  const candidates = [-b - s, -b + s].filter((t) => t > 0).map((t) => ray.at(t, new Vector3()))
  if (candidates.length === 0) return previous.clone()
  return candidates.reduce((best, p) => (p.distanceTo(previous) < best.distanceTo(previous) ? p : best))
}

/** Lowers a swung end onto the table surface while keeping the match's length. */
function keepAboveTable(end: Vector3, pivot: Vector3) {
  const dy = MATCH_RADIUS - pivot.y
  const horizontal = Math.sqrt(Math.max(0, MATCH_LENGTH * MATCH_LENGTH - dy * dy))
  const dir = new Vector3(end.x - pivot.x, 0, end.z - pivot.z)
  if (dir.lengthSq() < 1e-12) dir.set(1, 0, 0)
  dir.setLength(horizontal)
  end.set(pivot.x + dir.x, MATCH_RADIUS, pivot.z + dir.z)
}
