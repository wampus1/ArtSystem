// The day: colors of sky and light by the hour, and where the sun stands. The picture and the rules of a game read the same numbers.

const RAD = Math.PI / 180;
// the day in colors: hour, sky, horizon, sun (color, strength), light of the sky, height of the sun in degrees
export const DAY = [[0, "#0b0d1f", "#141a36", "#8ea6e0", 0.7, 0.62, 50], [4.5, "#131a38", "#2b2f55", "#8ea6e0", 0.65, 0.65, 20], [6, "#4a5a90", "#e8a070", "#ffb070", 1.8, 1.0, 14], [8, "#6fa0d8", "#c8d8e0", "#ffe6b8", 2.6, 1.05, 32], [12, "#5a9ae0", "#b8d8ec", "#fff6e2", 3, 1.25, 62], [16, "#6aa0d8", "#d0d8d8", "#ffe8bc", 2.7, 1.1, 36], [18.5, "#54508c", "#f09058", "#ff9a55", 2, 1.05, 14], [20, "#1c2048", "#5a4870", "#9a90d0", 0.8, 0.75, 20], [22, "#0d1024", "#171d3c", "#8ea6e0", 0.7, 0.62, 45], [24, "#0b0d1f", "#141a36", "#8ea6e0", 0.7, 0.62, 50]];
/** The two lines of the day around an hour, and how far between them. */
export function dayAt(hour = 12) { const h = ((hour % 24) + 24) % 24, i = DAY.findIndex((d) => d[0] > h), a = DAY[Math.max(0, i - 1)], b = DAY[i < 0 ? DAY.length - 1 : i]; return { h, a, b, k: (h - a[0]) / Math.max(1e-6, b[0] - a[0]) }; }
/** Which way the sun is (at night the moon), one metre long, and how high it stands in degrees. */
export function sunAt(hour = 12) { const { h, a, b, k } = dayAt(hour), up = a[6] + (b[6] - a[6]) * k, side = ((h - 12) / 12) * Math.PI * 0.9 + 0.5, c = Math.cos(up * RAD); return { x: -Math.sin(side) * c, y: Math.sin(up * RAD), z: Math.cos(side) * c, up }; }
