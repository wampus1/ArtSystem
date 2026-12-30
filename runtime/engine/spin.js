// Turning about any axis, for what rolls, tumbles or sticks to something that does. Four numbers x, y, z, w; no library.

const RAD = Math.PI / 180;
export const times = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const back = (q) => [-q[0], -q[1], -q[2], q[3]];
export const about = (x, y, z, rad) => { const l = Math.hypot(x, y, z) || 1, s = Math.sin(rad / 2) / l; return [x * s, y * s, z * s, Math.cos(rad / 2)]; };
export const even = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
/** turn and tilt of a thing as one. */
export const upright = (turn, tilt = 0) => { const q = about(0, 1, 0, turn * RAD); return tilt ? times(q, about(1, 0, 0, -tilt * RAD)) : q; };
export const carry = (q, [x, y, z]) => { const r = times(times(q, [x, y, z, 0]), back(q)); return [r[0], r[1], r[2]]; };
/** The matrix of a thing of size s that is turned by q about the point `mid` metres above its foot p. */
export function matrix(q, s, p, mid) { const [x, y, z, w] = q, a = [(1 - 2 * (y * y + z * z)) * s, 2 * (x * y + z * w) * s, 2 * (x * z - y * w) * s], b = [2 * (x * y - z * w) * s, (1 - 2 * (x * x + z * z)) * s, 2 * (y * z + x * w) * s], c = [2 * (x * z + y * w) * s, 2 * (y * z - x * w) * s, (1 - 2 * (x * x + y * y)) * s], m = mid / s; return [...a, 0, ...b, 0, ...c, 0, p.x - b[0] * m, p.y + mid - b[1] * m, p.z - b[2] * m, 1]; }
