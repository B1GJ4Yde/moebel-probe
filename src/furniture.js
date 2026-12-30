// Möbelkatalog: Maße in Metern (Breite, Höhe, Tiefe), Ursprung = Bodenmitte, Vorderseite = +z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const PALETTES = {
  stoff: [['Petrol', '#1f6f78'], ['Rost', '#b5532d'], ['Sand', '#cbb892'], ['Salbei', '#8a9d80'], ['Anthrazit', '#3b3f45']],
  holz: [['Eiche', '#c79a63'], ['Nussbaum', '#6d4429'], ['Weiß', '#f0eee8'], ['Schwarz', '#26262a'], ['Kiefer', '#e2bd84']],
};

const mats = new Map();
let grain;
function woodGrain() {
  if (grain) return grain;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const y = (i * 71) % 256;
    g.strokeStyle = `rgba(60,30,10,${0.04 + (i % 5) * 0.025})`; g.lineWidth = 1 + (i % 3);
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + (i % 7) - 3, 170, y - (i % 5) + 2, 256, y); g.stroke();
  }
  grain = new THREE.CanvasTexture(c); grain.colorSpace = THREE.SRGBColorSpace;
  return grain;
}
function mat(kind, color) {
  const k = kind + color;
  if (!mats.has(k)) {
    const o = { color, roughness: 0.95 };
    if (kind === 'holz') Object.assign(o, { roughness: 0.55, map: woodGrain() });
    if (kind === 'metall') Object.assign(o, { roughness: 0.35, metalness: 0.8 });
    if (kind === 'licht') Object.assign(o, { emissive: '#ffd9a0', emissiveIntensity: 0.75 });
    if (kind === 'glas') Object.assign(o, { transparent: true, opacity: 0.32, depthWrite: false });
    mats.set(k, new THREE.MeshStandardMaterial(o));
  }
  return mats.get(k);
}

class Builder {
  parts = new Map();
  add(m, geo, x, y, z, rx = 0, ry = 0, rz = 0) {
    geo = geo.index ? geo.toNonIndexed() : geo;
    geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    if (!this.parts.has(m)) this.parts.set(m, []);
    this.parts.get(m).push(geo);
    return this;
  }
  // Quader: Mitte in x/z, Unterkante y
  box(m, w, h, d, x, y, z, r = 0.012, rx = 0) {
    return this.add(m, new RoundedBoxGeometry(w, h, d, r > 0.02 ? 4 : 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), x, y + h / 2, z, rx);
  }
  rod(m, r1, r2, h, x, y, z) { return this.add(m, new THREE.CylinderGeometry(r1, r2, h, 24), x, y + h / 2, z); }
  legs(m, w, d, h, r = 0.02, inset = 0.05) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.rod(m, r, r * 0.7, h, sx * (w / 2 - inset), 0, sz * (d / 2 - inset));
    return this;
  }
  done() {
    const g = new THREE.Group();
    for (const [m, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), m);
      mesh.castShadow = !m.transparent; mesh.receiveShadow = !m.transparent;
      g.add(mesh);
    }
    return g;
  }
}

const dark = () => mat('metall', '#2a2b2e');
const oak = () => mat('holz', '#c79a63');

function sofa(b, c, w, h, d, seats) {
  const f = mat('stoff', c), arm = 0.16, iw = w - 2 * arm;
  b.legs(oak(), w, d, 0.13, 0.022, 0.09).box(f, w, 0.2, d, 0, 0.12, 0, 0.04);
  for (const s of [-1, 1]) b.box(f, arm, 0.5, d, s * (w - arm) / 2, 0.12, 0, 0.06);
  b.box(f, w - 0.04, h - 0.17, 0.2, 0, 0.12, -d / 2 + 0.1, 0.07);
  for (let i = 0; i < seats; i++) {
    const cw = iw / seats, x = -iw / 2 + cw * (i + 0.5);
    b.box(f, cw - 0.012, 0.17, d - 0.2, x, 0.29, 0.1, 0.055);
    b.box(f, cw - 0.025, 0.4, 0.17, x, h - 0.42, -d / 2 + 0.265, 0.075, -0.14);
  }
}

export const CATALOG = {
  sofa: { name: 'Sofa', dim: [2.1, 0.85, 0.92], pal: 'stoff', c: 0, build: (b, c, w, h, d) => sofa(b, c, w, h, d, 3) },
  sessel: { name: 'Sessel', dim: [0.86, 0.82, 0.86], pal: 'stoff', c: 1, build: (b, c, w, h, d) => sofa(b, c, w, h, d, 1) },
  couchtisch: { name: 'Couchtisch', dim: [1.1, 0.42, 0.6], pal: 'holz', c: 0, top: true, build(b, c, w, h, d) {
    const m = mat('holz', c);
    b.box(m, w, 0.035, d, 0, h - 0.035, 0).box(m, w - 0.16, 0.02, d - 0.14, 0, 0.13, 0).legs(m, w, d, h - 0.03, 0.024, 0.07);
  } },
  esstisch: { name: 'Esstisch', dim: [1.8, 0.75, 0.9], pal: 'holz', c: 0, top: true, build(b, c, w, h, d) {
    const m = mat('holz', c);
    b.box(m, w, 0.04, d, 0, h - 0.04, 0).box(m, w - 0.24, 0.07, d - 0.24, 0, h - 0.11, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(m, 0.07, h - 0.03, 0.07, x * (w / 2 - 0.1), 0, z * (d / 2 - 0.1));
  } },
  stuhl: { name: 'Stuhl', dim: [0.46, 0.82, 0.52], pal: 'holz', c: 0, build(b, c, w, h, d) {
    const m = mat('holz', c);
    b.box(m, w, 0.035, d - 0.06, 0, 0.43, 0.03, 0.016);
    for (const x of [-1, 1]) {
      b.rod(m, 0.018, 0.014, 0.44, x * (w / 2 - 0.04), 0, d / 2 - 0.05);
      b.rod(m, 0.016, 0.016, h - 0.03, x * (w / 2 - 0.04), 0, -d / 2 + 0.03);
    }
    b.box(m, w, 0.15, 0.025, 0, h - 0.15, -d / 2 + 0.03, 0.011).box(m, w - 0.06, 0.05, 0.018, 0, 0.55, -d / 2 + 0.03, 0.008);
  } },
  regal: { name: 'Bücherregal', dim: [0.8, 2.0, 0.3], pal: 'holz', c: 2, build(b, c, w, h, d) {
    const m = mat('holz', c), n = 5, t = 0.022;
    for (const s of [-1, 1]) b.box(m, t, h, d, s * (w - t) / 2, 0, 0, 0.004);
    b.box(m, w - t, h - 0.05, 0.008, 0, 0.05, -d / 2 + 0.005, 0.002);
    for (let i = 0; i <= n; i++) b.box(m, w - 2 * t, t, d, 0, 0.05 + i * (h - 0.05 - t) / n, 0, 0.004);
    const cols = ['#1f6f78', '#b5532d', '#e5c04b', '#e9e4d8', '#3b3f45', '#7e4a5f'];
    for (const [shelf, start, count] of [[1, -0.34, 9], [2, -0.05, 8], [3, -0.34, 6], [4, 0.0, 7]]) {
      let x = start;
      for (let i = 0; i < count; i++) {
        const bw = 0.024 + ((i * 7 + shelf) % 4) * 0.007, bh = 0.2 + ((i * 5 + shelf * 3) % 5) * 0.018;
        b.box(mat('stoff', cols[(i + shelf * 2) % 6]), bw - 0.002, bh, 0.17, x + bw / 2, 0.05 + shelf * (h - 0.05 - t) / n + t, -0.03, 0.003);
        x += bw;
      }
    }
  } },
  sideboard: { name: 'Sideboard', dim: [1.6, 0.7, 0.42], pal: 'holz', c: 1, top: true, build(b, c, w, h, d) {
    const m = mat('holz', c);
    b.legs(dark(), w, d, 0.16, 0.014, 0.08).box(m, w, h - 0.15, d - 0.02, 0, 0.15, -0.01, 0.01);
    for (let i = 0; i < 3; i++) {
      const cw = w / 3, x = -w / 2 + cw * (i + 0.5);
      b.box(m, cw - 0.012, h - 0.18, 0.02, x, 0.165, d / 2 - 0.01, 0.004);
      b.box(dark(), 0.12, 0.012, 0.02, x, h - 0.1, d / 2 + 0.002, 0.004);
    }
  } },
  schreibtisch: { name: 'Schreibtisch', dim: [1.4, 0.74, 0.7], pal: 'holz', c: 4, top: true, build(b, c, w, h, d) {
    const m = mat('holz', c), k = dark();
    b.box(m, w, 0.03, d, 0, h - 0.03, 0);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.08);
      b.box(k, 0.04, 0.03, d - 0.06, x, 0, 0, 0.005).box(k, 0.04, 0.03, d - 0.06, x, h - 0.06, 0, 0.005);
      for (const z of [-1, 1]) b.box(k, 0.04, h - 0.04, 0.04, x, 0, z * (d / 2 - 0.05), 0.005);
    }
    b.box(m, 0.38, 0.13, d - 0.14, w / 2 - 0.32, h - 0.16, 0, 0.008);
  } },
  bett: { name: 'Bett 160', dim: [1.7, 1.0, 2.1], pal: 'stoff', c: 3, build(b, c, w, h, d) {
    const f = mat('stoff', c), white = mat('stoff', '#f4f1ea');
    b.box(oak(), w, 0.2, d - 0.06, 0, 0.12, 0.03, 0.02).legs(oak(), w, d, 0.14, 0.03, 0.12);
    b.box(f, w, h - 0.1, 0.09, 0, 0.1, -d / 2 + 0.045, 0.04);
    b.box(white, 1.6, 0.2, 1.96, 0, 0.3, 0.05, 0.06).box(f, 1.68, 0.12, 1.32, 0, 0.42, 0.375, 0.055);
    for (const s of [-1, 1]) b.box(white, 0.72, 0.13, 0.42, s * 0.39, 0.49, -0.7, 0.06, 0.12);
  } },
  lampe: { name: 'Stehlampe', dim: [0.42, 1.6, 0.42], pal: 'holz', c: 0, build(b, c, w, h) {
    const m = mat('holz', c);
    b.rod(m, 0.15, 0.16, 0.025, 0, 0, 0).rod(m, 0.012, 0.012, h - 0.25, 0, 0.02, 0);
    b.add(mat('licht', '#f6e6c8'), new THREE.CylinderGeometry(0.15, w / 2, 0.28, 40), 0, h - 0.14, 0);
  } },
  pflanze: { name: 'Pflanze', dim: [0.5, 0.75, 0.5], pal: 'stoff', c: 1, small: true, build(b, c, w, h) {
    b.rod(mat('stoff', c), 0.13, 0.1, 0.22, 0, 0, 0).rod(mat('stoff', '#3a2a1e'), 0.118, 0.118, 0.01, 0, 0.215, 0);
    for (let i = 0; i < 17; i++) {
      const a = i * 2.4, r = 0.05 + (i % 6) * 0.027, y = 0.62 - r * 0.9 + (i % 3) * 0.035;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const leaf = new THREE.SphereGeometry(1, 10, 8).scale(0.042, 0.105, 0.01).rotateX(0.35 + r * 3).rotateY(Math.PI / 2 - a);
      b.add(mat('stoff', i % 2 ? '#3f7a46' : '#2f6238'), leaf, x, y, z);
      const from = new THREE.Vector3(0, 0.2, 0), to = new THREE.Vector3(x, y, z), v = to.clone().sub(from);
      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()));
      b.add(mat('stoff', '#54703f'), new THREE.CylinderGeometry(0.003, 0.004, v.length(), 6), x / 2, (0.2 + y) / 2, z / 2, e.x, e.y, e.z);
    }
  } },
  teppich: { name: 'Teppich', dim: [2.3, 0.012, 1.6], pal: 'stoff', c: 2, flat: true, build(b, c, w, h, d) {
    b.box(mat('stoff', '#f1ebdd'), w, h - 0.002, d, 0, 0, 0, 0.004).box(mat('stoff', c), w - 0.16, h - 0.001, d - 0.16, 0, 0.001, 0, 0.004);
  } },
  eigen: { name: 'Eigenes Maß', dim: [1.0, 1.0, 0.5], pal: 'stoff', c: 0, custom: true, top: true, build(b, c, w, h, d) {
    b.add(mat('glas', c), new THREE.BoxGeometry(w, h, d), 0, h / 2, 0);
    const e = mat('stoff', c), t = 0.014;
    for (const s of [-1, 1]) for (const q of [-1, 1]) {
      b.box(e, w, t, t, 0, s < 0 ? 0 : h - t, q * (d - t) / 2, 0.003);
      b.box(e, t, t, d, q * (w - t) / 2, s < 0 ? 0 : h - t, 0, 0.003);
      b.box(e, t, h, t, s * (w - t) / 2, 0, q * (d - t) / 2, 0.003);
    }
  } },
};

export function buildPiece(type, c, dim) {
  const def = CATALOG[type], b = new Builder();
  def.build(b, PALETTES[def.pal][c][1], ...dim);
  return b.done();
}
