import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Text } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { FONT, FONT_BOLD } from '../font'
import { useXR } from '@react-three/xr'
import { Mesh, Object3D, Vector3 } from 'three'
import {
  MATCHES_TO_REMOVE,
  createTriforce,
  detach,
  endpointsFromTransform,
  matchTransform,
  nearestJoint,
  playSolution,
  release,
  status,
} from './puzzle'
import { Board, Button3D, Confetti, MatchBox, MatchStick, PlacedBoard } from './parts'
import { ScreenControls } from './screen'
import { playDrop, playSnap, playWin } from './sounds'

/**
 * The matchstick riddle: 9 matches form 4 small triangles. Remove 3 matches
 * (drop them in the box) and still make 4 equal triangles. Answer: stand the
 * remaining 6 up into a pyramid (tetrahedron).
 */

const HINTS: [afterMs: number, text: string][] = [
  [120_000, 'Hint: who says the matches have to stay flat?'],
  [240_000, 'Hint: try building a pyramid. A pyramid on a triangle has 4 faces!'],
]
const CONFETTI_ORIGIN = new Vector3(0, 0.2, -0.02)

export function MatchPuzzle() {
  const inSession = useXR((s) => s.session != null)
  const puzzle = useRef(createTriforce())
  const objects = useRef(new Map<number, Object3D>())
  const previews = useRef<(Mesh | null)[]>([null, null])

  const [version, setVersion] = useState(0)
  const [placeKey, setPlaceKey] = useState(0)
  const [startedAt, setStartedAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  const [burst, setBurst] = useState(0)
  const wasSolved = useRef(false)

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const info = useMemo(() => status(puzzle.current), [version])

  // Puzzle model -> 3D objects, after every change.
  useLayoutEffect(() => {
    for (const m of puzzle.current.matches) {
      const object = objects.current.get(m.id)
      if (object) matchTransform(puzzle.current, m.id, object.position, object.quaternion)
    }
  }, [version])

  useEffect(() => {
    if (info.solved && !wasSolved.current) {
      playWin()
      setBurst((b) => b + 1)
    }
    wasSolved.current = info.solved
  }, [info.solved])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [])

  const register = useCallback((id: number, object: Object3D | null) => {
    if (object == null) {
      objects.current.delete(id)
      return
    }
    objects.current.set(id, object)
    matchTransform(puzzle.current, id, object.position, object.quaternion)
  }, [])

  const onGrab = useCallback((id: number) => detach(puzzle.current, id), [])

  // While a match is held, show where its ends would snap.
  const onMove = useCallback((id: number, object: Object3D, ends?: [Vector3, Vector3]) => {
    ;(ends ?? endpointsFromTransform(object.position, object.quaternion)).forEach((end, i) => {
      const preview = previews.current[i]
      if (preview == null) return
      const target = nearestJoint(puzzle.current, end, id)
      preview.visible = target != null
      if (target != null) preview.position.copy(puzzle.current.joints.get(target)!)
    })
  }, [])

  const onRelease = useCallback((id: number, object: Object3D, ends?: [Vector3, Vector3]) => {
    previews.current.forEach((preview) => preview && (preview.visible = false))
    const [a, b] = ends ?? endpointsFromTransform(object.position, object.quaternion)
    const result = release(puzzle.current, id, a, b)
    if (result.inBox) playDrop()
    else if (result.snapped > 0) playSnap()
    setVersion((v) => v + 1)
  }, [])

  const reset = useCallback(() => {
    puzzle.current = createTriforce()
    wasSolved.current = false
    setVersion((v) => v + 1)
    setStartedAt(Date.now())
    setPlaceKey((k) => k + 1)
  }, [])

  // Dev only: run solveMatchPuzzle() in the browser console to preview the win.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as { solveMatchPuzzle?: () => void }
    w.solveMatchPuzzle = () => {
      playSolution(puzzle.current)
      setVersion((v) => v + 1)
    }
    return () => void delete w.solveMatchPuzzle
  }, [])

  // Dev only: matchScreenPositions() gives each match's ends and middle in CSS pixels,
  // for driving the puzzle with scripted mouse drags.
  const camera = useThree((s) => s.camera)
  const canvas = useThree((s) => s.gl.domElement)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as { matchScreenPositions?: () => unknown }
    w.matchScreenPositions = () => {
      const rect = canvas.getBoundingClientRect()
      const toScreen = (local: Vector3, parent: Object3D) => {
        const v = parent.localToWorld(local.clone()).project(camera)
        return [Math.round(((v.x + 1) / 2) * rect.width), Math.round(((1 - v.y) / 2) * rect.height)]
      }
      return puzzle.current.matches.map((m) => {
        const object = objects.current.get(m.id)!
        const [a, b] = endpointsFromTransform(object.position, object.quaternion)
        const mid = object.position
        return { id: m.id, inBox: m.inBox, a: toScreen(a, object.parent!), b: toScreen(b, object.parent!), mid: toScreen(mid, object.parent!), heights: [a.y, b.y].map((y) => Math.round(y * 1000)) }
      })
    }
    return () => void delete w.matchScreenPositions
  }, [camera, canvas])

  const hint = HINTS.filter(([after]) => now - startedAt >= after).at(-1)?.[1]
  const message = info.solved
    ? 'You did it! The pyramid has 4 equal triangles.'
    : (hint ??
      (inSession
        ? 'Pinch or grip a match to pick it up. Drop 3 matches into the box.'
        : 'Drag a match to move it, or drag one of its ends to stand it up. Drop 3 matches into the box. Drag the background to look around.'))

  return (
    <>
      {!inSession && <color attach="background" args={['#111318']} />}
      <ambientLight intensity={0.8} />
      <directionalLight position={[1, 3, 2]} intensity={1.6} />
      {!inSession && <ScreenControls puzzle={puzzle} objects={objects} onGrab={onGrab} onMove={onMove} onRelease={onRelease} />}

      <PlacedBoard placeKey={placeKey}>
        <Board />
        {puzzle.current.matches.map((m) => (
          <MatchStick key={m.id} id={m.id} register={register} onGrab={onGrab} onMove={onMove} onRelease={onRelease} />
        ))}
        {[0, 1].map((i) => (
          <mesh key={i} ref={(mesh) => void (previews.current[i] = mesh)} visible={false} raycast={() => null}>
            <sphereGeometry args={[0.016, 16, 12]} />
            <meshBasicMaterial color="#ffe14d" transparent opacity={0.75} depthTest={false} />
          </mesh>
        ))}

        <Suspense fallback={null}>
          <MatchBox count={info.inBox} needed={MATCHES_TO_REMOVE} />
          <Button3D label="Reset" position={[0.4, 0.025, 0.19]} onClick={reset} />
          <group position={[0.08, 0.22, -0.3]}>
            <Text font={FONT_BOLD} position={[0, 0.08, 0]} fontSize={0.024} maxWidth={0.85} textAlign="center" color="white">
              Remove 3 matches and still make 4 equal triangles!
            </Text>
            <Text font={FONT} position={[0, 0.045, 0]} fontSize={0.018} color="#aab4c3">
              {`Triangles: ${info.triangles}   ·   On the table: ${info.onBoard}   ·   In the box: ${info.inBox}`}
            </Text>
            <Text
              font={info.solved ? FONT_BOLD : FONT}
              fontSize={info.solved ? 0.028 : 0.017}
              maxWidth={0.85}
              textAlign="center"
              color={info.solved ? '#ffd700' : '#7fd1b9'}
            >
              {message}
            </Text>
          </group>
        </Suspense>

        <Confetti burstKey={burst} origin={CONFETTI_ORIGIN} />
      </PlacedBoard>
    </>
  )
}
