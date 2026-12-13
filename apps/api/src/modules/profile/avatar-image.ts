import { AVATAR_SIZE } from '@cauri/contracts';
import sharp from 'sharp';
import { ApiError } from '../../lib/api-error.js';

export type AvatarSourceType = 'jpeg' | 'png' | 'webp';

/**
 * Recognises the accepted formats from their first bytes, whatever the
 * declared content type says: anything else (SVG, GIF, TIFF, HEIC…) never
 * reaches the image decoder.
 */
export function sniffImageType(bytes: Uint8Array): AvatarSourceType | null {
  const at = (index: number) => bytes[index];
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'jpeg';
  if (
    at(0) === 0x89 &&
    at(1) === 0x50 &&
    at(2) === 0x4e &&
    at(3) === 0x47 &&
    at(4) === 0x0d &&
    at(5) === 0x0a &&
    at(6) === 0x1a &&
    at(7) === 0x0a
  ) {
    return 'png';
  }
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Decoding bombs: a 5 MB file can still claim billions of pixels. */
const MAX_INPUT_PIXELS = 40_000_000;

const invalidImage = (reason: string) =>
  new ApiError(422, 'INVALID_IMAGE', `The image cannot be used: ${reason}`);

/**
 * Re-encodes an uploaded photo: upright (EXIF orientation applied), cropped
 * to a square around its most interesting area, 256×256 WebP. The output
 * carries no metadata, so the GPS position a phone may have stored is dropped.
 */
export async function encodeAvatar(bytes: Uint8Array): Promise<Buffer> {
  const type = sniffImageType(bytes);
  if (type === null) throw invalidImage('unsupported format');
  try {
    return await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
      .rotate()
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover', position: 'attention' })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw invalidImage('undecodable');
  }
}
