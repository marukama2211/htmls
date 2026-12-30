import { A, h, u, d, T, S, R } from "./vendor.js";
import { w as wavelengthToHex, g as getElementPolygon, t as toWorld, d as degToRad, r as rotate, a as radToDeg, S as SAMPLE_BENCHES, c as clamp, b as cloneBench, M as MATERIAL_PRESETS, e as generateRayDiagramSvg, f as triggerDownload, h as generateSnapshotHtml, i as traceOpticalBench, v as validateBenchJson, l as loadSavedBench, s as saveBench } from "./optics.js";
(function polyfill() {
  const relList = document.createElement("link").relList;
  if (relList && relList.supports && relList.supports("modulepreload")) {
    return;
  }
  for (const link of document.querySelectorAll('link[rel="modulepreload"]')) {
    processPreload(link);
  }
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type !== "childList") {
        continue;
      }
      for (const node of mutation.addedNodes) {
        if (node.tagName === "LINK" && node.rel === "modulepreload")
          processPreload(node);
      }
    }
  }).observe(document, { childList: true, subtree: true });
  function getFetchOpts(link) {
    const fetchOpts = {};
    if (link.integrity) fetchOpts.integrity = link.integrity;
    if (link.referrerPolicy) fetchOpts.referrerPolicy = link.referrerPolicy;
    if (link.crossOrigin === "use-credentials")
      fetchOpts.credentials = "include";
    else if (link.crossOrigin === "anonymous") fetchOpts.credentials = "omit";
    else fetchOpts.credentials = "same-origin";
    return fetchOpts;
  }
  function processPreload(link) {
    if (link.ep)
      return;
    link.ep = true;
    const fetchOpts = getFetchOpts(link);
    fetch(link.href, fetchOpts);
  }
})();
const ROTATE_HANDLE_DIST = 58;
function getRotateHandlePos(el) {
  const dir = rotate({ x: 1, y: 0 }, degToRad(el.angle));
  return { x: el.x + dir.x * ROTATE_HANDLE_DIST, y: el.y + dir.y * ROTATE_HANDLE_DIST };
}
function hitTestElement(world, el) {
  if (el.kind === "prism" || el.kind === "block" || el.kind === "lens_convex" || el.kind === "lens_concave") {
    const poly = getElementPolygon(el);
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x;
      const yi = poly[i].y;
      const xj = poly[j].x;
      const yj = poly[j].y;
      const intersect = yi > world.y !== yj > world.y && world.x < (xj - xi) * (world.y - yi) / (yj - yi + 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    if (inside) return true;
  }
  const dist = Math.hypot(world.x - el.x, world.y - el.y);
  if (el.kind === "beam" || el.kind === "point" || el.kind === "single") {
    return dist <= 26;
  }
  const local = rotate({ x: world.x - el.x, y: world.y - el.y }, -degToRad(el.angle));
  const halfLen = (el.length ?? 160) / 2;
  return Math.abs(local.x) <= 22 && Math.abs(local.y) <= halfLen + 10;
}
function OpticsCanvas({
  bench,
  trace,
  selectedId,
  zoom,
  pan,
  onSelect,
  onMove,
  onRotate,
  onPan,
  onZoomDelta,
  onCursorMove
}) {
  const canvasRef = A(null);
  const dragRef = A(null);
  const phaseRef = A(0);
  const clientToWorld = (clientX, clientY) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - rect.width / 2 - pan.x) / zoom,
      y: (sy - rect.height / 2 - pan.y) / zoom
    };
  };
  h(() => {
    let rafId = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const styles = getComputedStyle(document.documentElement);
      const bg = styles.getPropertyValue("--bg-canvas").trim() || "#f8f6f0";
      const gridMinor = styles.getPropertyValue("--grid-minor").trim() || "rgba(17,17,17,0.05)";
      const gridMajor = styles.getPropertyValue("--grid-major").trim() || "rgba(17,17,17,0.12)";
      const glassFill = styles.getPropertyValue("--glass-fill").trim() || "rgba(0,76,151,0.09)";
      const glassStroke = styles.getPropertyValue("--glass-stroke").trim() || "#1f4f7f";
      const mirrorStroke = styles.getPropertyValue("--mirror-stroke").trim() || "#111111";
      const accent = styles.getPropertyValue("--accent").trim() || "#004c97";
      const alertColor = styles.getPropertyValue("--accent-alert").trim() || "#c8102e";
      const signalColor = styles.getPropertyValue("--accent-signal").trim() || "#b85316";
      const textMuted = styles.getPropertyValue("--text-muted").trim() || "#767670";
      const theme = bench.settings.theme;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, rect.width, rect.height);
      ctx.translate(rect.width / 2 + pan.x, rect.height / 2 + pan.y);
      ctx.scale(zoom, zoom);
      const worldLeft = -(rect.width / 2 + pan.x) / zoom;
      const worldRight = (rect.width / 2 - pan.x) / zoom;
      const worldTop = -(rect.height / 2 + pan.y) / zoom;
      const worldBottom = (rect.height / 2 - pan.y) / zoom;
      const stepMinor = 20;
      const startX = Math.floor(worldLeft / stepMinor) * stepMinor;
      const startY = Math.floor(worldTop / stepMinor) * stepMinor;
      ctx.beginPath();
      ctx.strokeStyle = gridMinor;
      ctx.lineWidth = 1 / zoom;
      for (let x = startX; x <= worldRight; x += stepMinor) {
        if (x % 100 !== 0) {
          ctx.moveTo(x, worldTop);
          ctx.lineTo(x, worldBottom);
        }
      }
      for (let y = startY; y <= worldBottom; y += stepMinor) {
        if (y % 100 !== 0) {
          ctx.moveTo(worldLeft, y);
          ctx.lineTo(worldRight, y);
        }
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.strokeStyle = gridMajor;
      ctx.lineWidth = 1 / zoom;
      for (let x = Math.floor(worldLeft / 100) * 100; x <= worldRight; x += 100) {
        ctx.moveTo(x, worldTop);
        ctx.lineTo(x, worldBottom);
      }
      for (let y = Math.floor(worldTop / 100) * 100; y <= worldBottom; y += 100) {
        ctx.moveTo(worldLeft, y);
        ctx.lineTo(worldRight, y);
      }
      ctx.stroke();
      if (trace.extensions.length > 0) {
        ctx.save();
        ctx.setLineDash([5 / zoom, 5 / zoom]);
        ctx.lineWidth = 1.1 / zoom;
        for (const s of trace.extensions) {
          ctx.strokeStyle = wavelengthToHex(s.wavelength, theme);
          ctx.globalAlpha = 0.45;
          ctx.beginPath();
          ctx.moveTo(s.x1, s.y1);
          ctx.lineTo(s.x2, s.y2);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.save();
      ctx.lineCap = "butt";
      ctx.lineWidth = (theme === "dark" ? 1.7 : 1.55) / zoom;
      if (theme === "dark") {
        ctx.globalCompositeOperation = "screen";
      }
      for (const s of trace.segments) {
        ctx.strokeStyle = wavelengthToHex(s.wavelength, theme);
        ctx.globalAlpha = Math.max(0.16, Math.min(1, s.intensity));
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();
      }
      ctx.restore();
      if (bench.settings.animatePulse) {
        phaseRef.current = (phaseRef.current + 0.018) % 1;
        ctx.save();
        for (const s of trace.segments) {
          const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
          if (len < 16) continue;
          const speed = 1 / Math.max(1, s.nMedium);
          const t = phaseRef.current * speed * 1.8 % 1;
          const px = s.x1 + (s.x2 - s.x1) * t;
          const py = s.y1 + (s.y2 - s.y1) * t;
          ctx.fillStyle = wavelengthToHex(s.wavelength, theme);
          ctx.globalAlpha = Math.min(1, s.intensity);
          ctx.fillRect(px - 2.2 / zoom, py - 2.2 / zoom, 4.4 / zoom, 4.4 / zoom);
        }
        ctx.restore();
      }
      for (const el of bench.elements) {
        const isSel = el.id === selectedId;
        ctx.save();
        if (el.kind === "prism" || el.kind === "block" || el.kind === "lens_convex" || el.kind === "lens_concave") {
          const poly = getElementPolygon(el);
          if (poly.length >= 3) {
            ctx.beginPath();
            ctx.moveTo(poly[0].x, poly[0].y);
            for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
            ctx.closePath();
            ctx.fillStyle = glassFill;
            ctx.fill();
            ctx.strokeStyle = isSel ? accent : glassStroke;
            ctx.lineWidth = (isSel ? 2.4 : 1.5) / zoom;
            ctx.stroke();
          }
          ctx.fillStyle = textMuted;
          ctx.font = `${10 / zoom}px monospace`;
          ctx.fillText(`n=${(el.n ?? 1.52).toFixed(2)}`, el.x - 20, el.y + 4);
        } else if (el.kind === "mirror_plane") {
          const halfLen = (el.length ?? 160) / 2;
          const a = toWorld({ x: 0, y: -halfLen }, el);
          const b = toWorld({ x: 0, y: halfLen }, el);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = isSel ? accent : mirrorStroke;
          ctx.lineWidth = (isSel ? 4 : 3) / zoom;
          ctx.stroke();
          ctx.beginPath();
          ctx.strokeStyle = textMuted;
          ctx.lineWidth = 1 / zoom;
          for (let y = -halfLen + 10; y < halfLen; y += 14) {
            const p = toWorld({ x: 0, y }, el);
            const q = toWorld({ x: 8, y: y - 6 }, el);
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
          }
          ctx.stroke();
        } else if (el.kind === "mirror_concave" || el.kind === "mirror_parabolic") {
          const halfLen = (el.length ?? 160) / 2;
          const f = el.focalLength ?? 140;
          ctx.beginPath();
          for (let i = 0; i <= 28; i++) {
            const y = -halfLen + 2 * halfLen * i / 28;
            const x = el.kind === "mirror_parabolic" ? -(y * y) / (4 * f) : -(2 * f - Math.sqrt(Math.max(0, (2 * f) ** 2 - Math.min(Math.abs(y), 2 * f * 0.92) ** 2)));
            const w = toWorld({ x, y }, el);
            if (i === 0) ctx.moveTo(w.x, w.y);
            else ctx.lineTo(w.x, w.y);
          }
          ctx.strokeStyle = isSel ? accent : mirrorStroke;
          ctx.lineWidth = (isSel ? 4 : 3) / zoom;
          ctx.stroke();
        } else if (el.kind === "blocker") {
          const halfLen = (el.length ?? 140) / 2;
          const a = toWorld({ x: 0, y: -halfLen }, el);
          const b = toWorld({ x: 0, y: halfLen }, el);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = isSel ? accent : alertColor;
          ctx.lineWidth = 4 / zoom;
          ctx.stroke();
        } else if (el.kind === "slit") {
          const halfLen = (el.length ?? 180) / 2;
          const gap = (el.slitGap ?? 36) / 2;
          const a1 = toWorld({ x: 0, y: -halfLen }, el);
          const a2 = toWorld({ x: 0, y: -gap }, el);
          const b1 = toWorld({ x: 0, y: gap }, el);
          const b2 = toWorld({ x: 0, y: halfLen }, el);
          ctx.beginPath();
          ctx.moveTo(a1.x, a1.y);
          ctx.lineTo(a2.x, a2.y);
          ctx.moveTo(b1.x, b1.y);
          ctx.lineTo(b2.x, b2.y);
          ctx.strokeStyle = isSel ? accent : alertColor;
          ctx.lineWidth = 4 / zoom;
          ctx.stroke();
        } else if (el.kind === "detector") {
          const halfLen = (el.length ?? 180) / 2;
          const a = toWorld({ x: 0, y: -halfLen }, el);
          const b = toWorld({ x: 0, y: halfLen }, el);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = isSel ? accent : signalColor;
          ctx.lineWidth = 4.5 / zoom;
          ctx.stroke();
          const dm = trace.detectorMetrics[el.id];
          if (dm) {
            ctx.fillStyle = signalColor;
            ctx.font = `${10 / zoom}px monospace`;
            ctx.fillText(`${dm.hitCount} rays`, el.x + 10, el.y - halfLen - 6);
          }
        } else {
          ctx.translate(el.x, el.y);
          ctx.rotate(degToRad(el.angle));
          ctx.fillStyle = signalColor;
          ctx.fillRect(-10, -10, 20, 20);
          ctx.strokeStyle = isSel ? accent : mirrorStroke;
          ctx.lineWidth = (isSel ? 2.5 : 1.2) / zoom;
          ctx.strokeRect(-10, -10, 20, 20);
          ctx.beginPath();
          ctx.moveTo(10, 0);
          ctx.lineTo(18, 0);
          ctx.stroke();
        }
        ctx.restore();
        if (isSel) {
          const handle = getRotateHandlePos(el);
          ctx.save();
          ctx.beginPath();
          ctx.setLineDash([3 / zoom, 3 / zoom]);
          ctx.moveTo(el.x, el.y);
          ctx.lineTo(handle.x, handle.y);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.2 / zoom;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = accent;
          ctx.fillRect(handle.x - 5 / zoom, handle.y - 5 / zoom, 10 / zoom, 10 / zoom);
          ctx.fillRect(el.x - 3.5 / zoom, el.y - 3.5 / zoom, 7 / zoom, 7 / zoom);
          ctx.restore();
        }
      }
      ctx.restore();
      if (bench.settings.animatePulse) {
        rafId = requestAnimationFrame(draw);
      }
    };
    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [bench, trace, selectedId, zoom, pan]);
  const snap = (v) => bench.settings.gridSnap ? Math.round(v / 10) * 10 : v;
  const onPointerDown = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const world = clientToWorld(e.clientX, e.clientY);
    if (selectedId) {
      const selEl = bench.elements.find((el) => el.id === selectedId);
      if (selEl) {
        const handle = getRotateHandlePos(selEl);
        if (Math.hypot(world.x - handle.x, world.y - handle.y) <= 14 / zoom) {
          dragRef.current = {
            mode: "rotate",
            id: selEl.id,
            startWorld: world,
            startClient: { x: e.clientX, y: e.clientY },
            moved: false
          };
          return;
        }
      }
    }
    for (let i = bench.elements.length - 1; i >= 0; i--) {
      const el = bench.elements[i];
      if (hitTestElement(world, el)) {
        onSelect(el.id);
        dragRef.current = {
          mode: "move",
          id: el.id,
          startWorld: world,
          startClient: { x: e.clientX, y: e.clientY },
          startElPos: { x: el.x, y: el.y },
          moved: false
        };
        return;
      }
    }
    onSelect(null);
    dragRef.current = {
      mode: "pan",
      startWorld: world,
      startClient: { x: e.clientX, y: e.clientY },
      startPan: { ...pan },
      moved: false
    };
  };
  const onPointerMove = (e) => {
    const world = clientToWorld(e.clientX, e.clientY);
    onCursorMove(world);
    const drag = dragRef.current;
    if (!drag) return;
    drag.moved = true;
    if (drag.mode === "pan" && drag.startPan) {
      onPan({
        x: drag.startPan.x + (e.clientX - drag.startClient.x),
        y: drag.startPan.y + (e.clientY - drag.startClient.y)
      });
      return;
    }
    if (drag.mode === "move" && drag.id && drag.startElPos) {
      const dx = world.x - drag.startWorld.x;
      const dy = world.y - drag.startWorld.y;
      onMove(drag.id, snap(drag.startElPos.x + dx), snap(drag.startElPos.y + dy), false);
      return;
    }
    if (drag.mode === "rotate" && drag.id) {
      const el = bench.elements.find((item) => item.id === drag.id);
      if (el) {
        const ang = Math.round(radToDeg(Math.atan2(world.y - el.y, world.x - el.x)));
        onRotate(drag.id, ang, false);
      }
    }
  };
  const onPointerUp = (e) => {
    const drag = dragRef.current;
    if (drag && drag.moved && drag.id) {
      const world = clientToWorld(e.clientX, e.clientY);
      if (drag.mode === "move" && drag.startElPos) {
        onMove(
          drag.id,
          snap(drag.startElPos.x + (world.x - drag.startWorld.x)),
          snap(drag.startElPos.y + (world.y - drag.startWorld.y)),
          true
        );
      } else if (drag.mode === "rotate") {
        const el = bench.elements.find((item) => item.id === drag.id);
        if (el) {
          onRotate(drag.id, Math.round(radToDeg(Math.atan2(world.y - el.y, world.x - el.x))), true);
        }
      }
    }
    dragRef.current = null;
  };
  const onWheel = (e) => {
    e.preventDefault();
    onZoomDelta(e.deltaY < 0 ? 0.12 : -0.12);
  };
  return /* @__PURE__ */ u(
    "canvas",
    {
      ref: canvasRef,
      class: "optics-canvas",
      "aria-label": "2D光学レイトレーシング定盤",
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
      onWheel
    }
  );
}
function IconBeam() {
  return /* @__PURE__ */ u("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", children: [
    /* @__PURE__ */ u("line", { x1: "2", y1: "4", x2: "14", y2: "4", stroke: "currentColor", "stroke-width": "1.4" }),
    /* @__PURE__ */ u("line", { x1: "2", y1: "8", x2: "14", y2: "8", stroke: "currentColor", "stroke-width": "1.4" }),
    /* @__PURE__ */ u("line", { x1: "2", y1: "12", x2: "14", y2: "12", stroke: "currentColor", "stroke-width": "1.4" })
  ] });
}
function IconPoint() {
  return /* @__PURE__ */ u("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", children: [
    /* @__PURE__ */ u("circle", { cx: "4", cy: "8", r: "2", fill: "currentColor" }),
    /* @__PURE__ */ u("line", { x1: "6", y1: "8", x2: "14", y2: "3", stroke: "currentColor", "stroke-width": "1.2" }),
    /* @__PURE__ */ u("line", { x1: "6", y1: "8", x2: "14", y2: "8", stroke: "currentColor", "stroke-width": "1.2" }),
    /* @__PURE__ */ u("line", { x1: "6", y1: "8", x2: "14", y2: "13", stroke: "currentColor", "stroke-width": "1.2" })
  ] });
}
function IconPrism() {
  return /* @__PURE__ */ u("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", children: /* @__PURE__ */ u("polygon", { points: "8,2 14,13 2,13", stroke: "currentColor", "stroke-width": "1.4", fill: "none" }) });
}
function IconLensConvex() {
  return /* @__PURE__ */ u("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", children: /* @__PURE__ */ u("path", { d: "M8 2 C12 5 12 11 8 14 C4 11 4 5 8 2 Z", stroke: "currentColor", "stroke-width": "1.4", fill: "none" }) });
}
function IconLensConcave() {
  return /* @__PURE__ */ u("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", children: /* @__PURE__ */ u("path", { d: "M4 2 L12 2 C9 6 9 10 12 14 L4 14 C7 10 7 6 4 2 Z", stroke: "currentColor", "stroke-width": "1.4", fill: "none" }) });
}
function IconBlock() {
  return /* @__PURE__ */ u("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", children: /* @__PURE__ */ u("rect", { x: "2", y: "5", width: "12", height: "6", stroke: "currentColor", "stroke-width": "1.4", fill: "none" }) });
}
function IconMirror() {
  return /* @__PURE__ */ u("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", children: [
    /* @__PURE__ */ u("line", { x1: "8", y1: "2", x2: "8", y2: "14", stroke: "currentColor", "stroke-width": "2" }),
    /* @__PURE__ */ u("line", { x1: "8", y1: "4", x2: "11", y2: "2", stroke: "currentColor", "stroke-width": "1" }),
    /* @__PURE__ */ u("line", { x1: "8", y1: "8", x2: "11", y2: "6", stroke: "currentColor", "stroke-width": "1" }),
    /* @__PURE__ */ u("line", { x1: "8", y1: "12", x2: "11", y2: "10", stroke: "currentColor", "stroke-width": "1" })
  ] });
}
function IconCurveMirror() {
  return /* @__PURE__ */ u("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", children: /* @__PURE__ */ u("path", { d: "M11 2 Q5 8 11 14", stroke: "currentColor", "stroke-width": "1.8", fill: "none" }) });
}
function IconDetector() {
  return /* @__PURE__ */ u("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", children: [
    /* @__PURE__ */ u("line", { x1: "8", y1: "2", x2: "8", y2: "14", stroke: "currentColor", "stroke-width": "2.4" }),
    /* @__PURE__ */ u("line", { x1: "10", y1: "5", x2: "13", y2: "5", stroke: "currentColor", "stroke-width": "1.2" }),
    /* @__PURE__ */ u("line", { x1: "10", y1: "8", x2: "14", y2: "8", stroke: "currentColor", "stroke-width": "1.2" }),
    /* @__PURE__ */ u("line", { x1: "10", y1: "11", x2: "12", y2: "11", stroke: "currentColor", "stroke-width": "1.2" })
  ] });
}
function IconSlit() {
  return /* @__PURE__ */ u("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", children: [
    /* @__PURE__ */ u("line", { x1: "8", y1: "2", x2: "8", y2: "6", stroke: "currentColor", "stroke-width": "2.4" }),
    /* @__PURE__ */ u("line", { x1: "8", y1: "10", x2: "8", y2: "14", stroke: "currentColor", "stroke-width": "2.4" })
  ] });
}
const MAX_HISTORY = 60;
const SOURCE_TOOLS = [
  {
    kind: "beam",
    label: "平行光線",
    defaults: { label: "平行光源", rayCount: 9, beamWidth: 64, spectrum: "mono", wavelength: 532 }
  },
  {
    kind: "point",
    label: "点光源",
    defaults: { label: "点光源", rayCount: 11, spreadDeg: 55, spectrum: "mono", wavelength: 587 }
  },
  {
    kind: "single",
    label: "単一ビーム",
    defaults: { label: "単一ビーム", rayCount: 1, spectrum: "mono", wavelength: 633 }
  }
];
const REFRACT_TOOLS = [
  {
    kind: "prism",
    label: "三角プリズム",
    defaults: { label: "三角プリズム", width: 160, height: 140, n: 1.52, cauchyB: 0.012, material: "custom" }
  },
  {
    kind: "lens_convex",
    label: "凸レンズ",
    defaults: { label: "凸レンズ", length: 160, width: 40, n: 1.52, cauchyB: 42e-4, material: "bk7" }
  },
  {
    kind: "lens_concave",
    label: "凹レンズ",
    defaults: { label: "凹レンズ", length: 160, width: 40, n: 1.52, cauchyB: 42e-4, material: "bk7" }
  },
  {
    kind: "block",
    label: "矩形ガラス",
    defaults: { label: "矩形ガラス", width: 200, height: 64, n: 1.52, cauchyB: 42e-4, material: "bk7" }
  }
];
const MIRROR_TOOLS = [
  {
    kind: "mirror_plane",
    label: "平面鏡",
    defaults: { label: "平面鏡", length: 160 }
  },
  {
    kind: "mirror_concave",
    label: "球面凹面鏡",
    defaults: { label: "球面凹面鏡", length: 160, focalLength: 140 }
  },
  {
    kind: "mirror_parabolic",
    label: "放物面鏡",
    defaults: { label: "放物面鏡", length: 160, focalLength: 130 }
  }
];
const OTHER_TOOLS = [
  { kind: "blocker", label: "遮蔽板", defaults: { label: "遮蔽板", length: 120 } },
  { kind: "slit", label: "絞りスリット", defaults: { label: "スリット", length: 180, slitGap: 36 } },
  { kind: "detector", label: "検出器スクリーン", defaults: { label: "検出器", length: 180 } }
];
function renderToolIcon(kind) {
  switch (kind) {
    case "beam":
    case "single":
      return /* @__PURE__ */ u(IconBeam, {});
    case "point":
      return /* @__PURE__ */ u(IconPoint, {});
    case "prism":
      return /* @__PURE__ */ u(IconPrism, {});
    case "lens_convex":
      return /* @__PURE__ */ u(IconLensConvex, {});
    case "lens_concave":
      return /* @__PURE__ */ u(IconLensConcave, {});
    case "block":
      return /* @__PURE__ */ u(IconBlock, {});
    case "mirror_plane":
      return /* @__PURE__ */ u(IconMirror, {});
    case "mirror_concave":
    case "mirror_parabolic":
      return /* @__PURE__ */ u(IconCurveMirror, {});
    case "slit":
    case "blocker":
      return /* @__PURE__ */ u(IconSlit, {});
    case "detector":
      return /* @__PURE__ */ u(IconDetector, {});
  }
}
function App() {
  const [bench, setBench] = d(() => cloneBench(SAMPLE_BENCHES[0].bench));
  const [history, setHistory] = d([]);
  const [future, setFuture] = d([]);
  const [selectedId, setSelectedId] = d(SAMPLE_BENCHES[0].bench.elements[1]?.id ?? null);
  const [zoom, setZoom] = d(1);
  const [pan, setPan] = d({ x: 0, y: 0 });
  const [cursor, setCursor] = d({ x: 0, y: 0 });
  const [mobileTab, setMobileTab] = d("canvas");
  const [errorMsg, setErrorMsg] = d(null);
  const [noticeMsg, setNoticeMsg] = d(null);
  const [paletteOpen, setPaletteOpen] = d(false);
  const [paletteQuery, setPaletteQuery] = d("");
  const [hydrated, setHydrated] = d(false);
  const fileInputRef = A(null);
  const pendingDragSnapshotRef = A(null);
  h(() => {
    let active = true;
    loadSavedBench().then((saved) => {
      if (!active) return;
      if (saved) {
        setBench(saved);
        setSelectedId(saved.elements[0]?.id ?? null);
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);
  h(() => {
    document.documentElement.setAttribute("data-theme", bench.settings.theme);
  }, [bench.settings.theme]);
  h(() => {
    if (!hydrated) return;
    const id = setTimeout(() => {
      saveBench(bench);
    }, 180);
    return () => clearTimeout(id);
  }, [bench, hydrated]);
  const trace = T(() => traceOpticalBench(bench), [bench]);
  const selectedEl = T(
    () => bench.elements.find((e) => e.id === selectedId) ?? null,
    [bench.elements, selectedId]
  );
  const commitBench = (next) => {
    setHistory((prev) => [...prev.slice(-59), cloneBench(bench)]);
    setFuture([]);
    setBench(next);
  };
  const undo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h2) => h2.slice(0, -1));
    setFuture((f) => [cloneBench(bench), ...f.slice(0, MAX_HISTORY - 1)]);
    setBench(prev);
    setNoticeMsg("1手戻しました");
  };
  const redo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h2) => [...h2.slice(-59), cloneBench(bench)]);
    setBench(next);
    setNoticeMsg("1手やり直しました");
  };
  const addElement = (tool) => {
    const id = `${tool.kind}-${Date.now().toString(36).slice(-4)}`;
    const nextEl = {
      id,
      kind: tool.kind,
      label: tool.defaults.label ?? tool.label,
      x: 0,
      y: 0,
      angle: 0,
      ...tool.defaults
    };
    const next = cloneBench(bench);
    next.elements.push(nextEl);
    commitBench(next);
    setSelectedId(id);
    setMobileTab("canvas");
    setNoticeMsg(`${nextEl.label} を追加しました`);
  };
  const updateSelected = (patch) => {
    if (!selectedId) return;
    const next = cloneBench(bench);
    const target = next.elements.find((e) => e.id === selectedId);
    if (!target) return;
    Object.assign(target, patch);
    commitBench(next);
  };
  const deleteSelected = () => {
    if (!selectedId) return;
    const next = cloneBench(bench);
    next.elements = next.elements.filter((e) => e.id !== selectedId);
    commitBench(next);
    setSelectedId(next.elements[0]?.id ?? null);
  };
  const toggleSetting = (key, value) => {
    const next = cloneBench(bench);
    next.settings[key] = value;
    commitBench(next);
  };
  const loadSample = (sampleId) => {
    const found = SAMPLE_BENCHES.find((s) => s.id === sampleId);
    if (!found) return;
    const next = cloneBench(found.bench);
    next.settings.theme = bench.settings.theme;
    commitBench(next);
    setSelectedId(next.elements[1]?.id ?? next.elements[0]?.id ?? null);
    setErrorMsg(null);
    setNoticeMsg(`サンプル「${found.label}」を読み込みました`);
  };
  const handleMove = (id, x, y, commit) => {
    if (!pendingDragSnapshotRef.current) {
      pendingDragSnapshotRef.current = cloneBench(bench);
    }
    setBench((prev) => ({
      ...prev,
      elements: prev.elements.map((e) => e.id === id ? { ...e, x, y } : e)
    }));
    if (commit && pendingDragSnapshotRef.current) {
      const snap = pendingDragSnapshotRef.current;
      pendingDragSnapshotRef.current = null;
      setHistory((prev) => [...prev.slice(-59), snap]);
      setFuture([]);
    }
  };
  const handleRotate = (id, angle, commit) => {
    if (!pendingDragSnapshotRef.current) {
      pendingDragSnapshotRef.current = cloneBench(bench);
    }
    setBench((prev) => ({
      ...prev,
      elements: prev.elements.map((e) => e.id === id ? { ...e, angle } : e)
    }));
    if (commit && pendingDragSnapshotRef.current) {
      const snap = pendingDragSnapshotRef.current;
      pendingDragSnapshotRef.current = null;
      setHistory((prev) => [...prev.slice(-59), snap]);
      setFuture([]);
    }
  };
  const handleExportSvg = () => {
    const svg = generateRayDiagramSvg(bench, trace);
    triggerDownload("koseki-ray-diagram.svg", svg, "image/svg+xml;charset=utf-8");
    setNoticeMsg("SVG光路図を書き出しました");
  };
  const handleExportJson = () => {
    triggerDownload("koseki-bench.json", JSON.stringify(bench, null, 2), "application/json;charset=utf-8");
    setNoticeMsg("実験JSONを保存しました");
  };
  const handleExportHtml = () => {
    const docHtml = "<!doctype html>\n" + document.documentElement.outerHTML;
    const snap = generateSnapshotHtml(bench, docHtml);
    triggerDownload("koseki-snapshot.html", snap, "text/html;charset=utf-8");
    setNoticeMsg("単一HTMLスナップショットを書き出しました");
  };
  const handleImportJson = async (file) => {
    const text = await file.text();
    const res = validateBenchJson(text);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setErrorMsg(null);
    commitBench(res.bench);
    setSelectedId(res.bench.elements[0]?.id ?? null);
    setNoticeMsg("実験JSONを復元しました");
  };
  h(() => {
    const onKeyDown = (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      const target = e.target;
      const inInput = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        setPaletteQuery("");
        return;
      }
      if (e.key === "Escape") {
        if (paletteOpen) setPaletteOpen(false);
        else setSelectedId(null);
        return;
      }
      if (inInput) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || e.shiftKey && e.key.toLowerCase() === "z")) {
        e.preventDefault();
        redo();
        return;
      }
      if (selectedId && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 2;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const el = bench.elements.find((item) => item.id === selectedId);
        if (el) {
          const next = cloneBench(bench);
          const targetEl = next.elements.find((item) => item.id === selectedId);
          if (targetEl) {
            targetEl.x += dx;
            targetEl.y += dy;
            commitBench(next);
          }
        }
      }
      if (selectedId && e.key === "Delete") {
        e.preventDefault();
        deleteSelected();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });
  const paletteCommands = [
    { label: "テーマ切替（Dark / Light）", shortcut: "", run: () => toggleSetting("theme", bench.settings.theme === "dark" ? "light" : "dark") },
    { label: "フレネル反射 ON/OFF", shortcut: "", run: () => toggleSetting("fresnel", !bench.settings.fresnel) },
    { label: "波長分散 ON/OFF", shortcut: "", run: () => toggleSetting("dispersion", !bench.settings.dispersion) },
    { label: "延長線表示 ON/OFF", shortcut: "", run: () => toggleSetting("showExtensions", !bench.settings.showExtensions) },
    { label: "SVG光路図を保存", shortcut: "", run: handleExportSvg },
    { label: "実験JSONを保存", shortcut: "", run: handleExportJson },
    { label: "単一HTMLスナップショット書き出し", shortcut: "", run: handleExportHtml },
    { label: "サンプル: 三角プリズム白色光分散", shortcut: "", run: () => loadSample("prism-dispersion") },
    { label: "サンプル: 2枚組凸レンズ集光系", shortcut: "", run: () => loadSample("convex-condenser") },
    { label: "サンプル: 全反射光ファイバ", shortcut: "", run: () => loadSample("tir-fiber") },
    { label: "元に戻す (Undo)", shortcut: "Ctrl+Z", run: undo },
    { label: "やり直し (Redo)", shortcut: "Ctrl+Y", run: redo },
    { label: "表示リセット (100%)", shortcut: "", run: () => {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } }
  ].filter((c) => c.label.toLowerCase().includes(paletteQuery.toLowerCase()));
  const selectedMetric = selectedId ? trace.hitMetrics[selectedId] : void 0;
  const selectedDetector = selectedId ? trace.detectorMetrics[selectedId] : void 0;
  return /* @__PURE__ */ u("div", { class: "app-shell", children: [
    /* @__PURE__ */ u("header", { class: "topbar", children: [
      /* @__PURE__ */ u("div", { class: "brand", children: [
        /* @__PURE__ */ u("span", { class: "brand-title", children: "光跡" }),
        /* @__PURE__ */ u("span", { class: "brand-sub", children: "KŌSEKI 2D OPTICS" })
      ] }),
      /* @__PURE__ */ u("div", { class: "topbar-controls", children: [
        /* @__PURE__ */ u(
          "select",
          {
            class: "sample-select",
            "aria-label": "サンプル光学ベンチを選択",
            value: SAMPLE_BENCHES.find((s) => s.label === bench.title)?.id ?? "",
            onChange: (e) => loadSample(e.target.value),
            children: [
              /* @__PURE__ */ u("option", { value: "", disabled: true, children: "サンプル切替..." }),
              SAMPLE_BENCHES.map((s) => /* @__PURE__ */ u("option", { value: s.id, children: s.label }, s.id))
            ]
          }
        ),
        /* @__PURE__ */ u("button", { class: "topbar-btn", onClick: undo, disabled: history.length === 0, title: "元に戻す (Ctrl+Z)", children: "戻す" }),
        /* @__PURE__ */ u("button", { class: "topbar-btn", onClick: redo, disabled: future.length === 0, title: "やり直し (Ctrl+Y)", children: "やり直す" }),
        /* @__PURE__ */ u(
          "button",
          {
            class: "topbar-btn",
            onClick: () => toggleSetting("theme", bench.settings.theme === "dark" ? "light" : "dark"),
            "aria-label": "テーマ切替",
            children: bench.settings.theme === "dark" ? "Light" : "Dark"
          }
        ),
        /* @__PURE__ */ u("button", { class: "topbar-btn", onClick: () => setPaletteOpen(true), title: "コマンドパレット (Ctrl+K)", children: "⌘K" })
      ] })
    ] }),
    /* @__PURE__ */ u("nav", { class: "mobile-tabs", "aria-label": "モバイル表示切替", children: [
      /* @__PURE__ */ u(
        "button",
        {
          class: `mobile-tab ${mobileTab === "canvas" ? "active" : ""}`,
          onClick: () => setMobileTab("canvas"),
          children: "図面"
        }
      ),
      /* @__PURE__ */ u(
        "button",
        {
          class: `mobile-tab ${mobileTab === "elements" ? "active" : ""}`,
          onClick: () => setMobileTab("elements"),
          children: "素子"
        }
      ),
      /* @__PURE__ */ u(
        "button",
        {
          class: `mobile-tab ${mobileTab === "inspector" ? "active" : ""}`,
          onClick: () => setMobileTab("inspector"),
          children: "インスペクタ"
        }
      )
    ] }),
    /* @__PURE__ */ u("main", { class: "workspace", "data-mobile-tab": mobileTab, children: [
      /* @__PURE__ */ u("aside", { class: "palette", "aria-label": "光学素子パレット", children: [
        /* @__PURE__ */ u("div", { children: [
          /* @__PURE__ */ u("h2", { class: "section-label", children: "光源" }),
          /* @__PURE__ */ u("div", { class: "tool-grid", children: SOURCE_TOOLS.map((t) => /* @__PURE__ */ u("button", { class: "tool-btn", onClick: () => addElement(t), children: [
            renderToolIcon(t.kind),
            /* @__PURE__ */ u("span", { children: t.label })
          ] }, t.kind)) })
        ] }),
        /* @__PURE__ */ u("div", { children: [
          /* @__PURE__ */ u("h2", { class: "section-label", children: "屈折素子" }),
          /* @__PURE__ */ u("div", { class: "tool-grid", children: REFRACT_TOOLS.map((t) => /* @__PURE__ */ u("button", { class: "tool-btn", onClick: () => addElement(t), children: [
            renderToolIcon(t.kind),
            /* @__PURE__ */ u("span", { children: t.label })
          ] }, t.kind)) })
        ] }),
        /* @__PURE__ */ u("div", { children: [
          /* @__PURE__ */ u("h2", { class: "section-label", children: "鏡面" }),
          /* @__PURE__ */ u("div", { class: "tool-grid", children: MIRROR_TOOLS.map((t) => /* @__PURE__ */ u("button", { class: "tool-btn", onClick: () => addElement(t), children: [
            renderToolIcon(t.kind),
            /* @__PURE__ */ u("span", { children: t.label })
          ] }, t.kind)) })
        ] }),
        /* @__PURE__ */ u("div", { children: [
          /* @__PURE__ */ u("h2", { class: "section-label", children: "遮蔽・計測" }),
          /* @__PURE__ */ u("div", { class: "tool-grid", children: OTHER_TOOLS.map((t) => /* @__PURE__ */ u("button", { class: "tool-btn", onClick: () => addElement(t), children: [
            renderToolIcon(t.kind),
            /* @__PURE__ */ u("span", { children: t.label })
          ] }, t.kind)) })
        ] })
      ] }),
      /* @__PURE__ */ u("section", { class: "stage-wrap", children: [
        /* @__PURE__ */ u("div", { class: "stage-toolbar", children: [
          /* @__PURE__ */ u("div", { class: "stage-group", children: [
            /* @__PURE__ */ u(
              "button",
              {
                class: `mini-btn ${bench.settings.fresnel ? "active" : ""}`,
                onClick: () => toggleSetting("fresnel", !bench.settings.fresnel),
                children: "フレネル反射"
              }
            ),
            /* @__PURE__ */ u(
              "button",
              {
                class: `mini-btn ${bench.settings.dispersion ? "active" : ""}`,
                onClick: () => toggleSetting("dispersion", !bench.settings.dispersion),
                children: "波長分散"
              }
            ),
            /* @__PURE__ */ u(
              "button",
              {
                class: `mini-btn ${bench.settings.showExtensions ? "active" : ""}`,
                onClick: () => toggleSetting("showExtensions", !bench.settings.showExtensions),
                children: "延長線"
              }
            ),
            /* @__PURE__ */ u(
              "button",
              {
                class: `mini-btn ${bench.settings.gridSnap ? "active" : ""}`,
                onClick: () => toggleSetting("gridSnap", !bench.settings.gridSnap),
                children: "スナップ"
              }
            ),
            /* @__PURE__ */ u(
              "button",
              {
                class: `mini-btn ${bench.settings.animatePulse ? "active" : ""}`,
                onClick: () => toggleSetting("animatePulse", !bench.settings.animatePulse),
                children: "光波パルス"
              }
            )
          ] }),
          /* @__PURE__ */ u("div", { class: "stage-group", children: [
            /* @__PURE__ */ u("button", { class: "mini-btn", onClick: () => setZoom((z) => clamp(z - 0.15, 0.5, 4)), children: "−" }),
            /* @__PURE__ */ u("span", { class: "tabular", style: { fontSize: "11px", minWidth: "38px", textAlign: "center" }, children: [
              Math.round(zoom * 100),
              "%"
            ] }),
            /* @__PURE__ */ u("button", { class: "mini-btn", onClick: () => setZoom((z) => clamp(z + 0.15, 0.5, 4)), children: "＋" }),
            /* @__PURE__ */ u("button", { class: "mini-btn", onClick: () => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }, children: "Reset" })
          ] })
        ] }),
        /* @__PURE__ */ u("div", { class: "canvas-viewport", children: /* @__PURE__ */ u(
          OpticsCanvas,
          {
            bench,
            trace,
            selectedId,
            zoom,
            pan,
            onSelect: setSelectedId,
            onMove: handleMove,
            onRotate: handleRotate,
            onPan: setPan,
            onZoomDelta: (d2) => setZoom((z) => clamp(z + d2, 0.5, 4)),
            onCursorMove: setCursor
          }
        ) }),
        /* @__PURE__ */ u("footer", { class: "stage-statusbar", children: [
          /* @__PURE__ */ u("span", { children: [
            "X: ",
            Math.round(cursor.x),
            "  Y: ",
            Math.round(cursor.y)
          ] }),
          /* @__PURE__ */ u("span", { children: [
            "Rays: ",
            trace.rayCount,
            "  Segs: ",
            trace.segments.length,
            "  ",
            trace.traceTimeMs.toFixed(1),
            "ms"
          ] }),
          trace.tirCount > 0 ? /* @__PURE__ */ u("span", { class: "tir-badge", children: [
            "TIR 全反射: ",
            trace.tirCount
          ] }) : /* @__PURE__ */ u("span", { children: "通常追跡" })
        ] })
      ] }),
      /* @__PURE__ */ u("aside", { class: "inspector", "aria-label": "インスペクタと計測パネル", children: [
        errorMsg && /* @__PURE__ */ u("div", { class: "error-banner", role: "alert", children: errorMsg }),
        noticeMsg && !errorMsg && /* @__PURE__ */ u("div", { class: "notice-banner", children: noticeMsg }),
        /* @__PURE__ */ u("div", { class: "panel-block", children: [
          /* @__PURE__ */ u("h2", { class: "section-label", children: "実験ベンチ" }),
          /* @__PURE__ */ u("div", { class: "field-row", children: [
            /* @__PURE__ */ u("div", { class: "field-header", children: /* @__PURE__ */ u("label", { for: "bench-title", children: "ベンチ名" }) }),
            /* @__PURE__ */ u(
              "input",
              {
                id: "bench-title",
                class: "field-input",
                type: "text",
                value: bench.title,
                onChange: (e) => {
                  const next = cloneBench(bench);
                  next.title = e.target.value;
                  commitBench(next);
                }
              }
            )
          ] }),
          /* @__PURE__ */ u("div", { class: "btn-row", children: [
            /* @__PURE__ */ u("button", { onClick: handleExportSvg, children: "SVG保存" }),
            /* @__PURE__ */ u("button", { onClick: handleExportJson, children: "JSON保存" }),
            /* @__PURE__ */ u("button", { onClick: () => fileInputRef.current?.click(), children: "JSON読込" }),
            /* @__PURE__ */ u("button", { onClick: handleExportHtml, children: "HTML書出" }),
            /* @__PURE__ */ u(
              "input",
              {
                ref: fileInputRef,
                type: "file",
                accept: ".json,application/json",
                style: { display: "none" },
                onChange: (e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImportJson(f);
                  e.target.value = "";
                }
              }
            )
          ] })
        ] }),
        selectedEl ? /* @__PURE__ */ u("div", { class: "panel-block", children: [
          /* @__PURE__ */ u("div", { class: "field-header", style: { marginBottom: "6px" }, children: [
            /* @__PURE__ */ u("h2", { class: "section-label", style: { margin: 0 }, children: "選択素子" }),
            /* @__PURE__ */ u("button", { class: "mini-btn btn-danger", onClick: deleteSelected, children: "削除" })
          ] }),
          /* @__PURE__ */ u("div", { class: "field-row", children: [
            /* @__PURE__ */ u("div", { class: "field-header", children: /* @__PURE__ */ u("label", { for: "el-label", children: "名称" }) }),
            /* @__PURE__ */ u(
              "input",
              {
                id: "el-label",
                class: "field-input",
                type: "text",
                value: selectedEl.label,
                onChange: (e) => updateSelected({ label: e.target.value })
              }
            )
          ] }),
          /* @__PURE__ */ u("div", { class: "metric-grid", style: { marginBottom: "8px" }, children: [
            /* @__PURE__ */ u("div", { class: "field-row", style: { margin: 0 }, children: [
              /* @__PURE__ */ u("div", { class: "field-header", children: /* @__PURE__ */ u("label", { for: "el-x", children: "X" }) }),
              /* @__PURE__ */ u(
                "input",
                {
                  id: "el-x",
                  class: "field-input tabular",
                  type: "number",
                  value: Math.round(selectedEl.x),
                  onChange: (e) => updateSelected({ x: Number(e.target.value) || 0 })
                }
              )
            ] }),
            /* @__PURE__ */ u("div", { class: "field-row", style: { margin: 0 }, children: [
              /* @__PURE__ */ u("div", { class: "field-header", children: /* @__PURE__ */ u("label", { for: "el-y", children: "Y" }) }),
              /* @__PURE__ */ u(
                "input",
                {
                  id: "el-y",
                  class: "field-input tabular",
                  type: "number",
                  value: Math.round(selectedEl.y),
                  onChange: (e) => updateSelected({ y: Number(e.target.value) || 0 })
                }
              )
            ] })
          ] }),
          /* @__PURE__ */ u("div", { class: "field-row", children: [
            /* @__PURE__ */ u("div", { class: "field-header", children: [
              /* @__PURE__ */ u("label", { for: "el-angle", children: "角度" }),
              /* @__PURE__ */ u("span", { class: "tabular", children: [
                selectedEl.angle,
                "°"
              ] })
            ] }),
            /* @__PURE__ */ u(
              "input",
              {
                id: "el-angle",
                class: "range-input",
                type: "range",
                min: "-180",
                max: "180",
                step: "1",
                value: selectedEl.angle,
                onInput: (e) => updateSelected({ angle: Number(e.target.value) })
              }
            )
          ] }),
          (selectedEl.kind === "prism" || selectedEl.kind === "block" || selectedEl.kind === "lens_convex" || selectedEl.kind === "lens_concave") && /* @__PURE__ */ u(S, { children: [
            /* @__PURE__ */ u("div", { class: "field-row", children: [
              /* @__PURE__ */ u("div", { class: "field-header", children: /* @__PURE__ */ u("label", { for: "el-mat", children: "材質プリセット" }) }),
              /* @__PURE__ */ u(
                "select",
                {
                  id: "el-mat",
                  class: "field-select",
                  value: selectedEl.material ?? "custom",
                  onChange: (e) => {
                    const id = e.target.value;
                    const preset = MATERIAL_PRESETS.find((m) => m.id === id);
                    if (preset) {
                      updateSelected({ material: id, n: preset.n, cauchyB: preset.cauchyB });
                    }
                  },
                  children: MATERIAL_PRESETS.map((m) => /* @__PURE__ */ u("option", { value: m.id, children: [
                    m.label,
                    " (n=",
                    m.n,
                    ")"
                  ] }, m.id))
                }
              )
            ] }),
            /* @__PURE__ */ u("div", { class: "field-row", children: [
              /* @__PURE__ */ u("div", { class: "field-header", children: [
                /* @__PURE__ */ u("label", { for: "el-n", children: "屈折率 n" }),
                /* @__PURE__ */ u("span", { class: "tabular", children: (selectedEl.n ?? 1.52).toFixed(3) })
              ] }),
              /* @__PURE__ */ u(
                "input",
                {
                  id: "el-n",
                  class: "range-input",
                  type: "range",
                  min: "1.0",
                  max: "2.5",
                  step: "0.01",
                  value: selectedEl.n ?? 1.52,
                  onInput: (e) => updateSelected({ n: Number(e.target.value), material: "custom" })
                }
              )
            ] }),
            /* @__PURE__ */ u("div", { class: "field-row", children: [
              /* @__PURE__ */ u("div", { class: "field-header", children: [
                /* @__PURE__ */ u("label", { for: "el-cauchy", children: "分散係数 B" }),
                /* @__PURE__ */ u("span", { class: "tabular", children: (selectedEl.cauchyB ?? 8e-3).toFixed(4) })
              ] }),
              /* @__PURE__ */ u(
                "input",
                {
                  id: "el-cauchy",
                  class: "range-input",
                  type: "range",
                  min: "0",
                  max: "0.03",
                  step: "0.0005",
                  value: selectedEl.cauchyB ?? 8e-3,
                  onInput: (e) => updateSelected({ cauchyB: Number(e.target.value) })
                }
              )
            ] })
          ] }),
          (selectedEl.kind === "mirror_concave" || selectedEl.kind === "mirror_parabolic") && /* @__PURE__ */ u("div", { class: "field-row", children: [
            /* @__PURE__ */ u("div", { class: "field-header", children: [
              /* @__PURE__ */ u("label", { for: "el-f", children: "焦点距離 f" }),
              /* @__PURE__ */ u("span", { class: "tabular", children: [
                selectedEl.focalLength ?? 140,
                "px"
              ] })
            ] }),
            /* @__PURE__ */ u(
              "input",
              {
                id: "el-f",
                class: "range-input",
                type: "range",
                min: "50",
                max: "400",
                step: "5",
                value: selectedEl.focalLength ?? 140,
                onInput: (e) => updateSelected({ focalLength: Number(e.target.value) })
              }
            )
          ] }),
          selectedEl.kind === "slit" && /* @__PURE__ */ u("div", { class: "field-row", children: [
            /* @__PURE__ */ u("div", { class: "field-header", children: [
              /* @__PURE__ */ u("label", { for: "el-gap", children: "スリット幅" }),
              /* @__PURE__ */ u("span", { class: "tabular", children: [
                selectedEl.slitGap ?? 36,
                "px"
              ] })
            ] }),
            /* @__PURE__ */ u(
              "input",
              {
                id: "el-gap",
                class: "range-input",
                type: "range",
                min: "6",
                max: "120",
                step: "2",
                value: selectedEl.slitGap ?? 36,
                onInput: (e) => updateSelected({ slitGap: Number(e.target.value) })
              }
            )
          ] }),
          (selectedEl.kind === "beam" || selectedEl.kind === "point" || selectedEl.kind === "single") && /* @__PURE__ */ u(S, { children: [
            /* @__PURE__ */ u("div", { class: "field-row", children: [
              /* @__PURE__ */ u("div", { class: "field-header", children: /* @__PURE__ */ u("label", { for: "el-spec", children: "スペクトル" }) }),
              /* @__PURE__ */ u(
                "select",
                {
                  id: "el-spec",
                  class: "field-select",
                  value: selectedEl.spectrum ?? "mono",
                  onChange: (e) => updateSelected({ spectrum: e.target.value }),
                  children: [
                    /* @__PURE__ */ u("option", { value: "mono", children: "単色光" }),
                    /* @__PURE__ */ u("option", { value: "white", children: "白色光（380–750nm 分散）" })
                  ]
                }
              )
            ] }),
            selectedEl.spectrum !== "white" && /* @__PURE__ */ u("div", { class: "field-row", children: [
              /* @__PURE__ */ u("div", { class: "field-header", children: [
                /* @__PURE__ */ u("label", { for: "el-wl", children: "波長 λ" }),
                /* @__PURE__ */ u("span", { class: "tabular", children: [
                  selectedEl.wavelength ?? 587,
                  " nm"
                ] })
              ] }),
              /* @__PURE__ */ u(
                "input",
                {
                  id: "el-wl",
                  class: "range-input",
                  type: "range",
                  min: "380",
                  max: "750",
                  step: "1",
                  value: selectedEl.wavelength ?? 587,
                  onInput: (e) => updateSelected({ wavelength: Number(e.target.value) })
                }
              )
            ] }),
            selectedEl.kind !== "single" && /* @__PURE__ */ u("div", { class: "field-row", children: [
              /* @__PURE__ */ u("div", { class: "field-header", children: [
                /* @__PURE__ */ u("label", { for: "el-rays", children: "光線本数" }),
                /* @__PURE__ */ u("span", { class: "tabular", children: selectedEl.rayCount ?? 9 })
              ] }),
              /* @__PURE__ */ u(
                "input",
                {
                  id: "el-rays",
                  class: "range-input",
                  type: "range",
                  min: "1",
                  max: "120",
                  step: "1",
                  value: selectedEl.rayCount ?? 9,
                  onInput: (e) => updateSelected({ rayCount: Number(e.target.value) })
                }
              )
            ] })
          ] })
        ] }) : /* @__PURE__ */ u("div", { class: "panel-block", children: [
          /* @__PURE__ */ u("h2", { class: "section-label", children: "選択素子" }),
          /* @__PURE__ */ u("p", { style: { margin: 0, color: "var(--text-muted)", fontSize: "12px" }, children: "定盤上の素子をクリックしてパラメータを編集できます。" })
        ] }),
        /* @__PURE__ */ u("div", { class: "panel-block", children: [
          /* @__PURE__ */ u("h2", { class: "section-label", children: "光学計測メトリクス" }),
          selectedMetric ? /* @__PURE__ */ u("div", { class: "metric-grid", children: [
            /* @__PURE__ */ u("div", { class: "metric-cell", children: [
              /* @__PURE__ */ u("span", { class: "metric-key", children: "入射角 θ₁" }),
              /* @__PURE__ */ u("span", { class: "metric-val", children: [
                selectedMetric.incidentDeg.toFixed(1),
                "°"
              ] })
            ] }),
            /* @__PURE__ */ u("div", { class: "metric-cell", children: [
              /* @__PURE__ */ u("span", { class: "metric-key", children: "屈折角 θ₂" }),
              /* @__PURE__ */ u("span", { class: "metric-val", children: selectedMetric.isTIR ? "全反射" : selectedMetric.refractedDeg !== null ? `${selectedMetric.refractedDeg.toFixed(1)}°` : "—" })
            ] }),
            /* @__PURE__ */ u("div", { class: "metric-cell", children: [
              /* @__PURE__ */ u("span", { class: "metric-key", children: "臨界角 θc" }),
              /* @__PURE__ */ u("span", { class: "metric-val", children: selectedMetric.criticalDeg !== null ? `${selectedMetric.criticalDeg.toFixed(1)}°` : "—" })
            ] }),
            /* @__PURE__ */ u("div", { class: "metric-cell", children: [
              /* @__PURE__ */ u("span", { class: "metric-key", children: "フレネル反射率" }),
              /* @__PURE__ */ u("span", { class: "metric-val", children: [
                (selectedMetric.fresnelR * 100).toFixed(1),
                "%"
              ] })
            ] })
          ] }) : /* @__PURE__ */ u("div", { class: "metric-grid", children: [
            /* @__PURE__ */ u("div", { class: "metric-cell", children: [
              /* @__PURE__ */ u("span", { class: "metric-key", children: "追跡光線数" }),
              /* @__PURE__ */ u("span", { class: "metric-val", children: trace.rayCount })
            ] }),
            /* @__PURE__ */ u("div", { class: "metric-cell", children: [
              /* @__PURE__ */ u("span", { class: "metric-key", children: "全反射 (TIR)" }),
              /* @__PURE__ */ u("span", { class: "metric-val", children: trace.tirCount })
            ] })
          ] }),
          selectedDetector && /* @__PURE__ */ u("div", { style: { marginTop: "10px" }, children: [
            /* @__PURE__ */ u("div", { class: "metric-grid", style: { marginBottom: "6px" }, children: [
              /* @__PURE__ */ u("div", { class: "metric-cell", children: [
                /* @__PURE__ */ u("span", { class: "metric-key", children: "到達光線数" }),
                /* @__PURE__ */ u("span", { class: "metric-val", children: selectedDetector.hitCount })
              ] }),
              /* @__PURE__ */ u("div", { class: "metric-cell", children: [
                /* @__PURE__ */ u("span", { class: "metric-key", children: "スポット幅" }),
                /* @__PURE__ */ u("span", { class: "metric-val", children: [
                  selectedDetector.spotWidth.toFixed(1),
                  "px"
                ] })
              ] })
            ] }),
            /* @__PURE__ */ u("div", { class: "hist-chart", "aria-label": "検出器照度分布ヒストグラム", children: selectedDetector.bins.map((b, idx) => /* @__PURE__ */ u(
              "div",
              {
                class: "hist-bar",
                style: { height: `${Math.max(2, Math.round(b * 100))}%` }
              },
              idx
            )) })
          ] })
        ] })
      ] })
    ] }),
    paletteOpen && /* @__PURE__ */ u("div", { class: "modal-backdrop", onClick: () => setPaletteOpen(false), children: /* @__PURE__ */ u("div", { class: "palette-modal", onClick: (e) => e.stopPropagation(), role: "dialog", "aria-label": "コマンドパレット", children: [
      /* @__PURE__ */ u(
        "input",
        {
          class: "palette-input",
          type: "text",
          placeholder: "コマンドを検索...",
          value: paletteQuery,
          onInput: (e) => setPaletteQuery(e.target.value),
          autoFocus: true
        }
      ),
      /* @__PURE__ */ u("div", { class: "palette-list", children: paletteCommands.map((cmd) => /* @__PURE__ */ u(
        "button",
        {
          class: "palette-item",
          onClick: () => {
            cmd.run();
            setPaletteOpen(false);
          },
          children: [
            /* @__PURE__ */ u("span", { children: cmd.label }),
            cmd.shortcut && /* @__PURE__ */ u("span", { class: "palette-shortcut", children: cmd.shortcut })
          ]
        },
        cmd.label
      )) })
    ] }) })
  ] });
}
const root = document.getElementById("app");
if (root) {
  R(/* @__PURE__ */ u(App, {}), root);
}
