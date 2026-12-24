// Checks of the 2D profiles that extrude (13.3) and lathe (13.4) build from. Pure: the scene
// schema refuses a bad profile and add_primitive tells the agent why, before any triangle exists.

export type Point2 = readonly [number, number]

const cross = (o: Point2, a: Point2, b: Point2) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

/** Twice the signed area of the closed polygon (shoelace); positive when counter-clockwise. */
export function signedArea2(points: readonly Point2[]): number {
  let sum = 0
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]
    sum += p[0] * q[1] - q[0] * p[1]
  })
  return sum
}

/**
 * Below this, a cross or dot product counts as zero. Scaled to the profile and to its distance from
 * the origin, and far above float32 rounding: the mesh stores positions as float32, where a point
 * that is only nearly on a line still makes a zero-area triangle (review r1).
 */
function tolerance(points: readonly Point2[]): number {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  const far = Math.max(...points.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))))
  // float32 moves a point by about 6e-8 of its distance from the origin: a cross product by that
  // times the profile size. Scaling by size x far keeps small detail far out acceptable.
  return 1e-6 * size * Math.max(size, far)
}

const dot = (o: Point2, a: Point2, b: Point2) =>
  (a[0] - o[0]) * (b[0] - o[0]) + (a[1] - o[1]) * (b[1] - o[1])

/** Whether segments ab and cd cross or touch (collinear overlap included). */
function segmentsMeet(a: Point2, b: Point2, c: Point2, d: Point2, eps: number): boolean {
  const d1 = cross(a, b, c)
  const d2 = cross(a, b, d)
  const d3 = cross(c, d, a)
  const d4 = cross(c, d, b)
  const side = (v: number) => (Math.abs(v) <= eps ? 0 : Math.sign(v))
  const [s1, s2, s3, s4] = [side(d1), side(d2), side(d3), side(d4)]
  if (s1 * s2 < 0 && s3 * s4 < 0) return true
  // r, already on the line pq within tolerance, lies between p and q (with the same slack).
  const within = (p: Point2, q: Point2, r: Point2) => dot(p, q, r) >= -eps && dot(q, p, r) >= -eps
  return (
    (s1 === 0 && within(a, b, c)) ||
    (s2 === 0 && within(a, b, d)) ||
    (s3 === 0 && within(c, d, a)) ||
    (s4 === 0 && within(c, d, b))
  )
}

/**
 * Why a closed polygon cannot be extruded, or null: a repeated or collinear neighbouring point
 * (it would make a zero-area triangle), zero area, or edges that cross or touch.
 */
export function extrudeProblem(points: readonly Point2[]): string | null {
  const n = points.length
  const at = (i: number) => points[(i + n) % n]
  const eps = tolerance(points)
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i), at(i + 1)]
    if (p[0] === q[0] && p[1] === q[1]) {
      return `Points ${i + 1} and ${((i + 1) % n) + 1} are the same; remove one.`
    }
  }
  for (let i = 0; i < n; i++) {
    if (Math.abs(cross(at(i - 1), at(i), at(i + 1))) <= eps) {
      return `Point ${i + 1} lies on a straight line with its neighbours; remove it.`
    }
  }
  for (let i = 0; i < n; i++) {
    // Neighbouring edges share a point and, not being collinear, meet only there.
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      if (segmentsMeet(at(i), at(i + 1), at(j), at(j + 1), eps)) {
        return `Edges ${i + 1}-${i + 2} and ${j + 1}-${((j + 1) % n) + 1} cross or touch; the outline must not cross itself.`
      }
    }
  }
  // A simple polygon has area; this catches a sliver thinner than rounding.
  if (Math.abs(signedArea2(points)) <= eps) return 'The profile has no area.'
  return null
}
