// The detector works at 416 px. A 1280 px copy kept the same verdict as the original in every local comparison.
const checkDimension = 1280;
const smallEnoughBytes = 400 * 1024;

/** Returns a small upright JPEG for the person check only, or the original when a copy cannot be made. */
export async function createPersonCheckCopy(file: File): Promise<Blob> {
  if (file.size <= smallEnoughBytes || typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap | undefined;
  const canvas = document.createElement("canvas");
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, checkDimension / Math.max(bitmap.width, bitmap.height));
    const width = canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    const height = canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    // Matches the background the detector puts behind transparent photos.
    context.fillStyle = "#727272";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    const copy = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return copy?.type === "image/jpeg" && copy.size < file.size ? copy : file;
  } catch {
    return file;
  } finally {
    bitmap?.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** A copy can only approve a photo. The original decides before a participant is asked for another one. */
export async function checkCopyThenOriginal<T extends { response: Response }>(
  original: File, copy: Blob, check: (photo: Blob) => Promise<T>,
): Promise<T> {
  const result = await check(copy);
  return copy !== original && result.response.status === 422 ? check(original) : result;
}
