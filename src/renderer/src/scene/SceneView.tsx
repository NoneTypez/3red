import { useEffect, useRef } from 'react'
import type { ThreeRedApi } from '../../../shared/ipc'
import type { SceneDocument } from '../../../shared/scene'
import { createSceneView, type SceneView as View } from './view'

/**
 * 3D view filling its positioned parent of a SceneDocument; re-syncs whenever the document changes.
 * A new `viewKey` (the open conversation) drops the owner's camera move, so the new model is framed.
 * With `onRenderRequest` it answers main's snapshot requests (render_view, 4.6).
 * `liveStep` is the id of the run's current feed step, null when no run is live (4.7): while it is set,
 * scene changes animate and the shapes they touch glow until the step changes. The first document and
 * the first one after a `viewKey` change are shown at once.
 * `selected` is the id of the object to outline (4.8), null for none.
 */
export function SceneView({
  document,
  viewKey = null,
  label,
  onRenderRequest,
  liveStep = null,
  selected = null
}: {
  document: SceneDocument
  viewKey?: string | null
  label: string
  onRenderRequest?: ThreeRedApi['onRenderRequest']
  liveStep?: number | null
  selected?: string | null
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewRef = useRef<View | null>(null)
  const liveStepRef = useRef(liveStep)
  /** The viewKey of the last document shown; undefined before the first one. */
  const shownKeyRef = useRef<string | null | undefined>(undefined)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const view = createSceneView(canvas)
    viewRef.current = view
    return () => {
      view.dispose()
      viewRef.current = null
    }
  }, [])

  // Declared before the document effect, so on a switch the reset runs first.
  useEffect(() => {
    if (viewKey !== null) viewRef.current?.resetView()
  }, [viewKey])

  // Declared before the document effect: the old step's glow fades before a new step's change lights.
  useEffect(() => {
    if (liveStepRef.current !== null && liveStepRef.current !== liveStep) viewRef.current?.endGlow()
    liveStepRef.current = liveStep
  }, [liveStep])

  useEffect(() => {
    const sameKey = shownKeyRef.current === viewKey
    shownKeyRef.current = viewKey
    viewRef.current?.setDocument(document, liveStepRef.current !== null && sameKey)
  }, [document, viewKey])

  // Declared after the document effect: a new document clears and redraws the outline on its own.
  useEffect(() => {
    viewRef.current?.select(selected)
  }, [selected])

  // The request carries main's current scene: the store → effect path may still be one step behind.
  useEffect(() => {
    if (!onRenderRequest) return
    return onRenderRequest(async (request) => {
      const view = viewRef.current
      if (!view) throw new Error('The 3D view is not ready')
      view.setDocument(request.document, liveStepRef.current !== null)
      return view.snapshot(request.angle)
    })
  }, [onRenderRequest])

  return (
    <canvas
      ref={canvasRef}
      aria-label={label}
      data-selected={selected ?? undefined}
      className="absolute inset-0 block size-full"
    />
  )
}
