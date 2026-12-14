import express, { type RequestHandler } from "express";

export function boundedPhotoUpload(limit: string | number, handler: RequestHandler, type: string | string[] = "multipart/form-data",
  wait?: { capacity: number; timeoutMs: number }): RequestHandler {
  const read = express.raw({ type, limit, inflate: false });
  let active = 0;
  const waiting = new Set<() => void>();
  return (request, response, next) => {
    if (response.destroyed) return;
    function busy() {
      response.set("Retry-After", "2").status(429).json({
        code: "PHOTO_UPLOAD_BUSY", message: "Photo uploads are busy. Wait two seconds and retry the same photos.",
      });
    }
    function begin() {
      active++;
      let released = false;
      function release() {
        if (released) return;
        released = true;
        active--;
        waiting.values().next().value?.();
      }
      response.once("close", release);
      read(request, response, (error?: unknown) => {
        // A disconnect during processing must not free capacity until the work finishes.
        response.off("close", release);
        if (error || response.destroyed) {
          release();
          if (error) next(error);
          return;
        }
        void Promise.resolve().then(() => handler(request, response, next)).catch(next).finally(release);
      });
    }
    if (active < 2) return begin();
    if (!wait || waiting.size >= wait.capacity) return busy();

    // Delay body parsing, so a waiting upload does not allocate a multipart buffer.
    function dequeue() {
      waiting.delete(start);
      response.off("close", dequeue);
      clearTimeout(timer);
    }
    function start() {
      dequeue();
      if (response.destroyed) waiting.values().next().value?.();
      else begin();
    }
    const timer = setTimeout(() => { dequeue(); if (!response.destroyed) busy(); }, wait.timeoutMs);
    waiting.add(start);
    response.once("close", dequeue);
  };
}
