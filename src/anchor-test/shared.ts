import { useEffect, useRef, useState, type RefObject } from 'react'
import { Mesh, Raycaster, Vector3, type Intersection } from 'three'

// ---------------------------------------------------------------------------
// Saved markers (localStorage). The anchor itself is stored by the Quest; we
// only remember its UUID plus what to show there.
// ---------------------------------------------------------------------------

export type SavedMarker = { uuid: string; label: number; color: string }

const STORAGE_KEY = 'the-quest:markers'

export function loadSaved(): SavedMarker[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
  } catch {
    return []
  }
}

export function saveAll(markers: SavedMarker[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(markers))
}

export const MARKER_COLORS = ['#ff5a5f', '#ffb400', '#00a699', '#3b6ef5', '#b15cff', '#ff8fd0']

/** How close (meters) a kid must be before a hidden marker appears in play mode. */
export const REVEAL_DISTANCE = 3

export function errorMessage(e: unknown) {
  return e instanceof Error ? `${e.name}: ${e.message}` : String(e)
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// ---------------------------------------------------------------------------
// Hover guard. A trigger pull / pinch fires both the XR "select" event (which
// places a marker) and a click on whatever the ray points at. While any ray is
// over a button or marker, the counter is > 0 and placement is skipped.
// ---------------------------------------------------------------------------

export type HoverGuard = RefObject<number>

export function useGuardedHover(guard: HoverGuard) {
  const [count, setCount] = useState(0)
  const local = useRef(0)
  useEffect(
    () => () => {
      guard.current -= local.current
    },
    [guard],
  )
  return {
    hovered: count > 0,
    handlers: {
      onPointerEnter: () => {
        local.current++
        guard.current++
        setCount(local.current)
      },
      onPointerLeave: () => {
        if (local.current === 0) return
        local.current--
        guard.current--
        setCount(local.current)
      },
    },
  }
}

// ---------------------------------------------------------------------------
// Line of sight: is there a scanned wall between the head and a marker?
// Wall meshes keep a no-op `raycast` so XR pointers pass through them, so we
// call Mesh.prototype.raycast directly here.
// ---------------------------------------------------------------------------

const raycaster = new Raycaster()
const direction = new Vector3()
const hits: Intersection[] = []

export function isBehindWall(from: Vector3, to: Vector3, walls: Iterable<Mesh>) {
  direction.subVectors(to, from)
  const distance = direction.length()
  if (distance < 0.2) return false
  raycaster.set(from, direction.divideScalar(distance))
  raycaster.near = 0
  raycaster.far = distance - 0.15 // ignore the wall a marker may be stuck on
  for (const wall of walls) {
    hits.length = 0
    Mesh.prototype.raycast.call(wall, raycaster, hits)
    if (hits.length > 0) return true
  }
  return false
}

export function noRaycast() {}
