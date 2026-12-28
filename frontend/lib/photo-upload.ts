// Railway stops receiving a request after five minutes, so stop just before it with a clear message.
export const photoUploadLimits = { stallMs: 45_000, sendMs: 290_000, responseMs: 150_000 };

export class PhotoUploadTooSlow extends Error {
  constructor() {
    super("The photo upload did not finish within the time allowed");
    this.name = "PhotoUploadTooSlow";
  }
}

type PhotoUpload = {
  url: string;
  headers: Record<string, string>;
  body: Blob | FormData;
  signal?: AbortSignal;
  /** Whole percent of the request sent so far. */
  onProgress?: (percent: number) => void;
};

/**
 * Sends photos for as long as they keep moving. XMLHttpRequest is used because fetch cannot report upload progress.
 * Failures match fetch: TypeError for a lost connection, TimeoutError for a stalled one, AbortError for a cancelled one.
 */
export function sendPhotoUpload(
  { url, headers, body, signal, onProgress }: PhotoUpload,
  limits = photoUploadLimits,
): Promise<{ response: Response; payload: Record<string, unknown> | undefined }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const request = new XMLHttpRequest();
    let waiting: ReturnType<typeof setTimeout>;
    let lastPercent = -1;
    let sentBytes = 0;

    function stop(reason: unknown) {
      finish();
      request.abort();
      reject(reason);
    }
    function waitFor(milliseconds: number) {
      clearTimeout(waiting);
      waiting = setTimeout(() => stop(new DOMException("The photo upload stopped responding", "TimeoutError")), milliseconds);
    }
    const sendLimit = setTimeout(() => stop(new PhotoUploadTooSlow()), limits.sendMs);
    const cancel = () => stop(signal?.reason);
    function finish() {
      clearTimeout(waiting);
      clearTimeout(sendLimit);
      signal?.removeEventListener("abort", cancel);
      request.onload = request.onerror = null;
      request.upload.onprogress = request.upload.onload = null;
    }
    function report(percent: number) {
      if (percent === lastPercent) return;
      lastPercent = percent;
      onProgress?.(percent);
    }

    request.upload.onprogress = ({ loaded, total, lengthComputable }) => {
      if (loaded > sentBytes) {
        sentBytes = loaded;
        waitFor(limits.stallMs);
      }
      if (lengthComputable && total > 0) report(Math.min(99, Math.floor(loaded / total * 100)));
    };
    request.upload.onload = () => {
      clearTimeout(sendLimit);
      waitFor(limits.responseMs);
      report(100);
    };
    request.onerror = () => {
      finish();
      reject(new TypeError("Failed to send the photos"));
    };
    request.onload = () => {
      finish();
      // Uploads must never be redirected to another address.
      if (request.responseURL && request.responseURL !== new URL(url, location.href).href) {
        return reject(new TypeError("Unexpected upload redirect"));
      }
      let payload: Record<string, unknown> | undefined;
      try {
        const parsed: unknown = JSON.parse(request.responseText);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) payload = parsed as Record<string, unknown>;
      } catch {}
      const retryAfter = request.getResponseHeader("Retry-After");
      resolve({ payload, response: new Response(null, { status: request.status, headers: retryAfter ? { "Retry-After": retryAfter } : {} }) });
    };

    signal?.addEventListener("abort", cancel, { once: true });
    request.open("POST", url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    waitFor(limits.stallMs);
    request.send(body);
  });
}
