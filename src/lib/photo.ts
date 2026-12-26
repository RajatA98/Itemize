export const MAX_PHOTO_SIDE = 1600;
export const PHOTO_JPEG_QUALITY = 0.82;
export const MAX_PHOTO_BYTES = Math.floor(3.5 * 1024 * 1024);

const RAW_OK_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export function fitWithinMaxSide(
  width: number,
  height: number,
  maxSide = MAX_PHOTO_SIDE,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function shouldKeepRawFile(file: { size: number; type: string }): boolean {
  return file.size > 0 && file.size <= MAX_PHOTO_BYTES && RAW_OK_TYPES.has(file.type);
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error("Could not encode photo"));
        else resolve(blob);
      },
      "image/jpeg",
      PHOTO_JPEG_QUALITY,
    );
  });
}

async function blobFromBitmap(bitmap: ImageBitmap): Promise<Blob> {
  const size = fitWithinMaxSide(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  return canvasToJpeg(canvas);
}

async function blobFromImageElement(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Could not decode photo"));
      element.src = url;
    });
    const size = fitWithinMaxSide(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.drawImage(image, 0, 0, size.width, size.height);
    return canvasToJpeg(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function shrinkPhoto(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const blob = await blobFromBitmap(bitmap);
    if (blob.size <= MAX_PHOTO_BYTES) return blob;
  } catch {
    // Fall through to the next decoder.
  }

  try {
    const bitmap = await createImageBitmap(file);
    const blob = await blobFromBitmap(bitmap);
    if (blob.size <= MAX_PHOTO_BYTES) return blob;
  } catch {
    // Fall through to the next decoder.
  }

  try {
    const blob = await blobFromImageElement(file);
    if (blob.size <= MAX_PHOTO_BYTES) return blob;
  } catch {
    // Fall through to the raw file if it is already small enough.
  }

  if (shouldKeepRawFile(file)) return file;
  throw new Error("Could not shrink this photo under 4 MB. Try another picture.");
}
