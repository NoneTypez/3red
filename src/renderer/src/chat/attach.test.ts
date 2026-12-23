import { describe, expect, it } from 'vitest'
import { IMAGE_BYTES } from '../../../shared/image'
import { readAttachment } from './attach'

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
const fits = async () => ({ width: 8000, height: 600 })

describe('readAttachment (8.1)', () => {
  it('takes an image of a supported type within the limits, typed by its bytes', async () => {
    expect(await readAttachment(new Blob([png], { type: 'image/jpeg' }), fits)).toEqual({
      mediaType: 'image/png',
      bytes: png
    })
  })

  it('refuses another type, an empty or too large file, a side over 8000 px and an undecodable file', async () => {
    expect(await readAttachment(new Blob(['%PDF-1.7']), fits)).toBeNull()
    expect(await readAttachment(new Blob([]), fits)).toBeNull()
    const big = new Uint8Array(IMAGE_BYTES + 1)
    big.set(png)
    expect(await readAttachment(new Blob([big]), fits)).toBeNull()
    expect(
      await readAttachment(new Blob([png]), async () => ({ width: 8001, height: 1 }))
    ).toBeNull()
    expect(
      await readAttachment(new Blob([png]), async () => {
        throw new Error('broken')
      })
    ).toBeNull()
  })
})
