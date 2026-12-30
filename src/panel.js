// Schwebendes Bedienfeld in AR: eine Canvas-Textur mit antippbaren Flächen.
import * as THREE from 'three';
import { CATALOG, PALETTES } from './furniture.js';

// Der Inhalt beginnt unter der Griffleiste, deren Flächen negative y-Werte haben.
const W = 1440, HEAD = 110, BODY = 1240, H = BODY + HEAD, INK = '#10292d', CORAL = '#ff6b4a', PAPER = '#ffffff', SOFT = '#e4efee';
const cm = (m) => Math.round(m * 100);

export class Panel {
  constructor(thumbs) {
    this.thumbs = thumbs; this.areas = []; this.hover = null;
    this.canvas = document.createElement('canvas'); this.canvas.width = W; this.canvas.height = H;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.86 * H / W), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false }));
    this.mesh.renderOrder = 5;
  }
  actAt(uv) {
    const x = uv.x * W, y = (1 - uv.y) * H - HEAD;
    return this.areas.find((a) => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h)?.act ?? null;
  }
  setHover(act) { if (act !== this.hover) { this.hover = act; this.draw(this.state); } }
  draw(state) {
    this.state = state; this.areas = [];
    const g = this.canvas.getContext('2d');
    const rr = (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
    const text = (s, x, y, size, color = INK, weight = 500, align = 'left') => {
      g.font = `${weight} ${size}px system-ui, Roboto, sans-serif`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y);
    };
    const button = (label, act, x, y, w, h, { on = true, primary = false } = {}) => {
      const hov = on && this.hover === act;
      rr(x, y, w, h, 22, hov ? CORAL : primary ? INK : SOFT);
      text(label, x + w / 2, y + h / 2 + 2, 32, !on ? '#8fa5a6' : hov ? INK : primary ? '#fff' : INK, 600, 'center');
      if (on) this.areas.push({ x, y, w, h, act });
    };
    g.setTransform(1, 0, 0, 1, 0, HEAD);
    g.clearRect(0, -HEAD, W, H);
    rr(0, -HEAD, W, H, 48, PAPER);
    const held = this.hover === 'grab';
    rr(40, 24 - HEAD, W - 380, 88, 22, held ? CORAL : SOFT);
    for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(76 + (i % 3) * 20, 58 - HEAD + (i > 2 ? 20 : 0), 5, 0, 7); g.fillStyle = INK; g.fill(); }
    text('Halten und ziehen verschiebt das Menü', 156, 70 - HEAD, 32, INK, 600);
    this.areas.push({ x: 40, y: 24 - HEAD, w: W - 380, h: 88, act: 'grab' });
    button('Ausblenden', 'hide', W - 320, 24 - HEAD, 280, 88);

    const cols = 5, gap = 16, tw = (W - 80 - gap * (cols - 1)) / cols, th = 214;
    Object.entries(CATALOG).forEach(([type, d], i) => {
      const x = 40 + (i % cols) * (tw + gap), y = 40 + Math.floor(i / cols) * (th + gap), act = 'add:' + type;
      const hov = this.hover === act;
      rr(x, y, tw, th, 26, hov ? CORAL : SOFT);
      const t = this.thumbs[type]; if (t) g.drawImage(t, x + (tw - 184) / 2, y + 4, 184, 138);
      text(d.name, x + tw / 2, y + 158, 30, INK, 650, 'center');
      text(`${cm(d.dim[0])} × ${cm(d.dim[2])} cm`, x + tw / 2, y + 191, 24, '#3d5a5e', 500, 'center');
      this.areas.push({ x, y, w: tw, h: th, act });
    });
    // Die zwei freien Kacheln der letzten Reihe
    const fx = 40 + 3 * (tw + gap), fy = 40 + 2 * (th + gap), fw = 2 * tw + gap;
    button('Rückgängig', 'undo', fx, fy, fw, 99, { on: state.canUndo });
    button(state.walls ? `${state.walls} Wände erkannt` : 'Raum scannen', 'scan', fx, fy + 115, fw, 99, { on: !state.walls && state.canScan });

    const top = 744, s = state.sel;
    g.fillStyle = SOFT; g.fillRect(40, top - 8, W - 80, 3);
    if (s) {
      text(s.name, 40, top + 50, 46, INK, 750);
      text(`${cm(s.dim[0])} breit, ${cm(s.dim[2])} tief, ${cm(s.dim[1])} hoch (cm)`, 40, top + 102, 30, '#3d5a5e');
      PALETTES[CATALOG[s.type].pal].forEach(([, col], i) => {
        const x = W - 40 - 96 * (5 - i) + 8, act = 'color:' + i;
        rr(x - 4, top + 26, 88, 88, 44, s.c === i || this.hover === act ? CORAL : '#c9d8d8');
        rr(x + 4, top + 34, 72, 72, 36, col);
        this.areas.push({ x: x - 4, y: top + 26, w: 88, h: 88, act });
      });
      const y = top + 142, bw = 256;
      [['↺ 15°', 'rot:15'], ['↻ 15°', 'rot:-15'], ['90° drehen', 'rot:90'], ['Kopieren', 'dup'], ['Löschen', 'del']]
        .forEach(([l, a], i) => button(l, a, 40 + i * (bw + 20), y, bw, 92));
      if (CATALOG[s.type].custom) ['Breite', 'Tiefe', 'Höhe'].forEach((l, i) => {
        const ax = [0, 2, 1][i], x = 40 + i * 460;
        button('−', `dim:${ax}:-5`, x, y + 112, 92, 92); button('+', `dim:${ax}:5`, x + 348, y + 112, 92, 92);
        text(`${l} ${cm(s.dim[ax])} cm`, x + 220, y + 160, 31, INK, 600, 'center');
      });
    } else {
      text('Möbel antippen und in den Raum ziehen.', 40, top + 58, 42, INK, 700);
      text('Halten und bewegen verschiebt. Zum Drehen zusätzlich die zweite Hand', 40, top + 120, 32, '#3d5a5e');
      text('zusammenkneifen und seitlich bewegen, oder den Stick benutzen.', 40, top + 164, 32, '#3d5a5e');
      text('Menü ausgeblendet? Kurz ins Leere tippen', 40, top + 226, 32, '#3d5a5e');
      text('oder am Controller A oder X drücken.', 40, top + 270, 32, '#3d5a5e');
    }
    // Feinabgleich: Minus rückt Möbel näher an die echte Fläche
    const by = BODY - 126;
    g.fillStyle = SOFT; g.fillRect(40, by - 20, W - 80, 3);
    [['Boden', 'floor', state.floor, true], ['Wand', 'wall', state.wall ?? 0, state.wall !== null]].forEach(([l, id, val, on], i) => {
      const x = 40 + i * 490;
      button('−', `${id}:-1`, x, by, 92, 92, { on }); button('+', `${id}:1`, x + 368, by, 92, 92, { on });
      text(on ? `${l} ${val > 0 ? '+' : val < 0 ? '−' : ''}${Math.abs(val)} cm` : `${l}: kein Kontakt`, x + 230, by + 48, on ? 31 : 27, on ? INK : '#5f7a7c', 600, 'center');
    });
    button('AR beenden', 'exit', W - 40 - 330, by, 330, 92, { primary: true });
    this.tex.needsUpdate = true;
  }
}
