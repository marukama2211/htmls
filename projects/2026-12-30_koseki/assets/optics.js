const MATERIAL_PRESETS = [
  { id: "bk7", label: "BK7 光学ガラス", n: 1.5168, cauchyB: 42e-4, abbe: 64.17 },
  { id: "fused_silica", label: "石英ガラス", n: 1.4585, cauchyB: 35e-4, abbe: 67.82 },
  { id: "flint", label: "重フリントガラス", n: 1.72, cauchyB: 0.0135, abbe: 29.3 },
  { id: "diamond", label: "ダイヤモンド", n: 2.417, cauchyB: 0.0128, abbe: 55.3 },
  { id: "water", label: "水（20°C）", n: 1.333, cauchyB: 31e-4, abbe: 55.7 },
  { id: "custom", label: "カスタム", n: 1.52, cauchyB: 8e-3, abbe: 0 }
];
const DEFAULT_SETTINGS = {
  fresnel: true,
  dispersion: true,
  showExtensions: false,
  gridSnap: true,
  animatePulse: false,
  maxBounces: 16,
  theme: "light"
};
const EPSILON = 1e-4;
const MAX_DISTANCE = 2200;
const D_LINE_NM = 587.6;
const WHITE_SPECTRUM_NM = [405, 445, 485, 530, 580, 620, 680];
function degToRad(deg) {
  return deg * Math.PI / 180;
}
function radToDeg(rad) {
  return rad * 180 / Math.PI;
}
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function dot(a, b) {
  return a.x * b.x + a.y * b.y;
}
function norm(v) {
  const len = Math.hypot(v.x, v.y);
  if (len < 1e-12) return { x: 1, y: 0 };
  return { x: v.x / len, y: v.y / len };
}
function rotate(v, rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}
function toWorld(p, el) {
  const r = rotate(p, degToRad(el.angle));
  return { x: el.x + r.x, y: el.y + r.y };
}
function refractiveIndexAtWavelength(baseN, cauchyB, wavelengthNm, dispersionEnabled) {
  const safeBase = clamp(Number.isFinite(baseN) ? baseN : 1.5, 1, 2.5);
  if (!dispersionEnabled || cauchyB <= 0) return safeBase;
  const lamUm = clamp(wavelengthNm, 380, 750) / 1e3;
  const lamDUm = D_LINE_NM / 1e3;
  const n = safeBase + cauchyB * (1 / (lamUm * lamUm) - 1 / (lamDUm * lamDUm));
  return clamp(n, 1, 2.8);
}
function criticalAngleDeg(n1, n2) {
  if (n1 <= n2 || n1 <= 0 || n2 <= 0) return null;
  return radToDeg(Math.asin(clamp(n2 / n1, 0, 1)));
}
function fresnelReflectance(cosI, n1, n2) {
  const ci = clamp(Math.abs(cosI), 0, 1);
  const sinT2 = n1 / n2 * (n1 / n2) * (1 - ci * ci);
  if (sinT2 >= 1) return 1;
  const ct = Math.sqrt(1 - sinT2);
  const rsNum = n1 * ci - n2 * ct;
  const rsDen = n1 * ci + n2 * ct;
  const rpNum = n1 * ct - n2 * ci;
  const rpDen = n1 * ct + n2 * ci;
  const rs = rsDen > 1e-12 ? (rsNum / rsDen) ** 2 : 1;
  const rp = rpDen > 1e-12 ? (rpNum / rpDen) ** 2 : 1;
  return clamp(0.5 * (rs + rp), 0, 1);
}
function refractVector(dir, normal, n1, n2) {
  const d = norm(dir);
  let n = norm(normal);
  let cosI = -dot(n, d);
  if (cosI < 0) {
    n = { x: -n.x, y: -n.y };
    cosI = -cosI;
  }
  const eta = n1 / n2;
  const k = 1 - eta * eta * (1 - cosI * cosI);
  if (k < 0) return null;
  const factor = eta * cosI - Math.sqrt(k);
  return norm({
    x: eta * d.x + factor * n.x,
    y: eta * d.y + factor * n.y
  });
}
function reflectVector(dir, normal) {
  const d = norm(dir);
  const n = norm(normal);
  const k = 2 * dot(d, n);
  return norm({ x: d.x - k * n.x, y: d.y - k * n.y });
}
function wavelengthToHex(nm, theme = "dark") {
  const w = clamp(nm, 380, 750);
  let r = 0;
  let g = 0;
  let b = 0;
  if (w < 440) {
    r = -(w - 440) / (440 - 380);
    b = 1;
  } else if (w < 490) {
    g = (w - 440) / (490 - 440);
    b = 1;
  } else if (w < 510) {
    g = 1;
    b = -(w - 510) / (510 - 490);
  } else if (w < 580) {
    r = (w - 510) / (580 - 510);
    g = 1;
  } else if (w < 645) {
    r = 1;
    g = -(w - 645) / (645 - 580);
  } else {
    r = 1;
  }
  let factor = 1;
  if (w < 420) factor = 0.6 + 0.4 * ((w - 380) / 40);
  else if (w > 700) factor = 0.6 + 0.4 * ((750 - w) / 50);
  const gain = theme === "light" ? 0.78 : 1;
  const gamma = theme === "light" ? 0.9 : 0.8;
  const toByte = (c) => Math.round(255 * clamp(Math.pow(Math.max(0, c * factor), gamma) * gain, 0, 1));
  const hx = (n) => n.toString(16).padStart(2, "0");
  return `#${hx(toByte(r))}${hx(toByte(g))}${hx(toByte(b))}`;
}
function intersectSegment(origin, dir, p1, p2) {
  const vx = p2.x - p1.x;
  const vy = p2.y - p1.y;
  const denom = dir.x * vy - dir.y * vx;
  if (Math.abs(denom) < 1e-10) return null;
  const wx = p1.x - origin.x;
  const wy = p1.y - origin.y;
  const t = (wx * vy - wy * vx) / denom;
  const u = (wx * dir.y - wy * dir.x) / denom;
  if (t > EPSILON && u >= -1e-6 && u <= 1 + 1e-6) {
    const n = norm({ x: -vy, y: vx });
    return { t, u, normal: n };
  }
  return null;
}
function getPolygonVertices(el) {
  if (el.kind === "prism") {
    const w = el.width ?? 140;
    const h = el.height ?? 121;
    const localPts = [
      { x: 0, y: -h * 0.6 },
      { x: w / 2, y: h * 0.4 },
      { x: -w / 2, y: h * 0.4 }
    ];
    return localPts.map((p) => toWorld(p, el));
  }
  if (el.kind === "block") {
    const hw = (el.width ?? 220) / 2;
    const hh = (el.height ?? 60) / 2;
    const localPts = [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh }
    ];
    return localPts.map((p) => toWorld(p, el));
  }
  if (el.kind === "lens_convex" || el.kind === "lens_concave") {
    const halfH = (el.length ?? 160) / 2;
    const halfW = (el.width ?? 36) / 2;
    const steps = 16;
    const sag = el.kind === "lens_convex" ? Math.min(halfW * 0.85, 22) : -Math.min(halfW * 0.72, 18);
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const f = -1 + 2 * i / steps;
      const y = f * halfH;
      const bulge = el.kind === "lens_convex" ? sag * (1 - f * f) : sag * (f * f - 1);
      const x = el.kind === "lens_convex" ? bulge + (halfW - sag) * 0.35 : halfW + bulge * 0.55;
      pts.push({ x, y });
    }
    for (let i = steps; i >= 0; i--) {
      const f = -1 + 2 * i / steps;
      const y = f * halfH;
      const bulge = el.kind === "lens_convex" ? sag * (1 - f * f) : sag * (f * f - 1);
      const x = el.kind === "lens_convex" ? -(bulge + (halfW - sag) * 0.35) : -(halfW + bulge * 0.55);
      pts.push({ x, y });
    }
    return pts.map((p) => toWorld(p, el));
  }
  return [];
}
function getElementPolygon(el) {
  return getPolygonVertices(el);
}
function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > p.y !== yj > p.y && p.x < (xj - xi) * (p.y - yi) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
function findMediumIndexAt(p, elements, wavelengthNm, dispersion) {
  for (const el of elements) {
    if (el.kind === "prism" || el.kind === "block" || el.kind === "lens_convex" || el.kind === "lens_concave") {
      const poly = getPolygonVertices(el);
      if (poly.length >= 3 && pointInPolygon(p, poly)) {
        return refractiveIndexAtWavelength(el.n ?? 1.52, el.cauchyB ?? 8e-3, wavelengthNm, dispersion);
      }
    }
  }
  return 1;
}
function intersectElement(origin, dir, el) {
  const halfLen = (el.length ?? 160) / 2;
  if (el.kind === "mirror_plane" || el.kind === "blocker" || el.kind === "detector") {
    const p1 = toWorld({ x: 0, y: -halfLen }, el);
    const p2 = toWorld({ x: 0, y: halfLen }, el);
    const hit = intersectSegment(origin, dir, p1, p2);
    if (!hit) return null;
    const pt = { x: origin.x + dir.x * hit.t, y: origin.y + dir.y * hit.t };
    const localY = (hit.u - 0.5) * 2 * halfLen;
    return {
      t: hit.t,
      point: pt,
      normal: hit.normal,
      element: el,
      localY,
      surfaceType: el.kind === "mirror_plane" ? "mirror" : el.kind === "detector" ? "detector" : "block"
    };
  }
  if (el.kind === "slit") {
    const gap = clamp(el.slitGap ?? 36, 4, (el.length ?? 180) - 8) / 2;
    const segs = [
      [toWorld({ x: 0, y: -halfLen }, el), toWorld({ x: 0, y: -gap }, el)],
      [toWorld({ x: 0, y: gap }, el), toWorld({ x: 0, y: halfLen }, el)]
    ];
    let best2 = null;
    for (const [a, b] of segs) {
      const hit = intersectSegment(origin, dir, a, b);
      if (hit && (!best2 || hit.t < best2.t)) {
        best2 = {
          t: hit.t,
          point: { x: origin.x + dir.x * hit.t, y: origin.y + dir.y * hit.t },
          normal: hit.normal,
          element: el,
          surfaceType: "block"
        };
      }
    }
    return best2;
  }
  if (el.kind === "mirror_concave" || el.kind === "mirror_parabolic") {
    const f = clamp(el.focalLength ?? 140, 40, 600);
    const steps = 28;
    let best2 = null;
    for (let i = 0; i < steps; i++) {
      const y1 = -halfLen + 2 * halfLen * i / steps;
      const y2 = -halfLen + 2 * halfLen * (i + 1) / steps;
      const xFn = (y) => {
        if (el.kind === "mirror_parabolic") {
          return -(y * y) / (4 * f);
        }
        const R = 2 * f;
        const clampedY = clamp(y, -R * 0.92, R * 0.92);
        return -(R - Math.sqrt(Math.max(0, R * R - clampedY * clampedY)));
      };
      const lp1 = { x: xFn(y1), y: y1 };
      const lp2 = { x: xFn(y2), y: y2 };
      const hit = intersectSegment(origin, dir, toWorld(lp1, el), toWorld(lp2, el));
      if (hit && (!best2 || hit.t < best2.t)) {
        const ym = 0.5 * (y1 + y2);
        const slope = el.kind === "mirror_parabolic" ? -ym / (2 * f) : -ym / Math.sqrt(Math.max(1, (2 * f) ** 2 - ym * ym));
        const localNormal = norm({ x: -1, y: slope });
        const worldNormal = rotate(localNormal, degToRad(el.angle));
        best2 = {
          t: hit.t,
          point: { x: origin.x + dir.x * hit.t, y: origin.y + dir.y * hit.t },
          normal: worldNormal,
          element: el,
          surfaceType: "mirror"
        };
      }
    }
    return best2;
  }
  const poly = getPolygonVertices(el);
  if (poly.length < 3) return null;
  let best = null;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const hit = intersectSegment(origin, dir, a, b);
    if (hit && (!best || hit.t < best.t)) {
      best = {
        t: hit.t,
        point: { x: origin.x + dir.x * hit.t, y: origin.y + dir.y * hit.t },
        normal: hit.normal,
        element: el,
        surfaceType: "refract"
      };
    }
  }
  return best;
}
function traceOpticalBench(bench) {
  const startMs = performance.now();
  const { elements, settings } = bench;
  const maxBounces = clamp(settings.maxBounces ?? 16, 1, 32);
  const segments = [];
  const extensions = [];
  const hitMetrics = {};
  const detectorHits = {};
  for (const el of elements) {
    if (el.kind === "detector") {
      detectorHits[el.id] = { ys: [], intensities: [], halfLen: (el.length ?? 180) / 2 };
    }
  }
  let tirCount = 0;
  let emittedCount = 0;
  const queue = [];
  for (const el of elements) {
    if (el.kind !== "beam" && el.kind !== "point" && el.kind !== "single") continue;
    const count = el.kind === "single" ? 1 : clamp(Math.round(el.rayCount ?? 9), 1, 500);
    const wavelengths = el.spectrum === "white" ? WHITE_SPECTRUM_NM : [clamp(el.wavelength ?? 587, 380, 750)];
    const baseDir = rotate({ x: 1, y: 0 }, degToRad(el.angle));
    if (el.kind === "beam" || el.kind === "single") {
      const spread = el.kind === "single" ? 0 : el.beamWidth ?? 44;
      for (let i = 0; i < count; i++) {
        const offset = count === 1 ? 0 : -spread / 2 + spread * i / (count - 1);
        const start = toWorld({ x: 0, y: offset }, el);
        const n0 = findMediumIndexAt(start, elements, wavelengths[0], settings.dispersion);
        for (const wl of wavelengths) {
          queue.push({
            origin: start,
            dir: baseDir,
            wavelength: wl,
            intensity: el.spectrum === "white" ? 0.92 : 1,
            bounce: 0,
            nMedium: n0
          });
          emittedCount++;
        }
      }
    } else if (el.kind === "point") {
      const spreadDeg = clamp(el.spreadDeg ?? 60, 2, 360);
      for (let i = 0; i < count; i++) {
        const frac = count === 1 ? 0.5 : i / (count - 1);
        const ang = degToRad(el.angle - spreadDeg / 2 + spreadDeg * frac);
        const dir = { x: Math.cos(ang), y: Math.sin(ang) };
        const start = { x: el.x, y: el.y };
        const n0 = findMediumIndexAt(start, elements, wavelengths[0], settings.dispersion);
        for (const wl of wavelengths) {
          queue.push({
            origin: start,
            dir,
            wavelength: wl,
            intensity: el.spectrum === "white" ? 0.9 : 1,
            bounce: 0,
            nMedium: n0
          });
          emittedCount++;
        }
      }
    }
  }
  const MAX_SEGMENTS = 6500;
  while (queue.length > 0 && segments.length < MAX_SEGMENTS) {
    const ray = queue.pop();
    if (ray.intensity < 0.03 || ray.bounce > maxBounces) continue;
    let closest = null;
    for (const el of elements) {
      if (el.kind === "beam" || el.kind === "point" || el.kind === "single") continue;
      const hit = intersectElement(ray.origin, ray.dir, el);
      if (hit && (!closest || hit.t < closest.t)) {
        closest = hit;
      }
    }
    if (!closest) {
      segments.push({
        x1: ray.origin.x,
        y1: ray.origin.y,
        x2: ray.origin.x + ray.dir.x * MAX_DISTANCE,
        y2: ray.origin.y + ray.dir.y * MAX_DISTANCE,
        wavelength: ray.wavelength,
        intensity: ray.intensity,
        nMedium: ray.nMedium
      });
      continue;
    }
    segments.push({
      x1: ray.origin.x,
      y1: ray.origin.y,
      x2: closest.point.x,
      y2: closest.point.y,
      wavelength: ray.wavelength,
      intensity: ray.intensity,
      nMedium: ray.nMedium
    });
    if (closest.surfaceType === "block") {
      continue;
    }
    if (closest.surfaceType === "detector") {
      const dh = detectorHits[closest.element.id];
      if (dh) {
        dh.ys.push(closest.localY ?? 0);
        dh.intensities.push(ray.intensity);
      }
      continue;
    }
    let normal = closest.normal;
    if (dot(normal, ray.dir) > 0) {
      normal = { x: -normal.x, y: -normal.y };
    }
    const cosI = clamp(-dot(normal, ray.dir), 0, 1);
    const incidentDeg = radToDeg(Math.acos(cosI));
    if (closest.surfaceType === "mirror") {
      const rDir = reflectVector(ray.dir, normal);
      const nextOrigin = {
        x: closest.point.x + normal.x * EPSILON * 2,
        y: closest.point.y + normal.y * EPSILON * 2
      };
      if (settings.showExtensions) {
        extensions.push({
          x1: closest.point.x,
          y1: closest.point.y,
          x2: closest.point.x - rDir.x * 260,
          y2: closest.point.y - rDir.y * 260,
          wavelength: ray.wavelength,
          intensity: ray.intensity * 0.45,
          nMedium: ray.nMedium,
          isExtension: true
        });
      }
      if (!hitMetrics[closest.element.id]) {
        hitMetrics[closest.element.id] = {
          elementId: closest.element.id,
          incidentDeg,
          refractedDeg: null,
          criticalDeg: null,
          isTIR: false,
          fresnelR: 1
        };
      }
      queue.push({
        origin: nextOrigin,
        dir: rDir,
        wavelength: ray.wavelength,
        intensity: ray.intensity * 0.96,
        bounce: ray.bounce + 1,
        nMedium: ray.nMedium
      });
      continue;
    }
    const probeOut = {
      x: closest.point.x + ray.dir.x * EPSILON * 8,
      y: closest.point.y + ray.dir.y * EPSILON * 8
    };
    const elN = refractiveIndexAtWavelength(
      closest.element.n ?? 1.52,
      closest.element.cauchyB ?? 8e-3,
      ray.wavelength,
      settings.dispersion
    );
    const poly = getPolygonVertices(closest.element);
    const exiting = poly.length >= 3 && !pointInPolygon(probeOut, poly);
    const n1 = exiting ? elN : 1;
    const n2 = exiting ? 1 : elN;
    const crit = criticalAngleDeg(n1, n2);
    const R = fresnelReflectance(cosI, n1, n2);
    const refrDir = refractVector(ray.dir, normal, n1, n2);
    const reflDir = reflectVector(ray.dir, normal);
    if (refrDir === null) {
      tirCount++;
      if (!hitMetrics[closest.element.id] || !hitMetrics[closest.element.id].isTIR) {
        hitMetrics[closest.element.id] = {
          elementId: closest.element.id,
          incidentDeg,
          refractedDeg: null,
          criticalDeg: crit,
          isTIR: true,
          fresnelR: 1
        };
      }
      queue.push({
        origin: {
          x: closest.point.x + normal.x * EPSILON * 2,
          y: closest.point.y + normal.y * EPSILON * 2
        },
        dir: reflDir,
        wavelength: ray.wavelength,
        intensity: ray.intensity,
        bounce: ray.bounce + 1,
        nMedium: n1
      });
    } else {
      const cosT = clamp(-dot(normal, refrDir), 0, 1);
      const refractedDeg = radToDeg(Math.acos(cosT));
      if (!hitMetrics[closest.element.id]) {
        hitMetrics[closest.element.id] = {
          elementId: closest.element.id,
          incidentDeg,
          refractedDeg,
          criticalDeg: crit,
          isTIR: false,
          fresnelR: R
        };
      }
      if (settings.showExtensions && exiting) {
        extensions.push({
          x1: closest.point.x,
          y1: closest.point.y,
          x2: closest.point.x - refrDir.x * 220,
          y2: closest.point.y - refrDir.y * 220,
          wavelength: ray.wavelength,
          intensity: ray.intensity * 0.4,
          nMedium: 1,
          isExtension: true
        });
      }
      const transmitIntensity = settings.fresnel ? ray.intensity * (1 - R) : ray.intensity;
      queue.push({
        origin: {
          x: closest.point.x - normal.x * EPSILON * 2,
          y: closest.point.y - normal.y * EPSILON * 2
        },
        dir: refrDir,
        wavelength: ray.wavelength,
        intensity: transmitIntensity,
        bounce: ray.bounce + 1,
        nMedium: n2
      });
      if (settings.fresnel && R > 0.035 && ray.intensity * R >= 0.04) {
        queue.push({
          origin: {
            x: closest.point.x + normal.x * EPSILON * 2,
            y: closest.point.y + normal.y * EPSILON * 2
          },
          dir: reflDir,
          wavelength: ray.wavelength,
          intensity: ray.intensity * R,
          bounce: ray.bounce + 1,
          nMedium: n1
        });
      }
    }
  }
  const detectorMetrics = {};
  for (const [id, data] of Object.entries(detectorHits)) {
    const bins = new Array(16).fill(0);
    let totalI = 0;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < data.ys.length; i++) {
      const y = data.ys[i];
      const inten = data.intensities[i];
      totalI += inten;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      const frac = clamp((y + data.halfLen) / (2 * data.halfLen), 0, 0.9999);
      bins[Math.floor(frac * 16)] += inten;
    }
    const maxBin = Math.max(...bins, 1e-6);
    detectorMetrics[id] = {
      elementId: id,
      hitCount: data.ys.length,
      totalIntensity: totalI,
      spotWidth: data.ys.length >= 2 ? maxY - minY : 0,
      bins: bins.map((b) => b / maxBin)
    };
  }
  return {
    segments,
    extensions,
    hitMetrics,
    detectorMetrics,
    tirCount,
    rayCount: emittedCount,
    traceTimeMs: performance.now() - startMs
  };
}
const SAMPLE_BENCHES = [
  {
    id: "prism-dispersion",
    label: "三角プリズム白色光分散",
    bench: {
      version: 1,
      title: "三角プリズム白色光分散",
      settings: { ...DEFAULT_SETTINGS, fresnel: true, dispersion: true },
      elements: [
        {
          id: "src-white",
          kind: "beam",
          label: "白色平行光源",
          x: -290,
          y: 25,
          angle: -10,
          rayCount: 3,
          beamWidth: 14,
          spectrum: "white",
          wavelength: 587
        },
        {
          id: "prism-main",
          kind: "prism",
          label: "重フリント三角プリズム",
          x: -10,
          y: 10,
          angle: 0,
          width: 190,
          height: 165,
          n: 1.52,
          cauchyB: 0.015,
          material: "custom"
        },
        {
          id: "det-spectrum",
          kind: "detector",
          label: "分光スクリーン",
          x: 290,
          y: 65,
          angle: 12,
          length: 230
        }
      ]
    }
  },
  {
    id: "convex-condenser",
    label: "2枚組凸レンズ集光系",
    bench: {
      version: 1,
      title: "2枚組凸レンズ集光系",
      settings: { ...DEFAULT_SETTINGS, fresnel: false, dispersion: true },
      elements: [
        {
          id: "src-para",
          kind: "beam",
          label: "平行光線（9本）",
          x: -310,
          y: 0,
          angle: 0,
          rayCount: 9,
          beamWidth: 96,
          spectrum: "mono",
          wavelength: 532
        },
        {
          id: "lens-1",
          kind: "lens_convex",
          label: "第1凸レンズ (BK7)",
          x: -90,
          y: 0,
          angle: 0,
          length: 180,
          width: 44,
          n: 1.52,
          cauchyB: 42e-4,
          material: "bk7"
        },
        {
          id: "lens-2",
          kind: "lens_convex",
          label: "第2凸レンズ",
          x: 70,
          y: 0,
          angle: 0,
          length: 150,
          width: 38,
          n: 1.62,
          cauchyB: 8e-3,
          material: "custom"
        },
        {
          id: "det-focus",
          kind: "detector",
          label: "焦点検出器",
          x: 245,
          y: 0,
          angle: 0,
          length: 160
        }
      ]
    }
  },
  {
    id: "tir-fiber",
    label: "全反射光ファイバ",
    bench: {
      version: 1,
      title: "全反射光ファイバ",
      settings: { ...DEFAULT_SETTINGS, fresnel: true, dispersion: false, maxBounces: 20 },
      elements: [
        {
          id: "src-laser",
          kind: "single",
          label: "入射レーザー",
          x: -300,
          y: 45,
          angle: -20,
          rayCount: 1,
          spectrum: "mono",
          wavelength: 633
        },
        {
          id: "core-block",
          kind: "block",
          label: "ガラス導光コア",
          x: 20,
          y: 0,
          angle: 0,
          width: 430,
          height: 68,
          n: 1.72,
          cauchyB: 42e-4,
          material: "flint"
        },
        {
          id: "det-out",
          kind: "detector",
          label: "出射端検出器",
          x: 295,
          y: 0,
          angle: 0,
          length: 150
        }
      ]
    }
  }
];
function cloneBench(b) {
  return JSON.parse(JSON.stringify(b));
}
const VALID_KINDS = /* @__PURE__ */ new Set([
  "beam",
  "point",
  "single",
  "mirror_plane",
  "mirror_concave",
  "mirror_parabolic",
  "lens_convex",
  "lens_concave",
  "prism",
  "block",
  "blocker",
  "slit",
  "detector"
]);
function escapeXml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function safeJsonForScript(data) {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
function validateBenchJson(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "JSONの構文が不正です。正しいJSONファイルを選択してください。" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "光学ベンチデータの形式が不正です（オブジェクトが必要です）。" };
  }
  const obj = parsed;
  if (!Array.isArray(obj.elements)) {
    return { ok: false, error: "elements 配列が見つかりません。" };
  }
  const validatedElements = [];
  for (let i = 0; i < obj.elements.length; i++) {
    const item = obj.elements[i];
    if (!item || typeof item !== "object") {
      return { ok: false, error: `素子 #${i + 1} のデータが不正です。` };
    }
    const e = item;
    if (typeof e.id !== "string" || !e.id.trim()) {
      return { ok: false, error: `素子 #${i + 1} に有効な id がありません。` };
    }
    if (typeof e.kind !== "string" || !VALID_KINDS.has(e.kind)) {
      return { ok: false, error: `素子 "${e.id}" の種別 (${String(e.kind)}) は未対応です。` };
    }
    if (typeof e.x !== "number" || !Number.isFinite(e.x) || typeof e.y !== "number" || !Number.isFinite(e.y)) {
      return { ok: false, error: `素子 "${e.id}" の座標 (x, y) が数値ではありません。` };
    }
    const angle = typeof e.angle === "number" && Number.isFinite(e.angle) ? e.angle : 0;
    if (e.n !== void 0) {
      if (typeof e.n !== "number" || !Number.isFinite(e.n) || e.n < 1 || e.n > 2.5) {
        return {
          ok: false,
          error: `素子 "${e.id}" の屈折率 n (${String(e.n)}) が許容範囲（1.0〜2.5）外です。`
        };
      }
    }
    if (e.rayCount !== void 0) {
      if (typeof e.rayCount !== "number" || !Number.isFinite(e.rayCount) || e.rayCount < 1 || e.rayCount > 500) {
        return {
          ok: false,
          error: `素子 "${e.id}" の光線本数が許容範囲（1〜500）外です。`
        };
      }
    }
    validatedElements.push({
      ...e,
      label: typeof e.label === "string" ? e.label.slice(0, 120) : e.kind,
      angle
    });
  }
  const sObj = obj.settings && typeof obj.settings === "object" ? obj.settings : {};
  const bench = {
    version: 1,
    title: typeof obj.title === "string" ? obj.title.slice(0, 120) : "読み込みベンチ",
    elements: validatedElements,
    settings: {
      fresnel: typeof sObj.fresnel === "boolean" ? sObj.fresnel : DEFAULT_SETTINGS.fresnel,
      dispersion: typeof sObj.dispersion === "boolean" ? sObj.dispersion : DEFAULT_SETTINGS.dispersion,
      showExtensions: typeof sObj.showExtensions === "boolean" ? sObj.showExtensions : DEFAULT_SETTINGS.showExtensions,
      gridSnap: typeof sObj.gridSnap === "boolean" ? sObj.gridSnap : DEFAULT_SETTINGS.gridSnap,
      animatePulse: typeof sObj.animatePulse === "boolean" ? sObj.animatePulse : DEFAULT_SETTINGS.animatePulse,
      maxBounces: typeof sObj.maxBounces === "number" && Number.isFinite(sObj.maxBounces) ? Math.max(1, Math.min(32, Math.round(sObj.maxBounces))) : DEFAULT_SETTINGS.maxBounces,
      theme: sObj.theme === "dark" ? "dark" : "light"
    }
  };
  return { ok: true, bench };
}
function elementSvgPath(el, theme) {
  const stroke = theme === "dark" ? "#9cb3c9" : "#263238";
  const fill = theme === "dark" ? "rgba(92, 162, 224, 0.16)" : "rgba(0, 76, 151, 0.10)";
  const mirrorStroke = theme === "dark" ? "#e5edf5" : "#111111";
  if (el.kind === "prism" || el.kind === "block" || el.kind === "lens_convex" || el.kind === "lens_concave") {
    const poly = getElementPolygon(el);
    const pts = poly.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    return `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="1.6" />`;
  }
  const halfLen = (el.length ?? 160) / 2;
  if (el.kind === "mirror_plane") {
    const a = toWorld({ x: 0, y: -halfLen }, el);
    const b = toWorld({ x: 0, y: halfLen }, el);
    return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${mirrorStroke}" stroke-width="3.2" />`;
  }
  if (el.kind === "mirror_concave" || el.kind === "mirror_parabolic") {
    const f = el.focalLength ?? 140;
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const y = -halfLen + 2 * halfLen * i / 24;
      const x = el.kind === "mirror_parabolic" ? -(y * y) / (4 * f) : -(2 * f - Math.sqrt(Math.max(0, (2 * f) ** 2 - y * y)));
      const w = toWorld({ x, y }, el);
      pts.push(`${w.x.toFixed(1)},${w.y.toFixed(1)}`);
    }
    return `<polyline points="${pts.join(" ")}" fill="none" stroke="${mirrorStroke}" stroke-width="3" />`;
  }
  if (el.kind === "blocker") {
    const a = toWorld({ x: 0, y: -halfLen }, el);
    const b = toWorld({ x: 0, y: halfLen }, el);
    return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="#c8102e" stroke-width="4" />`;
  }
  if (el.kind === "slit") {
    const gap = (el.slitGap ?? 36) / 2;
    const a1 = toWorld({ x: 0, y: -halfLen }, el);
    const a2 = toWorld({ x: 0, y: -gap }, el);
    const b1 = toWorld({ x: 0, y: gap }, el);
    const b2 = toWorld({ x: 0, y: halfLen }, el);
    return `<line x1="${a1.x.toFixed(1)}" y1="${a1.y.toFixed(1)}" x2="${a2.x.toFixed(1)}" y2="${a2.y.toFixed(1)}" stroke="#c8102e" stroke-width="4" /><line x1="${b1.x.toFixed(1)}" y1="${b1.y.toFixed(1)}" x2="${b2.x.toFixed(1)}" y2="${b2.y.toFixed(1)}" stroke="#c8102e" stroke-width="4" />`;
  }
  if (el.kind === "detector") {
    const a = toWorld({ x: 0, y: -halfLen }, el);
    const b = toWorld({ x: 0, y: halfLen }, el);
    return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="#d96b27" stroke-width="4" />`;
  }
  return `<rect x="${(el.x - 8).toFixed(1)}" y="${(el.y - 8).toFixed(1)}" width="16" height="16" fill="#d96b27" stroke="${mirrorStroke}" stroke-width="1" />`;
}
function generateRayDiagramSvg(bench, trace) {
  const theme = bench.settings.theme;
  const bg = theme === "dark" ? "#090d14" : "#f8f6f0";
  const grid = theme === "dark" ? "rgba(255,255,255,0.06)" : "rgba(17,17,17,0.07)";
  const labelColor = theme === "dark" ? "#c8d2dc" : "#262626";
  const raysMarkup = trace.segments.map((s) => {
    const color = wavelengthToHex(s.wavelength, theme);
    const op = Math.max(0.18, Math.min(1, s.intensity)).toFixed(2);
    return `<line x1="${s.x1.toFixed(1)}" y1="${s.y1.toFixed(1)}" x2="${s.x2.toFixed(1)}" y2="${s.y2.toFixed(1)}" stroke="${color}" stroke-width="1.6" stroke-opacity="${op}" />`;
  }).join("\n");
  const extMarkup = trace.extensions.map((s) => {
    const color = wavelengthToHex(s.wavelength, theme);
    return `<line x1="${s.x1.toFixed(1)}" y1="${s.y1.toFixed(1)}" x2="${s.x2.toFixed(1)}" y2="${s.y2.toFixed(1)}" stroke="${color}" stroke-width="1" stroke-dasharray="5 5" stroke-opacity="0.45" />`;
  }).join("\n");
  const elMarkup = bench.elements.map((e) => elementSvgPath(e, theme)).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="-420 -260 840 520" width="840" height="520">
  <title>${escapeXml(bench.title)}</title>
  <defs>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="${grid}" stroke-width="1"/>
    </pattern>
  </defs>
  <rect x="-420" y="-260" width="840" height="520" fill="${bg}" />
  <rect x="-420" y="-260" width="840" height="520" fill="url(#grid)" />
  <text x="-400" y="-232" font-family="sans-serif" font-size="14" fill="${labelColor}">${escapeXml(bench.title)}</text>
  ${extMarkup}
  ${raysMarkup}
  ${elMarkup}
</svg>`;
}
function triggerDownload(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1e3);
}
function generateSnapshotHtml(bench, templateHtml) {
  const safePayload = safeJsonForScript(bench);
  const marker = "<!--KOSEKI_SNAPSHOT-->";
  const injection = `<script id="koseki-snapshot" type="application/json">${safePayload}<\/script>`;
  if (templateHtml.includes(marker)) {
    return templateHtml.replace(marker, () => injection);
  }
  const stripped = templateHtml.replace(
    /<script id="koseki-snapshot" type="application\/json">[\s\S]*?<\/script>/g,
    () => ""
  );
  return stripped.replace("</head>", () => `${injection}</head>`);
}
const DB_NAME = "koseki_optics_db";
const STORE_NAME = "bench_state";
const KEY_CURRENT = "current_bench";
function openDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
async function loadSavedBench() {
  if (typeof document !== "undefined") {
    const snap = document.getElementById("koseki-snapshot");
    if (snap?.textContent) {
      const validated = validateBenchJson(snap.textContent);
      if (validated.ok) return validated.bench;
    }
  }
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(KEY_CURRENT);
      req.onsuccess = () => {
        const val = req.result;
        if (typeof val === "string") {
          const parsed = validateBenchJson(val);
          resolve(parsed.ok ? parsed.bench : null);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
async function saveBench(bench) {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const serialized = JSON.stringify(bench);
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(serialized, KEY_CURRENT);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}
export {
  MATERIAL_PRESETS as M,
  SAMPLE_BENCHES as S,
  radToDeg as a,
  cloneBench as b,
  clamp as c,
  degToRad as d,
  generateRayDiagramSvg as e,
  triggerDownload as f,
  getElementPolygon as g,
  generateSnapshotHtml as h,
  traceOpticalBench as i,
  loadSavedBench as l,
  rotate as r,
  saveBench as s,
  toWorld as t,
  validateBenchJson as v,
  wavelengthToHex as w
};
