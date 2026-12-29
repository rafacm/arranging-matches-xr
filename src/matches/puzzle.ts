import { Quaternion, Vector3 } from 'three'

/**
 * Matchstick riddle model, independent of rendering.
 *
 * Coordinates are in "board space": the board's top surface is y = 0, the
 * player stands on the +Z side.
 *
 * Each match connects two joints. Joints shared by several matches are where
 * match heads were snapped together. A small position-based solver keeps every
 * match exactly MATCH_LENGTH long, so a structure snapped together roughly by
 * hand settles into exact equilateral triangles (and a regular tetrahedron).
 */

export const MATCH_LENGTH = 0.18
export const MATCH_RADIUS = 0.008
/** How close (m) a released match end must be to another end to snap. */
export const SNAP_RADIUS = 0.05
export const TOTAL_MATCHES = 9
export const MATCHES_TO_REMOVE = 3

export const BOX_CENTER = new Vector3(0.4, 0, 0.0)
export const BOX_INNER = { length: 0.22, depth: 0.14, bottom: 0.004 }
const BOX_DROP_HALF = new Vector3(0.15, 0.14, 0.1)
const BOX_SLOTS_PER_LAYER = 5

export type Match = { id: number; a: number; b: number; inBox: boolean; boxOrder: number }
export type Puzzle = {
  matches: Match[]
  joints: Map<number, Vector3>
  nextJointId: number
  nextBoxOrder: number
}

const X_AXIS = new Vector3(1, 0, 0)

function addJoint(p: Puzzle, position: Vector3) {
  const id = p.nextJointId++
  p.joints.set(id, position.clone())
  return id
}

function joint(p: Puzzle, id: number) {
  const position = p.joints.get(id)
  if (position == null) throw new Error(`missing joint ${id}`)
  return position
}

function getMatch(p: Puzzle, id: number) {
  const match = p.matches.find((m) => m.id === id)
  if (match == null) throw new Error(`missing match ${id}`)
  return match
}

/** The starting position: a big triangle split into 4 small ones (9 matches). */
export function createTriforce(): Puzzle {
  const L = MATCH_LENGTH
  const H = L * Math.sqrt(3) // height of the big triangle (side 2L)
  const y = MATCH_RADIUS
  const p: Puzzle = { matches: [], joints: new Map(), nextJointId: 0, nextBoxOrder: 0 }
  const p0 = addJoint(p, new Vector3(-L, y, H / 3))
  const p1 = addJoint(p, new Vector3(L, y, H / 3))
  const p2 = addJoint(p, new Vector3(0, y, (-2 * H) / 3))
  const mid = (i: number, j: number) => addJoint(p, joint(p, i).clone().add(joint(p, j)).multiplyScalar(0.5))
  const m01 = mid(p0, p1)
  const m12 = mid(p1, p2)
  const m20 = mid(p2, p0)
  const edges = [
    [p0, m01], [m01, p1], [p1, m12], [m12, p2], [p2, m20], [m20, p0], // outline
    [m01, m12], [m12, m20], [m20, m01], // inner, upside-down triangle
  ]
  edges.forEach(([a, b], id) => p.matches.push({ id, a, b, inBox: false, boxOrder: 0 }))
  return p
}

export function endpoints(p: Puzzle, matchId: number): [Vector3, Vector3] {
  const m = getMatch(p, matchId)
  return [joint(p, m.a), joint(p, m.b)]
}

/** Position (center) and rotation of a match: its local +X axis runs from end a to end b. */
export function matchTransform(p: Puzzle, matchId: number, position: Vector3, quaternion: Quaternion) {
  const [a, b] = endpoints(p, matchId)
  position.copy(a).add(b).multiplyScalar(0.5)
  const direction = b.clone().sub(a)
  if (direction.lengthSq() < 1e-12) quaternion.identity()
  else quaternion.setFromUnitVectors(X_AXIS, direction.normalize())
}

/** Endpoints of a match whose center and rotation are given (e.g. while it is held). */
export function endpointsFromTransform(position: Vector3, quaternion: Quaternion): [Vector3, Vector3] {
  const half = X_AXIS.clone().applyQuaternion(quaternion).multiplyScalar(MATCH_LENGTH / 2)
  return [position.clone().sub(half), position.clone().add(half)]
}

function removeUnusedJoints(p: Puzzle) {
  const used = new Set(p.matches.flatMap((m) => [m.a, m.b]))
  for (const id of p.joints.keys()) if (!used.has(id)) p.joints.delete(id)
}

/** Picking a match up: it gets its own joints, so nothing else moves with it. */
export function detach(p: Puzzle, matchId: number) {
  const m = getMatch(p, matchId)
  const [a, b] = endpoints(p, matchId)
  m.a = addJoint(p, a)
  m.b = addJoint(p, b)
  removeUnusedJoints(p)
}

/** Nearest joint of another match on the board within SNAP_RADIUS. */
export function nearestJoint(p: Puzzle, position: Vector3, excludeMatchId: number) {
  let best: number | undefined
  let bestDistance = SNAP_RADIUS
  for (const m of p.matches) {
    if (m.inBox || m.id === excludeMatchId) continue
    for (const id of [m.a, m.b]) {
      const distance = joint(p, id).distanceTo(position)
      if (distance < bestDistance) {
        best = id
        bestDistance = distance
      }
    }
  }
  return best
}

export function isOverBox(position: Vector3) {
  return (
    Math.abs(position.x - BOX_CENTER.x) < BOX_DROP_HALF.x &&
    Math.abs(position.z - BOX_CENTER.z) < BOX_DROP_HALF.z &&
    position.y < BOX_DROP_HALF.y
  )
}

/** Lay the matches in the box out neatly, in the order they were put in. */
function layoutBox(p: Puzzle) {
  const inBox = p.matches.filter((m) => m.inBox).sort((x, y) => x.boxOrder - y.boxOrder)
  const half = new Vector3(MATCH_LENGTH / 2, 0, 0)
  inBox.forEach((m, i) => {
    const layer = Math.floor(i / BOX_SLOTS_PER_LAYER)
    const slot = i % BOX_SLOTS_PER_LAYER
    const center = new Vector3(
      BOX_CENTER.x,
      BOX_INNER.bottom + MATCH_RADIUS + layer * 2 * MATCH_RADIUS,
      BOX_CENTER.z - BOX_INNER.depth / 2 + 0.02 + slot * 0.025,
    )
    joint(p, m.a).copy(center).sub(half)
    joint(p, m.b).copy(center).add(half)
  })
}

export type ReleaseResult = { inBox: boolean; snapped: number }

/**
 * Letting go of a match whose ends are at `endA` and `endB`. Over the box it
 * goes into the box; otherwise each end snaps to a nearby match end (if any)
 * and the structure is re-solved.
 */
export function release(p: Puzzle, matchId: number, endA: Vector3, endB: Vector3): ReleaseResult {
  const m = getMatch(p, matchId)
  const center = endA.clone().add(endB).multiplyScalar(0.5)

  if (isOverBox(center)) {
    if (!m.inBox) m.boxOrder = p.nextBoxOrder++
    m.inBox = true
    layoutBox(p)
    return { inBox: true, snapped: 0 }
  }

  const wasInBox = m.inBox
  m.inBox = false
  let ja = nearestJoint(p, endA, matchId)
  let jb = nearestJoint(p, endB, matchId)
  if (ja != null && ja === jb) {
    // Both ends near the same joint: only the closer end snaps.
    if (endA.distanceTo(joint(p, ja)) <= endB.distanceTo(joint(p, ja))) jb = undefined
    else ja = undefined
  }
  m.a = ja ?? addJoint(p, endA)
  m.b = jb ?? addJoint(p, endB)
  removeUnusedJoints(p)
  if (wasInBox) layoutBox(p)
  solve(p)
  return { inBox: false, snapped: (ja != null ? 1 : 0) + (jb != null ? 1 : 0) }
}

/**
 * Position-based solver: nudge joints until every match is MATCH_LENGTH long.
 * Joints shared by many matches are heavier, so the structure stays put and
 * the newly placed match adapts. Nothing sinks into the board.
 */
export function solve(p: Puzzle, iterations = 100) {
  const active = p.matches.filter((m) => !m.inBox && m.a !== m.b)
  const degree = new Map<number, number>()
  for (const m of active) for (const id of [m.a, m.b]) degree.set(id, (degree.get(id) ?? 0) + 1)
  // Ends lying on the table are held there by friction: they give way far less than ends in
  // the air, so fixing a joint that is a bit off moves the raised part, not the base.
  const weight = new Map<number, number>()
  for (const [id, d] of degree) weight.set(id, (joint(p, id).y <= MATCH_RADIUS + 0.002 ? 0.03 : 1) / d)
  const delta = new Vector3()
  for (let i = 0; i < iterations; i++) {
    for (const m of active) {
      const a = joint(p, m.a)
      const b = joint(p, m.b)
      delta.subVectors(b, a)
      const length = delta.length()
      if (length < 1e-9) continue
      const error = (length - MATCH_LENGTH) / length
      const wa = weight.get(m.a)!
      const wb = weight.get(m.b)!
      a.addScaledVector(delta, (error * wa) / (wa + wb))
      b.addScaledVector(delta, (-error * wb) / (wa + wb))
    }
    for (const id of degree.keys()) {
      const position = joint(p, id)
      position.y = Math.max(position.y, MATCH_RADIUS)
    }
  }
}

/** Triangles made of exactly three matches joined head to head. */
export function countTriangles(p: Puzzle) {
  const neighbors = new Map<number, Set<number>>()
  const link = (i: number, j: number) => {
    if (!neighbors.has(i)) neighbors.set(i, new Set())
    neighbors.get(i)!.add(j)
  }
  for (const m of p.matches) {
    if (m.inBox || m.a === m.b) continue
    link(m.a, m.b)
    link(m.b, m.a)
  }
  const isMatchLong = (i: number, j: number) =>
    Math.abs(joint(p, i).distanceTo(joint(p, j)) - MATCH_LENGTH) < MATCH_LENGTH * 0.15
  let count = 0
  for (const [i, ni] of neighbors) {
    for (const j of ni) {
      if (j <= i) continue
      for (const k of neighbors.get(j)!) {
        if (k <= j || !ni.has(k)) continue
        if (isMatchLong(i, j) && isMatchLong(j, k) && isMatchLong(i, k)) count++
      }
    }
  }
  return count
}

export type PuzzleStatus = { triangles: number; onBoard: number; inBox: number; solved: boolean }

export function status(p: Puzzle): PuzzleStatus {
  const inBox = p.matches.filter((m) => m.inBox).length
  const onBoard = p.matches.length - inBox
  const triangles = countTriangles(p)
  return {
    triangles,
    onBoard,
    inBox,
    solved: inBox === MATCHES_TO_REMOVE && onBoard === TOTAL_MATCHES - MATCHES_TO_REMOVE && triangles === 4,
  }
}

/**
 * Plays the solution through the same detach/release steps a hand would use:
 * three corner matches go into the box, and the three matches left hanging off
 * the middle triangle are tilted up to meet in a point. Only meant for testing
 * and the dev-console shortcut; it assumes the starting layout.
 */
export function playSolution(p: Puzzle) {
  const moveMatch = (id: number, from: Vector3, towards: Vector3) => {
    detach(p, id)
    const to = from.clone().add(towards.clone().sub(from).normalize().multiplyScalar(MATCH_LENGTH))
    release(p, id, from, to)
  }
  for (const id of [1, 3, 5]) {
    detach(p, id)
    const half = new Vector3(MATCH_LENGTH / 2, 0, 0)
    release(p, id, BOX_CENTER.clone().sub(half).setY(0.05), BOX_CENTER.clone().add(half).setY(0.05))
  }
  let tip = new Vector3(0, MATCH_RADIUS + MATCH_LENGTH * Math.sqrt(2 / 3), 0)
  for (const [id, baseMatch] of [[0, 6], [2, 7], [4, 8]]) {
    moveMatch(id, endpoints(p, baseMatch)[0].clone(), tip)
    tip = endpoints(p, id)[1].clone()
  }
}
