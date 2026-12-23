// Snapshot angles and the PNG check for render_view (task 4.6), shared by main and the window.

/** The angles the agent can look from; `three-quarter` is the default. */
export const viewAngles = [
  'three-quarter',
  'front',
  'back',
  'left',
  'right',
  'top',
  'bottom'
] as const
export type ViewAngle = (typeof viewAngles)[number]

/** The agent's verdict on its snapshot against the reference picture (compare_reference, 8.2). */
export const compareVerdicts = ['matches', 'differs'] as const
export type CompareVerdict = (typeof compareVerdicts)[number]

/** Longest compare_reference notes, in characters (as SDK_TEXT_LENGTH). */
export const NOTES_LENGTH = 500

/** Width and height of a snapshot, in pixels (owner, 2026-12-20: about 790 tokens). */
export const SNAPSHOT_SIZE = 768

/** Longest snapshot accepted, in base64 characters (about 3 MB of PNG; builder's call). */
export const SNAPSHOT_MAX_BASE64 = 4_000_000

type Vector = [number, number, number]

/** The app's default camera position (`view.ts`), which three-quarter repeats. */
const DEFAULT_POSITION: Vector = [6, 5, 8]

function normalise([x, y, z]: Vector): Vector {
  const length = Math.hypot(x, y, z)
  return [x / length, y / length, z / length]
}

/**
 * Where the snapshot camera looks from, in world space (Y up): `direction` is the unit vector from the
 * model's centre towards the camera, `up` the camera's up. Front is the +Z side, right the +X side;
 * top looks down with -Z at the top of the picture, bottom looks up with +Z at the top.
 */
export function angleCamera(angle: ViewAngle): { direction: Vector; up: Vector } {
  switch (angle) {
    case 'three-quarter':
      return { direction: normalise(DEFAULT_POSITION), up: [0, 1, 0] }
    case 'front':
      return { direction: [0, 0, 1], up: [0, 1, 0] }
    case 'back':
      return { direction: [0, 0, -1], up: [0, 1, 0] }
    case 'right':
      return { direction: [1, 0, 0], up: [0, 1, 0] }
    case 'left':
      return { direction: [-1, 0, 0], up: [0, 1, 0] }
    case 'top':
      return { direction: [0, 1, 0], up: [0, 0, -1] }
    case 'bottom':
      return { direction: [0, -1, 0], up: [0, 0, 1] }
  }
}

const PNG_START = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]

/**
 * True when `base64` is a PNG of SNAPSHOT_SIZE × SNAPSHOT_SIZE within SNAPSHOT_MAX_BASE64: the
 * signature, the IHDR chunk and its width and height are checked; the rest is left to the decoder.
 */
export function isSnapshotPng(base64: string): boolean {
  if (base64.length > SNAPSHOT_MAX_BASE64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return false
  let head: string
  try {
    // 33 bytes are 44 base64 characters: signature 8, IHDR length and type 8, width 4, height 4.
    head = atob(base64.slice(0, 44))
  } catch {
    return false
  }
  if (head.length < 24) return false
  const bytes = Array.from(head, (c) => c.charCodeAt(0))
  if (PNG_START.some((byte, i) => bytes[i] !== byte)) return false
  const view = new DataView(new Uint8Array(bytes).buffer)
  return view.getUint32(16) === SNAPSHOT_SIZE && view.getUint32(20) === SNAPSHOT_SIZE
}
