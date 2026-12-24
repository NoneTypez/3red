import { describe, expect, it } from 'vitest'
import {
  extrudeProblem,
  latheClosed,
  latheOrder,
  latheProblem,
  type Point2,
  signedArea2
} from './profile'

const square: Point2[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1]
]

describe('extrudeProblem (13.3)', () => {
  it('accepts a simple polygon in either direction, convex or not', () => {
    expect(extrudeProblem(square)).toBeNull()
    expect(extrudeProblem([...square].reverse())).toBeNull()
    const arrow: Point2[] = [
      [0, 1],
      [1, 0],
      [0.5, 0],
      [0.5, -1],
      [-0.5, -1],
      [-0.5, 0],
      [-1, 0]
    ]
    expect(extrudeProblem(arrow)).toBeNull()
  })

  it('refuses a repeated neighbouring point, the last one against the first included', () => {
    expect(
      extrudeProblem([
        [0, 0],
        [0, 0],
        [1, 0],
        [0, 1]
      ])
    ).toBe('Points 1 and 2 are the same; remove one.')
    expect(extrudeProblem([...square, [0, 0]])).toBe('Points 5 and 1 are the same; remove one.')
  })

  it('refuses three neighbouring points on one line, folding back included', () => {
    expect(
      extrudeProblem([
        [0, 0],
        [0.5, 0],
        [1, 0],
        [0, 1]
      ])
    ).toBe('Point 2 lies on a straight line with its neighbours; remove it.')
    expect(
      extrudeProblem([
        [0, 0],
        [1, 0],
        [0.5, 0],
        [0, 1]
      ])
    ).toBe('Point 2 lies on a straight line with its neighbours; remove it.')
    // Decimal points that are on one line only up to rounding count too.
    expect(
      extrudeProblem([
        [0.1, 0.1],
        [0.2, 0.2],
        [0.3, 0.3],
        [0, 1]
      ])
    ).toMatch(/^Point 2 /)
  })

  it('refuses an outline that crosses or touches itself', () => {
    // A bow tie: edges 1-2 and 3-4 cross.
    expect(
      extrudeProblem([
        [0, 0],
        [1, 1],
        [1, 0],
        [0, 1]
      ])
    ).toBe('Edges 1-2 and 3-4 cross or touch; the outline must not cross itself.')
    // Point 4 sits on edge 1-2.
    expect(
      extrudeProblem([
        [0, 0],
        [2, 0],
        [2, 2],
        [1, 0],
        [0, 2]
      ])
    ).toMatch(/cross or touch/)
  })

  it('refuses outlines that are only nearly degenerate: float32 would make zero-area triangles (r1)', () => {
    // Point 2 is 1e-8 below the line through its neighbours.
    expect(
      extrudeProblem([
        [1, 1],
        [1.5, 0.99999999],
        [2, 1],
        [2, 2],
        [1, 2]
      ])
    ).toMatch(/^Point 2 lies on a straight line/)
    // Point 4 is 1e-8 above edge 1-2, outside its exact bounding box.
    expect(
      extrudeProblem([
        [0, 1],
        [2, 1],
        [2, 3],
        [1, 1.00000001],
        [0, 3]
      ])
    ).toMatch(/cross or touch/)
  })

  it('works the same at any size, and for small detail far from the origin', () => {
    const tiny = square.map(([x, y]) => [x * 1e-4, y * 1e-4] as const)
    expect(extrudeProblem(tiny)).toBeNull()
    const far = square.map(([x, y]) => [100 + x * 0.1, 100 + y * 0.1] as const)
    expect(extrudeProblem(far)).toBeNull()
  })
})

describe('signedArea2', () => {
  it('is twice the area, positive counter-clockwise', () => {
    expect(signedArea2(square)).toBe(2)
    expect(signedArea2([...square].reverse())).toBe(-2)
  })
})

describe('latheProblem (13.4)', () => {
  it('accepts closed, open and ring profiles, S-shapes and a point on the axis in the middle', () => {
    const ok: Point2[][] = [
      [
        [0, 0],
        [1, 0],
        [1, 2],
        [0, 2]
      ],
      [
        [0.5, 0],
        [1, 1]
      ],
      [
        [0, 0],
        [1, 0.5],
        [0.4, 1],
        [0.8, 1.6]
      ],
      [
        [1, 0],
        [2, 0],
        [2, 1],
        [1, 1],
        [1, 0]
      ],
      [
        [0, 0],
        [1, 1],
        [1, 2],
        [1, 3]
      ]
    ]
    for (const points of ok) expect(latheProblem(points)).toBeNull()
  })

  it('refuses a profile all on the axis, or with a repeated neighbouring point', () => {
    expect(
      latheProblem([
        [0, 0],
        [0, 1]
      ])
    ).toBe('The profile lies on the axis; move points off it.')
    expect(
      latheProblem([
        [0, 0],
        [1, 0],
        [1, 0],
        [0, 1]
      ])
    ).toBe('Points 2 and 3 are the same; remove one.')
    expect(
      latheProblem([
        [0, 0],
        [1, 0],
        [1, 1e-9],
        [0, 1]
      ])
    ).toBe('Points 2 and 3 are the same; remove one.')
  })

  it('refuses segments that cross, touch or fold back on each other', () => {
    expect(
      latheProblem([
        [0, 0],
        [1, 1],
        [1, 0],
        [0, 1]
      ])
    ).toBe('Segments 1-2 and 3-4 cross or touch; the profile must not cross itself.')
    // Touches an earlier segment with its end.
    expect(
      latheProblem([
        [0, 0],
        [2, 0],
        [2, 1],
        [1, 0]
      ])
    ).toMatch(/^Segments 1-2 and 3-4/)
    // Folds back along its neighbour.
    expect(
      latheProblem([
        [0, 0],
        [2, 0],
        [1, 0]
      ])
    ).toMatch(/^Segments 1-2 and 2-3/)
    // A ring whose last segment folds back over its first.
    expect(
      latheProblem([
        [1, 0],
        [2, 0],
        [2, 1],
        [3, 0],
        [1, 0]
      ])
    ).toMatch(/^Segments/)
  })
})

describe('latheOrder and latheClosed (13.4)', () => {
  const can: Point2[] = [
    [0, 0],
    [1, 0],
    [1, 2],
    [0, 2]
  ]

  it('keeps a profile that runs up the outside and turns one that runs down', () => {
    expect(latheOrder(can)).toBe(can)
    expect(latheOrder([...can].reverse())).toEqual(can)
  })

  it('is closed when both ends sit on the axis or the profile is a ring', () => {
    expect(latheClosed(can)).toBe(true)
    expect(latheClosed(can.slice(1))).toBe(false)
    const ring: Point2[] = [
      [1, 0],
      [2, 0],
      [2, 1],
      [1, 1],
      [1, 0]
    ]
    expect(latheClosed(ring)).toBe(true)
  })
})
