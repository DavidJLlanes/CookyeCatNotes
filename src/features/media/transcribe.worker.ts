import { env, pipeline } from '@huggingface/transformers';

env.allowLocalModels = false;
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
  // The ONNX runtime (JS glue + WebAssembly) is served by this app, not by a
  // CDN: code fetched at run time would run with this origin's access to the
  // notes in IndexedDB. See the `ortAssets` plugin in vite.config.ts.
  const base = `${self.location.origin}${import.meta.env.BASE_URL}ort/`;
  env.backends.onnx.wasm.wasmPaths = {
    mjs: `${base}ort-wasm-simd-threaded.jsep.js`,
    wasm: `${base}ort-wasm-simd-threaded.jsep.wasm`,
  };
}

/**
 * Model weights come from the Hugging Face Hub, pinned to one commit: what is
 * downloaded can't change under the app (weights are data, never code).
 */
const MODEL_REVISION = '5332fcc35e32a33b86612b9a57a89be7906102b1';

self.onmessage = async (event: MessageEvent<Float32Array<ArrayBuffer>>) => {
  try {
    const recognize = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', {
      device: 'wasm',
      dtype: 'q8',
      revision: MODEL_REVISION,
      progress_callback: (p) => {
        if (p.status === 'progress') self.postMessage({ progress: Math.round(p.progress ?? 0), file: p.file });
      },
    });
    self.postMessage({ processing: true });
    const output = await recognize(event.data, {
      language: 'spanish',
      task: 'transcribe',
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    const result = Array.isArray(output) ? output[0] : output;
    const segments = (result?.chunks ?? [])
      .map((c) => ({ start: Math.max(0, c.timestamp[0] ?? 0), text: c.text.trim() }))
      .filter((c) => c.text);
    if (!segments.length && result?.text.trim()) segments.push({ start: 0, text: result.text.trim() });
    self.postMessage({ segments });
  } catch (error) {
    console.warn('[transcription]', error);
    self.postMessage({ error: true });
  }
};
