import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import {
  BOX_CENTER,
  MATCH_LENGTH,
  MATCH_RADIUS,
  createTriforce,
  detach,
  endpoints,
  playSolution,
  release,
  status,
  type Puzzle,
} from './puzzle.ts'

/** Simulates a hand: pick a match up and let go with its ends at a and b (b is forced exactly one match length from a). */
function moveMatch(p: Puzzle, id: number, a: Vector3, towards: Vector3) {
  detach(p, id)
  const b = a.clone().add(towards.clone().sub(a).normalize().multiplyScalar(MATCH_LENGTH))
  return release(p, id, a, b)
}

function putInBox(p: Puzzle, id: number) {
  detach(p, id)
  const a = BOX_CENTER.clone().add(new Vector3(-MATCH_LENGTH / 2, 0.05, 0))
  const b = BOX_CENTER.clone().add(new Vector3(MATCH_LENGTH / 2, 0.05, 0))
  return release(p, id, a, b)
}

const jitter = (v: Vector3, amount: number) =>
  v.clone().add(new Vector3((Math.random() - 0.5) * amount, (Math.random() - 0.5) * amount, (Math.random() - 0.5) * amount))

test('the starting position has 4 triangles with 9 matches', () => {
  const p = createTriforce()
  assert.deepEqual(status(p), { triangles: 4, onBoard: 9, inBox: 0, solved: false })
})

test('picking a match up and putting it back where it was changes nothing', () => {
  const p = createTriforce()
  const [a, b] = endpoints(p, 6).map((v) => v.clone())
  detach(p, 6)
  release(p, 6, jitter(a, 0.02), jitter(b, 0.02))
  assert.equal(status(p).triangles, 4)
})

test('matches dropped over the box count as removed', () => {
  const p = createTriforce()
  assert.equal(putInBox(p, 0).inBox, true)
  assert.equal(putInBox(p, 1).inBox, true)
  // matches 0 and 1 belong to two different corner triangles
  assert.deepEqual(status(p), { triangles: 2, onBoard: 7, inBox: 2, solved: false })
})

test('removing the 3 inner matches leaves no small triangle (flat dead end)', () => {
  const p = createTriforce()
  for (const id of [6, 7, 8]) putInBox(p, id)
  assert.deepEqual(status(p), { triangles: 0, onBoard: 6, inBox: 3, solved: false })
})

test('a match can be taken back out of the box', () => {
  const p = createTriforce()
  const [a, b] = endpoints(p, 6).map((v) => v.clone())
  putInBox(p, 6) // part of the middle triangle and one corner triangle
  assert.equal(status(p).triangles, 2)
  detach(p, 6)
  release(p, 6, a, b)
  assert.deepEqual(status(p), { triangles: 4, onBoard: 9, inBox: 0, solved: false })
})

test('lifting three matches into a pyramid solves the riddle, even with shaky hands', () => {
  for (let run = 0; run < 50; run++) {
    const p = createTriforce()
    // Keep the inner, upside-down triangle (matches 6, 7, 8) as the base and
    // remove one match from each corner.
    for (const id of [1, 3, 5]) putInBox(p, id)
    assert.equal(status(p).triangles, 1)

    // Matches 0, 2, 4 are each still attached to a corner of the base at one
    // end. Tilt each one up so its free end points at the apex.
    const y = MATCH_RADIUS
    const apex = new Vector3(0, y + MATCH_LENGTH * Math.sqrt(2 / 3), 0)
    const base = { 0: endpoints(p, 6)[0], 2: endpoints(p, 7)[0], 4: endpoints(p, 8)[0] } as const
    const baseBefore = Object.values(base).map((v) => v.clone())
    let tip = jitter(apex, 0.04)
    for (const id of [0, 2, 4] as const) {
      const corner = base[id].clone()
      const result = moveMatch(p, id, jitter(corner, 0.03), jitter(tip, 0.02))
      assert.ok(result.snapped >= 1, 'bottom end snaps to the base')
      tip = endpoints(p, id)[1].clone()
    }

    const s = status(p)
    assert.deepEqual(s, { triangles: 4, onBoard: 6, inBox: 3, solved: true }, `run ${run}`)
    for (const id of [0, 2, 4, 6, 7, 8]) {
      const [a, b] = endpoints(p, id)
      assert.ok(Math.abs(a.distanceTo(b) - MATCH_LENGTH) < 0.002, 'every match keeps its length')
    }
    // The apex sits exactly above the middle of the (possibly slightly shifted) base.
    const corners = Object.values(base)
    const middle = corners[0].clone().add(corners[1]).add(corners[2]).divideScalar(3)
    const up = corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0])).normalize()
    if (up.y < 0) up.negate()
    const ideal = middle.add(up.multiplyScalar(MATCH_LENGTH * Math.sqrt(2 / 3)))
    assert.ok(tip.distanceTo(ideal) < 0.002, 'regular tetrahedron')
    assert.ok(tip.y > apex.y - 0.03, 'the pyramid points up')
    corners.forEach((v, i) => assert.ok(v.distanceTo(baseBefore[i]) < 0.03, 'the base barely moves'))
  }
})

test('six flat matches never make 4 triangles', () => {
  const p = createTriforce()
  for (const id of [0, 1, 2]) putInBox(p, id)
  assert.equal(status(p).solved, false)
  assert.ok(status(p).triangles < 4)
})

test('the scripted solution (dev console shortcut) solves it', () => {
  const p = createTriforce()
  playSolution(p)
  assert.deepEqual(status(p), { triangles: 4, onBoard: 6, inBox: 3, solved: true })
})

test('joining a raised end that is a few centimeters out of reach (mouse magnet) keeps the base on the table', () => {
  const p = createTriforce()
  for (const id of [1, 3, 5]) putInBox(p, id)
  const baseCorner = (match: number) => endpoints(p, match)[0].clone()
  const [c6, c7, c8] = [baseCorner(6), baseCorner(7), baseCorner(8)]
  const centroid = c6.clone().add(c7).add(c8).divideScalar(3)
  // Two matches lean towards a point well behind the true apex...
  const offApex = centroid.clone().add(new Vector3(0, MATCH_LENGTH * 0.75, -0.05))
  moveMatch(p, 2, c7, offApex)
  moveMatch(p, 4, c8, endpoints(p, 2)[1])
  // ...and the third is dropped right onto their tip, though it is too far away for its length.
  const tip = endpoints(p, 4)[1].clone()
  assert.ok(Math.abs(tip.distanceTo(c6) - MATCH_LENGTH) > 0.02, 'the tip should start out of reach')
  detach(p, 0)
  release(p, 0, c6, tip)
  assert.equal(status(p).solved, true)
  for (const corner of [c6, c7, c8]) {
    const moved = p.matches.flatMap((m) => endpoints(p, m.id)).filter((e) => e.distanceTo(corner) < 0.04)
    assert.ok(moved.length > 0, 'base corner still there')
    for (const e of moved) assert.ok(e.y < MATCH_RADIUS + 0.004, `base corner lifted to ${(e.y * 100).toFixed(1)} cm`)
  }
})
