import { snapToWalls, wallGap } from '../src/layout.js';
// Ecke mit 87 Grad: an beiden Wänden kein Spalt
const a = 3 * Math.PI / 180, W = (nx, nz, x, z) => ({ x, z, nx, nz, ux: nz, uz: -nx, hx: 3, hz: 0.005, y0: 0, y1: 2.5 });
const back = W(0, 1, 0, -2), side = W(Math.cos(a), Math.sin(a), -2, 0), p = { dim: [2.1, 0.85, 0.92] };
for (const walls of [[back, side], [side, back]]) {
  const s = snapToWalls(p, -0.95, -1.5, 0.05, walls), g = walls.map((w) => wallGap(p, w, s.x, s.z, s.yaw));
  console.log(Math.abs(wallGap(p, back, s.x, s.z, s.yaw)) < 0.001 && Math.abs(s.yaw) < 1e-9 && g.every((v) => Math.abs(v) < 0.001) ? 'PASS' : 'FAIL', 'schiefe Ecke', g, s);
}
