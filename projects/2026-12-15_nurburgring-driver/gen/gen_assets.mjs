#!/usr/bin/env node
/*
 * ニュルブルクリンク・ドライバー体験 用 glTF 2.0 アセットジェネレーター
 * 車種5モデル + 小物4種をアセット別に .gltf + .bin で梱包する。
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

function cylGeo(R, H, n) {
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
  return { pos, nor, idx };
}

function coneGeo(rBottom, rTop, H, n = 10) {
  const pos = [], nor = [], idx = [];
  const slope = Math.atan2(rBottom - rTop, H);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    pos.push(rBottom * c, -H / 2, rBottom * s); nor.push(c * Math.cos(slope), Math.sin(slope), s * Math.cos(slope));
    pos.push(rTop * c, H / 2, rTop * s); nor.push(c * Math.cos(slope), Math.sin(slope), s * Math.cos(slope));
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

/* 同一マテリアルのジオメトリを1プリミティブに蓄積。rot: [rx, ry, rz] */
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
    nodes.push({ name: part.name, mesh: meshIdx });
  }
  const bin = new Uint8Array(offset);
  let cursor = 0;
  for (const chunk of chunks) { bin.set(chunk, cursor); cursor += chunk.length; }

  const gltf = {
    asset: { version: '2.0', generator: 'nurburgring-driver gen_assets.mjs' },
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

/* ---------------- 車両マテリアル（共通7種） ----------------
 * 0 Paint / 1 Glass / 2 Dark / 3 LightsF / 4 LightsR / 5 Tire / 6 Hub
 */
const CAR_MATS = [
  { name: 'Paint', pbrMetallicRoughness: { baseColorFactor: [0.8, 0.1, 0.1, 1], metallicFactor: 0.5, roughnessFactor: 0.35 } },
  { name: 'Glass', pbrMetallicRoughness: { baseColorFactor: [0.6, 0.72, 0.9, 0.55], metallicFactor: 0.1, roughnessFactor: 0.1 }, alphaMode: 'BLEND', doubleSided: true },
  { name: 'Dark', pbrMetallicRoughness: { baseColorFactor: [0.07, 0.075, 0.09, 1], metallicFactor: 0.2, roughnessFactor: 0.7 } },
  { name: 'LightsF', pbrMetallicRoughness: { baseColorFactor: [1, 0.97, 0.85, 1], metallicFactor: 0, roughnessFactor: 0.3 }, emissiveFactor: [0.9, 0.85, 0.6] },
  { name: 'LightsR', pbrMetallicRoughness: { baseColorFactor: [0.8, 0.05, 0.05, 1], metallicFactor: 0, roughnessFactor: 0.3 }, emissiveFactor: [0.7, 0.02, 0.02] },
  { name: 'Tire', pbrMetallicRoughness: { baseColorFactor: [0.05, 0.05, 0.055, 1], metallicFactor: 0, roughnessFactor: 0.95 } },
  { name: 'Hub', pbrMetallicRoughness: { baseColorFactor: [0.72, 0.75, 0.8, 1], metallicFactor: 0.9, roughnessFactor: 0.25 } },
];

/* 車両組み立て。前向き = +Z。ホイールはX軸まわりに回転可能な独立ノード。 */
function buildCar({ length, width, cabinH, wheelR, wheelW, spoiler, hoodLow }) {
  const L = length, W = width;
  const bodyH = wheelR * 0.85;
  const paint = new Part()
    .add(boxGeo(W, bodyH, L * 0.62), 0, wheelR * 0.55 + bodyH / 2, -L * 0.02)
    .add(boxGeo(W * 0.94, bodyH * 0.62, L * 0.2), 0, wheelR * 0.55 + bodyH * 0.8, L * 0.36)
    .add(boxGeo(W * 0.94, bodyH * 0.7, L * 0.16), 0, wheelR * 0.55 + bodyH * 0.78, -L * 0.4);
  const glass = new Part()
    .add(coneGeo(W * 0.44, W * 0.5, cabinH, 4), 0, wheelR * 0.55 + bodyH + cabinH / 2, -L * 0.02)
    .add(boxGeo(W * 0.9, cabinH * 0.5, L * 0.26), 0, wheelR * 0.55 + bodyH + cabinH * 0.72, hoodLow ? L * 0.02 : -L * 0.06);
  const dark = new Part()
    .add(boxGeo(W * 1.02, wheelR * 0.42, L * 0.5), 0, wheelR * 0.72, L * 0.24)
    .add(boxGeo(W * 1.02, wheelR * 0.42, L * 0.5), 0, wheelR * 0.72, -L * 0.24)
    .add(boxGeo(W * 0.96, 0.06, 0.12), 0, wheelR * 0.5, L * 0.49);
  const lightsF = new Part()
    .add(boxGeo(W * 0.26, 0.09, 0.08), W * 0.3, wheelR * 0.85, L * 0.485)
    .add(boxGeo(W * 0.26, 0.09, 0.08), -W * 0.3, wheelR * 0.85, L * 0.485);
  const lightsR = new Part()
    .add(boxGeo(W * 0.3, 0.09, 0.08), W * 0.28, wheelR * 0.9, -L * 0.485)
    .add(boxGeo(W * 0.3, 0.09, 0.08), -W * 0.28, wheelR * 0.9, -L * 0.485);
  const parts = [
    { name: 'Paint', prims: [{ part: paint, mat: 0 }] },
    { name: 'Glass', prims: [{ part: glass, mat: 1 }] },
    { name: 'Dark', prims: [{ part: dark, mat: 2 }] },
    { name: 'LightsF', prims: [{ part: lightsF, mat: 3 }] },
    { name: 'LightsR', prims: [{ part: lightsR, mat: 4 }] },
  ];
  if (spoiler) {
    const sp = new Part()
      .add(boxGeo(W * 0.9, 0.05, 0.3), 0, wheelR * 1.6, -L * 0.46)
      .add(boxGeo(0.06, 0.3, 0.08), W * 0.32, wheelR * 1.42, -L * 0.45)
      .add(boxGeo(0.06, 0.3, 0.08), -W * 0.32, wheelR * 1.42, -L * 0.45);
    parts.push({ name: 'Spoiler', prims: [{ part: sp, mat: 0 }] });
  }
  const axleZ = L * 0.32;
  for (const [tag, x, z] of [['FL', W / 2 - wheelW / 2 - 0.02, axleZ], ['FR', -(W / 2 - wheelW / 2 - 0.02), axleZ], ['RL', W / 2 - wheelW / 2 - 0.02, -axleZ], ['RR', -(W / 2 - wheelW / 2 - 0.02), -axleZ]]) {
    const tire = new Part().add(cylGeo(wheelR, wheelW, 14), 0, 0, 0, [0, 0, Math.PI / 2]);
    const hub = new Part().add(cylGeo(wheelR * 0.55, wheelW + 0.02, 10), 0, 0, 0, [0, 0, Math.PI / 2]);
    parts.push({
      name: `Wheel_${tag}`,
      prims: [{ part: tire, mat: 5 }, { part: hub, mat: 6 }],
      translation: [x, wheelR, z],
    });
  }
  return parts;
}

/* ---------------- 小物マテリアル ---------------- */

const M_GANTRY = [
  { name: 'Steel', pbrMetallicRoughness: { baseColorFactor: [0.25, 0.26, 0.3, 1], metallicFactor: 0.8, roughnessFactor: 0.4 } },
  { name: 'Checker', pbrMetallicRoughness: { baseColorFactor: [0.9, 0.9, 0.92, 1], metallicFactor: 0.1, roughnessFactor: 0.5 }, emissiveFactor: [0.15, 0.15, 0.15] },
];

const M_STAND = [
  { name: 'Concrete', pbrMetallicRoughness: { baseColorFactor: [0.35, 0.36, 0.4, 1], metallicFactor: 0.05, roughnessFactor: 0.9 } },
  { name: 'Seat', pbrMetallicRoughness: { baseColorFactor: [0.15, 0.35, 0.55, 1], metallicFactor: 0, roughnessFactor: 0.85 } },
  { name: 'Roof', pbrMetallicRoughness: { baseColorFactor: [0.2, 0.2, 0.24, 1], metallicFactor: 0.4, roughnessFactor: 0.5 } },
];

const M_BARRIER = [
  { name: 'Rail', pbrMetallicRoughness: { baseColorFactor: [0.62, 0.64, 0.68, 1], metallicFactor: 0.7, roughnessFactor: 0.45 } },
  { name: 'Post', pbrMetallicRoughness: { baseColorFactor: [0.3, 0.3, 0.34, 1], metallicFactor: 0.5, roughnessFactor: 0.6 } },
];

const M_TREE = [
  { name: 'Trunk', pbrMetallicRoughness: { baseColorFactor: [0.3, 0.22, 0.15, 1], metallicFactor: 0, roughnessFactor: 0.9 } },
  { name: 'Leaf', pbrMetallicRoughness: { baseColorFactor: [0.13, 0.32, 0.16, 1], metallicFactor: 0, roughnessFactor: 0.9 } },
];

/* ---------------- 出力 ---------------- */

const CARS = {
  car_gt: { length: 4.6, width: 1.9, cabinH: 0.5, wheelR: 0.34, wheelW: 0.3, spoiler: true, hoodLow: true },
  car_st: { length: 4.8, width: 1.85, cabinH: 0.6, wheelR: 0.33, wheelW: 0.28, spoiler: false, hoodLow: false },
  car_rs: { length: 4.4, width: 1.95, cabinH: 0.52, wheelR: 0.35, wheelW: 0.32, spoiler: true, hoodLow: true },
  car_cl: { length: 4.5, width: 1.8, cabinH: 0.62, wheelR: 0.32, wheelW: 0.26, spoiler: false, hoodLow: false },
  car_px: { length: 4.0, width: 1.75, cabinH: 0.55, wheelR: 0.31, wheelW: 0.26, spoiler: false, hoodLow: true },
};

for (const [id, spec] of Object.entries(CARS)) writeModel(id, CAR_MATS, buildCar(spec));

/* スタートゲート */
{
  const steel = new Part()
    .add(boxGeo(0.7, 9, 0.7), 8.5, 4.5, 0)
    .add(boxGeo(0.7, 9, 0.7), -8.5, 4.5, 0)
    .add(boxGeo(17.7, 1.4, 0.9), 0, 9.2, 0);
  const checker = new Part().add(boxGeo(14, 0.5, 0.2), 0, 8.2, 0);
  writeModel('gantry', M_GANTRY, [
    { name: 'Steel', prims: [{ part: steel, mat: 0 }] },
    { name: 'Checker', prims: [{ part: checker, mat: 1 }] },
  ]);
}

/* グランドスタンド */
{
  const concrete = new Part();
  const seat = new Part();
  for (let s = 0; s < 6; s++) {
    concrete.add(boxGeo(26, 0.9, 2.2), 0, 0.45 + s * 0.9, s * 2.0);
    seat.add(boxGeo(25, 0.35, 1.6), 0, 1.05 + s * 0.9, s * 2.0 + 0.2);
  }
  const roof = new Part()
    .add(boxGeo(27, 0.3, 13), 0, 8.3, 4.5)
    .add(boxGeo(0.5, 8, 0.5), 12.5, 4, 10)
    .add(boxGeo(0.5, 8, 0.5), -12.5, 4, 10);
  writeModel('grandstand', M_STAND, [
    { name: 'Concrete', prims: [{ part: concrete, mat: 0 }] },
    { name: 'Seat', prims: [{ part: seat, mat: 1 }] },
    { name: 'Roof', prims: [{ part: roof, mat: 2 }] },
  ]);
}

/* ガードレール区間（14m・トラック沿いにインスタンス配置） */
{
  const rail = new Part().add(boxGeo(14, 0.42, 0.08), 0, 0.65, 0);
  const post = new Part();
  for (const x of [-6, -2, 2, 6]) post.add(boxGeo(0.12, 0.7, 0.12), x, 0.35, 0);
  writeModel('barrier', M_BARRIER, [
    { name: 'Rail', prims: [{ part: rail, mat: 0 }] },
    { name: 'Post', prims: [{ part: post, mat: 1 }] },
  ]);
}

/* 樹木（インスタンス配置用） */
{
  const trunk = new Part().add(cylGeo(0.28, 2.4, 8), 0, 1.2, 0);
  const leaf = new Part()
    .add(coneGeo(2.1, 0.2, 3.2, 9), 0, 3.9, 0)
    .add(coneGeo(1.7, 0.15, 2.6, 9), 0, 5.6, 0);
  writeModel('tree', M_TREE, [
    { name: 'Trunk', prims: [{ part: trunk, mat: 0 }] },
    { name: 'Leaf', prims: [{ part: leaf, mat: 1 }] },
  ]);
}

/* ---------------- manifest ---------------- */

writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({
  cars: [
    { id: 'player', model: 'car_gt', label: 'GT-R Nismo', color: '#d0312d', role: 'player' },
    { id: 'ai1', model: 'car_st', label: 'M4ツーリング', color: '#c8ccd4', role: 'ai', pace: 0.72 },
    { id: 'ai2', model: 'car_cl', label: 'CLクーペ', color: '#f0c93c', role: 'ai', pace: 0.78 },
    { id: 'ai3', model: 'car_px', label: 'PXロードスター', color: '#3fae6a', role: 'ai', pace: 0.84 },
    { id: 'ai4', model: 'car_st', label: 'M4ツーリング改', color: '#2b3a55', role: 'ai', pace: 0.9 },
    { id: 'ai5', model: 'car_rs', label: 'RSスポーツ', color: '#2b6cd4', role: 'ai', pace: 0.96 },
    { id: 'ai6', model: 'car_px', label: 'PXターボ', color: '#ef7f2a', role: 'ai', pace: 1.05 },
  ],
  props: [
    { id: 'gantry', role: 'start-finish', instances: 1 },
    { id: 'grandstand', role: 'venue', instances: 3 },
    { id: 'barrier', role: 'course', instances: 'instanced' },
    { id: 'tree', role: 'nature', instances: 'instanced' },
  ],
  lapLengthM: 20800,
}, null, 2) + '\n');
console.log('manifest.json written');
