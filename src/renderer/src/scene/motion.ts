/**
 * DESIGN.md `motion:` tokens in ms (tokens.test.ts keeps them equal): how long the 3D view takes to fade
 * an added shape in, a removed one out, to glide a change, and to fade the live glow (task 4.7).
 */
export const sceneMotion = {
  enter: 250,
  exit: 200,
  move: 250,
  glow: 150
} as const

/**
 * The live glow on the shapes the current step changed: the indigo token as emissive colour. The strength
 * was tuned by eye on live screenshots (design/compare/live-visualization): at 0.35 a red shape read pink
 * and a grey one blue; at 0.12 the changed shapes still stand out and keep their own colour.
 */
export const sceneGlow = {
  color: '#7c8cf8',
  strength: 0.12
} as const

/** Ease-out cubic, the curve of every UI and 3D transition in DESIGN.md; t is clamped to [0, 1]. */
export function easeOut(t: number): number {
  const clamped = Math.min(1, Math.max(0, t))
  return 1 - (1 - clamped) ** 3
}

/** Eased progress at `now` of a tween that started at `start`; 1 at once when it has no duration. */
export function tweenProgress(now: number, start: number, duration: number): number {
  if (duration <= 0) return 1
  return easeOut((now - start) / duration)
}
