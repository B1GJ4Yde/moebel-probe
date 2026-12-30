import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CATALOG, PALETTES, buildPiece } from './furniture.js';
import { rectOf, inside, snapToWalls, conflicts, touches } from './layout.js';
import { Panel } from './panel.js';

const $ = (id) => document.getElementById(id);
const cm = (m) => Math.round(m * 100);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('moebelprobe.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('moebelprobe.' + k, JSON.stringify(v)); } catch { /* privater Modus */ } },
};

// ---------- Szene ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true, preserveDrawingBuffer: false });
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
const pm = new THREE.PMREMGenerator(renderer);
scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.65;
const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 60);
const sun = new THREE.DirectionalLight('#fff3e2', 2.1);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 14 });
scene.add(sun, sun.target);

// "room" trägt alle Möbel. In AR folgt er einem Raumanker, damit nichts wegdriftet.
const room = new THREE.Group(); scene.add(room);
const shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.38 }));
shadowFloor.receiveShadow = true; shadowFloor.position.y = 0.001; shadowFloor.visible = false; scene.add(shadowFloor);

// Vorschauraum für den normalen Bildschirm
const stage = new THREE.Group(); scene.add(stage);
const RW = 5.2, RD = 4.2, RH = 2.5;
{
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
  const g = c.getContext('2d');
  for (let r = 0; r < 8; r++) for (let i = -1; i < 3; i++) {
    const x = i * 512 + (r % 3) * 170, l = 66 + ((r * 5 + i * 3 + 9) % 5) * 2.2;
    g.fillStyle = `hsl(33 38% ${l}%)`; g.fillRect(x, r * 128, 510, 126);
    for (let k = 0; k < 7; k++) { g.fillStyle = 'rgba(110,70,30,.07)'; g.fillRect(x, r * 128 + 8 + k * 17 + (i + 1) * 3, 510, 2); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2.4, 3); t.anisotropy = 8;
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.receiveShadow = true; stage.add(o); };
  const wall = new THREE.MeshStandardMaterial({ color: '#4f9a9c', roughness: 1 }), trim = new THREE.MeshStandardMaterial({ color: '#f4f6f3', roughness: 0.8 });
  add(new THREE.BoxGeometry(RW, 0.1, RD), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }), 0, -0.05, 0);
  add(new THREE.BoxGeometry(RW + 0.1, RH, 0.1), wall, -0.05, RH / 2, -RD / 2 - 0.05);
  add(new THREE.BoxGeometry(0.1, RH, RD), wall, -RW / 2 - 0.05, RH / 2, 0);
  add(new THREE.BoxGeometry(RW, 0.08, 0.014), trim, 0, 0.04, -RD / 2 + 0.007);
  add(new THREE.BoxGeometry(0.014, 0.08, RD), trim, -RW / 2 + 0.007, 0.04, 0);
}
const previewWalls = [
  { x: 0, z: -RD / 2, ux: 1, uz: 0, hx: RW / 2, hz: 0.005, nx: 0, nz: 1, y0: 0, y1: RH },
  { x: -RW / 2, z: 0, ux: 0, uz: 1, hx: RD / 2, hz: 0.005, nx: 1, nz: 0, y0: 0, y1: RH },
];

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(-0.35, 0.55, -0.45); orbit.maxPolarAngle = 1.5; orbit.minDistance = 2; orbit.maxDistance = 11; orbit.enableDamping = true;
camera.position.set(4.3, 3.0, 5.1);

// Markierung und Maßschild der Auswahl
const outline = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: '#ff6b4a', transparent: true, opacity: 0.95, side: THREE.DoubleSide, toneMapped: false }));
outline.visible = false; room.add(outline);
const labelCanvas = document.createElement('canvas'); labelCanvas.width = 768; labelCanvas.height = 176;
const labelTex = new THREE.CanvasTexture(labelCanvas); labelTex.colorSpace = THREE.SRGBColorSpace;
const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, depthTest: false, toneMapped: false }));
label.scale.set(1.0, 0.229, 1); label.renderOrder = 4; label.visible = false; room.add(label);

// ---------- Zustand ----------
let pieces = [], sel = null, walls = previewWalls, surfaces = [], history = [], inAR = false, nextId = 1;
const serialize = () => pieces.map(({ type, c, dim, x, y, z, yaw }) => ({ type, c, dim, x, y, z, yaw }));
const remember = () => { history.push(JSON.stringify(serialize())); if (history.length > 40) history.shift(); };
const save = () => store.set(inAR ? 'ar' : 'vorschau', serialize());
const sync = (p) => { p.obj.position.set(p.x, p.y, p.z); p.obj.rotation.y = p.yaw; };

function rebuild(p) {
  if (p.obj) { room.remove(p.obj); p.obj.traverse((o) => o.geometry?.dispose()); }
  p.obj = buildPiece(p.type, p.c, p.dim); p.obj.userData.piece = p;
  room.add(p.obj); sync(p);
}
function create(d) {
  const def = CATALOG[d.type];
  const p = { id: nextId++, name: def.name, flat: !!def.flat, small: !!def.small, top: !!def.top, ...d, dim: [...d.dim] };
  rebuild(p); pieces.push(p); return p;
}
function removePiece(p) { room.remove(p.obj); p.obj.traverse((o) => o.geometry?.dispose()); pieces = pieces.filter((q) => q !== p); if (sel === p) sel = null; }
function load(list) {
  for (const p of [...pieces]) removePiece(p);
  for (const d of list ?? []) if (CATALOG[d.type] && PALETTES[CATALOG[d.type].pal][d.c]) create(d);
  sel = null; refresh();
}
// Was steht auf diesem Tisch? Wandert beim Verschieben mit.
const riders = (p) => (p.top ? pieces.filter((q) => q !== p && q.small && Math.abs(q.y - p.y - p.dim[1]) < 0.01 && inside(rectOf(p), q.x, q.z)) : []);
function moveTo(p, x, z, yaw, carried = riders(p)) {
  const da = yaw - p.yaw, c = Math.cos(da), s = Math.sin(da);
  for (const q of carried) {
    const dx = q.x - p.x, dz = q.z - p.z;
    q.x = x + dx * c + dz * s; q.z = z - dx * s + dz * c; q.yaw += da; sync(q);
  }
  p.x = x; p.z = z; p.yaw = yaw; sync(p);
}

function refresh() { drawSelection(); drawUI(); save(); }
let labelKey = '';
function drawSelection() {
  outline.visible = label.visible = !!sel;
  if (!sel) return;
  const bad = conflicts(sel, pieces, walls);
  const [w, h, d] = sel.dim, a = w / 2 + 0.02, b = d / 2 + 0.02, t = 0.018;
  const ring = new THREE.Shape([[-a - t, -b - t], [a + t, -b - t], [a + t, b + t], [-a - t, b + t]].map((v) => new THREE.Vector2(...v)));
  ring.holes.push(new THREE.Path([[-a, -b], [-a, b], [a, b], [a, -b]].map((v) => new THREE.Vector2(...v))));
  outline.geometry.dispose(); outline.geometry = new THREE.ShapeGeometry(ring).rotateX(-Math.PI / 2);
  outline.position.set(sel.x, sel.y + 0.006, sel.z); outline.rotation.y = sel.yaw;
  outline.material.color.set(bad ? '#e0193c' : '#ff6b4a');
  label.position.set(sel.x, sel.y + h + 0.18, sel.z);
  const key = [sel.name, sel.dim, bad].join();
  if (key === labelKey) return;
  labelKey = key;
  const g = labelCanvas.getContext('2d'); g.clearRect(0, 0, 768, 176);
  g.beginPath(); g.roundRect(4, 4, 760, 168, 40); g.fillStyle = bad ? '#c9153a' : '#10292d'; g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.font = '700 54px system-ui, sans-serif'; g.fillText(bad ? `Kollision: ${bad}` : sel.name, 384, 60);
  g.font = '500 42px system-ui, sans-serif'; g.fillText(`${cm(w)} × ${cm(d)} × ${cm(h)} cm`, 384, 122);
  labelTex.needsUpdate = true;
}

// ---------- Aktionen (Bedienfeld in AR und Leiste am Bildschirm) ----------
const v = new THREE.Vector3(), v2 = new THREE.Vector3();
function spawnPoint() {
  if (!inAR) return { x: 0.2, z: 0.5, yaw: 0 };
  const cam = renderer.xr.getCamera();
  cam.getWorldPosition(v); cam.getWorldDirection(v2); v2.y = 0; v2.normalize();
  v.addScaledVector(v2, 1.9); room.worldToLocal(v);
  return { x: v.x, z: v.z, yaw: Math.atan2(-v2.x, -v2.z) - room.rotation.y };
}
function freeSpot(p) {
  const { x, z } = p;
  for (let i = 0; i < 60; i++) {
    const a = i * 2.4, r = 0.17 * Math.sqrt(i) * 1.6;
    p.x = x + Math.cos(a) * r; p.z = z + Math.sin(a) * r;
    if (!conflicts(p, pieces, walls) && (inAR || (Math.abs(p.x) < RW / 2 - 0.3 && Math.abs(p.z) < RD / 2 - 0.3))) return;
  }
  p.x = x; p.z = z;
}
function act(a) {
  const [cmd, arg, arg2] = a.split(':');
  if (cmd === 'undo') { if (history.length) load(JSON.parse(history.pop())); return; }
  if (cmd === 'exit') { renderer.xr.getSession()?.end(); return; }
  if (cmd === 'scan') { scanRoom(); return; }
  if (cmd === 'hide') { hidePanel(); return; }
  if (cmd === 'floor') { shiftFloor(+arg / 100); return; }
  if (cmd === 'wall') { shiftWall(+arg / 100); return; }
  if (cmd !== 'add' && cmd !== 'clear' && !sel) return;
  remember();
  if (cmd === 'add') {
    const def = CATALOG[arg];
    sel = create({ type: arg, c: def.c, dim: def.dim, y: 0, ...spawnPoint() }); freeSpot(sel); sync(sel);
  }
  if (cmd === 'clear') { for (const p of [...pieces]) removePiece(p); }
  if (cmd === 'color') { sel.c = +arg; rebuild(sel); }
  if (cmd === 'rot') moveTo(sel, sel.x, sel.z, sel.yaw + THREE.MathUtils.degToRad(+arg));
  if (cmd === 'dup') { const { type, c, dim, x, z, yaw } = sel; sel = create({ type, c, dim, x: x + dim[0] * Math.cos(yaw) + 0.05, y: 0, z: z - dim[0] * Math.sin(yaw), yaw }); freeSpot(sel); sync(sel); }
  if (cmd === 'del') { for (const q of riders(sel)) { q.y = 0; sync(q); } removePiece(sel); }
  if (cmd === 'dim') {
    const on = riders(sel);
    sel.dim[+arg] = Math.min(4, Math.max(0.05, Math.round(sel.dim[+arg] * 100 + +arg2) / 100)); rebuild(sel);
    for (const q of on) { q.y = sel.y + sel.dim[1]; sync(q); }
  }
  refresh();
}

// ---------- Zeigen, Greifen, Ziehen ----------
// Ein Zeiger ist ein Strahl in Weltkoordinaten: Maus, Controller oder Hand.
const rc = new THREE.Raycaster();
const local = new THREE.Ray(), inv = new THREE.Matrix4();
const makePointer = () => ({ ray: new THREE.Ray(), drag: null, spin: null, pending: null, grab: null, downAt: 0, hitDist: 0, on: false });
const pointers = { mouse: makePointer(), xr: [makePointer(), makePointer()] };

function pieceHit(p) {
  rc.ray.copy(p.ray); rc.far = 12;
  const h = rc.intersectObjects(pieces.map((q) => q.obj), true)[0];
  if (!h) return null;
  let o = h.object; while (!o.userData.piece) o = o.parent;
  return { piece: o.userData.piece, distance: h.distance };
}
function panelHit(p) {
  if (!inAR || !panel.mesh.visible) return null;
  rc.ray.copy(p.ray); rc.far = 5;
  const h = rc.intersectObject(panel.mesh)[0];
  return h ? { act: panel.actAt(h.uv), distance: h.distance } : null;
}
const toLocal = (p) => { room.updateMatrixWorld(); return local.copy(p.ray).applyMatrix4(inv.copy(room.matrixWorld).invert()); };
const pitch = (d) => Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)), heading = (d) => Math.atan2(d.x, d.z);

function startDrag(p, piece) {
  // Der Strahl wird gedanklich auf den Fußpunkt umgelenkt, damit beim Greifen nichts springt.
  const r = toLocal(p), base = v.set(piece.x, piece.y, piece.z).sub(r.origin).normalize();
  p.drag = { piece, dYaw: heading(base) - heading(r.direction), dPitch: pitch(base) - pitch(r.direction), x: piece.x, z: piece.z, yaw: piece.yaw, carried: riders(piece), before: JSON.stringify(serialize()), moved: false };
}
function surfaceAt(o, d, piece) {
  let best = null;
  const test = (y, rect) => {
    if (d.y > -0.03) return;
    const t = (y - o.y) / d.y; if (t <= 0 || (best && t > best.t)) return;
    const x = o.x + d.x * t, z = o.z + d.z * t;
    if (!rect || inside(rect, x, z)) best = { t, x, y, z };
  };
  test(0, null);
  if (piece.small) {
    for (const s of surfaces) test(s.y, s);
    for (const q of pieces) if (q.top && q !== piece) test(q.y + q.dim[1], rectOf(q));
  }
  return best;
}
function updateDrag(p) {
  const g = p.drag, q = g.piece;
  if (!pieces.includes(q)) { p.drag = null; return; }
  const r = toLocal(p), h = heading(r.direction) + g.dYaw, t = THREE.MathUtils.clamp(pitch(r.direction) + g.dPitch, -1.55, 1.5);
  const hit = surfaceAt(r.origin, v2.set(Math.sin(h) * Math.cos(t), Math.sin(t), Math.cos(h) * Math.cos(t)), q);
  if (hit) {
    const dx = hit.x - r.origin.x, dz = hit.z - r.origin.z, k = Math.min(1, (inAR ? 7 : 14) / Math.hypot(dx, dz));
    g.x = r.origin.x + dx * k; g.z = r.origin.z + dz * k; g.y = hit.y;
    if (!inAR) { g.x = THREE.MathUtils.clamp(g.x, -RW / 2, RW / 2); g.z = THREE.MathUtils.clamp(g.z, -RD / 2, RD / 2); }
  }
  const s = q.flat || g.y > 0.01 ? g : snapToWalls(q, g.x, g.z, g.yaw, walls);
  const y = g.y ?? q.y;
  if (Math.hypot(s.x - q.x, s.z - q.z) > 0.0005 || Math.abs(s.yaw - q.yaw) > 0.0005 || y !== q.y) {
    g.moved = true; q.y = y; moveTo(q, s.x, s.z, s.yaw, g.carried); drawSelection();
  }
}
function down(p) {
  p.downAt = performance.now(); p.on = true;
  // Hält die andere Hand schon ein Möbel, dreht diese, auch wenn sie aufs Bedienfeld zeigt.
  const other = pointers.xr.find((q) => q !== p && q.drag);
  if (inAR && other) { p.spin = { g: other.drag, yaw: other.drag.yaw, at: lateral(p) }; return 'spin'; }
  const ph = panelHit(p), fh = pieceHit(p);
  if (ph && (!fh || ph.distance < fh.distance)) {
    if (!ph.act || ph.act === 'grab') { grabPanel(p, ph.distance); return 'panel'; }
    act(ph.act);
    if (ph.act.startsWith('add:') && sel) p.pending = sel; // aus dem Bedienfeld herausziehen
    return 'panel';
  }
  if (fh) { sel = fh.piece; startDrag(p, sel); drawSelection(); drawUI(); return 'piece'; }
  return null;
}
const lateral = (p) => { v.setFromMatrixColumn(renderer.xr.getCamera().matrixWorld, 0); return v.dot(p.ray.origin); };
function move(p) {
  if (p.pending) {
    if (!pieces.includes(p.pending)) p.pending = null;
    else if (!panelHit(p)) {
      const q = p.pending; p.pending = null;
      p.drag = { piece: q, dYaw: 0, dPitch: 0, x: q.x, z: q.z, yaw: q.yaw, carried: [], moved: false, before: null };
    }
  }
  if (p.grab) movePanel(p);
  if (p.spin) p.spin.g.yaw = p.spin.yaw + (lateral(p) - p.spin.at) * 5;
  if (p.drag) updateDrag(p);
}
function up(p) {
  const g = p.drag;
  p.on = false; p.drag = p.pending = p.spin = p.grab = null;
  if (g) { if (g.moved && g.before) { history.push(g.before); if (history.length > 40) history.shift(); } refresh(); }
}

// Maus und Touch
const el = renderer.domElement;
let pressXY = [0, 0];
const mouseRay = (e) => {
  const b = el.getBoundingClientRect();
  rc.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), camera);
  pointers.mouse.ray.copy(rc.ray);
};
el.addEventListener('pointerdown', (e) => {
  if (inAR || !e.isPrimary || e.button) return;
  pressXY = [e.clientX, e.clientY]; mouseRay(e);
  if (down(pointers.mouse) === 'piece') { orbit.enabled = false; el.setPointerCapture(e.pointerId); }
}, true);
el.addEventListener('pointermove', (e) => {
  if (inAR || !e.isPrimary) return;
  mouseRay(e);
  if (pointers.mouse.drag) move(pointers.mouse); else if (e.pointerType === 'mouse' && !e.buttons) el.style.cursor = pieceHit(pointers.mouse) ? 'grab' : '';
});
const release = (e) => {
  if (!e.isPrimary || !pointers.mouse.on) return;
  const dragged = !!pointers.mouse.drag; up(pointers.mouse); orbit.enabled = true;
  if (!dragged && Math.hypot(e.clientX - pressXY[0], e.clientY - pressXY[1]) < 5 && sel) { sel = null; refresh(); }
};
el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release);
addEventListener('keydown', (e) => {
  if (inAR) return;
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); act('undo'); }
  else if (e.ctrlKey || e.metaKey || e.altKey || !sel) return;
  else if (e.key === 'r' || e.key === 'R') act(e.shiftKey ? 'rot:-15' : 'rot:15');
  else if (e.key === 'Delete' || e.key === 'Backspace') act('del');
});

// Controller und Hände
pointers.xr.forEach((p, i) => {
  const c = p.ctrl = renderer.xr.getController(i); scene.add(c);
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.003, 1, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.75, toneMapped: false }));
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.009, 16, 12), new THREE.MeshBasicMaterial({ color: '#ff6b4a', toneMapped: false, depthTest: false, transparent: true }));
  dot.renderOrder = 6; c.add(line, dot); p.line = line; p.dot = dot;
  c.addEventListener('connected', (e) => { p.src = e.data; });
  c.addEventListener('disconnected', () => { p.src = null; up(p); });
  const read = () => { c.updateWorldMatrix(true, false); p.ray.origin.setFromMatrixPosition(c.matrixWorld); p.ray.direction.set(0, 0, -1).transformDirection(c.matrixWorld); };
  p.read = read;
  c.addEventListener('selectstart', () => { read(); p.empty = down(p) === null; });
  c.addEventListener('selectend', () => {
    const tap = p.empty && performance.now() - p.downAt < 350; p.empty = false; up(p);
    if (tap) { sel = null; if (!panelInView()) placePanel(); refresh(); }
  });
});

// ---------- AR-Sitzung ----------
let panel, anchor = null, anchorState = 'none', lastPlanes = 0, sessionStart = 0, scanned = false, panelPlaced = false, anchorTimer = 0;

function placePanel() {
  const cam = renderer.xr.getCamera();
  cam.getWorldPosition(v); cam.getWorldDirection(v2);
  const a = Math.atan2(v2.x, v2.z) + 0.42; // etwas links, damit die Raummitte frei bleibt
  panel.mesh.position.set(v.x + Math.sin(a) * 0.95, v.y - 0.22, v.z + Math.cos(a) * 0.95);
  panel.mesh.lookAt(v.x, v.y - 0.05, v.z);
  panel.mesh.visible = true;
}
function hidePanel() { panel.mesh.visible = false; for (const p of pointers.xr) p.grab = p.pending = null; }
// Ein sichtbares Menü bleibt, wo es hingestellt wurde. Nur ein verlorenes wird geholt.
function panelInView() {
  if (!panel.mesh.visible) return false;
  const cam = renderer.xr.getCamera();
  cam.getWorldPosition(v); cam.getWorldDirection(v2);
  const to = panel.mesh.position.clone().sub(v);
  return to.length() < 3 && to.angleTo(v2) < 0.8;
}
const headDistance = (p) => Math.max(0.15, renderer.xr.getCamera().getWorldPosition(v).distanceTo(p.ray.origin));
function grabPanel(p, distance) {
  for (const q of pointers.xr) q.grab = null;
  const at = p.ray.at(distance, new THREE.Vector3());
  p.grab = { distance, reach: headDistance(p), offset: panel.mesh.worldToLocal(at) };
}
function movePanel(p) {
  const g = p.grab, m = panel.mesh;
  // Arm ausstrecken schiebt das Menü weg, heranziehen holt es näher.
  const d = THREE.MathUtils.clamp(g.distance * headDistance(p) / g.reach, 0.35, 3);
  const at = p.ray.at(d, new THREE.Vector3()), head = renderer.xr.getCamera().getWorldPosition(v);
  const face = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(head, at, m.up));
  m.quaternion.slerp(face, 0.25);
  m.position.copy(at).sub(g.offset.clone().applyQuaternion(m.quaternion));
  m.updateMatrixWorld();
}
// ---------- Feinabgleich ----------
// Der Raumscan der Quest liegt oft ein paar Zentimeter neben der echten Fläche.
// Die Korrektur gilt für den Boden und je Wand und wird gespeichert.
let floorY = 0, calib = { floor: 0, walls: [] };
const round = (m) => Math.round(m * 1000) / 1000;
const placeFloor = () => { room.position.y = floorY + calib.floor; shadowFloor.position.y = room.position.y + 0.001; };
const wallFix = (nx, nz, k) => calib.walls.find((w) => w.nx * nx + w.nz * nz > 0.97 && Math.abs(w.k - k) < 0.12);
function wallOfSelection() {
  if (!sel) return null;
  const facing = (w) => Math.sin(sel.yaw) * w.nx + Math.cos(sel.yaw) * w.nz;
  return walls.filter((w) => touches(sel, w)).sort((a, b) => facing(b) - facing(a))[0] ?? null;
}
function shiftFloor(d) {
  const next = round(THREE.MathUtils.clamp(calib.floor + d, -0.3, 0.3)); d = next - calib.floor;
  // Was auf einem echten Tisch steht, bleibt auf dessen Höhe.
  for (const q of pieces) if (q.y > 0.01 && !pieces.some((t) => riders(t).includes(q))) { q.y -= d; sync(q); }
  for (const s of surfaces) s.y -= d;
  calib.floor = next; placeFloor(); store.set('abgleich', calib); refresh();
}
function shiftWall(d) {
  const w = wallOfSelection(); if (!w) return;
  let fix = wallFix(w.nx, w.nz, w.k);
  if (!fix) calib.walls.push(fix = { nx: w.nx, nz: w.nz, k: w.k, off: 0 });
  const next = round(THREE.MathUtils.clamp(fix.off + d, -0.3, 0.3)); d = next - fix.off;
  const along = pieces.filter((p) => touches(p, w));
  fix.off = w.off = next; w.x += w.nx * d; w.z += w.nz * d;
  for (const p of along) moveTo(p, p.x + w.nx * d, p.z + w.nz * d, p.yaw);
  store.set('abgleich', calib); refresh();
}
function scanRoom() {
  const s = renderer.xr.getSession();
  if (!s?.initiateRoomCapture || scanned) return;
  scanned = true; s.initiateRoomCapture().catch(() => {}); drawUI();
}
function readPlanes(frame, ref) {
  const found = [], tops = []; let floor = null;
  const cam = room.worldToLocal(renderer.xr.getCamera().getWorldPosition(new THREE.Vector3()));
  const m = new THREE.Matrix4(), toRoom = new THREE.Matrix4().copy(room.matrixWorld).invert();
  for (const pl of frame.detectedPlanes ?? []) {
    const pose = frame.getPose(pl.planeSpace, ref); if (!pose) continue;
    m.fromArray(pose.transform.matrix).premultiply(toRoom);
    const pts = pl.polygon.map((q) => new THREE.Vector3(q.x, q.y, q.z).applyMatrix4(m));
    if (pts.length < 3) continue;
    const n = new THREE.Vector3().setFromMatrixColumn(m, 1), lbl = pl.semanticLabel;
    if (pl.orientation === 'vertical' || Math.abs(n.y) < 0.5) {
      if (lbl && !/wall/i.test(lbl)) continue; // Türen, Fenster, Bilder stören nicht
      n.y = 0; n.normalize();
      const u = new THREE.Vector3(n.z, 0, -n.x), s = pts.map((q) => q.dot(u)), lo = Math.min(...s), hi = Math.max(...s), k = pts[0].dot(n);
      const x = n.x * k + u.x * (lo + hi) / 2, z = n.z * k + u.z * (lo + hi) / 2;
      if ((cam.x - x) * n.x + (cam.z - z) * n.z < 0) n.negate();
      const nk = x * n.x + z * n.z, off = wallFix(n.x, n.z, nk)?.off ?? 0;
      found.push({ k: nk, off, x: x + n.x * off, z: z + n.z * off, ux: u.x, uz: u.z, hx: (hi - lo) / 2, hz: 0.005, nx: n.x, nz: n.z, y0: Math.min(...pts.map((q) => q.y)), y1: Math.max(...pts.map((q) => q.y)) });
    } else if (/floor/i.test(lbl ?? '') || (!lbl && Math.abs(pts[0].y) < 0.2)) {
      const y = pts[0].y + room.position.y;
      if (Math.abs(y) < 0.5 && (floor === null || y < floor)) floor = y;
    } else if (!/ceiling/i.test(lbl ?? '') && pts[0].y > 0.2 && pts[0].y < 1.6) {
      const ux = new THREE.Vector3().setFromMatrixColumn(m, 0), l = Math.hypot(ux.x, ux.z) || 1, X = pl.polygon.map((q) => q.x), Z = pl.polygon.map((q) => q.z);
      const c = new THREE.Vector3((Math.min(...X) + Math.max(...X)) / 2, 0, (Math.min(...Z) + Math.max(...Z)) / 2).applyMatrix4(m);
      tops.push({ x: c.x, z: c.z, y: c.y, ux: ux.x / l, uz: ux.z / l, hx: (Math.max(...X) - Math.min(...X)) / 2, hz: (Math.max(...Z) - Math.min(...Z)) / 2 });
    }
  }
  const changed = found.length !== walls.length;
  if (floor !== null && Math.abs(floor - floorY) > 0.002) { for (const s of tops) s.y -= floor - floorY; floorY = floor; placeFloor(); }
  walls = found; surfaces = tops;
  if (changed) { drawUI(); drawSelection(); }
}
async function makeAnchor(frame, ref) {
  anchorState = 'pending';
  try {
    const a = await frame.createAnchor(new XRRigidTransform({ x: 0, y: 0, z: 0 }), ref);
    anchor = a; anchorState = 'ready'; calib.walls = []; // Wandkorrekturen gelten nur relativ zum alten Anker
    const old = store.get('anker');
    const handle = await a.requestPersistentHandle?.();
    if (handle) { store.set('anker', handle); if (old) renderer.xr.getSession()?.deletePersistentAnchor?.(old).catch(() => {}); }
  } catch { anchorState = anchor ? 'ready' : 'failed'; }
}
function updateAnchor(frame, ref, session) {
  if (anchorState === 'none') {
    const h = store.get('anker');
    if (h && session.restorePersistentAnchor) {
      anchorState = 'restoring'; anchorTimer = performance.now();
      session.restorePersistentAnchor(h).then((a) => { if (anchorState === 'restoring') { anchor = a; anchorState = 'ready'; } }).catch(() => { if (anchorState === 'restoring') anchorState = 'missing'; });
    } else anchorState = 'missing';
  }
  if (anchorState === 'restoring' && performance.now() - anchorTimer > 5000) anchorState = 'missing';
  if (anchorState === 'missing') { if (frame.createAnchor) makeAnchor(frame, ref); else anchorState = 'failed'; }
  // Während der alte Anker gesucht wird, bleiben die Möbel ausgeblendet statt falsch zu stehen.
  const pose = anchor && frame.getPose(anchor.anchorSpace, ref);
  if (pose) {
    const { position: q, orientation: o } = pose.transform;
    v.set(0, 0, 1).applyQuaternion(new THREE.Quaternion(o.x, o.y, o.z, o.w));
    room.position.x = q.x; room.position.z = q.z; room.rotation.y = Math.atan2(v.x, v.z);
  }
  room.visible = anchorState !== 'restoring' && (anchorState !== 'ready' || !!pose || room.visible);
  room.updateMatrixWorld(true);
}
function xrFrame(t, frame, dt) {
  const ref = renderer.xr.getReferenceSpace(), session = renderer.xr.getSession();
  if (!frame || !ref || !frame.getViewerPose(ref)) return;
  updateAnchor(frame, ref, session);
  if (!panelPlaced && performance.now() - sessionStart > 400) { panelPlaced = true; placePanel(); }
  if (t - lastPlanes > 500) { lastPlanes = t; readPlanes(frame, ref); }
  const cam = renderer.xr.getCamera().getWorldPosition(v);
  sun.position.set(cam.x + 1.6, 6, cam.z + 1.4); sun.target.position.set(cam.x, 0, cam.z);
  let hover = null;
  for (const p of pointers.xr) {
    const show = !!p.src && p.ctrl.visible && p.src.targetRayMode === 'tracked-pointer';
    p.line.visible = p.dot.visible = show;
    if (!show && !p.on) continue;
    p.read();
    const menu = !p.src?.hand && !!p.src?.gamepad?.buttons?.[4]?.pressed; // A oder X
    if (menu && !p.menuHeld) { if (panel.mesh.visible) hidePanel(); else placePanel(); }
    p.menuHeld = menu;
    if (p.grab) p.grab.distance = THREE.MathUtils.clamp(p.grab.distance - (p.src?.gamepad?.axes?.[3] ?? 0) * dt, 0.35, 3);
    const stick = p.src?.gamepad?.axes?.[2] ?? 0;
    if (Math.abs(stick) > 0.2) {
      const g = p.drag ?? pointers.xr.find((q) => q.drag)?.drag;
      if (g) g.yaw -= stick * dt * 1.8;
    }
    if (p.on) move(p);
    const ph = panelHit(p); if (ph?.act) hover = ph.act;
    const d = p.drag ? v.set(p.drag.piece.x, p.drag.piece.y + p.drag.piece.dim[1] / 2, p.drag.piece.z).applyMatrix4(room.matrixWorld).distanceTo(p.ray.origin) : Math.min(ph?.distance ?? 9, pieceHit(p)?.distance ?? 9);
    const hit = d < 9;
    p.line.scale.z = hit ? d : 1.2; p.dot.position.z = -d; p.dot.visible = show && hit && !p.drag; p.dot.scale.setScalar(THREE.MathUtils.clamp(d, 0.7, 4));
  }
  panel.setHover(hover);
}

async function startAR() {
  const btn = $('ar'); btn.disabled = true;
  try {
    const session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['local-floor'], optionalFeatures: ['plane-detection', 'anchors', 'hand-tracking'],
    });
    save();
    inAR = true; walls = []; surfaces = []; history = []; anchor = null; anchorState = 'none'; scanned = false; panelPlaced = false; lastPlanes = 0; floorY = 0;
    calib = { floor: 0, walls: [], ...store.get('abgleich') }; placeFloor(); sessionStart = performance.now();
    stage.visible = false; shadowFloor.visible = true; scene.background = null; orbit.enabled = false;
    label.scale.set(0.5, 0.115, 1);
    session.addEventListener('end', endAR);
    load(store.get('ar'));
    await renderer.xr.setSession(session);
  } catch (e) {
    if (inAR) endAR();
    note(`AR konnte nicht starten: ${e.message}`);
  }
  btn.disabled = false;
}
function endAR() {
  if (!inAR) return;
  for (const p of pointers.xr) { up(p); p.line.visible = p.dot.visible = false; }
  save(); inAR = false; walls = previewWalls; surfaces = []; history = [];
  room.position.set(0, 0, 0); room.rotation.set(0, 0, 0); room.visible = true; panel.mesh.visible = false;
  stage.visible = true; shadowFloor.visible = false; orbit.enabled = true; label.scale.set(1.0, 0.229, 1);
  previewLight(); load(store.get('vorschau')); resize();
}

// ---------- Oberfläche am Bildschirm ----------
const note = (s) => { $('note').textContent = s; };
function drawUI() {
  if (!panel) return;
  if (inAR) { panel.draw({ sel, floor: Math.round(calib.floor * 100), wall: (() => { const w = wallOfSelection(); return w ? Math.round(w.off * 100) : null; })(), canUndo: history.length > 0, walls: walls.length, canScan: !scanned && !!renderer.xr.getSession()?.initiateRoomCapture }); return; }
  $('undo').disabled = !history.length;
  $('edit').hidden = !sel; $('hint').hidden = !!sel;
  if (!sel) return;
  const def = CATALOG[sel.type];
  $('name').textContent = sel.name;
  $('size').textContent = `${cm(sel.dim[0])} × ${cm(sel.dim[2])} × ${cm(sel.dim[1])} cm`;
  $('colors').innerHTML = PALETTES[def.pal].map(([n, c], i) => `<button data-act="color:${i}" class="dot" aria-label="${n}" title="${n}" aria-pressed="${sel.c === i}" style="--c:${c}"></button>`).join('');
  $('dims').hidden = !def.custom;
  if (def.custom) $('dims').innerHTML = [['Breite', 0], ['Tiefe', 2], ['Höhe', 1]].map(([n, a]) => `<div><button data-act="dim:${a}:-5" aria-label="${n} kleiner">−</button><span>${n} ${cm(sel.dim[a])} cm</span><button data-act="dim:${a}:5" aria-label="${n} größer">+</button></div>`).join('');
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act); });

function makeThumbs() {
  const s = new THREE.Scene(); s.environment = scene.environment; s.environmentIntensity = 0.9;
  const l = new THREE.DirectionalLight('#fff', 2); l.position.set(2, 4, 3); s.add(l);
  const cam = new THREE.PerspectiveCamera(24, 4 / 3, 0.1, 40), out = {};
  renderer.setPixelRatio(1); renderer.setSize(368, 276, false);
  for (const [type, d] of Object.entries(CATALOG)) {
    const o = buildPiece(type, d.c, d.dim); s.add(o);
    const [w, h, dep] = d.dim, r = Math.hypot(w, h, dep) / 2, dir = new THREE.Vector3(0.6, 0.5, 1).normalize();
    cam.position.set(0, h / 2, 0).addScaledVector(dir, r / Math.sin(0.21) * 0.92); cam.lookAt(0, h / 2, 0);
    renderer.render(s, cam);
    const c = document.createElement('canvas'); c.width = 368; c.height = 276; c.getContext('2d').drawImage(renderer.domElement, 0, 0);
    out[type] = c; s.remove(o); o.traverse((m) => m.geometry?.dispose());
  }
  return out;
}
function previewLight() { sun.position.set(3.2, 5.5, 3.6); sun.target.position.set(0, 0, 0); }
function resize() {
  if (renderer.xr.isPresenting) return;
  const b = el.parentElement.getBoundingClientRect();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(b.width, b.height, false);
  camera.aspect = b.width / b.height; camera.fov = camera.aspect < 1 ? 58 : 42; camera.updateProjectionMatrix();
}

const thumbs = makeThumbs();
panel = new Panel(thumbs); panel.mesh.visible = false; scene.add(panel.mesh);
$('catalog').append(...Object.entries(CATALOG).map(([type, d]) => {
  const b = document.createElement('button'); b.dataset.act = 'add:' + type; b.className = 'tile';
  const s = document.createElement('span'); s.textContent = d.name;
  const m = document.createElement('small'); m.textContent = `${cm(d.dim[0])} × ${cm(d.dim[2])} cm`;
  b.append(thumbs[type], s, m); return b;
}));
previewLight(); resize(); new ResizeObserver(resize).observe(el.parentElement);
load(store.get('vorschau') ?? [
  { type: 'teppich', c: 2, dim: CATALOG.teppich.dim, x: -0.75, y: 0, z: -0.35, yaw: 0 },
  { type: 'sofa', c: 0, dim: CATALOG.sofa.dim, x: -0.75, y: 0, z: -1.63, yaw: 0 },
  { type: 'couchtisch', c: 0, dim: CATALOG.couchtisch.dim, x: -0.75, y: 0, z: -0.35, yaw: 0 },
  { type: 'sessel', c: 1, dim: CATALOG.sessel.dim, x: 1.05, y: 0, z: -0.35, yaw: -1.35 },
  { type: 'lampe', c: 0, dim: CATALOG.lampe.dim, x: 0.75, y: 0, z: -1.7, yaw: 0 },
  { type: 'regal', c: 2, dim: CATALOG.regal.dim, x: -2.45, y: 0, z: -0.3, yaw: Math.PI / 2 },
  { type: 'pflanze', c: 1, dim: CATALOG.pflanze.dim, x: 2.1, y: 0, z: -1.65, yaw: 0 },
]);

let last = 0;
renderer.setAnimationLoop((t, frame) => {
  const dt = Math.min(0.1, (t - last) / 1000); last = t;
  if (renderer.xr.isPresenting) xrFrame(t, frame, dt); else orbit.update();
  renderer.render(scene, camera);
});

$('ar').addEventListener('click', startAR);
if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-ar').then((ok) => {
    $('ar').hidden = !ok; note(ok ? 'Startet die Durchsicht in deinem Zimmer.' : 'Dieses Gerät kann kein AR. Öffne die Seite im Browser der Quest 3.');
  }).catch(() => note('AR ist auf dieser Seite gesperrt.'));
} else note(isSecureContext ? 'Für AR diese Seite im Browser der Quest 3 öffnen.' : 'AR braucht eine https-Adresse.');

if (new URLSearchParams(location.search).has('test')) window.__app = { get pieces() { return pieces; }, get walls() { return walls; }, get surfaces() { return surfaces; }, get sel() { return sel; }, get anchorState() { return anchorState; }, get history() { return history; }, panel, room, pointers, camera, renderer };
