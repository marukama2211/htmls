/* ニュルブルクリンク・ドライバー体験 — コース/車両/AI コア（DOM非依存）
 * Node単体テスト可能（UMDラッパ）。ブラウザでは window.NurbCore に公開。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NurbCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------- 疑似乱数（決定論） ---------------- */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------- コース生成 ----------------
   * ニュル風: 長いストレート × 急窄まり系の複合コーナー × 標高差。
   * 中心線は NURB風の閉Catmull-Romスプラインで結ぶ。
   */
  var CORNER_NAMES = [
    'Hatzenbach', 'Flugplatz', 'Schwedenkreuz', 'Aremberg', 'Metzgesfeld',
    'Kallenhard', 'Wehrseifen', 'Breidscheid', 'Ex-Mühle', 'Bergwerk',
    'Kesselchen', 'Karussell', 'Hohe Acht', 'Wippermann', 'Eschbach',
    'Brünnchen', 'Pflanzgarten', 'Schwalbenschwanz', 'Döttinger Höhe', 'Galgenkopf',
  ];

  /* 制御点を seed から決定論的に作る */
  function makeControlPoints(seed) {
    var rnd = mulberry32(seed);
    var pts = [];
    var n = 20;
    for (var i = 0; i < n; i++) {
      var ang = (i / n) * Math.PI * 2;
      /* 半径を強く揺らしてニュルらしい蛇行を作る */
      var r = 520 + rnd() * 760;
      pts.push({
        x: Math.cos(ang) * r,
        z: Math.sin(ang) * r,
        y: Math.sin(i * 2.4 + 1.3) * 34 + rnd() * 26, /* 標高差 約±45m */
        corner: CORNER_NAMES[i % CORNER_NAMES.length],
      });
    }
    return pts;
  }

  function makeTrack(seed) {
    var cp = makeControlPoints(seed);
    var segs = [];
    var SAMPLES = 1440;
    var totalU = 0;
    /* 各制御点間を Catmull-Rom で滑らかにつなぐ */
    function crPoint(p0, p1, p2, p3, t) {
      var t2 = t * t, t3 = t2 * t;
      return {
        x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        z: 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
      };
    }
    for (var i = 0; i < cp.length; i++) {
      var p0 = cp[(i - 1 + cp.length) % cp.length];
      var p1 = cp[i];
      var p2 = cp[(i + 1) % cp.length];
      var p3 = cp[(i + 2) % cp.length];
      var sub = SAMPLES / cp.length;
      for (var j = 0; j < sub; j++) {
        segs.push(crPoint(p0, p1, p2, p3, j / sub));
      }
    }
    /* 沿道距離 s を再計算 */
    var cum = [0];
    for (var k = 1; k <= segs.length; k++) {
      var a = segs[k - 1], b = segs[k % segs.length];
      var d = Math.hypot(b.x - a.x, b.z - a.z);
      totalU += d;
      cum.push(totalU);
    }
    /* 実世界20.8km相当へスケール */
    var SCALE = 20800 / totalU;
    var pts = segs.map(function (p) { return { x: p.x * SCALE, y: p.y, z: p.z * SCALE }; });
    var dist = cum.map(function (v) { return v * SCALE; });
    var lapLength = 20800;

    /* サンプル点ごとの接線方向（pts配列と対応。distは非均等なので
       trackDir(s) の弧長検索とは別に、幾何から直接求める） */
    var dirs = [];
    for (var d0 = 0; d0 < pts.length; d0++) {
      var qa = pts[(d0 - 1 + pts.length) % pts.length];
      var qb = pts[(d0 + 1) % pts.length];
      var vx = qb.x - qa.x, vz = qb.z - qa.z;
      var vl = Math.hypot(vx, vz) || 1;
      dirs.push({ x: vx / vl, z: vz / vl });
    }

    /* 累積距離から点/方向を返す */
    function trackPoint(s) {
      s = ((s % lapLength) + lapLength) % lapLength;
      var lo = 0, hi = dist.length - 1;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (dist[mid] <= s) lo = mid; else hi = mid; }
      var a = pts[lo], b = pts[hi % pts.length];
      var f = dist[hi] - dist[lo] > 0 ? (s - dist[lo]) / (dist[hi] - dist[lo]) : 0;
      return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        z: a.z + (b.z - a.z) * f,
      };
    }
    function trackDir(s) {
      var p1 = trackPoint(s - 1), p2 = trackPoint(s + 1);
      var len = Math.hypot(p2.x - p1.x, p2.z - p1.z) || 1;
      return { x: (p2.x - p1.x) / len, z: (p2.z - p1.z) / len };
    }

    /* 曲率（1/m単位）: 隣接サンプル間の角度変化 ÷ 区間長 */
    var curvature = [];
    for (var c = 0; c < pts.length; c++) {
      var q0 = pts[(c - 2 + pts.length) % pts.length], q1 = pts[c], q2 = pts[(c + 2) % pts.length];
      var v1 = { x: q1.x - q0.x, z: q1.z - q0.z };
      var v2 = { x: q2.x - q1.x, z: q2.z - q1.z };
      var l1 = Math.hypot(v1.x, v1.z) || 1;
      var l2 = Math.hypot(v2.x, v2.z) || 1;
      var cross = (v1.x * v2.z - v1.z * v2.x) / (l1 * l2);
      var dot = (v1.x * v2.x + v1.z * v2.z) / (l1 * l2);
      var ang = Math.atan2(cross, dot);
      var segLen = (l1 + l2) / 2 || 1;
      curvature.push(ang / segLen);
    }
    function curvatureAt(s) {
      s = ((s % lapLength) + lapLength) % lapLength;
      var lo = 0, hi = dist.length - 1;
      while (hi - lo > 1) { var m = (lo + hi) >> 1; if (dist[m] <= s) lo = m; else hi = m; }
      return curvature[lo];
    }

    /* 進行度 s と横オフセット → 世界座標 */
    function projectToTrack(s, lateral) {
      var p = trackPoint(s), d = trackDir(s);
      var nx = -d.z, nz = d.x;
      return { x: p.x + nx * lateral, y: p.y, z: p.z + nz * lateral };
    }

    /* 逆投影: 世界座標 → { s, lateral } */
    function toTrackCoords(x, z) {
      /* 大域的に近い区間を粗く探してから精査 */
      var bestS = 0, bestD = Infinity;
      var coarse = pts.length / 8 | 0;
      for (var i = 0; i < coarse; i++) {
        var si = (i / coarse) * lapLength;
        var p = trackPoint(si);
        var dd = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
        if (dd < bestD) { bestD = dd; bestS = si; }
      }
      var step = lapLength / pts.length;
      var s = bestS;
      for (var it = 0; it < 4; it++) {
        for (var d2 = -step; d2 <= step; d2 += step / 4) {
          var p2 = trackPoint(s + d2);
          var dd2 = (p2.x - x) * (p2.x - x) + (p2.z - z) * (p2.z - z);
          if (dd2 < bestD) { bestD = dd2; s = s + d2; }
        }
        step /= 3;
      }
      var pp = trackPoint(s);
      var dr = trackDir(s);
      var lateral = (x - pp.x) * (-dr.z) + (z - pp.z) * dr.x;
      return { s: ((s % lapLength) + lapLength) % lapLength, lateral: lateral };
    }

    var TRACK_HALF_W = 9;
    return {
      seed: seed,
      pts: pts,
      dirs: dirs,
      dist: dist,
      lapLength: lapLength,
      halfWidth: TRACK_HALF_W,
      corners: cp.map(function (p) { return p.corner; }),
      trackPoint: trackPoint,
      trackDir: trackDir,
      curvatureAt: curvatureAt,
      projectToTrack: projectToTrack,
      toTrackCoords: toTrackCoords,
      controlPoints: cp,
    };
  }

  /* ---------------- 車両物理 ---------------- */
  var MAXSPD = 62;   /* m/s ≈ 223km/h */
  var ACCEL = 17;
  var BRAKE = 30;
  var DRAG = 0.0045;

  function makeCarState(opts) {
    return {
      s: opts.s || 0,
      lateral: opts.lateral || 0,
      speed: 0,
      slip: 0,
      heading: 0,
      wheelSpin: 0,
      offroad: false,
    };
  }

  /* dt は秒。input: {throttle:0..1, brake:0..1, steer:-1..1} */
  function stepCar(car, track, input, dt) {
    var curvAbs = Math.abs(track.curvatureAt(car.s));
    /* コーナー速度上限: v = sqrt(横G / 曲率)（ニュル風：急弯で大きく減速） */
    var cornerLimit = curvAbs > 1e-5 ? Math.sqrt(8.5 / curvAbs) : MAXSPD;
    if (cornerLimit > MAXSPD) cornerLimit = MAXSPD;
    var target = MAXSPD * input.throttle;

    if (input.brake > 0) car.speed -= BRAKE * input.brake * dt;
    else if (input.throttle > 0) car.speed += ACCEL * (1 - car.speed / Math.max(target, 1)) * dt;
    else car.speed -= 4.5 * dt;

    /* コーナー限界超過で減衰（ユーザーがブレーキを踏まなければスピン減衰） */
    if (car.speed > cornerLimit) {
      car.speed -= (car.speed - cornerLimit) * 1.8 * dt;
    }
    /* オフコース減速 */
    car.offroad = Math.abs(car.lateral) > track.halfWidth;
    if (car.offroad) car.speed -= car.speed * 1.1 * dt;
    if (car.speed < 0) car.speed = Math.max(car.speed, -12);
    if (car.speed < 0.01 && car.speed > -0.01 && input.throttle === 0) car.speed = 0;

    /* 滑り角モデル: 旋回量でスリップ増加、直進で減衰 */
    var steerAmount = input.steer * Math.min(1, car.speed / 12) * dt * 1.4;
    car.slip += steerAmount - car.slip * (2.5 - Math.min(2, curvAbs * 200)) * dt;
    if (car.slip > 0.5) car.slip = 0.5;
    if (car.slip < -0.5) car.slip = -0.5;

    /* 進行度の積分。スリップ分だけ実効前進が鈍る */
    var eff = car.speed * (1 - Math.abs(car.slip) * 0.35);
    car.s += eff * dt;
    if (car.s >= track.lapLength) car.s -= track.lapLength;
    if (car.s < 0) car.s += track.lapLength;
    car.wheelSpin += (car.speed / 0.34) * dt;

    /* 横オフセットはステアで変化（= 曲がる） */
    var latRate = input.steer * car.speed * 0.55;
    car.lateral += latRate * dt;
    /* トラック中心への自然復帰（弱い） */
    car.lateral -= car.lateral * 0.4 * dt;
    var maxLat = track.halfWidth + 5;
    if (car.lateral > maxLat) car.lateral = maxLat;
    if (car.lateral < -maxLat) car.lateral = -maxLat;

    car.heading += steerAmount * 12;
    return car;
  }

  function toKmh(speed) { return Math.abs(speed) * 3.6; }

  /* ---------------- ラップ管理 ---------------- */
  function makeLapState(totalLaps) {
    return { lap: 1, totalLaps: totalLaps, started: false, lapStart: 0, best: Infinity, last: Infinity, times: [], finished: false };
  }
  function updateLaps(lapState, s, time) {
    if (lapState.finished) return lapState;
    if (!lapState.started) {
      if (s > 100) lapState.started = true;
      return lapState;
    }
    if (s < 50) {
      var t = time - lapState.lapStart;
      if (t > 10) {
        lapState.last = t;
        if (t < lapState.best) lapState.best = t;
        lapState.times.push(t);
        lapState.lap++;
        lapState.lapStart = time;
        if (lapState.lap > lapState.totalLaps) lapState.finished = true;
      }
    }
    return lapState;
  }

  /* ---------------- AI ---------------- */
  function makeAI(id, pace, seed) {
    return { id: id, pace: pace, seed: seed, phase: (seed % 97) / 97, targetLateral: 0, overtakeTimer: 0 };
  }
  /* AI入力を計算する（車線取り＋オーバーテイク） */
  function aiInput(ai, car, track, cars, time) {
    var curv = track.curvatureAt(car.s);
    var absCurv = Math.abs(curv);
    var lookAheadS = car.s + car.speed * 1.4;
    var curvAhead = track.curvatureAt(lookAheadS);
    var absAhead = Math.abs(curvAhead);
    var cornerLimit = absAhead > 1e-5 ? Math.sqrt(8.5 / absAhead) : MAXSPD;
    if (cornerLimit > MAXSPD) cornerLimit = MAXSPD;
    var desired = Math.min(MAXSPD * ai.pace, cornerLimit * ai.pace);
    var throttle = car.speed < desired ? Math.min(1, (desired - car.speed) / 6) : 0;
    var brake = car.speed > desired * 1.12 ? Math.min(1, (car.speed - desired) / 10) : 0;

    /* レーシングライン: 曲率の反対側へ寄る */
    var line = -Math.sign(curvAhead) * track.halfWidth * 0.55;
    if (Math.abs(line) < 1) line = 0;

    /* 前方車との距離 → オーバーテイク判定 */
    var steer = 0;
    var blocked = false;
    for (var i = 0; i < cars.length; i++) {
      var other = cars[i];
      if (other === car) continue;
      var ds = other.s - car.s;
      if (ds < -track.lapLength / 2) ds += track.lapLength;
      if (ds > track.lapLength / 2) ds -= track.lapLength;
      if (ds > 0 && ds < 18) {
        var dLat = other.lateral - car.lateral;
        if (Math.abs(dLat) < 4.5) {
          blocked = true;
          /* 空いている側へ寄る */
          var pass = dLat > 0 ? -5.5 : 5.5;
          line = pass;
          if (Math.abs(pass - car.lateral) < 4) throttle *= 1.05; /* 抜く */
        }
      }
      if (ds < 0 && ds > -14 && Math.abs(other.lateral - car.lateral) < 3.5) {
        /* 後ろに詰められた: 少し外へ */
        line = car.lateral > 0 ? -2 : 2;
      }
    }
    if (blocked) { ai.overtakeTimer = 2.2; }
    else ai.overtakeTimer = Math.max(0, ai.overtakeTimer - 0.016);

    var err = line - car.lateral;
    steer = Math.max(-1, Math.min(1, err / 7));

    /* pace に揺らぎを足して人間らしさ */
    var wobble = Math.sin(time * 0.31 + ai.phase * 6.28) * 0.05;
    throttle = Math.min(1, Math.max(0, throttle + wobble));
    return { throttle: throttle, brake: brake, steer: steer };
  }

  /* ---------------- 衝突解決 ---------------- */
  function resolveCollisions(cars, track) {
    for (var i = 0; i < cars.length; i++) {
      for (var j = i + 1; j < cars.length; j++) {
        var a = cars[i], b = cars[j];
        var ds = b.s - a.s;
        if (ds > track.lapLength / 2) ds -= track.lapLength;
        if (ds < -track.lapLength / 2) ds += track.lapLength;
        var dLat = b.lateral - a.lateral;
        var dsAbs = Math.abs(ds);
        var dLatAbs = Math.abs(dLat);
        if (dsAbs < 5.0 && dLatAbs < 2.6) {
          /* 軽く押し合い */
          var push = (2.6 - dLatAbs) / 2;
          var sign = dLat > 0 ? 1 : -1;
          a.lateral -= sign * push * 0.5;
          b.lateral += sign * push * 0.5;
          /* 速度もわずかに落とす（リアで触った感覚） */
          a.speed *= 0.985;
          b.speed *= 0.985;
          /* 横に寄りすぎたら戻す */
          var maxLat = track.halfWidth + 5;
          var cars2 = [a, b];
          for (var ci = 0; ci < cars2.length; ci++) {
            var c = cars2[ci];
            if (c.lateral > maxLat) c.lateral = maxLat;
            if (c.lateral < -maxLat) c.lateral = -maxLat;
          }
        }
      }
    }
    return cars;
  }

  /* ---------------- 順位計算 ---------------- */
  function standings(cars, lapLength) {
    return cars.map(function (c) { return c; }).sort(function (a, b) {
      return (b.lapCount * lapLength + b.s) - (a.lapCount * lapLength + a.s);
    });
  }

  return {
    makeTrack: makeTrack,
    makeCarState: makeCarState,
    stepCar: stepCar,
    makeAI: makeAI,
    aiInput: aiInput,
    resolveCollisions: resolveCollisions,
    makeLapState: makeLapState,
    updateLaps: updateLaps,
    standings: standings,
    toKmh: toKmh,
    mulberry32: mulberry32,
    MAXSPD: MAXSPD,
    ACCEL: ACCEL,
    BRAKE: BRAKE,
    CORNER_NAMES: CORNER_NAMES,
  };
});
