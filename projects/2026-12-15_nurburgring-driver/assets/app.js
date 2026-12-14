/* ニュルブルクリンク ドライバー体験 — ビュー層（Three.js r128 + WebAudio） */
(function () {
  'use strict';

  var THREE_URL = 'https://unpkg.com/three@0.128.0/build/three.min.js';
  var GLTF_LOADER_URL = 'https://unpkg.com/three@0.128.0/examples/js/loaders/GLTFLoader.js';
  var LOAD_TIMEOUT = 15000;

  var NC = window.NurbCore;
  var TOTAL_LAPS = 1;
  var AI_COUNT = 7;

  var scene, camera, renderer;
  var assets = {};
  var carMeshes = [];      /* { root, wheels:{FL,FR,RL,RR} } */
  var player = null;       /* 車両状態 */
  var cars = [];           /* 全車両状態（player含む） */
  var ais = [];
  var track = null;
  var state = 'boot';      /* boot / title / countdown / racing / finished / paused */
  var rafId = 0;
  var running = false;
  var raceTime = 0;
  var countdownT = 0;
  var lastFrame = 0;
  var lapState = null;
  var engineCtx = null;
  var engineNodes = null;
  var muted = false;
  var frameTimes = [];
  var dprScaled = false;
  var keys = {};
  var prevS = 0;

  function $(id) { return document.getElementById(id); }

  /* ---------- Three.js 遅延ロード ---------- */

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var timer = setTimeout(function () { s.remove(); reject(new Error('timeout: ' + src)); }, LOAD_TIMEOUT);
      s.src = src;
      s.onload = function () { clearTimeout(timer); resolve(); };
      s.onerror = function () { clearTimeout(timer); s.remove(); reject(new Error('load error: ' + src)); };
      document.head.appendChild(s);
    });
  }

  function ensureThree() {
    if (window.THREE && window.THREE.GLTFLoader) return Promise.resolve();
    return loadScript(THREE_URL).then(function () { return loadScript(GLTF_LOADER_URL); });
  }

  function fetchManifest() {
    return fetch('assets/models/manifest.json').then(function (r) {
      if (!r.ok) throw new Error('manifest HTTP ' + r.status);
      return r.json();
    });
  }

  function loadAsset(id) {
    return new Promise(function (resolve, reject) {
      new THREE.GLTFLoader().load('assets/models/' + id + '.gltf',
        function (g) { resolve(g.scene); },
        undefined,
        function () { reject(new Error('load failed: ' + id)); });
    });
  }

  /* ---------- シーン構築 ---------- */

  function yawOf(dir) { return Math.atan2(dir.x, dir.z); }

  function buildTrackMesh() {
    var pts = track.pts;
    var n = pts.length;
    var hw = track.halfWidth;
    var group = new THREE.Group();

    /* アスファルト本体 + 縁ストライプ（3本リボン） */
    var strips = [
      { w0: -hw, w1: -hw + 1.2, color0: 0xb8342c, color1: 0xdfe2e6 },
      { w0: -hw + 1.2, w1: hw - 1.2, color0: 0x3c4046, color1: 0x3c4046 },
      { w0: hw - 1.2, w1: hw, color0: 0xdfe2e6, color1: 0xb8342c },
    ];
    strips.forEach(function (st) {
      var pos = [], col = [], idx = [];
      for (var i = 0; i <= n; i++) {
        var p = pts[i % n];
        var d = track.dirs[i % n];
        var nx = -d.z, nz = d.x;
        var a = { x: p.x + nx * st.w0, z: p.z + nz * st.w0 };
        var b = { x: p.x + nx * st.w1, z: p.z + nz * st.w1 };
        pos.push(a.x, p.y, a.z, b.x, p.y, b.z);
        var stripe = (Math.floor(i / 12) % 2) === 0;
        var c0 = stripe ? st.color0 : st.color1;
        var r = ((c0 >> 16) & 255) / 255, g = ((c0 >> 8) & 255) / 255, bl = (c0 & 255) / 255;
        col.push(r, g, bl, r, g, bl);
        if (i < n) {
          var v = i * 2;
          idx.push(v, v + 1, v + 3, v, v + 3, v + 2);
        }
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      var mat = new THREE.MeshBasicMaterial({ vertexColors: true });
      group.add(new THREE.Mesh(geo, mat));
    });

    /* 路肩スカート（簡易盛土） */
    var minY = -6;
    var skirtPos = [], skirtIdx = [];
    for (var i = 0; i <= n; i++) {
      var p = pts[i % n];
      var d = track.dirs[i % n];
      var nx = -d.z, nz = d.x;
      for (var side = -1; side <= 1; side += 2) {
        var base = i * 4 + (side < 0 ? 0 : 2);
        var e = { x: p.x + nx * side * (hw + 2.5), z: p.z + nz * side * (hw + 2.5) };
        skirtPos.push(e.x, p.y, e.z, e.x, minY, e.z);
      }
      if (i < n) {
        var v = i * 4;
        skirtIdx.push(v, v + 1, v + 5, v, v + 5, v + 4, v + 2, v + 7, v + 3, v + 2, v + 6, v + 7);
      }
    }
    var skirtGeo = new THREE.BufferGeometry();
    skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
    skirtGeo.setIndex(skirtIdx);
    skirtGeo.computeVertexNormals();
    group.add(new THREE.Mesh(skirtGeo, new THREE.MeshLambertMaterial({ color: 0x33502f, side: THREE.DoubleSide })));

    scene.add(group);
  }

  function buildGround() {
    var minY = -6;
    var geo = new THREE.PlaneGeometry(14000, 14000);
    var mat = new THREE.MeshLambertMaterial({ color: 0x27401f });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = minY - 0.5;
    scene.add(mesh);
  }

  /* モデルからジオメトリ＋マテリアルを取り出す（InstancedMesh用） */
  function extractNodes(root, names) {
    var out = {};
    root.traverse(function (o) {
      if (o.isMesh && names.indexOf(o.name) >= 0 && !out[o.name]) out[o.name] = o;
    });
    return out;
  }

  function buildInstances(template, names, transforms) {
    var nodes = extractNodes(template, names);
    var list = [];
    names.forEach(function (nm) {
      var node = nodes[nm];
      if (!node) return;
      var geo = node.geometry;
      var inst = new THREE.InstancedMesh(geo, node.material, transforms.length);
      var m = new THREE.Matrix4();
      var q = new THREE.Quaternion();
      var sc = new THREE.Vector3(1, 1, 1);
      transforms.forEach(function (tr, i) {
        q.setFromEuler(new THREE.Euler(0, tr.yaw, 0));
        m.compose(new THREE.Vector3(tr.x, tr.y, tr.z), q, sc);
        inst.setMatrixAt(i, m);
      });
      inst.instanceMatrix.needsUpdate = true;
      scene.add(inst);
      list.push(inst);
    });
    return list;
  }

  function buildProps() {
    var n = track.pts.length;
    var step = track.lapLength / n;

    /* ガードレール: 両側 14m間隔 */
    var railT = [];
    for (var s = 0; s < track.lapLength; s += 14) {
      for (var side = -1; side <= 1; side += 2) {
        var p = track.projectToTrack(s, side * (track.halfWidth + 2.2));
        var d = track.trackDir(s);
        railT.push({ x: p.x, y: p.y, z: p.z, yaw: yawOf(d) });
      }
    }
    buildInstances(assets.barrier, ['Rail', 'Post'], railT);

    /* 樹木 */
    var treeT = [];
    for (var s2 = 60; s2 < track.lapLength; s2 += 85) {
      for (var side2 = -1; side2 <= 1; side2 += 2) {
        if ((Math.floor(s2 / 85) + (side2 > 0 ? 1 : 0)) % 2 === 0) continue;
        var off = 22 + ((s2 * 7 + (side2 > 0 ? 31 : 0)) % 46);
        var tr = track.projectToTrack(s2, side2 * off);
        treeT.push({ x: tr.x, y: tr.y - 0.5, z: tr.z, yaw: yawOf(track.trackDir(s2)) });
      }
    }
    buildInstances(assets.tree, ['Trunk', 'Leaf'], treeT);

    /* スタートゲート */
    var g0 = track.trackPoint(0), d0 = track.trackDir(0);
    var gantry = assets.gantry.clone();
    gantry.position.set(g0.x, g0.y, g0.z);
    gantry.rotation.y = yawOf(d0);
    scene.add(gantry);

    /* グランドスタンド ×3（スタート付近） */
    [220, 560, 900].forEach(function (s3, i) {
      var p = track.projectToTrack(s3, -(track.halfWidth + 26));
      var st = assets.grandstand.clone();
      st.position.set(p.x, p.y - 0.5, p.z);
      st.rotation.y = yawOf(track.trackDir(s3)) + Math.PI;
      scene.add(st);
    });
  }

  function makeCarObject(modelId, colorHex) {
    var root = assets[modelId].clone();
    /* ボディ色を個別に */
    var paint = 0xd0312d;
    var c = new THREE.Color(colorHex);
    root.traverse(function (o) {
      if (o.isMesh && o.material && o.material.name === 'Paint') {
        o.material = o.material.clone();
        o.material.color.copy(c);
      }
    });
    var wheels = {};
    root.traverse(function (o) {
      if (o.name && o.name.indexOf('Wheel_') === 0) wheels[o.name.split('_')[1]] = o;
    });
    scene.add(root);
    return { root: root, wheels: wheels };
  }

  function buildScene() {
    var canvas = $('stage3d');
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9db8d4);
    scene.fog = new THREE.Fog(0x9db8d4, 180, 1600);

    camera = new THREE.PerspectiveCamera(62, canvas.clientWidth / Math.max(canvas.clientHeight, 1), 0.3, 4000);

    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    } catch (e) {
      showError('WebGL初期化に失敗しました。ブラウザ設定をご確認ください。');
      throw e;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    renderer.outputEncoding = THREE.sRGBEncoding;

    scene.add(new THREE.HemisphereLight(0xcfe0f0, 0x2a3a24, 0.85));
    var sun = new THREE.DirectionalLight(0xfff2d8, 0.9);
    sun.position.set(-600, 800, 400);
    scene.add(sun);

    buildGround();
    buildTrackMesh();
    buildProps();
  }

  /* ---------- レース初期化 ---------- */

  function initRace() {
    var manifest = assets.manifest;
    /* 既存車を除去 */
    carMeshes.forEach(function (cm) { scene.remove(cm.root); });
    carMeshes = [];
    cars = [];
    ais = [];

    var grid = [];
    for (var i = 0; i < manifest.cars.length; i++) {
      grid.push({ s: 40 + (AI_COUNT - i) * 11, lateral: (i % 2 === 0 ? 3.2 : -3.2) });
    }
    /* player は最後尾 */
    manifest.cars.forEach(function (c, i) {
      var g = grid[i];
      var st = NC.makeCarState({ s: g.s, lateral: g.lateral });
      st.speed = 0;
      st.lapCount = 0;
      st.id = c.id;
      st.label = c.label;
      st.color = c.color;
      st.role = c.role;
      st.pace = c.role === 'ai' ? c.pace : 1.0;
      st.finishTime = null;
      cars.push(st);
      var mesh = makeCarObject(c.model, c.color);
      carMeshes.push(mesh);
      if (c.role === 'ai') ais.push(NC.makeAI(c.id, c.pace, 100 + i * 13));
    });
    player = cars[0];
    prevS = player.s;

    lapState = NC.makeLapState(TOTAL_LAPS);
    raceTime = 0;
  }

  function placeCar(stateObj, mesh, dt) {
    var p = track.projectToTrack(stateObj.s, stateObj.lateral);
    var d = track.trackDir(stateObj.s);
    mesh.root.position.set(p.x, p.y, p.z);
    var yaw = yawOf(d) - stateObj.slip * 1.6;
    mesh.root.rotation.y = yaw;
    var spin = (stateObj.speed / 0.34) * dt;
    ['FL', 'FR', 'RL', 'RR'].forEach(function (k) {
      var w = mesh.wheels[k];
      if (!w) return;
      w.rotation.x += spin;
      if ((k === 'FL' || k === 'FR') && stateObj.steerVis !== undefined) {
        w.rotation.y = stateObj.steerVis * 0.38;
      }
    });
  }

  /* ---------- 音声 ---------- */

  function initAudio() {
    if (engineCtx) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      engineCtx = new Ctx();
      var master = engineCtx.createGain();
      master.gain.value = 0.5;
      master.connect(engineCtx.destination);

      var eng1 = engineCtx.createOscillator();
      eng1.type = 'sawtooth';
      var eng2 = engineCtx.createOscillator();
      eng2.type = 'square';
      var engGain = engineCtx.createGain();
      engGain.gain.value = 0.0;
      var engFilter = engineCtx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 900;
      eng1.connect(engGain); eng2.connect(engGain);
      engGain.connect(engFilter); engFilter.connect(master);
      eng1.start(); eng2.start();

      /* 風切りノイズ */
      var len = engineCtx.sampleRate * 2;
      var buf = engineCtx.createBuffer(1, len, engineCtx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      var wind = engineCtx.createBufferSource();
      wind.buffer = buf; wind.loop = true;
      var windGain = engineCtx.createGain();
      windGain.gain.value = 0;
      var windFilter = engineCtx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 500;
      wind.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
      wind.start();

      engineNodes = { master: master, eng1: eng1, eng2: eng2, engGain: engGain, windGain: windGain };
    } catch (e) { engineCtx = null; }
  }

  function updateAudio() {
    if (!engineNodes) return;
    var spd = player ? Math.abs(player.speed) : 0;
    var th = player && keysUp() ? 1 : 0.4;
    var pitch = 55 + (spd / NC.MAXSPD) * 180;
    var t = engineCtx.currentTime;
    engineNodes.eng1.frequency.setTargetAtTime(pitch, t, 0.05);
    engineNodes.eng2.frequency.setTargetAtTime(pitch * 2.01, t, 0.05);
    var vol = state === 'racing' ? 0.05 + th * 0.1 + (spd / NC.MAXSPD) * 0.08 : 0.0;
    engineNodes.engGain.gain.setTargetAtTime(vol, t, 0.1);
    engineNodes.windGain.gain.setTargetAtTime(state === 'racing' ? (spd / NC.MAXSPD) * 0.06 : 0, t, 0.15);
    engineNodes.master.gain.setTargetAtTime(muted ? 0 : 0.5, t, 0.05);
  }

  function keysUp() { return !!(keys['ArrowUp'] || keys['KeyW']); }

  /* ---------- HUD ---------- */

  var mmCtx = null;
  var mmScale = 1, mmOffX = 0, mmOffZ = 0;

  function initMinimap() {
    var xs = track.pts.map(function (p) { return p.x; });
    var zs = track.pts.map(function (p) { return p.z; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var minZ = Math.min.apply(null, zs), maxZ = Math.max.apply(null, zs);
    var size = 200, pad = 12;
    mmScale = (size - pad * 2) / Math.max(maxX - minX, maxZ - minZ);
    mmOffX = (minX + maxX) / 2;
    mmOffZ = (minZ + maxZ) / 2;
    mmCtx = $('minimap').getContext('2d');
  }

  function mmXY(x, z) {
    return [100 + (x - mmOffX) * mmScale, 100 + (z - mmOffZ) * mmScale];
  }

  function drawMinimap() {
    if (!mmCtx) return;
    mmCtx.clearRect(0, 0, 200, 200);
    mmCtx.strokeStyle = 'rgba(180,200,230,0.75)';
    mmCtx.lineWidth = 2;
    mmCtx.beginPath();
    for (var i = 0; i < track.pts.length; i += 8) {
      var xy = mmXY(track.pts[i].x, track.pts[i].z);
      if (i === 0) mmCtx.moveTo(xy[0], xy[1]); else mmCtx.lineTo(xy[0], xy[1]);
    }
    mmCtx.closePath();
    mmCtx.stroke();
    var sp = mmXY(track.trackPoint(0).x, track.trackPoint(0).z);
    mmCtx.fillStyle = '#ffd76a';
    mmCtx.fillRect(sp[0] - 2, sp[1] - 2, 4, 4);
    cars.forEach(function (c) {
      var p = track.projectToTrack(c.s, c.lateral);
      var xy = mmXY(p.x, p.z);
      mmCtx.fillStyle = c === player ? '#ffffff' : (c.color || '#888');
      mmCtx.beginPath();
      mmCtx.arc(xy[0], xy[1], c === player ? 3.5 : 2.5, 0, Math.PI * 2);
      mmCtx.fill();
    });
  }

  function cornerAt(s) {
    var n = track.controlPoints.length;
    var seg = track.lapLength / n;
    var idx = Math.round(s / seg) % n;
    var dist = Math.abs(s - idx * seg);
    if (dist > seg * 0.5) return '';
    var curv = Math.abs(track.curvatureAt(s));
    if (curv < 0.004) return '';
    return track.corners[idx] || '';
  }

  function fmtTime(t) {
    if (!isFinite(t)) return '--:--.-';
    var m = Math.floor(t / 60);
    var sec = t - m * 60;
    return m + ':' + (sec < 10 ? '0' : '') + sec.toFixed(1);
  }

  function updateHUD() {
    $('hud-speed').textContent = Math.round(NC.toKmh(player.speed));
    var order = NC.standings(cars, track.lapLength);
    var pos = order.indexOf(player) + 1;
    $('hud-pos').textContent = pos;
    $('hud-time').textContent = fmtTime(raceTime);
    $('hud-corner').textContent = cornerAt(player.s);
    $('hud-offroad').classList.toggle('hidden', !player.offroad);
    drawMinimap();
  }

  /* ---------- 入力 ---------- */

  function onKeyDown(e) {
    keys[e.code] = true;
    if (e.code === 'KeyM') { muted = !muted; }
    if (e.code === 'KeyP') { togglePause(); }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
  }
  function onKeyUp(e) { keys[e.code] = false; }

  function playerInput() {
    var th = (keys['ArrowUp'] || keys['KeyW']) ? 1 : 0;
    var br = (keys['ArrowDown'] || keys['KeyS']) ? 1 : 0;
    var st = 0;
    if (keys['ArrowLeft'] || keys['KeyA']) st += 1;
    if (keys['ArrowRight'] || keys['KeyD']) st -= 1;
    var pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (var i = 0; i < pads.length; i++) {
      var p = pads[i];
      if (!p) continue;
      if (p.buttons[7] && p.buttons[7].value > 0.05) th = p.buttons[7].value;
      if (p.buttons[6] && p.buttons[6].value > 0.05) br = p.buttons[6].value;
      var ax = p.axes[0] || 0;
      if (Math.abs(ax) > 0.12) st = -ax;
      break;
    }
    return { throttle: th, brake: br, steer: st };
  }

  /* ---------- 進行 ---------- */

  function stepRace(dt) {
    raceTime += dt;
    var pin = playerInput();
    player.steerVis = pin.steer;
    NC.stepCar(player, track, pin, dt);
    NC.updateLaps(lapState, player.s, raceTime);

    if (player.s < 60 && prevS > track.lapLength - 200 && !lapState.finished) {
      player.lapCount++;
      if (player.lapCount >= TOTAL_LAPS && player.finishTime === null) player.finishTime = raceTime;
    }
    prevS = player.s;

    for (var i = 0; i < ais.length; i++) {
      var car = cars[i + 1];
      var inp = NC.aiInput(ais[i], car, track, cars, raceTime);
      car.steerVis = inp.steer;
      NC.stepCar(car, track, inp, dt);
      if (car.s < 60 && car.lastS > track.lapLength - 200) car.lapCount++;
      car.lastS = car.s;
    }
    NC.resolveCollisions(cars, track);

    if (lapState.finished && state === 'racing') {
      state = 'finished';
      showResults();
    }
  }

  function updateCamera() {
    var back = 9 + player.speed * 0.09;
    var cp = track.projectToTrack(player.s - back, player.lateral * 0.6);
    var carP = track.projectToTrack(player.s, player.lateral);
    var carD = track.trackDir(player.s);
    var look = new THREE.Vector3(carP.x - carD.x * 6, carP.y + 1.4, carP.z - carD.z * 6);
    camera.position.set(cp.x, cp.y + 3.4 + player.speed * 0.012, cp.z);
    camera.lookAt(look);
    var fov = 62 + (player.speed / NC.MAXSPD) * 16;
    camera.fov += (fov - camera.fov) * 0.08;
    camera.updateProjectionMatrix();
  }

  function togglePause() {
    if (state === 'racing') { state = 'paused'; $('paused').classList.remove('hidden'); }
    else if (state === 'paused') { state = 'racing'; $('paused').classList.add('hidden'); lastFrame = performance.now(); }
  }

  /* ---------- 画面遷移 ---------- */

  function showError(msg) {
    $('loading').classList.remove('hidden');
    $('loading-msg').textContent = msg;
    $('retry-btn').classList.remove('hidden');
  }

  function startCountdown() {
    $('title-screen').classList.add('hidden');
    $('results').classList.add('hidden');
    $('countdown').classList.remove('hidden');
    $('hud').classList.remove('hidden');
    initRace();
    state = 'countdown';
    countdownT = 3.6;
    initAudio();
    if (engineCtx && engineCtx.state === 'suspended') engineCtx.resume();
  }

  function showResults() {
    var order = NC.standings(cars, track.lapLength);
    var pos = order.indexOf(player) + 1;
    $('result-title').textContent = pos === 1 ? '優勝！' : pos + '位で完走';
    var rows = $('result-rows');
    rows.innerHTML = '';
    var leadS = order[0].lapCount * track.lapLength + order[0].s;
    order.forEach(function (c, i) {
      var row = document.createElement('div');
      row.className = 'row' + (c === player ? ' me' : '');
      var prog = c.lapCount * track.lapLength + c.s;
      var gap = c === player && player.finishTime !== null
        ? fmtTime(player.finishTime)
        : '-' + Math.max(0, (leadS - prog)).toFixed(0) + 'm';
      row.innerHTML = '<span class="rk">' + (i + 1) + '</span>' +
        '<span class="nm">' + c.label + '</span>' +
        '<span class="tm">' + (c.finishTime !== null ? fmtTime(c.finishTime) : '') + '</span>' +
        '<span class="gap">' + gap + '</span>';
      rows.appendChild(row);
    });
    /* ベストタイム保存 */
    if (player.finishTime !== null) {
      try {
        var best = parseFloat(localStorage.getItem('nurburgring-best'));
        if (!isFinite(best) || player.finishTime < best) {
          localStorage.setItem('nurburgring-best', String(player.finishTime));
        }
      } catch (e) { /* 保存失敗は無視 */ }
      $('title-best').classList.remove('hidden');
      var b = parseFloat(localStorage.getItem('nurburgring-best'));
      $('title-best').textContent = 'ベストタイム: ' + fmtTime(isFinite(b) ? b : player.finishTime);
    }
    $('results').classList.remove('hidden');
    $('hud').classList.add('hidden');
  }

  /* ---------- メインループ ---------- */

  function frame(now) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    var dt = Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;
    if (dt <= 0) return;

    if (state === 'countdown') {
      countdownT -= dt;
      var num = Math.ceil(countdownT - 0.6);
      $('countdown-num').textContent = num > 0 ? num : 'GO!';
      if (countdownT <= 0) {
        $('countdown').classList.add('hidden');
        state = 'racing';
      }
    } else if (state === 'racing') {
      stepRace(dt);
    }

    if (state === 'countdown' || state === 'racing' || state === 'finished') {
      cars.forEach(function (c, i) { placeCar(c, carMeshes[i], dt); });
      updateCamera();
    }

    if (state === 'racing') updateHUD();
    updateAudio();

    /* 簡易画質自動調整 */
    frameTimes.push(dt);
    if (frameTimes.length > 120) {
      frameTimes.shift();
      if (!dprScaled && frameTimes.length === 120) {
        var avg = frameTimes.reduce(function (a, b) { return a + b; }, 0) / frameTimes.length;
        if (avg > 0.04 && !dprScaled) {
          renderer.setPixelRatio(1);
          dprScaled = true;
        }
      }
    }
    renderer.render(scene, camera);
  }

  function onResize() {
    if (!renderer) return;
    var canvas = $('stage3d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    camera.aspect = window.innerWidth / Math.max(window.innerHeight, 1);
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  function onResizeWrapper() { onResize(); }

  /* ---------- 起動 ---------- */

  function boot() {
    $('retry-btn').addEventListener('click', function () {
      $('retry-btn').classList.add('hidden');
      $('loading-msg').textContent = 'アセットを読み込み中…';
      boot();
    });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', onResizeWrapper);
    window.addEventListener('blur', function () { if (state === 'racing') togglePause(); });

    ensureThree()
      .then(fetchManifest)
      .then(function (m) {
        assets.manifest = m;
        var ids = ['gantry', 'grandstand', 'barrier', 'tree'];
        m.cars.forEach(function (c) { if (ids.indexOf(c.model) < 0) ids.push(c.model); });
        return Promise.all(ids.map(function (id) {
          return loadAsset(id).then(function (o) { assets[id] = o; });
        }));
      })
      .then(function () {
        track = NC.makeTrack(42);
        buildScene();
        initMinimap();
        $('loading').classList.add('hidden');
        $('title-screen').classList.remove('hidden');
        try {
          var best = parseFloat(localStorage.getItem('nurburgring-best'));
          if (isFinite(best)) {
            $('title-best').classList.remove('hidden');
            $('title-best').textContent = 'ベストタイム: ' + fmtTime(best);
          }
        } catch (e) { /* 無視 */ }
        state = 'title';
        running = true;
        lastFrame = performance.now();
        rafId = requestAnimationFrame(frame);
      })
      .catch(function (err) {
        showError('読み込みに失敗しました: ' + (err && err.message ? err.message : 'unknown'));
      });

    $('start-btn').addEventListener('click', startCountdown);
    $('again-btn').addEventListener('click', startCountdown);
  }

  boot();
})();
