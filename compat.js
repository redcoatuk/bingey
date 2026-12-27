// Fills gaps in older Safari versions. Must be imported before the voice libraries.

// The text-to-sounds library unpacks its data with "for await (… of stream)".
// Safari versions without that feature fail silently, so the voice never finishes starting.
if (typeof ReadableStream !== 'undefined' && !ReadableStream.prototype[Symbol.asyncIterator]) {
  ReadableStream.prototype[Symbol.asyncIterator] = async function* () {
    const reader = this.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        yield value;
      }
    } finally { reader.releaseLock(); }
  };
}

// The speech engine reserves room for 4 GB, which tablets with less memory can refuse. Ask for less when that happens.
const Memory = WebAssembly.Memory;
WebAssembly.Memory = new Proxy(Memory, {
  construct(target, [options]) {
    for (const maximum of [options.maximum, 32768, 16384, 8192]) {
      if (maximum > options.maximum) continue;
      try { return new target({ ...options, maximum }); } catch (e) { if (maximum === 8192) throw e; }
    }
  },
});

export const tooOld = typeof DecompressionStream === 'undefined' ||
  !WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
