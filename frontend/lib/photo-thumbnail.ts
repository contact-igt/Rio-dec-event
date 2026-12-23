export function scaledThumbnailSize(
  width: number,
  height: number,
  maxDimension = 320,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: maxDimension, height: maxDimension };
  }
  const largest = Math.max(width, height);
  if (largest <= maxDimension) {
    return { width, height };
  }
  const scale = maxDimension / largest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export async function createPhotoThumbnail(
  file: File,
  maxDimension = 320,
): Promise<string> {
  if (typeof window === "undefined" || typeof createImageBitmap !== "function") {
    return URL.createObjectURL(file);
  }
  let bitmap: ImageBitmap | undefined;
  try {
    try {
      bitmap = await createImageBitmap(file, {
        resizeWidth: maxDimension,
        resizeQuality: "medium",
      });
    } catch {
      bitmap = await createImageBitmap(file);
    }
    const target = scaledThumbnailSize(bitmap.width, bitmap.height, maxDimension);
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext("2d");
    if (!context) {
      return URL.createObjectURL(file);
    }
    context.drawImage(bitmap, 0, 0, target.width, target.height);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", 0.82);
    });
    canvas.width = 0;
    canvas.height = 0;
    return blob ? URL.createObjectURL(blob) : URL.createObjectURL(file);
  } catch {
    return URL.createObjectURL(file);
  } finally {
    bitmap?.close();
  }
}

export async function arePhotoFilesIdentical(
  firstFile: Pick<Blob, "size" | "arrayBuffer">,
  secondFile: Pick<Blob, "size" | "arrayBuffer">,
): Promise<boolean> {
  if (firstFile.size !== secondFile.size) {
    return false;
  }
  const firstDigest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", await firstFile.arrayBuffer()),
  );
  const secondDigest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", await secondFile.arrayBuffer()),
  );
  return firstDigest.every((byte, index) => byte === secondDigest[index]);
}
