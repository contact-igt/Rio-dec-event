export const standardPhotoBytes = 5 * 1024 * 1024;
export const largePhotoBytes = 20 * 1024 * 1024;
export const maximumPhotoBytes = largePhotoBytes;
export const maximumPhotoPixels = 50_000_000;
export const multipartPhotoLimit = (perPhoto: number) => 2 * perPhoto + 1024 * 1024;

export function resolvePhotoLimitBytes(
  environment: Record<string, string | undefined>,
  defaultBytes = standardPhotoBytes,
): number {
  if (environment.RIO_LARGE_PHOTO_GATEWAY_READY === "true") {
    throw new Error("Invalid photo limit configuration");
  }
  const raw = environment.RIO_PHOTO_LIMIT_MB?.trim();
  if (!raw) return defaultBytes;
  if (raw === "5") return standardPhotoBytes;
  if (raw === "20") return largePhotoBytes;
  throw new Error("Invalid photo limit configuration");
}
