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
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { emptyScene, type SceneDocument } from '../../../shared/scene'
import { angleCamera, SNAPSHOT_SIZE, type ViewAngle } from '../../../shared/view'
import { createAnimator } from './animator'
import { easeOut, sceneMotion } from './motion'
import { setOutline } from './outline'
import { syncScene } from './sync'

export interface SceneView {
  /**
   * Show `doc`. live (a run's step changed the scene, 4.7): fade, glide and glow over the DESIGN.md
   * motion tokens; otherwise at once.
   */
  setDocument(doc: SceneDocument, live?: boolean): void
  /** The current step ended or changed: the live glow fades out. */
  endGlow(): void
  /** Forget the owner's camera move and frame the current model again (a new conversation). */
  resetView(): void
  /**
   * A SNAPSHOT_SIZE square PNG (base64, no data-URL prefix) of the shapes from `angle`, framed to fit,
   * with its own camera (render_view, 4.6). The owner's camera and the visible view stay as they are.
   * Throws when there are no shapes.
   */
  snapshot(angle: ViewAngle): string
  /** Outline the object with this id (a group: every shape inside it); null clears. */
  select(id: string | null): void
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

/** Where the camera is and what it looks at. */
export interface CameraPlace {
  position: Vector3
  target: Vector3
}

/**
 * The camera's glide to a new framing over scene-move (4.7). `at(now)` gives the place to show, the
 * exact destination once the glide has ended, then null (idle). The owner grabbing the camera cancels it,
 * so it never pulls the view back.
 */
export function cameraGlide() {
  let glide: { from: CameraPlace; to: CameraPlace; start: number } | null = null
  return {
    start(from: CameraPlace, to: CameraPlace, now: number) {
      glide = {
        from: { position: from.position.clone(), target: from.target.clone() },
        to: { position: to.position.clone(), target: to.target.clone() },
        start: now
      }
    },
    at(now: number): CameraPlace | null {
      if (!glide) return null
      const t = sceneMotion.move <= 0 ? 1 : easeOut((now - glide.start) / sceneMotion.move)
      const { from, to } = glide
      if (t >= 1) glide = null
      return {
        position: new Vector3().lerpVectors(from.position, to.position, t),
        target: new Vector3().lerpVectors(from.target, to.target, t)
      }
    },
    cancel() {
      glide = null
    }
  }
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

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
  const glide = cameraGlide()
  controls.addEventListener('start', () => {
    framing.userMoved()
    glide.cancel()
  })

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
  // Removed shapes fade out here (4.7): outside `objects`, so they are never framed or snapshotted.
  const leaving = new Group()
  scene.add(grid, objects, leaving)
  const animator = createAnimator(objects, leaving, { reducedMotion })

  const outlineResolution = new Vector2()
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas
    if (width === 0 || height === 0) return
    outlineResolution.set(width, height)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    frame(false)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  // Hoisted: resize calls it before this line runs.
  function frame(sceneChange: boolean, live = false) {
    // Empty groups (task 4.4) have no size: only meshes count. Framed on the final shapes, not on
    // where a glide is now (4.7).
    const bounds = animator.settled(() => new Box3().setFromObject(objects))
    const mode = framing.next(bounds.isEmpty(), sceneChange)
    if (mode === 'keep') return
    const to: CameraPlace = { position: DEFAULT_POSITION.clone(), target: new Vector3() }
    if (mode === 'fit') {
      const sphere = bounds.getBoundingSphere(new Sphere())
      // Keep the direction the camera has, or is gliding to.
      const heading = glide.at(performance.now()) ?? {
        position: camera.position,
        target: controls.target
      }
      const direction = heading.position.clone().sub(heading.target).normalize()
      const distance = frameDistance(sphere.radius, camera.fov, camera.aspect)
      to.target.copy(sphere.center)
      to.position.copy(sphere.center).addScaledVector(direction, distance)
    }
    if (live && !reducedMotion()) {
      glide.start({ position: camera.position, target: controls.target }, to, performance.now())
      return
    }
    glide.cancel()
    controls.target.copy(to.target)
    camera.position.copy(to.position)
  }

  const renderOwnerView = () => {
    const { near, far } = fogRange(camera.position.distanceTo(controls.target))
    fog.near = near
    fog.far = far
    renderer.render(scene, camera)
  }
  renderer.setAnimationLoop(() => {
    const now = performance.now()
    animator.tick(now)
    const place = glide.at(now)
    if (place) {
      controls.target.copy(place.target)
      camera.position.copy(place.position)
    }
    controls.update()
    renderOwnerView()
  })

  let selected: string | null = null

  const snapshotCamera = new PerspectiveCamera(50, 1, 0.1, 1000)
  /**
   * One JS task: resize the drawing buffer (not the CSS box), render, read it, restore, and render
   * the owner's view again. The page is composited after the task, so nothing flickers, and the
   * buffer is read before it is cleared, so preserveDrawingBuffer is not needed (design, 4.6).
   */
  function snapshot(angle: ViewAngle): string {
    // The final scene, never a frame of a fade or a glide (4.7); the owner's view is drawn again after
    // the in-flight values are back.
    try {
      return animator.settled(() => snapshotSettled(angle))
    } finally {
      renderOwnerView()
    }
  }

  function snapshotSettled(angle: ViewAngle): string {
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
    // The outline is a view aid, not part of the model: keep it out of the snapshot.
    setOutline(objects, null, outlineResolution)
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
      setOutline(objects, selected, outlineResolution)
    }
  }

  return {
    setDocument(doc, live = false) {
      // Lines are not synced like meshes: clear them so they never ride into a fading-out group.
      setOutline(objects, null, outlineResolution)
      animator.apply(doc, live, performance.now())
      setOutline(objects, selected, outlineResolution)
      frame(true, live)
    },
    endGlow() {
      animator.endGlow(performance.now())
    },
    resetView() {
      framing.reset()
      glide.cancel()
      frame(false)
    },
    snapshot,
    select(id) {
      selected = id
      setOutline(objects, id, outlineResolution)
    },
    dispose() {
      renderer.setAnimationLoop(null)
      observer.disconnect()
      controls.dispose()
      animator.dispose()
      setOutline(objects, null, outlineResolution)
      syncScene(objects, emptyScene)
      grid.dispose()
      environment.dispose()
      renderer.dispose()
    }
  }
}
