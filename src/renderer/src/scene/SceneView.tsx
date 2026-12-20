import { useEffect, useRef } from 'react'
import type { ThreeRedApi } from '../../../shared/ipc'
import type { SceneDocument } from '../../../shared/scene'
import { createSceneView, type SceneView as View } from './view'

/**
 * 3D view filling its positioned parent of a SceneDocument; re-syncs whenever the document changes.
 * A new `viewKey` (the open conversation) drops the owner's camera move, so the new model is framed.
 * With `onRenderRequest` it answers main's snapshot requests (render_view, 4.6).
 */
export function SceneView({
  document,
  viewKey = null,
  label,
  onRenderRequest
}: {
  document: SceneDocument
  viewKey?: string | null
  label: string
  onRenderRequest?: ThreeRedApi['onRenderRequest']
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewRef = useRef<View | null>(null)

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

  useEffect(() => {
    viewRef.current?.setDocument(document)
  }, [document])

  // The request carries main's current scene: the store → effect path may still be one step behind.
  useEffect(() => {
    if (!onRenderRequest) return
    return onRenderRequest(async (request) => {
      const view = viewRef.current
      if (!view) throw new Error('The 3D view is not ready')
      view.setDocument(request.document)
      return view.snapshot(request.angle)
    })
  }, [onRenderRequest])

  return <canvas ref={canvasRef} aria-label={label} className="absolute inset-0 block size-full" />
}
