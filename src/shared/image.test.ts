import { describe, expect, it } from 'vitest'
import { IMAGE_BYTES, imageFileSchema, promptImageSchema, sniffImageType } from './image'

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])
const gif = new TextEncoder().encode('GIF89a')
const webp = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')

describe('sniffImageType', () => {
  it('names each supported type by its first bytes', () => {
    expect(sniffImageType(png)).toBe('image/png')
    expect(sniffImageType(jpeg)).toBe('image/jpeg')
    expect(sniffImageType(gif)).toBe('image/gif')
    expect(sniffImageType(webp)).toBe('image/webp')
  })

  it('refuses anything else', () => {
    expect(sniffImageType(new TextEncoder().encode('%PDF-1.7'))).toBeNull()
    expect(sniffImageType(new TextEncoder().encode('RIFF\0\0\0\0WAVE'))).toBeNull()
    expect(sniffImageType(new Uint8Array())).toBeNull()
  })
})

describe('promptImageSchema', () => {
  it('takes bytes of the type they name', () => {
    expect(promptImageSchema.safeParse({ mediaType: 'image/png', bytes: png }).success).toBe(true)
  })

  it('refuses bytes of another type, too many bytes and extra fields', () => {
    expect(promptImageSchema.safeParse({ mediaType: 'image/jpeg', bytes: png }).success).toBe(false)
    const big = new Uint8Array(IMAGE_BYTES + 1)
    big.set(png)
    expect(promptImageSchema.safeParse({ mediaType: 'image/png', bytes: big }).success).toBe(false)
    expect(
      promptImageSchema.safeParse({ mediaType: 'image/png', bytes: png, name: 'a.png' }).success
    ).toBe(false)
    expect(promptImageSchema.safeParse({ mediaType: 'image/bmp', bytes: png }).success).toBe(false)
  })
})

describe('imageFileSchema', () => {
  const id = '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'
  const other = '7d9e2f10-3b4c-4a5d-8e6f-7a8b9c0d1e2f'

  it('takes `<conversation id>.<uuid>.<ext>` only', () => {
    expect(imageFileSchema.safeParse(`${id}.${other}.png`).success).toBe(true)
    expect(imageFileSchema.safeParse(`${id}.${other}.jpg`).success).toBe(true)
    for (const bad of [
      `${id}.json`,
      `${id}.${other}.svg`,
      `../${id}.${other}.png`,
      `${id}.${other}.png/x`,
      `${id.toUpperCase()}.${other}.png`
    ]) {
      expect(imageFileSchema.safeParse(bad).success).toBe(false)
    }
  })
})
