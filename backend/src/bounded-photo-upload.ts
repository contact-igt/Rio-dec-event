import express, { type RequestHandler } from "express";

export function boundedPhotoUpload(limit: string | number, handler: RequestHandler, type: string | string[] = "multipart/form-data"): RequestHandler {
  const read = express.raw({ type, limit, inflate: false });
  let active = 0;
  return (request, response, next) => {
    if (response.destroyed) return;
    if (active >= 2) {
      response.set("Retry-After", "2").status(429).json({
        code: "PHOTO_UPLOAD_BUSY", message: "Photo upload is busy. Wait a moment and retry.",
      });
      return;
    }
    active++;
    let released = false;
    function release() {
      if (!released) {
        released = true;
        active--;
      }
    }
    response.once("close", release);
    read(request, response, (error?: unknown) => {
      // A disconnect during processing must not release capacity while work is still running.
      response.off("close", release);
      if (error || response.destroyed) {
        release();
        if (error) next(error);
        return;
      }
      void Promise.resolve().then(() => handler(request, response, next)).catch(next).finally(release);
    });
  };
}
