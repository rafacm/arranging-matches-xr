import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Text } from '@react-three/drei'
import {
  useRequestXRAnchor,
  useXR,
  useXRInputSourceEvent,
  useXRInputSourceState,
  useXRMeshes,
  useXRPlanes,
} from '@react-three/xr'
import { Mesh, Quaternion, Vector3 } from 'three'
import {
  MARKER_COLORS,
  errorMessage,
  loadSaved,
  saveAll,
  sleep,
  type SavedMarker,
} from './shared'
import {
  MarkerView,
  PanelBackground,
  PanelButton,
  Reticle,
  RoomPlanes,
  WristPanel,
  type Mode,
  type SurfaceHit,
} from './parts'

/**
 * Two-room anchor test.
 *
 * Plant mode: aim the right controller / hand at a real surface and pull the
 * trigger / pinch to plant a marker. It is saved as a persistent anchor, so it
 * should come back at the same physical spot in every later AR session.
 *
 * Play mode: markers stay hidden until you are within a few meters AND no
 * scanned wall is between you and the marker.
 */

type MarkerStatus = 'searching' | 'found' | 'not found' | 'session only'
type Marker = SavedMarker & { status: MarkerStatus; anchor?: XRAnchor; error?: string }

// restorePersistentAnchor must only be called once per UUID per session (React
// StrictMode runs effects twice in dev), so share the pending promises.
const restoring = new WeakMap<XRSession, Map<string, Promise<XRAnchor>>>()
function restoreOnce(session: XRSession, uuid: string) {
  let pending = restoring.get(session)
  if (pending == null) restoring.set(session, (pending = new Map()))
  let promise = pending.get(uuid)
  if (promise == null) {
    promise = session.restorePersistentAnchor!(uuid)
    pending.set(uuid, promise)
    promise.catch(() => pending.delete(uuid))
  }
  return promise
}

const identity = new Quaternion()

export function AnchorTest() {
  const session = useXR((s) => s.session)!
  const persistence = typeof session.restorePersistentAnchor === 'function'

  const [mode, setMode] = useState<Mode>('plant')
  const [message, setMessage] = useState(
    persistence ? 'Aim at a surface and pull the trigger / pinch.' : 'Persistent anchors are NOT supported here.',
  )
  const [markers, setMarkers] = useState<Marker[]>(() =>
    loadSaved().map((m) => ({ ...m, status: persistence ? 'searching' : 'not found' })),
  )
  const [roomCaptureUsed, setRoomCaptureUsed] = useState(false)

  const markersRef = useRef(markers)
  markersRef.current = markers
  const modeRef = useRef(mode)
  modeRef.current = mode
  const hit = useRef<SurfaceHit | null>(null)
  const walls = useRef(new Set<Mesh>())
  const hoverGuard = useRef(0)

  const update = useCallback((uuid: string, patch: Partial<Marker>) => {
    setMarkers((all) => all.map((m) => (m.uuid === uuid ? { ...m, ...patch } : m)))
  }, [])

  // Restore saved anchors. The Quest only finds an anchor once it recognizes
  // the area around it, so keep retrying the ones that fail.
  useEffect(() => {
    if (!persistence) return
    let cancelled = false
    const stillSaved = (uuid: string) => loadSaved().some((m) => m.uuid === uuid)
    const restore = async (uuid: string) => {
      while (!cancelled && stillSaved(uuid)) {
        try {
          const anchor = await restoreOnce(session, uuid)
          if (!cancelled) update(uuid, { status: 'found', anchor, error: undefined })
          return
        } catch (e) {
          if (cancelled) return
          update(uuid, { status: 'not found', error: errorMessage(e) })
          await sleep(4000)
        }
      }
    }
    for (const m of loadSaved()) void restore(m.uuid)
    return () => {
      cancelled = true
    }
  }, [session, persistence, update])

  // --- Placing ---------------------------------------------------------------
  const requestAnchor = useRequestXRAnchor()

  const place = useCallback(
    async (position: Vector3) => {
      const anchor = await requestAnchor({ relativeTo: 'world', worldPosition: position, worldQuaternion: identity })
      if (anchor == null) {
        setMessage('Could not create an anchor.')
        return
      }
      const label = Math.max(0, ...markersRef.current.map((m) => m.label)) + 1
      const color = MARKER_COLORS[(label - 1) % MARKER_COLORS.length]

      let uuid: string | undefined
      let error = 'persistence not supported'
      for (let attempt = 0; attempt < 3 && uuid == null && anchor.requestPersistentHandle; attempt++) {
        try {
          uuid = await anchor.requestPersistentHandle()
        } catch (e) {
          error = errorMessage(e)
          await sleep(500)
        }
      }

      if (uuid != null) {
        saveAll([...loadSaved(), { uuid, label, color }])
        setMarkers((all) => [...all, { uuid: uuid!, label, color, status: 'found', anchor }])
        setMessage(`Planted and saved marker #${label}.`)
      } else {
        const localId = `session-${label}-${Date.now()}`
        setMarkers((all) => [...all, { uuid: localId, label, color, status: 'session only', anchor, error }])
        setMessage(`Marker #${label} placed but NOT saved (${error}).`)
      }
    },
    [requestAnchor],
  )

  useXRInputSourceEvent(
    'all',
    'select',
    (e) => {
      if (e.inputSource.handedness !== 'right' || modeRef.current !== 'plant') return
      if (hoverGuard.current > 0) return // the ray is on a button or marker: that click handles it
      const surface = hit.current
      if (surface == null) {
        setMessage('No surface under the ray. Aim at a wall, floor or table.')
        return
      }
      void place(surface.position.clone().addScaledVector(surface.normal, 0.1))
    },
    [place],
  )

  // --- Deleting -------------------------------------------------------------
  const remove = useCallback(
    async (marker: Marker) => {
      setMarkers((all) => all.filter((m) => m.uuid !== marker.uuid))
      saveAll(loadSaved().filter((m) => m.uuid !== marker.uuid))
      marker.anchor?.delete()
      if (marker.status === 'session only') return
      try {
        await session.deletePersistentAnchor?.(marker.uuid)
        setMessage(`Deleted marker #${marker.label}.`)
      } catch (e) {
        setMessage(`Deleted #${marker.label} locally; Quest said: ${errorMessage(e)}`)
      }
    },
    [session],
  )

  const clearAll = useCallback(async () => {
    const uuids = new Set([...(session.persistentAnchors ?? []), ...loadSaved().map((m) => m.uuid)])
    for (const m of markersRef.current) m.anchor?.delete()
    setMarkers([])
    saveAll([])
    let failed = 0
    for (const uuid of uuids) {
      try {
        await session.deletePersistentAnchor?.(uuid)
      } catch {
        failed++
      }
    }
    setMessage(`Cleared ${uuids.size} anchor(s)${failed ? `, ${failed} could not be deleted` : ''}.`)
  }, [session])

  const scanRoom = useCallback(async () => {
    if (typeof session.initiateRoomCapture !== 'function') {
      setMessage('Room scan from the browser is not supported. Use Settings > Space Setup.')
      return
    }
    setRoomCaptureUsed(true) // allowed once per session
    try {
      await session.initiateRoomCapture()
      setMessage('Room scan finished.')
    } catch (e) {
      setMessage(`Room scan failed: ${errorMessage(e)}`)
    }
  }, [session])

  // --- Inputs & room data ---------------------------------------------------
  const rightController = useXRInputSourceState('controller', 'right')
  const rightHand = useXRInputSourceState('hand', 'right')
  const leftController = useXRInputSourceState('controller', 'left')
  const leftHand = useXRInputSourceState('hand', 'left')
  const right = rightController ?? rightHand
  const left = leftController ?? leftHand

  const planes = useXRPlanes()
  const meshes = useXRMeshes()
  const wallCount = planes.filter((p) => p.semanticLabel?.toLowerCase() === 'wall').length

  const count = (status: MarkerStatus) => markers.filter((m) => m.status === status).length
  const lines = [
    mode === 'plant'
      ? 'PLANT MODE  ·  right trigger / pinch: plant  ·  click a marker: delete'
      : 'PLAY MODE  ·  walk around and find the hidden markers!',
    `Markers: ${markers.length}  ·  found ${count('found')}  ·  searching ${count('searching')}  ·  not found ${count('not found')}  ·  session only ${count('session only')}`,
    `Room: ${wallCount} walls  ·  ${planes.length} planes  ·  ${meshes.length} meshes  ·  persistence ${persistence ? 'yes' : 'NO'}`,
    message,
  ]

  return (
    <>
      <ambientLight intensity={0.8} />
      <directionalLight position={[1, 3, 2]} intensity={1.5} />

      <RoomPlanes walls={walls} show={mode === 'plant'} />

      {right != null && (
        <Reticle
          key={right.type}
          space={right.inputSource.targetRaySpace}
          hitRef={hit}
          visible={mode === 'plant'}
        />
      )}

      <Suspense fallback={null}>
        {markers.map(
          (m) =>
            m.anchor != null && (
              <MarkerView
                key={m.uuid}
                anchor={m.anchor}
                label={m.label}
                color={m.color}
                mode={mode}
                walls={walls}
                guard={hoverGuard}
                onDelete={() => void remove(m)}
              />
            ),
        )}

        {left != null && (
          <WristPanel key={left.type} space={left.inputSource.gripSpace ?? left.inputSource.targetRaySpace}>
            <PanelBackground guard={hoverGuard} height={0.2} />
            <Text
              position={[-0.14, 0.09, 0]}
              anchorX="left"
              anchorY="top"
              fontSize={0.0095}
              lineHeight={1.5}
              maxWidth={0.28}
              color="white"
            >
              {lines.join('\n')}
            </Text>
            <PanelButton
              label={mode === 'plant' ? 'Play mode' : 'Plant mode'}
              position={[-0.096, -0.07, 0]}
              guard={hoverGuard}
              onClick={() => setMode((m) => (m === 'plant' ? 'play' : 'plant'))}
            />
            <PanelButton
              label={roomCaptureUsed ? 'Scanned' : 'Scan room'}
              position={[0, -0.07, 0]}
              guard={hoverGuard}
              disabled={roomCaptureUsed}
              onClick={() => void scanRoom()}
            />
            <PanelButton label="Clear all" position={[0.096, -0.07, 0]} guard={hoverGuard} onClick={() => void clearAll()} />
          </WristPanel>
        )}
      </Suspense>
    </>
  )
}
