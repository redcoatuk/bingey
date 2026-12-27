// Turns text into speech on the device itself. Nothing is sent anywhere.
// Replies with the sound plus how long each speech sound lasts, which drives the mouth.
import { tooOld } from './compat.js';
import * as ort from './vendor/ort.wasm.min.mjs';
import { phonemize } from './vendor/phonemizer.js';

const RATE = 22050, HOP = 256;
const RUNTIME = ['./vendor/ort-wasm-simd-threaded.wasm', 11246032];
const VOICES = { cori: ['./model/cori.onnx', 32619253], jenny: ['./model/jenny.onnx', 31951633] };
const loaded = {};
let runtime, queue = Promise.resolve();

async function download(files, name) {
  const total = files.reduce((n, f) => n + f[1], 0);
  let got = 0;
  return Promise.all(files.map(async ([url]) => {
    const res = await fetch(new URL(url, import.meta.url));
    if (!res.ok) throw new Error('could not download ' + url);
    const parts = [], reader = res.body.getReader();
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); size += value.length; got += value.length;
      postMessage({ type: 'progress', name, value: Math.min(1, got / total) });
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all;
  }));
}

function voice(name) {
  return loaded[name] ||= (async () => {
    if (tooOld) throw new Error('this device needs iOS or iPadOS 16.4 or newer');
    const [model, wasm] = await download(runtime ? [VOICES[name]] : [VOICES[name], RUNTIME], name);
    const ids = await (await fetch(new URL(`./model/${name}.json`, import.meta.url))).json();
    if (wasm) {
      runtime = true;
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmBinary = wasm.buffer;
      ort.env.wasm.wasmPaths = { mjs: new URL('./vendor/ort-wasm-simd-threaded.mjs', import.meta.url).href };
    }
    postMessage({ type: 'step', step: 'engine' });
    const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
    const v = { session, ids };
    postMessage({ type: 'step', step: 'pronunciation' });
    await phonemize('hello', 'en-gb');
    postMessage({ type: 'step', step: 'first words' });
    await run(v, 'Hello.', 1); // the first run is slow, so do it before anyone is waiting
    return v;
  })().catch(e => { delete loaded[name]; throw e; });
}

async function toSounds(text) {
  let out = '';
  for (const part of text.split(/([.,!?;:…—]+)/)) {
    if (!part.trim()) continue;
    out += /^[.,!?;:…—]+$/.test(part) ? part : ' ' + (await phonemize(part.trim(), 'en-gb')).join(' ');
  }
  return out.trim();
}

async function run({ session, ids }, text, slowness) {
  // A comma first gives a tiny breath, which keeps the opening consonant crisp
  const chars = ['^', ...[...',' + await toSounds(text)].filter(c => c in ids), '$'];
  const input = [];
  for (const c of chars) { input.push(ids[c]); if (c !== '$') input.push(ids._); }
  const out = await session.run({
    input: new ort.Tensor('int64', BigInt64Array.from(input.map(BigInt)), [1, input.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(input.length)]), [1]),
    scales: new ort.Tensor('float32', new Float32Array([.33, slowness, .4]), [3]), // variation, length, rhythm variation
  });
  const audio = new Float32Array(out.output.data), frames = numbers(out[session.outputNames[1]]);
  const top = audio.reduce((m, x) => Math.max(m, Math.abs(x)), .01);
  for (let i = 0; i < audio.length; i++) audio[i] *= .9 / top;
  const seconds = i => (frames[i] || 0) * HOP / RATE;
  return { audio, sounds: chars.map((c, i) => [c, seconds(i * 2) + seconds(i * 2 + 1)]) };
}
// The timings come back as half-precision floats, which older browsers hand over as raw 16-bit values
function numbers({ data }) {
  if (!(data instanceof Uint16Array)) return Array.from(data, Number);
  return Array.from(data, h => { const e = h >> 10 & 31, f = h & 1023; return e ? 2 ** (e - 15) * (1 + f / 1024) : f * 2 ** -24; });
}

onmessage = ({ data: d }) => {
  queue = queue.then(async () => {
    try {
      const v = await voice(d.voice);
      if (!d.text) return postMessage({ type: 'ready', name: d.voice });
      const r = await run(v, d.text, d.slowness);
      postMessage({ type: 'speech', id: d.id, ...r }, [r.audio.buffer]);
    } catch (e) { postMessage({ type: d.text ? 'failed' : 'broken', id: d.id, message: String(e && e.message || e) }); }
  });
};
