// Reading a reference image the owner drops or pastes into the composer (task 8.1).

import { IMAGE_BYTES, IMAGE_SIDE, type PromptImage, sniffImageType } from '../../../shared/image'

/** The image's size in pixels; throws when the file does not decode. */
export type ImageSize = (file: Blob) => Promise<{ width: number; height: number }>

const decodedSize: ImageSize = async (file) => {
  const bitmap = await createImageBitmap(file)
  const { width, height } = bitmap
  bitmap.close()
  return { width, height }
}

/**
 * The file as an image the API takes: PNG, JPEG, WebP or GIF by its first bytes, at most
 * IMAGE_BYTES, decodable, and at most IMAGE_SIDE pixels a side. Null when it is not.
 */
export async function readAttachment(
  file: Blob,
  size: ImageSize = decodedSize
): Promise<PromptImage | null> {
  if (file.size === 0 || file.size > IMAGE_BYTES) return null
  const bytes = new Uint8Array(await file.arrayBuffer())
  const mediaType = sniffImageType(bytes)
  if (!mediaType) return null
  try {
    const { width, height } = await size(file)
    return width <= IMAGE_SIDE && height <= IMAGE_SIDE ? { mediaType, bytes } : null
  } catch {
    return null
  }
}

/** The first file a drop or paste carries, if any. */
export const firstFile = (data: DataTransfer | null): File | undefined => data?.files[0]
