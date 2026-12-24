import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { parentPort } from "node:worker_threads";
import { gunzipSync } from "node:zlib";

// The text reader, in a thread of its own so that an image that takes too
// long can be stopped (image-text.ts). It is Tesseract compiled to
// WebAssembly: it can reach no file and no network. Only its older engine is
// started (`OLDER_ENGINE`), which compares shapes and has no neural network.
// Its plain build is used on every machine, so that all read alike.

interface Tess {
  FS: { writeFile(path: string, data: Uint8Array): void; unlink(path: string): void };
  TessBaseAPI: new () => {
    Init(path: string, language: string, engine: number): number;
    ClearAdaptiveClassifier(): void;
    SetImageFile(orientation: number, angle: number, scale: number): number;
    Recognize(monitor: null): number;
    GetTSVText(page: number): string;
  };
}
const OLDER_ENGINE = 0;
const WORD = "5"; // a row of the reader's table that is one word

const require = createRequire(import.meta.url);
const quiet = { print() {}, printErr() {} };
const tess = await (require("tesseract.js-core/tesseract-core.js") as (options: typeof quiet) => Promise<Tess>)(quiet);
tess.FS.writeFile("/eng.traineddata", gunzipSync(readFileSync(require.resolve("@tesseract.js-data/eng/4.0.0/eng.traineddata.gz"))));
const api = new tess.TessBaseAPI();
if (api.Init("/", "eng", OLDER_ENGINE) !== 0) throw new Error("the text reader did not start");
tess.FS.unlink("/eng.traineddata");

parentPort!.on("message", ({ png, minConfidence }: { png: Uint8Array; minConfidence: number }) => {
  try {
    tess.FS.writeFile("/input", png);
    // What it learned from the last image is forgotten: an image reads the same whatever came before.
    api.ClearAdaptiveClassifier();
    if (api.SetImageFile(1, 0, 1) !== 0) throw new Error("not a picture the text reader can open");
    if (api.Recognize(null) !== 0) throw new Error("the text reader could not read this picture");
    const cells = api.GetTSVText(0).split("\n").map((line) => line.split("\t"));
    parentPort!.postMessage({ text: cells.filter((c) => c[0] === WORD && Number(c[10]) >= minConfidence).map((c) => c[11]).join(" ") });
  } catch (error) {
    parentPort!.postMessage({ error: error instanceof Error ? error.message : "the text reader failed" });
  }
});
