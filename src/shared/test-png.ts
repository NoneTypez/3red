// Test helper (not used by the app): the start of a PNG of a given size, as base64.

/** A PNG signature and IHDR chunk header for `width` × `height`, plus `padding` zero bytes. */
export function pngHeader(width: number, height: number, padding = 0): string {
  const bytes = new Uint8Array(33 + padding)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82])
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return btoa(String.fromCharCode(...bytes))
}
