// Turning about any axis, for what rolls, tumbles or sticks to something that does. Four numbers x, y, z, w; no library.

const RAD = Math.PI / 180;
export const times = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const back = (q) => [-q[0], -q[1], -q[2], q[3]];
export const about = (x, y, z, rad) => { const l = Math.hypot(x, y, z) || 1, s = Math.sin(rad / 2) / l; return [x * s, y * s, z * s, Math.cos(rad / 2)]; };
export const even = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
/** turn and tilt of a thing as one. */
export const upright = (turn, tilt = 0) => { const q = about(0, 1, 0, turn * RAD); return tilt ? times(q, about(1, 0, 0, -tilt * RAD)) : q; };
export const carry = (q, [x, y, z]) => { const r = times(times(q, [x, y, z, 0]), back(q)); return [r[0], r[1], r[2]]; };
/** How the axes of a matrix are turned, whatever its size. */
export function turned(m) { const l = [0, 4, 8].map((k) => Math.hypot(m[k], m[k + 1], m[k + 2]) || 1), a = m[0] / l[0], b = m[1] / l[0], c = m[2] / l[0], d = m[4] / l[1], e = m[5] / l[1], f = m[6] / l[1], g = m[8] / l[2], h = m[9] / l[2], i = m[10] / l[2], t = a + e + i; if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(f - h) / s, (g - c) / s, (b - d) / s, s / 4]; } if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; return [s / 4, (d + b) / s, (g + c) / s, (f - h) / s]; } if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; return [(d + b) / s, s / 4, (h + f) / s, (g - c) / s]; } const s = Math.sqrt(1 + i - a - e) * 2; return [(g + c) / s, (h + f) / s, s / 4, (b - d) / s]; }
/** The matrix of a thing of size s that is turned by q about the point `mid` metres above its foot p. */
export function matrix(q, s, p, mid) { const [x, y, z, w] = q, a = [(1 - 2 * (y * y + z * z)) * s, 2 * (x * y + z * w) * s, 2 * (x * z - y * w) * s], b = [2 * (x * y - z * w) * s, (1 - 2 * (x * x + z * z)) * s, 2 * (y * z + x * w) * s], c = [2 * (x * z + y * w) * s, 2 * (y * z - x * w) * s, (1 - 2 * (x * x + y * y)) * s], m = mid / s; return [...a, 0, ...b, 0, ...c, 0, p.x - b[0] * m, p.y + mid - b[1] * m, p.z - b[2] * m, 1]; }
