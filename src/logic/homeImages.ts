// Rules for the pictures in the home analysis (spec 4.7). Shared by the browser and the server (server/common.ts).
// Pictures are only held in memory while the analysis runs. They are never saved in localStorage.

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export const MAX_IMAGES = 3;
/** Largest file the user may pick (before it is scaled down in the browser). */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
/** Largest picture the server accepts (decoded size). The browser scales down to fit this. */
export const MAX_SENT_BYTES = 2 * 1024 * 1024;
/** Longest side in pixels after scaling in the browser. */
export const MAX_EDGE = 1568;

/** A picture as sent to the server: base64 without a "data:" prefix. */
export type HomeImage = { media_type: ImageType; data: string };

export function isImageType(value: unknown): value is ImageType {
  return typeof value === "string" && (IMAGE_TYPES as readonly string[]).includes(value);
}

/** Swedish error text for a file the user picked, or null if it is fine. Count is checked with checkCount. */
export function checkUploadFile(file: { type: string; size: number }): string | null {
  if (!isImageType(file.type)) return "Bilden måste vara jpeg, png, webp eller gif.";
  if (file.size > MAX_UPLOAD_BYTES) return "Bilden är för stor. Välj en bild som är högst 5 MB.";
  if (file.size === 0) return "Bilden är tom.";
  return null;
}

export function checkCount(existing: number, adding: number): string | null {
  return existing + adding > MAX_IMAGES ? `Du kan bifoga högst ${MAX_IMAGES} bilder.` : null;
}

/** Size to scale to so the longest side is at most `max`. Never scales up. */
export function fitWithin(width: number, height: number, max = MAX_EDGE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const k = max / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** Number of bytes in a base64 string. */
export function base64Bytes(data: string): number {
  const padding = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
  return Math.floor((data.length * 3) / 4) - padding;
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export type ImageCheck = { ok: true; images: HomeImage[] } | { ok: false; message: string };

/** Checks pictures from an untrusted request: type, count, size and base64. Used by the server. */
export function checkImages(raw: unknown): ImageCheck {
  if (raw === undefined || raw === null) return { ok: true, images: [] };
  if (!Array.isArray(raw)) return { ok: false, message: "Bilderna har fel format." };
  if (raw.length > MAX_IMAGES) return { ok: false, message: `Du kan skicka högst ${MAX_IMAGES} bilder.` };
  const images: HomeImage[] = [];
  for (const item of raw) {
    const o = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : null;
    if (!o || typeof o.data !== "string") return { ok: false, message: "Bilderna har fel format." };
    if (!isImageType(o.media_type)) return { ok: false, message: "Bilden måste vara jpeg, png, webp eller gif." };
    if (o.data.length === 0 || o.data.length % 4 !== 0 || !BASE64.test(o.data)) {
      return { ok: false, message: "Bilden är inte giltig base64 (utan data:-prefix)." };
    }
    if (base64Bytes(o.data) > MAX_SENT_BYTES) return { ok: false, message: "En bild är för stor (max 2 MB efter nedskalning)." };
    images.push({ media_type: o.media_type, data: o.data });
  }
  return { ok: true, images };
}
