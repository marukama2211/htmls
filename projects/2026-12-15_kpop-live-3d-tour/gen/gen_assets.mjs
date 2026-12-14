#!/usr/bin/env node
/*
 * K-POP LIVE 3D TOUR 用 glTF 2.0 アセットジェネレーター
 * アセット別（スタジアム/ステージ/スクリーン/アイドル/ペンライト/スピーカー/トラス）に
 * .gltf + .bin のペアで梱包する。
 *
 * 使い方: node gen_assets.mjs
 */
import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'assets', 'models');
mkdirSync(OUT, { recursive: true });

/* ---------------- 基本ジオメトリ ---------------- */

function boxGeo(w, h, d) {
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const faces = [
    { n: [1, 0, 0], v: [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]] },
    { n: [-1, 0, 0], v: [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]] },
    { n: [0, 1, 0], v: [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]] },
    { n: [0, -1, 0], v: [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]] },
    { n: [0, 0, 1], v: [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]] },
    { n: [0, 0, -1], v: [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]] },
  ];
  const pos = [], nor = [], idx = [];
  faces.forEach((f) => {
    const base = pos.length / 3;
    f.v.forEach((p) => { pos.push(...p); nor.push(...f.n); });
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  return { pos, nor, idx };
}

function cylGeo(R, H, n, axis = 'y') {
  const pos = [], nor = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    pos.push(R * c, -H / 2, R * s); nor.push(c, 0, s);
    pos.push(R * c, H / 2, R * s); nor.push(c, 0, s);
  }
  for (let i = 0; i < n; i++) {
    const b0 = i * 2, b1 = i * 2 + 1, t0 = i * 2 + 2, t1 = i * 2 + 3;
    idx.push(b0, t1, b1, b0, t0, t1);
  }
  const topBase = pos.length / 3;
  pos.push(0, H / 2, 0); nor.push(0, 1, 0);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pos.push(R * Math.cos(a), H / 2, R * Math.sin(a)); nor.push(0, 1, 0);
  }
  for (let i = 1; i <= n; i++) idx.push(topBase, topBase + i + 1, topBase + i);
  const botBase = pos.length / 3;
  pos.push(0, -H / 2, 0); nor.push(0, -1, 0);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pos.push(R * Math.cos(a), -H / 2, R * Math.sin(a)); nor.push(0, -1, 0);
  }
  for (let i = 1; i <= n; i++) idx.push(botBase, botBase + i, botBase + i + 1);

  if (axis === 'z') {
    const rot = (v) => [v[0], -v[2], v[1]];
    const rp = [], rn = [];
    for (let i = 0; i < pos.length; i += 3) {
      const p = rot([pos[i], pos[i + 1], pos[i + 2]]);
      const q = rot([nor[i], nor[i + 1], nor[i + 2]]);
      rp.push(...p); rn.push(...q);
    }
    return { pos: rp, nor: rn, idx };
  }
  return { pos, nor, idx };
}

/* UV球 */
function sphereGeo(R, wSeg = 12, hSeg = 8) {
  const pos = [], nor = [], idx = [];
  for (let y = 0; y <= hSeg; y++) {
    const v = y / hSeg, phi = v * Math.PI;
    for (let x = 0; x <= wSeg; x++) {
      const u = x / wSeg, theta = u * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);
      pos.push(R * nx, R * ny, R * nz); nor.push(nx, ny, nz);
    }
  }
  for (let y = 0; y < hSeg; y++) {
    for (let x = 0; x < wSeg; x++) {
      const a = y * (wSeg + 1) + x, b = a + wSeg + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return { pos, nor, idx };
}

/* 円錐台（下⇔上の半径を指定） */
function coneGeo(rBottom, rTop, H, n = 12) {
  const pos = [], nor = [], idx = [];
  const slope = Math.atan2(rBottom - rTop, H);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const ny = Math.sin(slope);
    pos.push(rBottom * c, -H / 2, rBottom * s); nor.push(c * Math.cos(slope), ny, s * Math.cos(slope));
    pos.push(rTop * c, H / 2, rTop * s); nor.push(c * Math.cos(slope), ny, s * Math.cos(slope));
  }
  for (let i = 0; i < n; i++) {
    const b0 = i * 2, b1 = i * 2 + 1, t0 = i * 2 + 2, t1 = i * 2 + 3;
    idx.push(b0, t1, b1, b0, t0, t1);
  }
  const topBase = pos.length / 3;
  pos.push(0, H / 2, 0); nor.push(0, 1, 0);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pos.push(rTop * Math.cos(a), H / 2, rTop * Math.sin(a)); nor.push(0, 1, 0);
  }
  for (let i = 1; i <= n; i++) idx.push(topBase, topBase + i + 1, topBase + i);
  return { pos, nor, idx };
}

/* 同一マテリアルのジオメトリを1つのプリミティブに蓄積 */
class Part {
  constructor() { this.pos = []; this.nor = []; this.idx = []; this.count = 0; }
  add(geo, tx = 0, ty = 0, tz = 0, rot = null) {
    let p = geo.pos, n = geo.nor;
    if (rot) {
      const [rx, ry, rz] = rot;
      const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
      const t1 = [], t2 = [];
      for (let i = 0; i < p.length; i += 3) {
        let [x, y, z] = [p[i], p[i + 1], p[i + 2]];
        let [a, b, c] = [n[i], n[i + 1], n[i + 2]];
        [y, z] = [y * cx - z * sx, y * sx + z * cx]; [b, c] = [b * cx - c * sx, b * sx + c * cx];
        [x, z] = [x * cy + z * sy, -x * sy + z * cy]; [a, c] = [a * cy + c * sy, -a * sy + c * cy];
        [x, y] = [x * cz - y * sz, x * sz + y * cz]; [a, b] = [a * cz - b * sz, a * sz + b * cz];
        t1.push(x, y, z); t2.push(a, b, c);
      }
      p = t1; n = t2;
    }
    for (let i = 0; i < p.length; i += 3) {
      this.pos.push(p[i] + tx, p[i + 1] + ty, p[i + 2] + tz);
    }
    this.nor.push(...n);
    for (const i of geo.idx) this.idx.push(i + this.count);
    this.count += p.length / 3;
    return this;
  }
}

/* ---------------- glTF 書き出し ---------------- */

function writeModel(id, materials, parts) {
  const chunks = [];
  let offset = 0;
  const bufferViews = [];
  const accessors = [];
  const pushView = (buffer, align = 4) => {
    while (offset % align !== 0) { buffer.push(0); offset++; }
    const view = { buffer: 0, byteOffset: offset, byteLength: buffer.length };
    chunks.push(buffer); offset += buffer.length;
    bufferViews.push(view);
    return bufferViews.length - 1;
  };
  const meshes = [];
  const nodes = [];
  for (const part of parts) {
    const prims = part.prims.map(({ part: b, mat }) => {
      const posBuf = new Uint8Array(new Float32Array(b.pos).buffer);
      const norBuf = new Uint8Array(new Float32Array(b.nor).buffer);
      const idxBuf = new Uint8Array(new Uint16Array(b.idx).buffer);
      const posView = pushView(posBuf, 4);
      const norView = pushView(norBuf, 4);
      const idxView = pushView(idxBuf, 2);
      const min = [0, 1, 2].map((i) => Math.min(...b.pos.filter((_, k) => k % 3 === i)));
      const max = [0, 1, 2].map((i) => Math.max(...b.pos.filter((_, k) => k % 3 === i)));
      const posAcc = accessors.push({
        bufferView: posView, componentType: 5126, count: b.pos.length / 3, type: 'VEC3', min, max,
      }) - 1;
      const norAcc = accessors.push({ bufferView: norView, componentType: 5126, count: b.nor.length / 3, type: 'VEC3' }) - 1;
      const idxAcc = accessors.push({ bufferView: idxView, componentType: 5123, count: b.idx.length, type: 'SCALAR' }) - 1;
      return { attributes: { POSITION: posAcc, NORMAL: norAcc }, indices: idxAcc, material: mat };
    });
    const meshIdx = meshes.push({ primitives: prims, name: part.name }) - 1;
    const node = { name: part.name, mesh: meshIdx };
    if (part.translation) node.translation = part.translation;
    nodes.push(node);
  }
  const bin = new Uint8Array(offset);
  let cursor = 0;
  for (const chunk of chunks) { bin.set(chunk, cursor); cursor += chunk.length; }

  const gltf = {
    asset: { version: '2.0', generator: 'kpop-live gen_assets.mjs' },
    scene: 0,
    scenes: [{ name: id, nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ uri: `${id}.bin`, byteLength: offset }],
  };
  writeFileSync(join(OUT, `${id}.gltf`), JSON.stringify(gltf));
  writeFileSync(join(OUT, `${id}.bin`), bin);
  const tris = meshes.reduce((s, m) => s + m.primitives.reduce((t, p) => t + accessors[p.indices].count / 3, 0), 0);
  console.log(`written: ${id}.gltf / ${id}.bin (${offset} bytes, ${nodes.length} nodes, ${tris} tris)`);
}

/* ---------------- マテリアル定義 ---------------- */

const M_STANDS = [
  { name: 'Concrete', pbrMetallicRoughness: { baseColorFactor: [0.16, 0.17, 0.2, 1], metallicFactor: 0.05, roughnessFactor: 0.9 } },
  { name: 'Seat', pbrMetallicRoughness: { baseColorFactor: [0.1, 0.11, 0.14, 1], metallicFactor: 0, roughnessFactor: 0.85 } },
  { name: 'Steel', pbrMetallicRoughness: { baseColorFactor: [0.3, 0.32, 0.36, 1], metallicFactor: 0.8, roughnessFactor: 0.4 } },
];

const M_STAGE = [
  { name: 'Deck', pbrMetallicRoughness: { baseColorFactor: [0.08, 0.08, 0.1, 1], metallicFactor: 0.1, roughnessFactor: 0.6 } },
  { name: 'Trim', pbrMetallicRoughness: { baseColorFactor: [0.85, 0.86, 0.9, 1], metallicFactor: 0.4, roughnessFactor: 0.3 } },
  { name: 'Structure', pbrMetallicRoughness: { baseColorFactor: [0.12, 0.12, 0.15, 1], metallicFactor: 0.3, roughnessFactor: 0.7 } },
];

const M_SCREEN = [
  { name: 'Frame', pbrMetallicRoughness: { baseColorFactor: [0.1, 0.1, 0.12, 1], metallicFactor: 0.5, roughnessFactor: 0.5 } },
  { name: 'Panel', pbrMetallicRoughness: { baseColorFactor: [0.05, 0.05, 0.06, 1], metallicFactor: 0, roughnessFactor: 0.2 }, emissiveFactor: [0.35, 0.3, 0.5] },
];

const M_IDOL = [
  { name: 'Costume', pbrMetallicRoughness: { baseColorFactor: [0.95, 0.45, 0.65, 1], metallicFactor: 0.15, roughnessFactor: 0.55 } },
  { name: 'Skin', pbrMetallicRoughness: { baseColorFactor: [0.96, 0.82, 0.72, 1], metallicFactor: 0, roughnessFactor: 0.7 } },
  { name: 'Hair', pbrMetallicRoughness: { baseColorFactor: [0.16, 0.1, 0.08, 1], metallicFactor: 0.1, roughnessFactor: 0.6 } },
  { name: 'Mic', pbrMetallicRoughness: { baseColorFactor: [0.15, 0.15, 0.18, 1], metallicFactor: 0.7, roughnessFactor: 0.3 } },
];

const M_STICK = [
  { name: 'Body', pbrMetallicRoughness: { baseColorFactor: [0.9, 0.9, 0.92, 1], metallicFactor: 0.2, roughnessFactor: 0.5 } },
  { name: 'Orb', pbrMetallicRoughness: { baseColorFactor: [1, 0.5, 0.75, 1], metallicFactor: 0, roughnessFactor: 0.1 }, emissiveFactor: [0.9, 0.35, 0.55] },
];

const M_SPEAKER = [
  { name: 'Cab', pbrMetallicRoughness: { baseColorFactor: [0.09, 0.09, 0.1, 1], metallicFactor: 0.1, roughnessFactor: 0.8 } },
  { name: 'Grill', pbrMetallicRoughness: { baseColorFactor: [0.2, 0.2, 0.22, 1], metallicFactor: 0.4, roughnessFactor: 0.6 } },
];

const M_TRUSS = [
  { name: 'Beam', pbrMetallicRoughness: { baseColorFactor: [0.28, 0.29, 0.33, 1], metallicFactor: 0.8, roughnessFactor: 0.35 } },
  { name: 'Fixture', pbrMetallicRoughness: { baseColorFactor: [0.2, 0.2, 0.22, 1], metallicFactor: 0.3, roughnessFactor: 0.4 }, emissiveFactor: [0.4, 0.4, 0.45] },
];

/* ---------------- スタジアム ----------------
 * 観客席を4方向の階段状スロープで構成。フィールド中央奥にステージが載る前提。
 * 座標系: ステージは z=-8 付近、観客は z 正方向＋両サイド。
 */
function stadium() {
  const stands = new Part();
  const seats = new Part();
  const STEPS = 14, RISE = 0.55, DEPTH = 1.1, BASE_Y = 0.6;
  const sides = [
    { dir: 'south', z0: 14, nx: 0, nz: 1 },
    { dir: 'east', x0: 26, nx: -1, nz: 0 },
    { dir: 'west', x0: -26, nx: 1, nz: 0 },
  ];
  for (const side of sides) {
    for (let s = 0; s < STEPS; s++) {
      const y = BASE_Y + s * RISE;
      const cx = side.nx * (side.x0 !== undefined ? side.x0 + s * DEPTH : 0);
      const cz = side.nz * (side.z0 !== undefined ? side.z0 + s * DEPTH : 0);
      if (side.dir === 'south') {
        stands.add(boxGeo(60, RISE, DEPTH), 0, y + RISE / 2 - RISE, cz + DEPTH / 2);
        seats.add(boxGeo(58, 0.12, DEPTH * 0.8), 0, y + 0.1, cz + DEPTH / 2);
      } else {
        const zSpan = 30;
        stands.add(boxGeo(DEPTH, RISE, zSpan), cx + side.nx * DEPTH / 2, y + RISE / 2 - RISE, 0);
        seats.add(boxGeo(DEPTH * 0.8, 0.12, zSpan - 2), cx + side.nx * DEPTH / 2, y + 0.1, 0);
      }
    }
  }
  const roof = new Part();
  for (let s = 2; s < STEPS; s += 2) {
    const r = 20 + s * DEPTH;
    const y = 13 + s * 0.5;
    roof.add(boxGeo(r * 2, 0.3, 3), 0, y, 14 + s * DEPTH);
    roof.add(boxGeo(3, 0.3, 30), 26 + s * DEPTH, y, 0);
    roof.add(boxGeo(3, 0.3, 30), -26 - s * DEPTH, y, 0);
  }
  const field = new Part().add(boxGeo(64, 0.4, 40), 0, -0.2, 0);
  return [
    { name: 'Stands', prims: [{ part: stands, mat: 0 }] },
    { name: 'Seats', prims: [{ part: seats, mat: 1 }] },
    { name: 'Roof', prims: [{ part: roof, mat: 2 }] },
    { name: 'Field', prims: [{ part: field, mat: 0 }] },
  ];
}

/* ---------------- ステージ ----------------
 * メインステージ z:-13..-3（トップ y=1.2）、ランウェイ z:-3..+5（幅4）、
 * 背面ウォール＋サイドウイング。
 */
function stage() {
  const deck = new Part()
    .add(boxGeo(20, 1.2, 10), 0, 0.6, -8)
    .add(boxGeo(4, 1.2, 8), 0, 0.6, 1);
  const trim = new Part()
    .add(boxGeo(20.4, 0.18, 10.4), 0, 1.26, -8)
    .add(boxGeo(4.4, 0.18, 8.4), 0, 1.26, 1)
    .add(boxGeo(20, 0.1, 0.3), 0, 0.55, -2.95)
    .add(boxGeo(0.3, 0.1, 8), 2.05, 0.55, 1)
    .add(boxGeo(0.3, 0.1, 8), -2.05, 0.55, 1);
  const structure = new Part()
    .add(boxGeo(21, 8, 0.8), 0, 4.6, -13.2)
    .add(boxGeo(1.2, 8, 10), 10.6, 4.6, -8)
    .add(boxGeo(1.2, 8, 10), -10.6, 4.6, -8)
    .add(boxGeo(0.5, 1.2, 9), 0, -0.6, -8.5)
    .add(boxGeo(0.5, 1.2, 8), 0, -0.6, 1);
  return [
    { name: 'Deck', prims: [{ part: deck, mat: 0 }] },
    { name: 'Trim', prims: [{ part: trim, mat: 1 }] },
    { name: 'Structure', prims: [{ part: structure, mat: 2 }] },
  ];
}

/* ---------------- スクリーン ----------------
 * 背面ウォール前方 y:3.4..8.6 に吊り下がる大画面（幅14×高さ4.4）。
 * Panel は実行時に CanvasTexture を貼るため単独ノード。
 */
function screen() {
  const frame = new Part()
    .add(boxGeo(14.6, 5, 0.3), 0, 6, -12.6)
    .add(boxGeo(0.4, 5.6, 0.5), 7.3, 6, -12.5)
    .add(boxGeo(0.4, 5.6, 0.5), -7.3, 6, -12.5);
  const panel = new Part().add(boxGeo(14, 4.4, 0.12), 0, 6, -12.4);
  return [
    { name: 'Frame', prims: [{ part: frame, mat: 0 }] },
    { name: 'Panel', prims: [{ part: panel, mat: 1 }], translation: [0, 0, 0] },
  ];
}

/* ---------------- アイドル ----------------
 * 1体分。向き: -Z 前向き（観客方向は +Z なので実行時に 180°回転して配置）。
 * Costume/Skin/Hair/Mic ノード分離で実行時に衣装色を差し替え可能。
 */
function idol() {
  const costume = new Part()
    .add(boxGeo(0.46, 0.52, 0.26), 0, 1.06, 0)
    .add(coneGeo(0.3, 0.44, 0.3, 10), 0, 0.72, 0)
    .add(boxGeo(0.5, 0.08, 0.3), 0, 1.35, 0);
  const skin = new Part()
    .add(sphereGeo(0.155, 12, 9), 0, 1.56, 0)
    .add(boxGeo(0.09, 0.46, 0.11), 0.3, 1.0, 0, [0, 0, 0.5])
    .add(boxGeo(0.09, 0.46, 0.11), -0.3, 1.0, 0, [0, 0, -0.5])
    .add(boxGeo(0.14, 0.72, 0.16), 0.11, 0.36, 0)
    .add(boxGeo(0.14, 0.72, 0.16), -0.11, 0.36, 0)
    .add(boxGeo(0.15, 0.09, 0.24), 0.11, 0.045, 0.04)
    .add(boxGeo(0.15, 0.09, 0.24), -0.11, 0.045, 0.04);
  const hair = new Part()
    .add(boxGeo(0.34, 0.18, 0.34), 0, 1.66, 0)
    .add(boxGeo(0.36, 0.5, 0.14), 0, 1.32, -0.12)
    .add(boxGeo(0.32, 0.12, 0.1), 0, 1.62, 0.13);
  const mic = new Part()
    .add(cylGeo(0.028, 0.18, 8, 'z'), 0.42, 1.02, 0.06);
  return [
    { name: 'Costume', prims: [{ part: costume, mat: 0 }] },
    { name: 'Skin', prims: [{ part: skin, mat: 1 }] },
    { name: 'Hair', prims: [{ part: hair, mat: 2 }] },
    { name: 'Mic', prims: [{ part: mic, mat: 3 }] },
  ];
}

/* ---------------- ペンライト ----------------
 * 観客席にインスタンス配置する。Orb は実行時に色相波で発色。
 */
function lightstick() {
  const body = new Part().add(cylGeo(0.035, 0.3, 8), 0, 0.15, 0);
  const orb = new Part().add(sphereGeo(0.085, 10, 8), 0, 0.38, 0);
  return [
    { name: 'Body', prims: [{ part: body, mat: 0 }] },
    { name: 'Orb', prims: [{ part: orb, mat: 1 }] },
  ];
}

/* ---------------- スピーカー ---------------- */
function speaker() {
  const cab = new Part()
    .add(boxGeo(2.2, 1.4, 1.6), 0, 0.7, 0)
    .add(boxGeo(2.4, 1.6, 1.8), 0, 2.2, 0)
    .add(boxGeo(2.6, 1.8, 2.0), 0, 3.9, 0);
  const grill = new Part()
    .add(cylGeo(0.5, 0.1, 12), 0, 0.75, 0.85)
    .add(cylGeo(0.6, 0.1, 12), 0, 2.3, 0.95)
    .add(cylGeo(0.7, 0.1, 12), 0, 4.0, 1.05);
  return [
    { name: 'Cab', prims: [{ part: cab, mat: 0 }] },
    { name: 'Grill', prims: [{ part: grill, mat: 1 }] },
  ];
}

/* ---------------- トラス（照明架構） ---------------- */
function truss() {
  const beam = new Part()
    .add(cylGeo(0.09, 24, 8, 'z'), 0, 9.5, -6)
    .add(cylGeo(0.09, 24, 8, 'z'), 0, 9.5, -10)
    .add(cylGeo(0.07, 4, 8), 0, 7.5, -6)
    .add(cylGeo(0.07, 4, 8), 0, 7.5, -10)
    .add(cylGeo(0.07, 4, 8), 6, 8.5, -8)
    .add(cylGeo(0.07, 4, 8), -6, 8.5, -8);
  const fixture = new Part();
  for (let i = 0; i < 8; i++) {
    const x = -10.5 + i * 3;
    fixture.add(boxGeo(0.4, 0.5, 0.4), x, 9.2, -6);
    fixture.add(coneGeo(0.34, 0.22, 0.5, 8), x, 8.85, -6);
    fixture.add(boxGeo(0.4, 0.5, 0.4), x, 9.2, -10);
    fixture.add(coneGeo(0.34, 0.22, 0.5, 8), x, 8.85, -10);
  }
  return [
    { name: 'Beam', prims: [{ part: beam, mat: 0 }] },
    { name: 'Fixture', prims: [{ part: fixture, mat: 1 }] },
  ];
}

/* ---------------- 出力 ---------------- */

writeModel('stadium', M_STANDS, stadium());
writeModel('stage', M_STAGE, stage());
writeModel('screen', M_SCREEN, screen());
writeModel('idol', M_IDOL, idol());
writeModel('lightstick', M_STICK, lightstick());
writeModel('speaker', M_SPEAKER, speaker());
writeModel('truss', M_TRUSS, truss());

writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({
  assets: [
    { id: 'stadium', label: 'スタジアム', role: 'venue' },
    { id: 'stage', label: 'ステージ', role: 'venue' },
    { id: 'screen', label: 'ビジョン', role: 'venue' },
    { id: 'idol', label: 'アイドル（1体）', role: 'performer', instances: 5 },
    { id: 'lightstick', label: 'ペンライト', role: 'crowd', instances: 'instanced' },
    { id: 'speaker', label: 'スピーカー', role: 'venue', instances: 2 },
    { id: 'truss', label: '照明トラス', role: 'lighting' },
  ],
  idolCostumes: ['#f273a8', '#6fc3f7', '#8ee6b8', '#f7d774', '#c39bf7'],
  showDurationSec: 300,
}, null, 2) + '\n');
console.log('manifest.json written');
