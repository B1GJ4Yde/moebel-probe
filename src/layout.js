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
export function snapToWalls(p, x, z, yaw, walls, dist = 0.14, ang = 0.26) {
  let snapped = false;
  for (const w of walls) {
    if (w.y0 > p.dim[1]) continue;
    let r = Math.atan2(w.nx, w.nz) - yaw;
    const k = Math.round(r / (Math.PI / 2));
    r -= k * Math.PI / 2;
    if (Math.abs(r) > ang) continue;
    const half = (k % 2 ? p.dim[0] : p.dim[2]) / 2;
    const dx = x - w.x, dz = z - w.z, gap = dx * w.nx + dz * w.nz - half;
    if (Math.abs(gap) > dist || Math.abs(dx * w.ux + dz * w.uz) > w.hx + 0.1) continue;
    yaw += r; x -= gap * w.nx; z -= gap * w.nz; snapped = true;
  }
  return { x, z, yaw, snapped };
}
export function conflicts(p, pieces, walls) {
  if (p.flat) return null;
  const r = rectOf(p);
  if (walls.some((w) => w.y0 < p.y + p.dim[1] - 0.01 && w.y1 > p.y + 0.01 && overlap(r, w))) return 'Wand';
  const o = pieces.find((q) => q !== p && !q.flat && q.y < p.y + p.dim[1] - 0.005 && q.y + q.dim[1] > p.y + 0.005 && overlap(r, rectOf(q)));
  return o ? o.name : null;
}
