// A reference image attached to a chat request (task 8.1): its type, size limit and stored name.

import { z } from 'zod'

/** The image types the Claude API takes. */
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const
export type ImageType = (typeof IMAGE_TYPES)[number]

/**
 * Largest image file, in bytes: the API takes 10 MB of base64 per image, and base64 is 4/3 of the
 * bytes; 10 000 000 base64 characters is the stricter reading of "10 MB".
 */
export const IMAGE_BYTES = 7_500_000

/** Longest side, in pixels, the API takes. Checked in the window when the image is attached. */
export const IMAGE_SIDE = 8000

const extensions = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif'
} as const satisfies Record<ImageType, string>

export const imageExtension = (type: ImageType): string => extensions[type]

const ascii = (bytes: Uint8Array, start: number, end: number): string =>
  String.fromCharCode(...bytes.subarray(start, end))

/** The image type the file's first bytes show, or null when it is none of IMAGE_TYPES. */
export function sniffImageType(bytes: Uint8Array): ImageType | null {
  if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === 'PNG') return 'image/png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (ascii(bytes, 0, 4) === 'GIF8') return 'image/gif'
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp'
  return null
}

/** An image sent with a prompt: its bytes must be of the type it names and within IMAGE_BYTES. */
export const promptImageSchema = z
  .strictObject({
    mediaType: z.enum(IMAGE_TYPES),
    bytes: z
      .instanceof(Uint8Array)
      .refine((bytes) => bytes.length <= IMAGE_BYTES, 'Image too large')
  })
  .refine((image) => sniffImageType(image.bytes) === image.mediaType, 'Not an image of its type')

export type PromptImage = z.infer<typeof promptImageSchema>

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

/** A stored image's file name: `<conversation id>.<uuid>.<extension>`, next to the conversation. */
export const imageFileSchema = z
  .string()
  .regex(new RegExp(`^${uuid}\\.${uuid}\\.(png|jpg|webp|gif)$`), 'Not an image file name')

/** The image a message keeps: its file in the conversations folder and its type. */
export const messageImageSchema = z.strictObject({
  file: imageFileSchema,
  mediaType: z.enum(IMAGE_TYPES)
})

export type MessageImage = z.infer<typeof messageImageSchema>
