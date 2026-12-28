import * as THREE from 'three/webgpu';

const WHITE = [1, 1, 1];

export function rgb(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

export const shade = (color, k) => color.map((v) => v * k);

export function randomFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Frame {
  constructor(x, y, z, ux, uz) {
    Object.assign(this, { x, y, z, ux, uz, nx: -uz, nz: ux });
  }
  at(u, v, d) {
    return [this.x + this.ux * u + this.nx * d, this.y + v, this.z + this.uz * u + this.nz * d];
  }
  dir(u, v, d) {
    return [this.ux * u + this.nx * d, v, this.uz * u + this.nz * d];
  }
  shifted(u, v = 0, d = 0) {
    const [x, y, z] = this.at(u, v, d);
    return new Frame(x, y, z, this.ux, this.uz);
  }
  turned(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return new Frame(this.x, this.y, this.z, this.ux * c - this.uz * s, this.uz * c + this.ux * s);
  }
}

export class Batch {
  constructor() {
    this.lists = new Map();
  }

  list(material) {
    if (!this.lists.has(material)) this.lists.set(material, { pos: [], nor: [], uv: [], col: [] });
    return this.lists.get(material);
  }

  quad(material, corners, normal, uvs, color = WHITE, colorTop = color) {
    const l = this.list(material);
    for (const i of [0, 1, 2, 0, 2, 3]) {
      l.pos.push(...corners[i]);
      l.nor.push(...normal);
      l.uv.push(...uvs[i]);
      l.col.push(...(i < 2 ? color : colorTop));
    }
  }

  tri(material, corners, normal, uvs, color = WHITE) {
    const l = this.list(material);
    corners.forEach((c, i) => {
      l.pos.push(...c);
      l.nor.push(...normal);
      l.uv.push(...uvs[i]);
      l.col.push(...color);
    });
  }

  face(material, f, u0, u1, v0, v1, d, color, colorTop) {
    if (u1 - u0 < 0.004 || v1 - v0 < 0.004) return;
    this.quad(material, [f.at(u0, v0, d), f.at(u1, v0, d), f.at(u1, v1, d), f.at(u0, v1, d)], f.dir(0, 0, 1), [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], color, colorTop);
  }

  box(material, f, u0, u1, v0, v1, d0, d1, color, skip = '') {
    if (!skip.includes('f')) this.face(material, f, u0, u1, v0, v1, d1, color);
    if (!skip.includes('b')) this.quad(material, [f.at(u1, v0, d0), f.at(u0, v0, d0), f.at(u0, v1, d0), f.at(u1, v1, d0)], f.dir(0, 0, -1), [[u1, v0], [u0, v0], [u0, v1], [u1, v1]], color);
    if (!skip.includes('l')) this.quad(material, [f.at(u0, v0, d0), f.at(u0, v0, d1), f.at(u0, v1, d1), f.at(u0, v1, d0)], f.dir(-1, 0, 0), [[d0, v0], [d1, v0], [d1, v1], [d0, v1]], color);
    if (!skip.includes('r')) this.quad(material, [f.at(u1, v0, d1), f.at(u1, v0, d0), f.at(u1, v1, d0), f.at(u1, v1, d1)], f.dir(1, 0, 0), [[d1, v0], [d0, v0], [d0, v1], [d1, v1]], color);
    if (!skip.includes('t')) this.quad(material, [f.at(u0, v1, d1), f.at(u1, v1, d1), f.at(u1, v1, d0), f.at(u0, v1, d0)], [0, 1, 0], [[u0, d1], [u1, d1], [u1, d0], [u0, d0]], color);
    if (!skip.includes('d')) this.quad(material, [f.at(u0, v0, d0), f.at(u1, v0, d0), f.at(u1, v0, d1), f.at(u0, v0, d1)], [0, -1, 0], [[u0, d0], [u1, d0], [u1, d1], [u0, d1]], color);
  }

  rod(material, a, b, r, color, sides = 6) {
    const p = new THREE.Vector3(...a);
    const q = new THREE.Vector3(...b);
    const axis = q.clone().sub(p);
    const length = axis.length();
    axis.normalize();
    const side = new THREE.Vector3(axis.y > 0.9 || axis.y < -0.9 ? 1 : 0, axis.y > 0.9 || axis.y < -0.9 ? 0 : 1, 0).cross(axis).normalize();
    const other = axis.clone().cross(side);
    const l = this.list(material);
    const ring = (i) => {
      const t = (i / sides) * Math.PI * 2;
      return side.clone().multiplyScalar(Math.cos(t)).addScaledVector(other, Math.sin(t));
    };
    for (let i = 0; i < sides; i++) {
      const n0 = ring(i);
      const n1 = ring(i + 1);
      for (const [end, n, k] of [[p, n0, i], [p, n1, i + 1], [q, n1, i + 1], [p, n0, i], [q, n1, i + 1], [q, n0, i]]) {
        l.pos.push(end.x + n.x * r, end.y + n.y * r, end.z + n.z * r);
        l.nor.push(n.x, n.y, n.z);
        l.uv.push((k / sides) * r * 6.28, end === p ? 0 : length);
        l.col.push(...(color ?? WHITE));
      }
    }
  }

  lathe(material, x, y, z, profile, color, sides = 16) {
    const l = this.list(material);
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i];
      const [r1, y1] = profile[i + 1];
      const slope = Math.hypot(r1 - r0, y1 - y0) || 1;
      const nr = (y1 - y0) / slope;
      const ny = (r0 - r1) / slope;
      for (let s = 0; s < sides; s++) {
        const corner = (k, r, h) => {
          const t = (k / sides) * Math.PI * 2;
          l.pos.push(x + Math.cos(t) * r, y + h, z - Math.sin(t) * r);
          l.nor.push(Math.cos(t) * nr, ny, -Math.sin(t) * nr);
          l.uv.push((k / sides) * Math.max(r0, r1) * 6.28, h + (nr === 0 ? r : 0));
          l.col.push(...(color ?? WHITE));
        };
        corner(s, r0, y0); corner(s + 1, r0, y0); corner(s + 1, r1, y1);
        corner(s, r0, y0); corner(s + 1, r1, y1); corner(s, r1, y1);
      }
    }
  }

  meshes(materials, { castShadow = true } = {}) {
    return [...this.lists].filter(([, l]) => l.pos.length).map(([name, l]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(l.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(l.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(l.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(l.col, 3));
      if (!materials[name]) throw new Error(`no material ${name}`);
      const mesh = new THREE.Mesh(g, materials[name]);
      mesh.name = name;
      mesh.castShadow = castShadow && !materials[name].userData.noShadow;
      mesh.receiveShadow = true;
      return mesh;
    });
  }
}

export function openWall(batch, material, f, u0, u1, v0, v1, d, openings, color, colorTop) {
  const row = [...openings].sort((a, b) => a.u0 - b.u0);
  let from = u0;
  for (const o of row) {
    batch.face(material, f, from, o.u0, v0, v1, d, color, colorTop);
    batch.face(material, f, o.u0, o.u1, v0, o.v0, d, color);
    if (o.arch) archFill(batch, material, f, o, v1, d, colorTop ?? color);
    else batch.face(material, f, o.u0, o.u1, o.v1, v1, d, colorTop ?? color);
    from = o.u1;
  }
  batch.face(material, f, from, u1, v0, v1, d, color, colorTop);
}

export function archPoints(o, segments = 14) {
  const mid = (o.u0 + o.u1) / 2;
  const half = (o.u1 - o.u0) / 2;
  const rise = Math.min(o.arch, o.v1 - o.v0);
  return Array.from({ length: segments + 1 }, (_, i) => {
    const t = Math.PI * (1 - i / segments);
    return [mid + Math.cos(t) * half, o.v1 - rise + Math.sin(t) * rise];
  });
}

function archFill(batch, material, f, o, top, d, color) {
  const pts = archPoints(o);
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    batch.quad(material, [f.at(a[0], a[1], d), f.at(b[0], b[1], d), f.at(b[0], top, d), f.at(a[0], top, d)], f.dir(0, 0, 1), [a, b, [b[0], top], [a[0], top]], color);
  }
}

export function reveal(batch, material, f, o, dOut, dIn, color, sill = true) {
  const top = o.arch ? o.v1 - o.arch : o.v1;
  const side = (u, n) => {
    const pts = n > 0 ? [[u, dIn], [u, dOut]] : [[u, dOut], [u, dIn]];
    batch.quad(material, [f.at(pts[1][0], o.v0, pts[1][1]), f.at(pts[0][0], o.v0, pts[0][1]), f.at(pts[0][0], top, pts[0][1]), f.at(pts[1][0], top, pts[1][1])], f.dir(n, 0, 0), [[pts[1][1], o.v0], [pts[0][1], o.v0], [pts[0][1], top], [pts[1][1], top]], color);
  };
  side(o.u0, 1);
  side(o.u1, -1);
  if (sill) batch.quad(material, [f.at(o.u0, o.v0, dOut), f.at(o.u1, o.v0, dOut), f.at(o.u1, o.v0, dIn), f.at(o.u0, o.v0, dIn)], [0, 1, 0], [[o.u0, dOut], [o.u1, dOut], [o.u1, dIn], [o.u0, dIn]], color);
  if (!o.arch) {
    batch.quad(material, [f.at(o.u0, o.v1, dIn), f.at(o.u1, o.v1, dIn), f.at(o.u1, o.v1, dOut), f.at(o.u0, o.v1, dOut)], [0, -1, 0], [[o.u0, dIn], [o.u1, dIn], [o.u1, dOut], [o.u0, dOut]], color);
    return;
  }
  const pts = archPoints(o);
  const mid = (o.u0 + o.u1) / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const nu = mid - (a[0] + b[0]) / 2;
    const nv = o.v1 - o.arch - (a[1] + b[1]) / 2;
    const len = Math.hypot(nu, nv) || 1;
    batch.quad(material, [f.at(a[0], a[1], dIn), f.at(b[0], b[1], dIn), f.at(b[0], b[1], dOut), f.at(a[0], a[1], dOut)], f.dir(nu / len, nv / len, 0), [[a[0], dIn], [b[0], dIn], [b[0], dOut], [a[0], dOut]], color);
  }
}

export function archRing(batch, material, f, o, width, d0, d1, color, random) {
  const stones = Math.max(9, Math.round(((o.u1 - o.u0) * 1.6) / 0.45)) | 1;
  const inner = archPoints(o, stones);
  const outer = archPoints({ u0: o.u0 - width, u1: o.u1 + width, v0: o.v0, v1: o.v1 + width, arch: o.arch + width }, stones);
  for (let i = 0; i < stones; i++) {
    const k = shade(color, 0.86 + random() * 0.24);
    const out = d1 + random() * 0.015;
    const c = [inner[i], inner[i + 1], outer[i + 1], outer[i]];
    batch.quad(material, c.map(([u, v]) => f.at(u, v, out)), f.dir(0, 0, 1), c, k);
    const [a, b] = [outer[i], outer[i + 1]];
    batch.quad(material, [f.at(b[0], b[1], d0), f.at(a[0], a[1], d0), f.at(a[0], a[1], out), f.at(b[0], b[1], out)], f.dir((a[0] + b[0]) / 2 - (o.u0 + o.u1) / 2 > 0 ? 0.7 : -0.7, 0.7, 0), [[b[0], d0], [a[0], d0], [a[0], out], [b[0], out]], k);
  }
}
