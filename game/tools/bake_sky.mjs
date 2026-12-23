// HDR skies -> a 4k JPEG for the backdrop (square-root encoded, clipped at 6x white) and a small
// float .hdr-like binary for lighting.   node tools/bake_sky.mjs <folder with *.hdr>
import sharp from 'sharp';
import fs from 'node:fs';
const dir = process.argv[2], out = new URL('../public/sky/', import.meta.url);
const pick = { day: 'kloofendal_48d_partly_cloudy_puresky', rain: 'overcast_soil_puresky', night: 'kloofendal_overcast_puresky' };
function readHdr(b) {
  let p = 0; const line = () => { let e = b.indexOf(10, p); const s = b.toString('latin1', p, e); p = e + 1; return s; };
  while (line() !== ''); const [, h, , w] = line().split(' ').map((x, i) => (i % 2 ? +x : x));
  const px = new Uint8Array(w * h * 4), row = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) {
    p += 4;
    for (let c = 0; c < 4; c++) for (let x = 0; x < w;) { let n = b[p++]; if (n > 128) { n -= 128; const v = b[p++]; while (n--) row[c * w + x++] = v; } else while (n--) row[c * w + x++] = b[p++]; }
    for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) px[(y * w + x) * 4 + c] = row[c * w + x];
  }
  return { w, h, px };
}
await Promise.all(Object.entries(pick).map(async ([k, f]) => {
  const { w, h, px } = readHdr(fs.readFileSync(`${dir}/${f}.hdr`));
  const img = Buffer.alloc(w * h * 3), W = 256, H = 128, small = new Float32Array(W * H * 3), s = w / W;
  let best = 0, bx = 0, by = 0;
  for (let i = 0; i < w * h; i++) {
    const e = px[i * 4 + 3] ? 2 ** (px[i * 4 + 3] - 136) : 0, x = i % w, y = (i / w) | 0; let l = 0;
    for (let c = 0; c < 3; c++) { const v = px[i * 4 + c] * e; l += v; img[i * 3 + c] = Math.min(255, Math.sqrt(Math.min(v, 6) / 6) * 255); small[(((y / s) | 0) * W + ((x / s) | 0)) * 3 + c] += Math.min(v, 60) / (s * s); }
    if (l > best) { best = l; bx = x; by = y; }
  }
  await sharp(img, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 86, chromaSubsampling: '4:4:4' }).toFile(new URL(`${k}.jpg`, out).pathname.slice(1));
  fs.writeFileSync(new URL(`${k}.bin`, out), Buffer.from(small.buffer));
  const el = 90 - (by / h) * 180, az = (bx / w) * 360; let hz = [0, 0, 0]; for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) hz[c] += small[(61 * W + x) * 3 + c] / W;
  console.log(k, 'sun elevation', el.toFixed(1), 'azimuth', az.toFixed(1), 'horizon', hz.map((v) => v.toFixed(3)).join(' '), fs.statSync(new URL(`${k}.jpg`, out)).size >> 10, 'KB');
}));
