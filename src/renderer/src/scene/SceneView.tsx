import { useEffect, useRef } from 'react'
import type { SceneDocument } from '../../../shared/scene'
import { createSceneView, type SceneView as View } from './view'

/** 3D view filling its positioned parent of a SceneDocument; re-syncs whenever the document changes. */
export function SceneView({ document, label }: { document: SceneDocument; label: string }) {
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

  useEffect(() => {
    viewRef.current?.setDocument(document)
  }, [document])

  return <canvas ref={canvasRef} aria-label={label} className="absolute inset-0 block size-full" />
}
