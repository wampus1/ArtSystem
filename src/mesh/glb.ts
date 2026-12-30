// One binary file with everything in it (glTF 2.0), which every engine and modelling program opens.

export interface Accessor { data: Float32Array | Uint16Array | Uint32Array | Uint8Array; type: "SCALAR" | "VEC2" | "VEC3" | "VEC4" | "MAT4"; normalized?: boolean; target?: number; bounds?: boolean }
export class Glb {
  json: Record<string, any> = { asset: { version: "2.0", generator: "AI Game Toolkit" }, scene: 0, scenes: [{ nodes: [] }], nodes: [] };
  private parts: Uint8Array[] = []; private size = 0; private known = new Map<string, number>();
  private view(data: Uint8Array, target?: number): number { while (this.size % 4) { this.parts.push(new Uint8Array(1)); this.size++; } const l = (this.json.bufferViews ??= []); l.push({ buffer: 0, byteOffset: this.size, byteLength: data.byteLength, ...(target ? { target } : {}) }); this.parts.push(data); this.size += data.byteLength; return l.length - 1; }
  add(a: Accessor): number {
    const wide = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type], count = a.data.length / wide, bytes = new Uint8Array(a.data.buffer, a.data.byteOffset, a.data.byteLength), key = a.type + a.data.constructor.name + Buffer.from(bytes).toString("latin1"), hit = this.known.get(key); if (hit !== undefined) return hit;
    const l = (this.json.accessors ??= []), min = Array(wide).fill(Infinity), max = Array(wide).fill(-Infinity); if (a.bounds) a.data.forEach((v, i) => { min[i % wide] = Math.min(min[i % wide], v); max[i % wide] = Math.max(max[i % wide], v); });
    l.push({ bufferView: this.view(bytes, a.target), componentType: a.data instanceof Float32Array ? 5126 : a.data instanceof Uint32Array ? 5125 : a.data instanceof Uint16Array ? 5123 : 5121, count, type: a.type, ...(a.normalized ? { normalized: true } : {}), ...(a.bounds ? { min, max } : {}) }); this.known.set(key, l.length - 1); return l.length - 1;
  }
  /** A picture with hard pixels near by and calm ones far away. */
  texture(png: Uint8Array): number { const g = this.json; g.samplers ??= [{ magFilter: 9728, minFilter: 9986, wrapS: 33071, wrapT: 33071 }]; (g.images ??= []).push({ bufferView: this.view(png), mimeType: "image/png" }); (g.textures ??= []).push({ sampler: 0, source: g.images.length - 1 }); return g.textures.length - 1; }
  node(n: Record<string, unknown>, parent?: number): number { const l = this.json.nodes; l.push(n); const i = l.length - 1; if (parent === undefined) this.json.scenes[0].nodes.push(i); else (l[parent].children ??= []).push(i); return i; }
  uses(ext: string) { const l = (this.json.extensionsUsed ??= []); if (!l.includes(ext)) l.push(ext); }
  bytes(): Buffer {
    while (this.size % 4) { this.parts.push(new Uint8Array(1)); this.size++; } this.json.buffers = [{ byteLength: this.size }];
    let text = JSON.stringify(this.json); while (Buffer.byteLength(text) % 4) text += " "; const j = Buffer.from(text), head = Buffer.alloc(20), mid = Buffer.alloc(8); head.write("glTF", 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + j.length + this.size, 8); head.writeUInt32LE(j.length, 12); head.write("JSON", 16); mid.writeUInt32LE(this.size, 0); mid.write("BIN\0", 4, "latin1"); return Buffer.concat([head, j, mid, ...this.parts]);
  }
}
