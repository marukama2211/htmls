/* K-POP LIVE 3D TOUR — ショットラインコア（DOM非依存）
 * アプリ本体とテストハーネスの双方から読み込まれる純粋な演出ロジック。
 * sampleShow(t) が時刻 t(秒) の舞台状態を返す。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShowCore = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SHOW_DURATION = 300;
  var STAGE_TOP_Y = 1.35;      // ステージ上面（デッキ1.2 + トリム）
  var IDOL_COUNT = 5;

  /* ---------- 楽曲・セグメント定義 ---------- */

  var SEGMENTS = [
    { id: 'opening', name: 'OPENING', t0: 0, t1: 20, bpm: 96,
      screenText: 'LUMINA — SHINE WORLD TOUR', screenColor: '#1a1030',
      lights: ['#7a4fd0', '#b04fd0'], spot: 1.0 },
    { id: 'song1', name: '01 NEON DREAM', t0: 20, t1: 80, bpm: 128,
      screenText: '01  NEON DREAM', screenColor: '#3a0f4a',
      lights: ['#ff4fa0', '#a04fff'], spot: 0.8 },
    { id: 'song2', name: '02 WAVE', t0: 80, t1: 140, bpm: 124,
      screenText: '02  WAVE', screenColor: '#0f1a4a',
      lights: ['#3f8cff', '#38d0e0'], spot: 0.6 },
    { id: 'song3', name: '03 GOLDEN HOUR', t0: 140, t1: 200, bpm: 132,
      screenText: '03  GOLDEN HOUR', screenColor: '#4a3005',
      lights: ['#ffb52b', '#ff5f3f'], spot: 0.7 },
    { id: 'ment', name: 'MENT', t0: 200, t1: 240, bpm: 84,
      screenText: 'MENT — Talk Time', screenColor: '#20303a',
      lights: ['#fff2d0', '#ffd9a0'], spot: 1.0 },
    { id: 'song4', name: '04 SHINE FOREVER', t0: 240, t1: 290, bpm: 136,
      screenText: '04  SHINE FOREVER', screenColor: '#3a0f2a',
      lights: ['#ff4f6f', '#ffd23f', '#4fff8f', '#4f8fff'], spot: 0.5 },
    { id: 'ending', name: 'ENDING', t0: 290, t1: 300, bpm: 72,
      screenText: 'THANK YOU, SHINE!', screenColor: '#101018',
      lights: ['#ffd9f0', '#d0e8ff'], spot: 0.9 },
  ];

  /* ---------- 編隊（ステージ座標: x 横, z 奥行き。+Z が観客方向） ---------- */

  var FORMATIONS = {
    opening: [[0, 2.2], [1.25, 1.0], [-1.25, 1.0], [2.45, -0.2], [-2.45, -0.2]],
    song1: [[0, 3.0], [1.8, 0.8], [-1.8, 0.8], [3.5, -1.2], [-3.5, -1.2]],
    song2: [[-5, 0.5], [-2.5, 0.9], [0, 0.5], [2.5, 0.9], [5, 0.5]],
    song3: [[-4.4, -0.5], [-2.2, 0.4], [0, 1.3], [2.2, 2.2], [4.4, 3.1]],
    ment: [[0, 1.6], [2.0, 0.9], [-2.0, 0.9], [3.4, -0.6], [-3.4, -0.6]],
    song4: [[0, 3.6], [3.0, 1.2], [-3.0, 1.2], [6.0, -2.0], [-6.0, -2.0]],
    ending: [[-3.2, 3.0], [-1.6, 3.2], [0, 3.4], [1.6, 3.2], [3.2, 3.0]],
  };

  function segmentAt(t) {
    for (var i = SEGMENTS.length - 1; i >= 0; i--) {
      if (t >= SEGMENTS[i].t0) return { seg: SEGMENTS[i], index: i };
    }
    return { seg: SEGMENTS[0], index: 0 };
  }

  function smoothstep(u) {
    u = Math.min(1, Math.max(0, u));
    return u * u * (3 - 2 * u);
  }

  function lerp(a, b, u) { return a + (b - a) * u; }

  function formationAt(t, seg, index) {
    var cur = FORMATIONS[seg.id] || FORMATIONS.opening;
    var prev = index > 0 ? (FORMATIONS[SEGMENTS[index - 1].id] || cur) : cur;
    var u = smoothstep((t - seg.t0) / 2.5);
    var out = [];
    for (var i = 0; i < IDOL_COUNT; i++) {
      var a = prev[i % prev.length], b = cur[i % cur.length];
      out.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u)]);
    }
    return out;
  }

  /* ---------- カメラ ---------- */

  var CAMS = {
    opening: { from: { pos: [0, 3.4, 17], look: [0, 3.2, -8], fov: 55 }, to: { pos: [0, 2.8, 10.5], look: [0, 2.4, -6], fov: 50 } },
    song1: { from: { pos: [8.5, 3.6, 12], look: [0, 2.6, -7], fov: 52 }, to: { pos: [-8.5, 3.6, 12], look: [0, 2.6, -7], fov: 52 } },
    song2: { from: { pos: [-16, 3.4, 10], look: [0, 2.4, -6], fov: 52 }, to: { pos: [16, 3.4, 10], look: [0, 2.4, -6], fov: 52 } },
    song3: { from: { pos: [0, 9.5, 15], look: [0, 1.8, -7], fov: 50 }, to: { pos: [0, 7.5, 7], look: [0, 2.0, -6], fov: 48 } },
    ment: { from: { pos: [0, 2.5, 6.8], look: [0, 2.1, -1.5], fov: 44 }, to: { pos: [0.8, 2.4, 6.2], look: [0, 2.1, -1.5], fov: 44 } },
    song4: { orbit: { center: [0, 0, -4], radius: 16, y: 5.5, a0: -2.4, a1: 0.6, look: [0, 5.0, -6], fov: 62 } },
    ending: { from: { pos: [0, 2.8, 11.5], look: [0, 2.0, 1.5], fov: 52 }, to: { pos: [0, 2.6, 8.0], look: [0, 2.0, 1.5], fov: 50 } },
  };

  function cameraAt(t, seg) {
    var c = CAMS[seg.id] || CAMS.opening;
    var u = smoothstep((t - seg.t0) / Math.max(seg.t1 - seg.t0, 0.001));
    var p, l, fov;
    if (c.orbit) {
      var a = lerp(c.orbit.a0, c.orbit.a1, u);
      p = [c.orbit.center[0] + c.orbit.radius * Math.sin(a), c.orbit.y, c.orbit.center[2] + c.orbit.radius * Math.cos(a)];
      l = c.orbit.look; fov = c.orbit.fov;
    } else {
      p = [lerp(c.from.pos[0], c.to.pos[0], u), lerp(c.from.pos[1], c.to.pos[1], u), lerp(c.from.pos[2], c.to.pos[2], u)];
      l = [lerp(c.from.look[0], c.to.look[0], u), lerp(c.from.look[1], c.to.look[1], u), lerp(c.from.look[2], c.to.look[2], u)];
      fov = lerp(c.from.fov, c.to.fov, u);
    }
    /* 手ぶらブレ（正弦波の重ね合わせ） */
    var n1 = Math.sin(t * 1.7) * 0.05 + Math.sin(t * 0.9 + 1.3) * 0.04;
    var n2 = Math.sin(t * 1.3 + 0.7) * 0.04;
    return {
      pos: [p[0] + n1, p[1] + n2, p[2] + n1 * 0.5],
      look: l, fov: fov,
    };
  }

  /* ---------- 花火（決定論的・解析的） ---------- */

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var s = Math.imul(a ^ (a >>> 15), 1 | a);
      s = (s + Math.imul(s ^ (s >>> 7), 61 | s)) ^ s;
      return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
    };
  }

  var BURSTS = [];
  (function () {
    var times = [244, 250, 256, 262, 268, 274, 280, 286, 290, 292.5, 295];
    var palette = ['#ff5f8f', '#ffd23f', '#5fd0ff', '#8fff9f', '#c39bff', '#ff9f4f'];
    for (var i = 0; i < times.length; i++) {
      var rnd = mulberry32(1234 + i * 77);
      var cx = (rnd() - 0.5) * 36;
      var cz = -2 + rnd() * 10;
      var cy = 11 + rnd() * 5;
      var color = palette[i % palette.length];
      var dirs = [];
      var N = 60;
      for (var k = 0; k < N; k++) {
        var th = rnd() * Math.PI * 2;
        var ph = Math.acos(2 * rnd() - 1);
        var sp = 7 + rnd() * 3;
        dirs.push([Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp]);
      }
      BURSTS.push({ t: times[i], c: [cx, cy, cz], color: color, dirs: dirs, life: 3.2 });
    }
  })();

  function sampleFireworks(t) {
    var out = [];
    for (var b = 0; b < BURSTS.length; b++) {
      var bu = BURSTS[b];
      var age = t - bu.t;
      if (age < 0 || age > bu.life) continue;
      var fade = 1 - age / bu.life;
      for (var k = 0; k < bu.dirs.length; k++) {
        var d = bu.dirs[k];
        var px = bu.c[0] + d[0] * age;
        var py = bu.c[1] + d[1] * age - 2.2 * age * age;
        if (py < 2.5) continue;
        out.push({
          x: px,
          y: py,
          z: bu.c[2] + d[2] * age,
          color: bu.color,
          fade: fade,
        });
      }
    }
    return out;
  }

  /* ---------- 観客ペンライト（決定論的配置） ---------- */

  function makeCrowd(count) {
    var rnd = mulberry32(20261215);
    var spots = [];
    var STEPS = 14, RISE = 0.55, DEPTH = 1.1, BASE_Y = 0.6;
    function placeRow(axis, fixed, s, spanFrom, spanTo, n) {
      for (var i = 0; i < n; i++) {
        var along = lerp(spanFrom, spanTo, (i + 0.5) / n) + (rnd() - 0.5) * 0.8;
        var y = BASE_Y + s * RISE + 1.15 + rnd() * 0.25;
        if (axis === 'z') spots.push([along, y, fixed + s * DEPTH]);
        else spots.push([fixed - s * DEPTH * (fixed > 0 ? 1 : -1), y, along]);
      }
    }
    for (var s = 0; s < STEPS - 2; s++) placeRow('z', 15.5, s, -26, 26, Math.round(count * 0.5 / STEPS));
    for (s = 0; s < STEPS - 2; s++) {
      placeRow('x', 27, s, -13, 13, Math.round(count * 0.25 / STEPS));
      placeRow('x', -27, s, -13, 13, Math.round(count * 0.25 / STEPS));
    }
    return spots;
  }

  function crowdHue(t, seg) {
    var beat = ((t - seg.t0) / 60) * seg.bpm;
    if (seg.id === 'ment' || seg.id === 'ending') return 0.9;
    return (beat * 0.5) % 1;
  }

  /* ---------- 照明 ---------- */

  function lightColorsAt(t, seg) {
    var cols = seg.lights;
    var out = [];
    for (var i = 0; i < 16; i++) {
      var c = cols[i % cols.length];
      var beat = ((t - seg.t0) / 60) * seg.bpm;
      var on = Math.sin(beat * Math.PI) > -0.3 || seg.id === 'ment';
      out.push(on ? c : '#1a1a22');
    }
    return out;
  }

  /* ---------- メインサンプラー ---------- */

  function sampleShow(t) {
    t = Math.min(Math.max(t, 0), SHOW_DURATION);
    var si = segmentAt(t);
    var seg = si.seg;
    var form = formationAt(t, seg, si.index);
    var beat = ((t - seg.t0) / 60) * seg.bpm;
    var cam = cameraAt(t, seg);
    var idols = [];
    for (var i = 0; i < IDOL_COUNT; i++) {
      var f = form[i];
      var sway = Math.sin(beat * Math.PI * 0.5 + i * 1.3) * 0.1;
      var bob = Math.abs(Math.sin(beat * Math.PI + i * 0.6)) * 0.06;
      idols.push({
        x: f[0] + sway,
        y: STAGE_TOP_Y + bob,
        z: f[1],
        rotY: Math.PI + Math.sin(t * 0.6 + i) * 0.25,
        color: ['#f273a8', '#6fc3f7', '#8ee6b8', '#f7d774', '#c39bf7'][i],
      });
    }
    return {
      t: t,
      segment: seg.id,
      segmentName: seg.name,
      segmentIndex: si.index,
      beat: beat,
      idols: idols,
      camera: cam,
      screenText: seg.screenText,
      screenColor: seg.screenColor,
      lightColors: lightColorsAt(t, seg),
      spotIntensity: seg.spot * (0.75 + 0.25 * Math.sin(beat * Math.PI * 2)),
      crowdHue: crowdHue(t, seg),
      fireworks: sampleFireworks(t),
      duration: SHOW_DURATION,
    };
  }

  return {
    SHOW_DURATION: SHOW_DURATION,
    STAGE_TOP_Y: STAGE_TOP_Y,
    IDOL_COUNT: IDOL_COUNT,
    SEGMENTS: SEGMENTS,
    FORMATIONS: FORMATIONS,
    BURSTS: BURSTS,
    makeCrowd: makeCrowd,
    sampleShow: sampleShow,
    sampleFireworks: sampleFireworks,
    segmentAt: segmentAt,
  };
}));
