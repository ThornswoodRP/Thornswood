/*
  Makes a gallery picture's smaller copies (#5279): reads the picture,
  draws it at each width asked for, at its own shape, and writes each as a
  WebP. site/lib/picture-copies.js runs this in a worker thread, one picture
  at a time, so the site goes on answering while a picture is drawn (about
  a second for a 2560 by 1440 one), and the memory a picture took goes when
  the worker ends.

  The codecs are jSquash's, in site/lib/picture-codecs.js (why they are
  inside a .js file is at the top of scripts/dev/Build-PictureCodecs.js).
  Each is set up from its own bytes here: the ES module from a data:
  address, the WebAssembly compiled from the base64. A worker sets up only
  the codecs its picture needs, once.

  WHAT IS NOT OPENED, and why, said as the reason a picture has no copies:
    - a GIF, a moving PNG or a moving WebP, because a copy would stand still
      where the picture moves;
    - a WebP drawn without loss (VP8L) or with see-through parts (whose
      alpha is drawn the same lossless way), because the WebP decoder
      jSquash carries is libwebp 1.1.0, and libwebp before 1.3.2 writes past
      its memory on a crafted lossless picture (CVE-2023-4863). Inside
      WebAssembly that stays in the codec's own memory, but a picture from
      a stranger does not go through a decoder with a known hole. A lossy
      WebP is drawn by libwebp's lossy decoder, which has none.
*/

'use strict';

const fs = require('fs');
const { isMainThread, parentPort, workerData } = require('worker_threads');

module.exports = { makeCopies, pictureKind };

// WebP's own settings for a copy: quality 80, as the hub's copies.js asks
// a browser for, and libwebp's defaults for the rest (jSquash's meta.js).
const WEBP = { quality: 80, target_size: 0, target_PSNR: 0, method: 4, sns_strength: 50, filter_strength: 60,
  filter_sharpness: 0, filter_type: 1, partitions: 0, segments: 4, pass: 1, show_compressed: 0, preprocessing: 0,
  autofilter: 0, partition_limit: 0, alpha_compression: 1, alpha_filtering: 1, alpha_quality: 100, lossless: 0,
  exact: 0, image_hint: 0, emulate_jpeg_size: 0, thread_level: 0, low_memory: 0, near_lossless: 100,
  use_delta_palette: 0, use_sharp_yuv: 0 };
// The resizer's lanczos3, mixed in linear light over premultiplied alpha:
// jSquash's defaults, what squoosh.app draws with.
const LANCZOS3 = 3;

/* What kind of picture the bytes are, read off their own header and chunks:
   { kind: 'jpeg' | 'png' | 'webp' } or { why } saying why it is not opened. */
function pictureKind(b) {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: 'jpeg' };
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    // An APNG says acTL before its first IDAT.
    for (let at = 8; at + 8 <= b.length;) {
      const len = b.readUInt32BE(at);
      const type = b.subarray(at + 4, at + 8).toString('latin1');
      if (type === 'acTL') return { why: 'it is a moving PNG, and a copy would stand still' };
      if (type === 'IDAT') break;
      at += 12 + len;
    }
    return { kind: 'png' };
  }
  if (b.length >= 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString('latin1'))) {
    return { why: 'it is a GIF, which may move, and a copy would stand still' };
  }
  if (b.length >= 16 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') {
    const lossless = 'it is a WebP drawn without loss or with see-through parts, which the site does not open ' +
      '(its WebP decoder is libwebp 1.1.0, CVE-2023-4863)';
    // Every chunk is looked at, not only those before the picture, so a
    // lossless chunk anywhere in the file keeps it from the decoder.
    let lossy = false;
    for (let at = 12; at + 8 <= b.length;) {
      const type = b.subarray(at, at + 4).toString('latin1');
      const len = b.readUInt32LE(at + 4);
      if (type === 'VP8L' || type === 'ALPH') return { why: lossless };
      if (type === 'VP8X' && at + 9 <= b.length && (b[at + 8] & 0x10)) return { why: lossless };
      if (type === 'VP8X' && at + 9 <= b.length && (b[at + 8] & 0x02)) return { why: 'it is a moving WebP, and a copy would stand still' };
      if (type === 'ANIM' || type === 'ANMF') return { why: 'it is a moving WebP, and a copy would stand still' };
      if (type === 'VP8 ') lossy = true;
      at += 8 + len + (len & 1);
    }
    return lossy ? { kind: 'webp' } : { why: 'it is a WebP with no picture in it the site can read' };
  }
  return { why: 'it is not a JPEG, PNG or WebP' };
}

// ---------------------------------------------------------------- codecs --
let codecs = null;
const ready = {};
function piece(name) {
  if (!codecs) codecs = require('./picture-codecs');
  return Buffer.from(codecs[name].base64, 'base64');
}
function esm(name) {
  return import('data:text/javascript;base64,' + piece(name).toString('base64'));
}
// An Emscripten codec (mozjpeg, libwebp), its WebAssembly handed to it
// rather than fetched from beside the module.
function emscripten(js, wasm) {
  if (!ready[js]) {
    ready[js] = esm(js).then((glue) => {
      const compiled = new WebAssembly.Module(piece(wasm));
      return glue.default({
        noInitialRun: true,
        // Without it the module makes the WebAssembly's address from its
        // own, and a data: address is no base for one. It is never fetched.
        locateFile: (name) => name,
        instantiateWasm(imports, done) {
          const instance = new WebAssembly.Instance(compiled, imports);
          done(instance);
          return instance.exports;
        }
      });
    });
  }
  return ready[js];
}
// A Rust codec built with wasm-bindgen (the PNG decoder, the resizer).
function bindgen(js, wasm) {
  if (!ready[js]) {
    ready[js] = esm(js).then((glue) => {
      glue.initSync(new WebAssembly.Module(piece(wasm)));
      return glue;
    });
  }
  return ready[js];
}

// RGBA pixels and their size. A JPEG is turned the way its Exif says, as a
// browser shows it and as pictureSize (site/lib/uploads.js) measures it.
async function decode(kind, b) {
  if (kind === 'jpeg') {
    const jpeg = await emscripten('mozjpeg_dec.js', 'mozjpeg_dec.wasm');
    return jpeg.decode(b, true);
  }
  if (kind === 'png') {
    const png = await bindgen('squoosh_png.js', 'squoosh_png_bg.wasm');
    return png.decode(new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
  }
  const webp = await emscripten('webp_dec.js', 'webp_dec.wasm');
  return webp.decode(b);
}

/* job: { file, copies: [{ width, temp }] }. Reads the picture at file and
   writes its copy at each width to that temp, as a WebP the width wide and
   the picture's shape. Resolves { width, height, made: [{ width, height,
   temp, bytes }] }, the picture's size as drawn; rejects saying why not. */
async function makeCopies(job) {
  const b = fs.readFileSync(job.file);
  const got = pictureKind(b);
  if (!got.kind) throw new Error(got.why);
  // A codec says a broken file in its own words ("Program terminated with
  // exit(1)" from MozJPEG, "unwrap_throw failed" from the PNG one), so the
  // log says which decoder could not read it and then what it said.
  let image = null;
  try { image = await decode(got.kind, b); } catch (e) {
    throw new Error('its ' + got.kind + ' decoder could not read it (' + String((e && e.message) || e) + ')');
  }
  if (!image || !(image.width > 0) || !(image.height > 0)) throw new Error('its ' + got.kind + ' decoder read no picture from it');
  const pixels = new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength);
  const resize = await bindgen('squoosh_resize.js', 'squoosh_resize_bg.wasm');
  const encoder = await emscripten('webp_enc.js', 'webp_enc.wasm');
  const made = [];
  for (const copy of job.copies) {
    const width = copy.width;
    const height = Math.max(1, Math.round(image.height * width / image.width));
    const drawn = resize.resize(pixels, image.width, image.height, width, height, LANCZOS3, true, true);
    const webp = encoder.encode(new Uint8ClampedArray(drawn.buffer, drawn.byteOffset, drawn.byteLength), width, height, WEBP);
    if (!webp) throw new Error('the WebP encoder made nothing at ' + width);
    const temp = copy.temp;
    fs.writeFileSync(temp, Buffer.from(webp.buffer, webp.byteOffset, webp.byteLength));
    made.push({ width: width, height: height, temp: temp, bytes: webp.byteLength });
  }
  return { width: image.width, height: image.height, made: made };
}

// In the worker site/lib/picture-copies.js starts: one job, one answer.
if (!isMainThread && workerData && workerData.pictureCopies) {
  makeCopies(workerData.pictureCopies).then(
    (done) => parentPort.postMessage({ ok: true, done: done }),
    (e) => parentPort.postMessage({ ok: false, why: String((e && e.message) || e) }));
}
