import { useEffect, useRef } from 'react'
import type { SceneDocument } from '../../../shared/scene'
import { createSceneView, type SceneView as View } from './view'

/**
 * 3D view filling its positioned parent of a SceneDocument; re-syncs whenever the document changes.
 * A new `viewKey` (the open conversation) drops the owner's camera move, so the new model is framed.
 */
export function SceneView({
  document,
  viewKey = null,
  label
}: {
  document: SceneDocument
  viewKey?: string | null
  label: string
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

  return <canvas ref={canvasRef} aria-label={label} className="absolute inset-0 block size-full" />
}
