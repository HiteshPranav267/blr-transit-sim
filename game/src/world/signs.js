// Shop signs, station boards and hoardings, drawn on canvas. Shop names are invented.
import * as THREE from 'three';
import { env } from './materials.js';

const SHOPS = [
  ['ಶ್ರೀ ಲಕ್ಷ್ಮೀ ಬೇಕರಿ', 'SRI LAKSHMI BAKERY', '#c8102e', '#fff', '#ffe04a'], ['ಉಡುಪಿ ಪಾರ್ಕ್', 'UDUPI PARK  VEG', '#0b6b3a', '#fff', '#ffe27a'],
  ['ಗಣೇಶ ಮೆಡಿಕಲ್ಸ್', 'GANESH MEDICALS', '#ffffff', '#0a7a3b', '#d3122a'], ['ಮೊಬೈಲ್ ಪಾಯಿಂಟ್', 'MOBILE POINT', '#10131c', '#fff', '#39c2ff'],
  ['ನಂದಿನಿ ಹಾರ್ಡ್‌ವೇರ್', 'NANDINI HARDWARE', '#f2b705', '#1c1c1c', '#a40e0e'], ['ಶಿವ ಟೈರ್ಸ್', 'SHIVA TYRES & BATTERY', '#14335f', '#ffd400', '#fff'],
  ['ಅಂಬಿಕಾ ಟೆಕ್ಸ್‌ಟೈಲ್ಸ್', 'AMBIKA TEXTILES', '#7b1648', '#ffe9b8', '#fff'], ['ಬಿರಿಯಾನಿ ಹೌಸ್', 'BIRYANI HOUSE', '#1a1208', '#ffb300', '#ff5a1f'],
  ['ಸಾಯಿ ಆಪ್ಟಿಕಲ್ಸ್', 'SAI OPTICALS', '#f4f6f8', '#17335f', '#e0242a'], ['ಕಾವೇರಿ ಸ್ವೀಟ್ಸ್', 'KAVERI SWEETS', '#e36414', '#fff', '#fff3c4'],
  ['ಮಂಜುನಾಥ ಸ್ಟೋರ್ಸ್', 'MANJUNATHA STORES', '#0f5c8c', '#fff', '#ffd84a'], ['ಫಿಟ್ ಜಿಮ್', 'IRON FLOOR GYM', '#0c0c0e', '#f5f5f5', '#e11d2e'],
  ['ಫರ್ನಿಚರ್', 'TEAK LINE FURNITURE', '#4a2c17', '#f7e6c8', '#f7e6c8'], ['ಡೆಂಟಲ್ ಕೇರ್', 'SMILE DENTAL CARE', '#e9f7f9', '#0b7d8c', '#0b7d8c'],
  ['ಕಂಪ್ಯೂಟರ್ಸ್', 'BYTE COMPUTERS  SERVICE', '#1746a2', '#fff', '#ffe14d'], ['ಚಹಾ ಕಟ್ಟೆ', 'CHAHA KATTE  TEA', '#2d4a22', '#f3eac2', '#f3eac2'],
];
const OFFICES = ['HELIX SYSTEMS', 'VANTARA LABS', 'NORTHWIND TECH', 'ORBITAL DATA', 'KAVERI SILICON', 'BLUE SLATE', 'TERRACE CLOUD', 'SIGMA WORKS'];
const FONT = '"Noto Sans Kannada","Nirmala UI",Tunga,"Segoe UI",sans-serif';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
export function toTexture(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

/** 1 column x 32 rows: 16 shops, 8 office names, 8 hoardings. */
export function signAtlas() {
  const W = 1024, R = 128, [c, g] = canvas(W, R * 32);
  g.textBaseline = 'middle';
  SHOPS.forEach(([kn, en, bg, fg, ac], i) => {
    const y = i * R; g.fillStyle = bg; g.fillRect(0, y, W, R);
    g.fillStyle = ac; if (i % 3 === 0) g.fillRect(0, y + R - 12, W, 12); if (i % 3 === 1) { g.fillRect(0, y, 14, R); g.fillRect(W - 14, y, 14, R); }
    g.fillStyle = ac; g.beginPath(); g.arc(74, y + 62, 40, 0, 7); g.fill(); g.fillStyle = bg; g.font = `700 46px ${FONT}`; g.textAlign = 'center'; g.fillText(en[0], 74, y + 66);
    g.fillStyle = fg; g.textAlign = 'left'; g.font = `700 46px ${FONT}`; g.fillText(kn, 140, y + 36, 640); g.font = `800 48px "Segoe UI",Arial`; g.fillText(en, 140, y + 90, 640);
    g.font = '600 24px "Segoe UI"'; g.textAlign = 'right'; g.fillText('Ph: 080-2' + (100000 + i * 48271 % 899999), W - 28, y + 100);
  });
  OFFICES.forEach((n, k) => { const y = (16 + k) * R; g.fillStyle = '#0b0d10'; g.fillRect(0, y, W, R); g.fillStyle = '#f2f6fa'; g.textAlign = 'center'; g.font = '600 84px "Segoe UI",Arial'; g.fillText(n, W / 2, y + 68, W - 60); });
  const ads = [['#c5162e', '#fff', 'MONSOON SALE', 'up to 40% off'], ['#0d3b66', '#fff', '2 & 3 BHK HOMES', 'near the metro'], ['#f5c400', '#161616', 'FILTER COFFEE', 'since 1968'], ['#ffffff', '#0d6b4f', 'CARE HOSPITAL', 'open 24 x 7'], ['#1b1b3a', '#ffd166', 'LEARN TO DRIVE', 'call today'], ['#0a7f5a', '#fff', 'FRESH EVERY MORNING', 'milk, curd, paneer'], ['#7a0f3c', '#ffe8c2', 'SILK FESTIVAL', '12 to 31 December'], ['#22577a', '#fff', 'GOLD LOANS', 'in 20 minutes']];
  ads.forEach(([bg, fg, a, b], k) => { const y = (24 + k) * R, q = g.createLinearGradient(0, y, W, y + R); q.addColorStop(0, bg); q.addColorStop(1, '#00000055'); g.fillStyle = bg; g.fillRect(0, y, W, R); g.fillStyle = q; g.fillRect(0, y, W, R); g.fillStyle = fg; g.textAlign = 'left'; g.font = '800 62px "Segoe UI",Arial'; g.fillText(a, 40, y + 48, 720); g.font = '500 34px "Segoe UI"'; g.fillText(b, 42, y + 98); g.beginPath(); g.arc(W - 120, y + 64, 46, 0, 7); g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1; });
  return toTexture(c);
}
/** Each copy of a building shows different shops: rows are shifted per instance within their group. */
export function signMaterial() {
  const m = new THREE.MeshStandardMaterial({ map: signAtlas(), roughness: 0.4 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = env.uNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vOn;').replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_INSTANCING
        float hs = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        float row = floor((1.0 - uv.y) * 32.0), top = row < 16.0 ? 0.0 : row < 24.0 ? 16.0 : 24.0, n = row < 16.0 ? 16.0 : 8.0;
        float r2 = top + mod(row - top + floor(hs * n), n); vMapUv.y += (row - r2) / 32.0;
        vOn = step(0.25, fract(hs * 7.3 + row * 0.37));
      #else
        vOn = 1.0;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOn; uniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uNight * vOn * 1.1;');
  };
  return m;
}
/** uv rectangle of one row, inset so rows do not bleed into each other. */
export const signUv = (row, u0 = 0, u1 = 1) => { const a = 1 - (row + 0.97) / 32, b = 1 - (row + 0.03) / 32; return [[u0, a], [u1, a], [u1, b], [u0, b]]; };

export function stationBoard(st) {
  const [c, g] = canvas(2048, 256); g.fillStyle = '#f7c600'; g.fillRect(0, 0, 2048, 256); g.fillStyle = '#16181c'; g.fillRect(0, 0, 2048, 14); g.fillRect(0, 242, 2048, 14);
  g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = `700 104px ${FONT}`; g.fillText(st.kn, 1024, 84, 1800); g.font = '700 92px "Segoe UI",Arial'; g.fillText(st.name, 1024, 188, 1800);
  return toTexture(c);
}
export function stationSign(st) { // dark strip that hangs over the platform
  const [c, g] = canvas(1024, 192); g.fillStyle = '#15181d'; g.fillRect(0, 0, 1024, 192); g.fillStyle = '#f7c600'; g.fillRect(0, 0, 22, 192);
  g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.font = `600 66px ${FONT}`; g.fillText(st.kn, 60, 58, 900); g.font = '600 62px "Segoe UI",Arial'; g.fillText(st.name, 60, 136, 900);
  return toTexture(c);
}
/** Amber LED display on the front of a train. */
export function ledText(text) {
  const [c, g] = canvas(1024, 128); g.fillStyle = '#050403'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#ffb21a'; g.font = '700 92px Consolas,monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text.toUpperCase(), 512, 68, 990);
  g.fillStyle = '#050403'; for (let i = 0; i < 1024; i += 6) g.fillRect(i, 0, 2, 128); for (let i = 0; i < 128; i += 6) g.fillRect(0, i, 1024, 2);
  return toTexture(c);
}
