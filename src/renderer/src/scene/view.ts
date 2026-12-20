import {
  Box3,
  Color,
  DirectionalLight,
  Fog,
  GridHelper,
  Group,
  HemisphereLight,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Sphere,
  Vector3,
  WebGLRenderer
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { emptyScene, type SceneDocument } from '../../../shared/scene'
import { angleCamera, SNAPSHOT_SIZE, type ViewAngle } from '../../../shared/view'
import { syncScene } from './sync'

export interface SceneView {
  setDocument(doc: SceneDocument): void
  /** Forget the owner's camera move and frame the current model again (a new conversation). */
  resetView(): void
  /**
   * A SNAPSHOT_SIZE square PNG (base64, no data-URL prefix) of the shapes from `angle`, framed to fit,
   * with its own camera (render_view, 4.6). The owner's camera and the visible view stay as they are.
   * Throws when there are no shapes.
   */
  snapshot(angle: ViewAngle): string
  dispose(): void
}

/**
 * DESIGN.md tones (tokens.test.ts keeps them equal): the viewport below the ground, grid lines in
 * surface tone with hairline centre lines, quiet like the mockup B floor.
 */
export const sceneColors = {
  background: '#17181a',
  gridCenterLine: '#3a3c42',
  gridLine: '#2b2d31'
} as const

/**
 * Light intensities (task 4.3), tuned by eye on screenshots: the neutral room environment gives
 * metals something to reflect; sun and sky keep the low-poly faces readable.
 */
export const sceneLights = {
  environment: 0.4,
  sky: 0.8,
  sun: 2
} as const

/** Where the camera looks from before any framing: above and to the front right. */
const DEFAULT_POSITION = new Vector3(6, 5, 8)
/**
 * Framed objects take about half the view, as the chest in mockup B (its bounding sphere spans
 * 1 / FRAME_MARGIN of the narrower field of view). Tuned by eye against the mockup.
 */
const FRAME_MARGIN = 1.6
/** Smallest framed radius, so one tiny object does not fill the view. */
const MIN_RADIUS = 0.5

/**
 * Camera distance that fits a sphere of `radius` with FRAME_MARGIN to spare, for a vertical
 * field of view `fovDegrees` and an `aspect` (width / height); the narrower axis decides.
 */
export function frameDistance(radius: number, fovDegrees: number, aspect: number): number {
  const vertical = (fovDegrees * Math.PI) / 360
  const horizontal = Math.atan(Math.tan(vertical) * aspect)
  const half = Math.min(vertical, horizontal)
  return (Math.max(radius, MIN_RADIUS) * FRAME_MARGIN) / Math.sin(half)
}

/**
 * Fog range for a camera `distance` from its target: the floor grid fades out towards the
 * horizon, as in mockup B (objects ignore fog, see sync.ts).
 */
export function fogRange(distance: number): { near: number; far: number } {
  return { near: distance * 0.8, far: distance * 2 }
}

/** What the camera does after a change: default view, fit the model, or keep the owner's view. */
export type FrameMode = 'default' | 'fit' | 'keep'

/**
 * Camera framing rules (task 3.8): the view frames the model on each change until the owner moves
 * it; a scene that becomes empty or a reset (a new conversation) hands the view back.
 */
export function createFraming() {
  let ownView = false
  return {
    userMoved() {
      ownView = true
    },
    reset() {
      ownView = false
    },
    /** Decide after a scene change (`sceneChange`) or a resize of a scene that is `empty` or not. */
    next(empty: boolean, sceneChange: boolean): FrameMode {
      if (empty && sceneChange) ownView = false
      if (ownView) return 'keep'
      return empty ? 'default' : 'fit'
    }
  }
}

/** The 3D view (task 1.5): renderer, camera, lights, grid and orbit controls on the given canvas. */
export function createSceneView(canvas: HTMLCanvasElement): SceneView {
  const renderer = new WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

  const scene = new Scene()
  scene.background = new Color(sceneColors.background)
  // The grid fades into the viewport tone towards the horizon, as the floor in mockup B.
  const fog = new Fog(sceneColors.background)
  scene.fog = fog

  const camera = new PerspectiveCamera(50, 1, 0.1, 1000)
  camera.position.copy(DEFAULT_POSITION)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  const framing = createFraming()
  controls.addEventListener('start', () => framing.userMoved())

  // Without an environment a metal reflects nothing and renders black (seen live in 4.3).
  // The room and the PMREM render target hold GPU memory renderer.dispose() does not free.
  const pmrem = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const environment = pmrem.fromScene(room, 0.04)
  room.dispose()
  pmrem.dispose()
  scene.environment = environment.texture
  scene.environmentIntensity = sceneLights.environment

  const sun = new DirectionalLight(0xffffff, sceneLights.sun)
  sun.position.set(5, 10, 7)
  scene.add(new HemisphereLight(0xffffff, 0x444444, sceneLights.sky), sun)

  const grid = new GridHelper(20, 20, sceneColors.gridCenterLine, sceneColors.gridLine)
  const objects = new Group()
  scene.add(grid, objects)

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas
    if (width === 0 || height === 0) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    frame(false)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  // Hoisted: resize calls it before this line runs.
  function frame(sceneChange: boolean) {
    // Empty groups (task 4.4) have no size: only meshes count.
    const bounds = new Box3().setFromObject(objects)
    const mode = framing.next(bounds.isEmpty(), sceneChange)
    if (mode === 'keep') return
    if (mode === 'default') {
      controls.target.set(0, 0, 0)
      camera.position.copy(DEFAULT_POSITION)
      return
    }
    const sphere = bounds.getBoundingSphere(new Sphere())
    const direction = camera.position.clone().sub(controls.target).normalize()
    const distance = frameDistance(sphere.radius, camera.fov, camera.aspect)
    controls.target.copy(sphere.center)
    camera.position.copy(sphere.center).addScaledVector(direction, distance)
  }

  const renderOwnerView = () => {
    const { near, far } = fogRange(camera.position.distanceTo(controls.target))
    fog.near = near
    fog.far = far
    renderer.render(scene, camera)
  }
  renderer.setAnimationLoop(() => {
    controls.update()
    renderOwnerView()
  })

  const snapshotCamera = new PerspectiveCamera(50, 1, 0.1, 1000)
  /**
   * One JS task: resize the drawing buffer (not the CSS box), render, read it, restore, and render
   * the owner's view again. The page is composited after the task, so nothing flickers, and the
   * buffer is read before it is cleared, so preserveDrawingBuffer is not needed (design, 4.6).
   */
  function snapshot(angle: ViewAngle): string {
    const bounds = new Box3().setFromObject(objects)
    if (bounds.isEmpty()) throw new Error('The scene has no shapes to show')
    const sphere = bounds.getBoundingSphere(new Sphere())
    const { direction, up } = angleCamera(angle)
    const distance = frameDistance(sphere.radius, snapshotCamera.fov, 1)
    snapshotCamera.up.set(...up)
    snapshotCamera.position.copy(sphere.center).addScaledVector(new Vector3(...direction), distance)
    snapshotCamera.lookAt(sphere.center)
    snapshotCamera.updateProjectionMatrix()
    const { near, far } = fogRange(distance)

    const pixelRatio = renderer.getPixelRatio()
    const { width, height } = canvas
    try {
      renderer.setPixelRatio(1)
      renderer.setSize(SNAPSHOT_SIZE, SNAPSHOT_SIZE, false)
      fog.near = near
      fog.far = far
      renderer.render(scene, snapshotCamera)
      return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '')
    } finally {
      renderer.setPixelRatio(pixelRatio)
      // Drawing-buffer size back in CSS pixels; setSize multiplies by the pixel ratio again.
      renderer.setSize(width / pixelRatio, height / pixelRatio, false)
      renderOwnerView()
    }
  }

  return {
    setDocument(doc) {
      syncScene(objects, doc)
      frame(true)
    },
    resetView() {
      framing.reset()
      frame(false)
    },
    snapshot,
    dispose() {
      renderer.setAnimationLoop(null)
      observer.disconnect()
      controls.dispose()
      syncScene(objects, emptyScene)
      grid.dispose()
      environment.dispose()
      renderer.dispose()
    }
  }
}
