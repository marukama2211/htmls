#!/usr/bin/env node
/*
 * カーコンフィギュレーター用 glTF 2.0 モデルジェネレーター
 * モデル別（セダン/スポーツ/SUV）に .gltf + .bin のペアで梱包する。
 *
 * 使い方: node gen_models.mjs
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

/* 円柱。axis: 'y'（既定）| 'z'（ホイール用、+90°X回転を焼き込み） */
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
  // キャップ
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

/* 同一マテリアルのジオメトリを1つのプリミティブに蓄積 */
class Part {
  constructor() { this.pos = []; this.nor = []; this.idx = []; this.count = 0; }
  add(geo, tx = 0, ty = 0, tz = 0) {
    for (let i = 0; i < geo.pos.length; i += 3) {
      this.pos.push(geo.pos[i] + tx, geo.pos[i + 1] + ty, geo.pos[i + 2] + tz);
    }
    this.nor.push(...geo.nor);
    for (const i of geo.idx) this.idx.push(i + this.count);
    this.count += geo.pos.length / 3;
    return this;
  }
}

/* ---------------- glTF 書き出し ---------------- */

const MATERIALS = [
  { name: 'Paint', pbrMetallicRoughness: { baseColorFactor: [0.27, 0.42, 0.83, 1], metallicFactor: 0.65, roughnessFactor: 0.35 } },
  { name: 'Glass', pbrMetallicRoughness: { baseColorFactor: [0.62, 0.74, 0.92, 0.5], metallicFactor: 0.1, roughnessFactor: 0.08 }, alphaMode: 'BLEND', doubleSided: true },
  { name: 'Dark', pbrMetallicRoughness: { baseColorFactor: [0.07, 0.075, 0.09, 1], metallicFactor: 0.2, roughnessFactor: 0.7 } },
  { name: 'LightsF', pbrMetallicRoughness: { baseColorFactor: [1, 0.97, 0.85, 1], metallicFactor: 0, roughnessFactor: 0.3 }, emissiveFactor: [0.9, 0.85, 0.6] },
  { name: 'LightsR', pbrMetallicRoughness: { baseColorFactor: [0.8, 0.05, 0.05, 1], metallicFactor: 0, roughnessFactor: 0.3 }, emissiveFactor: [0.7, 0.02, 0.02] },
  { name: 'Tire', pbrMetallicRoughness: { baseColorFactor: [0.05, 0.05, 0.055, 1], metallicFactor: 0, roughnessFactor: 0.95 } },
  { name: 'Hub', pbrMetallicRoughness: { baseColorFactor: [0.72, 0.75, 0.8, 1], metallicFactor: 0.9, roughnessFactor: 0.25 } },
];

function writeModel(id, parts) {
  // parts: { name, prims: [{ part: Part, mat: number }], translation?: [x,y,z] }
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
    asset: { version: '2.0', generator: 'car-configurator gen_models.mjs' },
    scene: 0,
    scenes: [{ name: 'Car', nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials: MATERIALS,
    accessors,
    bufferViews,
    buffers: [{ uri: `${id}.bin`, byteLength: offset }],
  };
  writeFileSync(join(OUT, `${id}.gltf`), JSON.stringify(gltf));
  writeFileSync(join(OUT, `${id}.bin`), bin);
  console.log(`written: ${id}.gltf / ${id}.bin (${offset} bytes, ${nodes.length} nodes)`);
}

/* ---------------- ホイール ---------------- */

function wheelParts(R) {
  const tire = new Part().add(cylGeo(R, 0.28, 24, 'z'));
  const hub = new Part().add(cylGeo(R * 0.58, 0.32, 16, 'z'));
  return [
    { part: tire, mat: 5 },
    { part: hub, mat: 6 },
  ];
}

function wheels(R, xs, z, y) {
  const out = [];
  for (const x of xs) for (const zz of [z, -z]) {
    const tag = `${x > 0 ? 'F' : 'R'}${zz > 0 ? 'L' : 'R'}`;
    const parts = wheelParts(R);
    out.push({
      name: `Wheel_${tag}`,
      prims: [parts[0]],
      translation: [x, y, zz],
    });
    out.push({
      name: `Hub_${tag}`,
      prims: [parts[1]],
      translation: [x, y, zz],
    });
  }
  return out;
}

/* ---------------- 車種定義 ---------------- */

function sedan() {
  const paint = new Part()
    .add(boxGeo(4.3, 0.55, 1.72), 0, 0.6, 0)
    .add(boxGeo(1.9, 0.16, 1.44), -0.15, 1.36, 0);
  const glass = new Part().add(boxGeo(2.0, 0.44, 1.5), -0.15, 1.08, 0);
  const dark = new Part()
    .add(boxGeo(4.34, 0.2, 1.74), 0, 0.26, 0)
    .add(boxGeo(0.1, 0.22, 0.9), 2.13, 0.62, 0);
  const lightsF = new Part()
    .add(boxGeo(0.1, 0.14, 0.42), 2.16, 0.78, 0.55)
    .add(boxGeo(0.1, 0.14, 0.42), 2.16, 0.78, -0.55);
  const lightsR = new Part()
    .add(boxGeo(0.1, 0.14, 0.42), -2.16, 0.78, 0.55)
    .add(boxGeo(0.1, 0.14, 0.42), -2.16, 0.78, -0.55);
  return [
    { name: 'Paint', prims: [{ part: paint, mat: 0 }] },
    { name: 'Glass', prims: [{ part: glass, mat: 1 }] },
    { name: 'Dark', prims: [{ part: dark, mat: 2 }] },
    { name: 'LightsF', prims: [{ part: lightsF, mat: 3 }] },
    { name: 'LightsR', prims: [{ part: lightsR, mat: 4 }] },
    ...wheels(0.34, [1.38, -1.38], 0.81, 0.34),
  ];
}

function sport() {
  const paint = new Part()
    .add(boxGeo(4.4, 0.45, 1.86), 0, 0.5, 0)
    .add(boxGeo(0.9, 0.3, 1.7), 1.95, 0.38, 0)
    .add(boxGeo(1.15, 0.13, 1.35), -0.45, 1.11, 0);
  const glass = new Part().add(boxGeo(1.7, 0.36, 1.5), -0.3, 0.88, 0);
  const spoiler = new Part()
    .add(boxGeo(0.34, 0.05, 1.6), -2.05, 0.98, 0)
    .add(boxGeo(0.08, 0.24, 0.08), -2.0, 0.84, 0.6)
    .add(boxGeo(0.08, 0.24, 0.08), -2.0, 0.84, -0.6);
  const dark = new Part()
    .add(boxGeo(4.44, 0.18, 1.88), 0, 0.24, 0)
    .add(boxGeo(0.3, 0.08, 1.8), 2.2, 0.18, 0)
    .add(boxGeo(0.3, 0.12, 1.7), -2.2, 0.24, 0)
    .add(boxGeo(0.1, 0.2, 0.8), 2.18, 0.5, 0);
  const lightsF = new Part()
    .add(boxGeo(0.1, 0.1, 0.46), 2.2, 0.62, 0.55)
    .add(boxGeo(0.1, 0.1, 0.46), 2.2, 0.62, -0.55);
  const lightsR = new Part()
    .add(boxGeo(0.1, 0.1, 0.5), -2.2, 0.6, 0.55)
    .add(boxGeo(0.1, 0.1, 0.5), -2.2, 0.6, -0.55);
  return [
    { name: 'Paint', prims: [{ part: paint, mat: 0 }] },
    { name: 'Glass', prims: [{ part: glass, mat: 1 }] },
    { name: 'Spoiler', prims: [{ part: spoiler, mat: 0 }] },
    { name: 'Dark', prims: [{ part: dark, mat: 2 }] },
    { name: 'LightsF', prims: [{ part: lightsF, mat: 3 }] },
    { name: 'LightsR', prims: [{ part: lightsR, mat: 4 }] },
    ...wheels(0.33, [1.42, -1.42], 0.85, 0.33),
  ];
}

function suv() {
  const paint = new Part()
    .add(boxGeo(4.4, 0.85, 1.8), 0, 0.82, 0)
    .add(boxGeo(2.8, 0.16, 1.74), -0.1, 1.83, 0);
  const glass = new Part().add(boxGeo(2.7, 0.5, 1.66), -0.1, 1.5, 0);
  const dark = new Part()
    .add(boxGeo(4.44, 0.24, 1.82), 0, 0.3, 0)
    .add(boxGeo(2.2, 0.06, 0.08), -0.1, 1.96, 0.72)
    .add(boxGeo(2.2, 0.06, 0.08), -0.1, 1.96, -0.72)
    .add(boxGeo(0.12, 0.34, 1.0), 2.2, 0.9, 0);
  const lightsF = new Part()
    .add(boxGeo(0.1, 0.16, 0.44), 2.22, 1.15, 0.6)
    .add(boxGeo(0.1, 0.16, 0.44), 2.22, 1.15, -0.6);
  const lightsR = new Part()
    .add(boxGeo(0.1, 0.16, 0.44), -2.22, 1.15, 0.6)
    .add(boxGeo(0.1, 0.16, 0.44), -2.22, 1.15, -0.6);
  return [
    { name: 'Paint', prims: [{ part: paint, mat: 0 }] },
    { name: 'Glass', prims: [{ part: glass, mat: 1 }] },
    { name: 'Dark', prims: [{ part: dark, mat: 2 }] },
    { name: 'LightsF', prims: [{ part: lightsF, mat: 3 }] },
    { name: 'LightsR', prims: [{ part: lightsR, mat: 4 }] },
    ...wheels(0.42, [1.4, -1.4], 0.82, 0.42),
  ];
}

/* ---------------- 出力 ---------------- */

const CATALOG = [
  { id: 'sedan', label: 'セダン', build: sedan, basePrice: 2980000, hasSpoiler: false, wheelR: 0.34 },
  { id: 'sport', label: 'スポーツ', build: sport, basePrice: 4860000, hasSpoiler: true, wheelR: 0.33 },
  { id: 'suv', label: 'SUV', build: suv, basePrice: 4120000, hasSpoiler: false, wheelR: 0.42 },
];

for (const car of CATALOG) writeModel(car.id, car.build());
writeFileSync(
  join(OUT, 'manifest.json'),
  JSON.stringify(
    CATALOG.map(({ id, label, basePrice, hasSpoiler, wheelR }) => ({ id, label, basePrice, hasSpoiler, wheelR })),
    null,
    2,
  ) + '\n',
);
console.log('manifest.json written');
