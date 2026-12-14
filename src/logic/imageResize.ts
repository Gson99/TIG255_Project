// Scales a picture down in the browser (canvas) before it is sent. Always gives jpeg, which keeps it small.
import { fitWithin, MAX_EDGE, MAX_SENT_BYTES, base64Bytes, type HomeImage } from "./homeImages";

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Kunde inte läsa bilden."));
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.readAsDataURL(blob);
  });
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Kunde inte skala ned bilden."))), "image/jpeg", quality),
  );
}

/** Reads the file, scales the longest side to at most MAX_EDGE px and returns base64 (no data: prefix). */
export async function prepareImage(file: File): Promise<HomeImage> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Bilden gick inte att öppna. Prova en annan bild.");
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_EDGE);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Kunde inte skala ned bilden.");
  ctx.fillStyle = "#ffffff"; // png/webp with transparency becomes white in jpeg
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.5]) {
    const data = await blobToBase64(await toJpeg(canvas, quality));
    if (base64Bytes(data) <= MAX_SENT_BYTES) return { media_type: "image/jpeg", data };
  }
  throw new Error("Bilden blev för stor även efter nedskalning. Välj en mindre bild.");
}
