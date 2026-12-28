import express, { type Request, type RequestHandler } from "express";

const processingSlots = 2;

export type UploadQueue = {
  /** Uploads that may be received or waiting beyond the two being processed. */
  capacity: number;
  /** How long a fully received upload may wait for processing. */
  timeoutMs: number;
  /** Declared bytes that may be held in memory at once. Needs a numeric upload limit. */
  maxBytes?: number;
  /** Drops an upload that sends nothing for this long. */
  idleMs?: number;
};

export function boundedPhotoUpload(limit: string | number, handler: RequestHandler, type: string | string[] = "multipart/form-data",
  queue?: UploadQueue): RequestHandler {
  const read = express.raw({ type, limit, inflate: false });
  let admitted = 0;
  let admittedBytes = 0;
  let processing = 0;
  const waiting = new Set<() => void>();
  function expectedBytes(request: Request) {
    const declared = Number(request.get("Content-Length") ?? NaN);
    const most = Number(limit);
    // A request without a usable length is counted as the largest one allowed.
    return Number.isSafeInteger(declared) && declared >= 0 ? Math.min(declared, most) : most;
  }
  return (request, response, next) => {
    if (response.destroyed) return;
    function busy() {
      response.set("Retry-After", "2").status(429).json({
        code: "PHOTO_UPLOAD_BUSY", message: "Photo uploads are busy. Wait two seconds and retry the same photos.",
      });
    }
    const bytes = queue?.maxBytes ? expectedBytes(request) : 0;
    if (admitted >= processingSlots + (queue?.capacity ?? 0) || admittedBytes + bytes > (queue?.maxBytes ?? 0)) return busy();
    admitted++;
    admittedBytes += bytes;
    let released = false;
    function release() {
      if (released) return;
      released = true;
      admitted--;
      admittedBytes -= bytes;
    }
    function process() {
      processing++;
      void Promise.resolve().then(() => handler(request, response, next)).catch(next).finally(() => {
        processing--;
        release();
        waiting.values().next().value?.();
      });
    }
    // Slow phones may take minutes to send, so receiving must not occupy a processing slot.
    function received() {
      if (processing < processingSlots) return process();
      function dequeue() {
        waiting.delete(start);
        response.off("close", abandon);
        clearTimeout(timer);
      }
      function start() {
        dequeue();
        process();
      }
      function abandon() {
        dequeue();
        release();
      }
      const timer = setTimeout(() => { abandon(); busy(); }, queue?.timeoutMs ?? 0);
      waiting.add(start);
      response.once("close", abandon);
    }

    const idle = queue?.idleMs ? setTimeout(() => request.destroy(), queue.idleMs) : undefined;
    function stopReceiving() {
      clearTimeout(idle);
      response.off("close", disconnected);
    }
    function disconnected() {
      stopReceiving();
      release();
    }
    response.once("close", disconnected);
    read(request, response, (error?: unknown) => {
      // A disconnect during processing must not free capacity until the work finishes.
      stopReceiving();
      if (released) return;
      if (error || response.destroyed) {
        release();
        if (error) next(error);
        return;
      }
      received();
    });
    // Attached after the body parser, which must see the first bytes.
    if (idle) request.on("data", () => idle.refresh());
  };
}
