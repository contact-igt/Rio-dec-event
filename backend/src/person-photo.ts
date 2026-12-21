import { fileURLToPath } from "node:url";
import { InferenceSession, Tensor } from "onnxruntime-node";
import sharp from "sharp";
import { maximumPhotoPixels } from "./photo-upload-limits.js";

const size = 416;
const pixels = size * size;
let session: Promise<InferenceSession> | undefined;

export async function detectPerson(body: Buffer): Promise<"present" | "absent" | "uncertain"> {
  const model = fileURLToPath(new URL("../models/yolox_nano.onnx", import.meta.url));
  session ??= InferenceSession.create(model, {
    executionProviders: ["cpu"], intraOpNumThreads: 1, interOpNumThreads: 1,
  }).catch((error: unknown) => { session = undefined; throw error; });
  const { data, info } = await sharp(body, { failOn: "error", limitInputPixels: maximumPhotoPixels }).rotate().resize(size, size, {
    fit: "contain", position: "northwest", background: "#727272",
  }).flatten({ background: "#727272" }).toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const input = new Float32Array(3 * pixels);
  for (let i = 0; i < pixels; i++) {
    input[i] = data[i * info.channels + 2];
    input[pixels + i] = data[i * info.channels + 1];
    input[2 * pixels + i] = data[i * info.channels];
  }
  const engine = await session;
  const results = await engine.run({ [engine.inputNames[0]]: new Tensor("float32", input, [1, 3, size, size]) });
  const output = results[engine.outputNames[0]];
  if (output.dims.join(",") !== "1,3549,85" || !(output.data instanceof Float32Array)) throw new Error("Unexpected detector output");
  let best = 0;
  // COCO's first class is person. Presence only needs the strongest candidate.
  for (let i = 0; i < output.data.length; i += 85) best = Math.max(best, output.data[i + 4] * output.data[i + 5]);
  if (!Number.isFinite(best)) throw new Error("Invalid detector confidence");
  return best >= .35 ? "present" : best >= .16 ? "uncertain" : "absent";
}
