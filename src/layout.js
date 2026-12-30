// Reine Geometrie auf dem Boden: Rechtecke, Überlappung, Einrasten an Wänden.
export function rectOf(p, x = p.x, z = p.z, yaw = p.yaw) {
  return { x, z, ux: Math.cos(yaw), uz: -Math.sin(yaw), hx: p.dim[0] / 2, hz: p.dim[2] / 2 };
}
export function overlap(a, b, eps = 0.012) {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const r of [a, b]) for (const [ax, az] of [[r.ux, r.uz], [-r.uz, r.ux]]) {
    const ext = (q) => q.hx * Math.abs(q.ux * ax + q.uz * az) + q.hz * Math.abs(-q.uz * ax + q.ux * az);
    if (Math.abs(dx * ax + dz * az) > ext(a) + ext(b) - eps) return false;
  }
  return true;
}
export function inside(r, x, z) {
  const dx = x - r.x, dz = z - r.z;
  return Math.abs(dx * r.ux + dz * r.uz) <= r.hx && Math.abs(-dx * r.uz + dz * r.ux) <= r.hz;
}
// Wand: {x,z,ux,uz,hx,hz,nx,nz,y0,y1}, n zeigt in den Raum.
// Die erste Wand (am liebsten die im Rücken) richtet aus. Weitere Wände verschieben nur noch,
// sonst würde in einer nicht ganz rechtwinkligen Ecke an der ersten Wand ein Spalt entstehen.
export function snapToWalls(p, x, z, yaw, walls, dist = 0.14, ang = 0.26) {
  const near = [];
  for (const w of walls) {
    if (w.y0 > p.dim[1]) continue;
    const turn = Math.atan2(w.nx, w.nz) - yaw, k = Math.round(turn / (Math.PI / 2)), r = turn - k * Math.PI / 2;
    const gap = wallGap(p, w, x, z, yaw + r);
    if (Math.abs(r) <= ang && Math.abs(gap) <= dist && alongWall(w, x, z)) near.push({ w, r, rank: (k % 4 ? 1 : 0) + Math.abs(gap) });
  }
  near.sort((a, b) => a.rank - b.rank);
  if (near.length) yaw += near[0].r;
  // Mehrere Durchgänge, weil das Rücken an eine schräge Wand die andere wieder minimal löst
  for (let i = 0; i < 6; i++) near.forEach(({ w }) => {
    const gap = wallGap(p, w, x, z, yaw);
    if (Math.abs(gap) > dist) return;
    x -= gap * w.nx; z -= gap * w.nz;
  });
  return { x, z, yaw, snapped: near.length > 0 };
}
const alongWall = (w, x, z) => Math.abs((x - w.x) * w.ux + (z - w.z) * w.uz) <= w.hx + 0.1;
// Abstand zwischen Wand und nächstem Punkt des Möbels, negativ = steckt in der Wand
export function wallGap(p, w, x = p.x, z = p.z, yaw = p.yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const ext = p.dim[0] / 2 * Math.abs(c * w.nx - s * w.nz) + p.dim[2] / 2 * Math.abs(s * w.nx + c * w.nz);
  return (x - w.x) * w.nx + (z - w.z) * w.nz - ext;
}
export const touches = (p, w) => !p.flat && Math.abs(wallGap(p, w)) < 0.004 && alongWall(w, p.x, p.z);
export function conflicts(p, pieces, walls) {
  if (p.flat) return null;
  const r = rectOf(p);
  if (walls.some((w) => w.y0 < p.y + p.dim[1] - 0.01 && w.y1 > p.y + 0.01 && overlap(r, w))) return 'Wand';
  const o = pieces.find((q) => q !== p && !q.flat && q.y < p.y + p.dim[1] - 0.005 && q.y + q.dim[1] > p.y + 0.005 && overlap(r, rectOf(q)));
  return o ? o.name : null;
}
