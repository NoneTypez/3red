import {
  Color,
  DirectionalLight,
  GridHelper,
  Group,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { emptyScene, type SceneDocument } from '../../../shared/scene'
import { syncScene } from './sync'

export interface SceneView {
  setDocument(doc: SceneDocument): void
  dispose(): void
}

// Placeholder look until the stage 2 mockup sets the palette: neutral greys.
const BACKGROUND = '#1e1f22'
const GRID_CENTER_LINE = '#6b6f76'
const GRID_LINE = '#3a3d42'

/** The 3D view (task 1.5): renderer, camera, lights, grid and orbit controls on the given canvas. */
export function createSceneView(canvas: HTMLCanvasElement): SceneView {
  const renderer = new WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

  const scene = new Scene()
  scene.background = new Color(BACKGROUND)

  const camera = new PerspectiveCamera(50, 1, 0.1, 1000)
  camera.position.set(6, 5, 8)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true

  const sun = new DirectionalLight(0xffffff, 2)
  sun.position.set(5, 10, 7)
  scene.add(new HemisphereLight(0xffffff, 0x444444, 1.5), sun)

  const grid = new GridHelper(20, 20, GRID_CENTER_LINE, GRID_LINE)
  const objects = new Group()
  scene.add(grid, objects)

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas
    if (width === 0 || height === 0) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  renderer.setAnimationLoop(() => {
    controls.update()
    renderer.render(scene, camera)
  })

  return {
    setDocument: (doc) => syncScene(objects, doc),
    dispose() {
      renderer.setAnimationLoop(null)
      observer.disconnect()
      controls.dispose()
      syncScene(objects, emptyScene)
      grid.dispose()
      renderer.dispose()
    }
  }
}
