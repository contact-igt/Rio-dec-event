type UploadAttempt<T> = { response: Response; payload: T };

function waitForRetry(delay: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, delay);
    function abort() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener("abort", abort, { once: true });
  });
}

export async function retryPhotoRequest<T extends { code?: unknown } | undefined>(
  send: () => Promise<UploadAttempt<T>>,
  { signal, onWait, crossOrigin = false }: { signal?: AbortSignal; onWait?: (waiting: boolean) => void; crossOrigin?: boolean } = {},
): Promise<UploadAttempt<T>> {
  const maximumRetries = 3;
  let transportRetried = false;
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    let floorSeconds: number;
    try {
      const result = await send();
      if (attempt >= maximumRetries || result.response.status !== 429) return result;
      const explicitlyBusy = result.payload?.code === "PHOTO_UPLOAD_BUSY";
      if (!explicitlyBusy && (!crossOrigin || result.payload !== undefined)) return result;
      const retryAfter = result.response.headers.get("Retry-After");
      const seconds = retryAfter === null ? explicitlyBusy ? 2 : 10 : Number(retryAfter);
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > 30) return result;
      floorSeconds = seconds;
    } catch (error) {
      signal?.throwIfAborted();
      // A gateway rejection without CORS headers may appear as a fetch TypeError.
      if (!(error instanceof TypeError) || !crossOrigin || transportRetried || attempt >= maximumRetries) throw error;
      transportRetried = true;
      floorSeconds = 10;
    }
    const backoff = Math.max(floorSeconds, 2 ** (attempt + 1));
    onWait?.(true);
    try {
      await waitForRetry(backoff * 1000 + Math.random() * 2000, signal);
    } finally {
      onWait?.(false);
    }
  }
}
