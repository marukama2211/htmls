/* K-POP LIVE 3D TOUR — ビュー層（Three.js r128 + WebAudioライブサウンド） */
(function () {
  'use strict';

  var THREE_URL = 'https://unpkg.com/three@0.128.0/build/three.min.js';
  var GLTF_LOADER_URL = 'https://unpkg.com/three@0.128.0/examples/js/loaders/GLTFLoader.js';
  var LOAD_TIMEOUT = 15000;
  var CROWD_COUNT = 600;

  var SC = window.ShowCore;

  var scene, camera, renderer;
  var assets = {};
  var idols = [];
  var crowdOrbs = null;
  var crowdBodies = null;
  var fixtureMats = [];
  var orbMat = null;
  var screenCtx = null;
  var screenTex = null;
  var screenMat = null;
  var spot = null;
  var fireworks = null;
  var fwGeo = null;
  var running = false;
  var rafId = 0;
  var showTime = 0;
  var playing = false;
  var lastFrame = 0;
  var lastSegmentIndex = -1;

  /* ---------- 汎用 ---------- */

  function $(id) { return document.getElementById(id); }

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

  /* ---------- アセット読み込み ---------- */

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
        function (err) { reject(new Error('load failed: ' + id)); });
    });
  }

  function loadAll(manifest) {
    var ids = manifest.assets.map(function (a) { return a.id; });
    return Promise.all(ids.map(function (id) {
      return loadAsset(id).then(function (obj) { assets[id] = obj; });
    }));
  }

  /* ---------- シーン構築 ---------- */

  function findNodes(root, prefix) {
    var out = [];
    root.traverse(function (o) { if (o.name && o.name.indexOf(prefix) === 0) out.push(o); });
    return out;
  }

  function findNode(root, prefix) {
    var list = findNodes(root, prefix);
    return list.length ? list[0] : null;
  }

  function buildScene() {
    var canvas = $('stage3d');
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x06060c);
    scene.fog = new THREE.Fog(0x06060c, 40, 110);

    camera = new THREE.PerspectiveCamera(50, canvas.clientWidth / Math.max(canvas.clientHeight, 1), 0.1, 200);

    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);

    scene.add(new THREE.HemisphereLight(0x35304a, 0x0a0a10, 0.55));
    var fill = new THREE.DirectionalLight(0x8f8fb0, 0.25);
    fill.position.set(6, 12, 10);
    scene.add(fill);

    /* 会場 */
    scene.add(assets.stadium);
    scene.add(assets.stage);
    scene.add(assets.truss);

    /* スピーカー×2 */
    [13, -13].forEach(function (x) {
      var sp = assets.speaker.clone();
      sp.position.set(x, 0, -11.5);
      sp.rotation.y = x > 0 ? -0.5 : 0.5;
      scene.add(sp);
    });

    /* スクリーン（CanvasTexture） */
    var panel = findNode(assets.screen, 'Panel');
    var cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 320;
    screenCtx = cv.getContext('2d');
    screenTex = new THREE.CanvasTexture(cv);
    if (panel) {
      panel.material = new THREE.MeshBasicMaterial({ map: screenTex });
      screenMat = panel.material;
    }
    scene.add(assets.screen);
    drawScreen('LUMINA', '#1a1030');

    /* アイドル×5（衣装色を個別に差し替え） */
    var costumeColors = [0xf273a8, 0x6fc3f7, 0x8ee6b8, 0xf7d774, 0xc39bf7];
    for (var i = 0; i < SC.IDOL_COUNT; i++) {
      var m = assets.idol.clone(true);
      m.traverse(function (o) {
        if (o.isMesh && o.material && o.material.name === 'Costume') {
          o.material = o.material.clone();
        }
      });
      var costume = findNode(m, 'Costume');
      if (costume && costume.material) costume.material.color.setHex(costumeColors[i]);
      scene.add(m);
      idols.push(m);
    }

    /* 観客ペンライト（インスタンス） */
    var stick = assets.lightstick;
    var bodyGeo = findNode(stick, 'Body');
    var orbNode = findNode(stick, 'Orb');
    var spots = SC.makeCrowd(CROWD_COUNT);
    var m4 = new THREE.Matrix4();
    if (bodyGeo && orbNode) {
      var bodyMeshNode = findNodes(stick, 'Body').filter(function (n) { return n.isMesh; })[0];
      var orbMeshNode = findNodes(stick, 'Orb').filter(function (n) { return n.isMesh; })[0];
      if (bodyMeshNode && orbMeshNode) {
        crowdBodies = new THREE.InstancedMesh(bodyMeshNode.geometry, bodyMeshNode.material, spots.length);
        orbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        crowdOrbs = new THREE.InstancedMesh(orbMeshNode.geometry, orbMat, spots.length);
        for (var k = 0; k < spots.length; k++) {
          var p = spots[k];
          m4.makeTranslation(p[0], p[1], p[2]);
          crowdBodies.setMatrixAt(k, m4);
          crowdOrbs.setMatrixAt(k, m4);
          crowdOrbs.setColorAt(k, new THREE.Color(0xff5f8f));
        }
        scene.add(crowdBodies);
        scene.add(crowdOrbs);
      }
    }

    /* 照明フィクスチャ（発光材質を共有してビートで色替え） */
    var fixtureMeshes = findNodes(assets.truss, 'Fixture').filter(function (n) { return n.isMesh; });
    fixtureMeshes.forEach(function (n) {
      n.material = new THREE.MeshBasicMaterial({ color: 0x2a2a33 });
      fixtureMats.push(n.material);
    });

    /* 追従スポットライト */
    spot = new THREE.SpotLight(0xffe8f4, 1.2, 60, 0.35, 0.5, 1.2);
    spot.position.set(0, 10.5, -6);
    spot.target.position.set(0, 1.5, 0);
    scene.add(spot);
    scene.add(spot.target);

    /* 花火（Points） */
    var MAX_FW = 1200;
    fwGeo = new THREE.BufferGeometry();
    fwGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_FW * 3), 3));
    fwGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX_FW * 3), 3));
    fireworks = new THREE.Points(fwGeo, new THREE.PointsMaterial({
      size: 0.45, vertexColors: true, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    }));
    fireworks.frustumCulled = false;
    scene.add(fireworks);
  }

  function drawScreen(text, bg) {
    if (!screenCtx) return;
    var w = screenCtx.canvas.width, h = screenCtx.canvas.height;
    screenCtx.fillStyle = bg;
    screenCtx.fillRect(0, 0, w, h);
    screenCtx.fillStyle = 'rgba(255,255,255,0.95)';
    screenCtx.font = 'bold 92px "Segoe UI", sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.textBaseline = 'middle';
    screenCtx.fillText(text, w / 2, h / 2);
    screenCtx.strokeStyle = 'rgba(255,255,255,0.25)';
    screenCtx.lineWidth = 6;
    screenCtx.strokeRect(20, 20, w - 40, h - 40);
    if (screenTex) screenTex.needsUpdate = true;
  }

  function hexToRgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /* ---------- フレーム更新 ---------- */

  function updateFrame(state) {
    var cam = state.camera;
    camera.position.set(cam.pos[0], cam.pos[1], cam.pos[2]);
    camera.lookAt(cam.look[0], cam.look[1], cam.look[2]);
    if (Math.abs(camera.fov - cam.fov) > 0.1) {
      camera.fov = cam.fov;
      camera.updateProjectionMatrix();
    }

    for (var i = 0; i < idols.length; i++) {
      var st = state.idols[i];
      idols[i].position.set(st.x, st.y, st.z);
      idols[i].rotation.y = st.rotY;
    }

    if (state.segmentIndex !== lastSegmentIndex) {
      lastSegmentIndex = state.segmentIndex;
      drawScreen(state.screenText, state.screenColor);
      $('hud-song').textContent = state.segmentName;
    }

    /* 照明フィクスチャ: セグメント色をビートで交互に */
    var cols = state.lightColors;
    for (var f = 0; f < fixtureMats.length; f++) {
      var c = hexToRgb(cols[f % cols.length]);
      fixtureMats[f].color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255);
    }

    /* スポットライト: センターのアイドルを追う */
    var center = state.idols[0];
    spot.target.position.set(center.x, 1.5, center.z);
    spot.intensity = state.spotIntensity * 1.6;

    /* 観客ペンライト: 色相波 */
    if (crowdOrbs) {
      var hue = state.crowdHue;
      var col = new THREE.Color().setHSL(hue, 0.85, 0.6);
      for (var k = 0; k < crowdOrbs.count; k++) {
        crowdOrbs.setColorAt(k, col);
      }
      if (crowdOrbs.instanceColor) crowdOrbs.instanceColor.needsUpdate = true;
    }

    /* 花火 */
    var posAttr = fwGeo.attributes.position;
    var colAttr = fwGeo.attributes.color;
    var n = Math.min(state.fireworks.length, posAttr.count);
    for (var j = 0; j < n; j++) {
      var p = state.fireworks[j];
      posAttr.setXYZ(j, p.x, p.y, p.z);
      var pc = hexToRgb(p.color);
      colAttr.setXYZ(j, pc[0] / 255, pc[1] / 255, pc[2] / 255);
    }
    for (var j2 = n; j2 < posAttr.count; j2++) {
      posAttr.setXYZ(j2, 0, -100, 0);
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  function tick() {
    if (!running) return;
    rafId = requestAnimationFrame(tick);
    var now = performance.now();
    var dt = Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;
    if (playing) {
      showTime += dt;
      if (showTime >= SC.SHOW_DURATION) {
        showTime = SC.SHOW_DURATION;
        setPlaying(false);
      }
    }
    updateFrame(SC.sampleShow(showTime));
    var bar = $('progress-bar');
    bar.style.width = (showTime / SC.SHOW_DURATION * 100).toFixed(2) + '%';
    var mm = Math.floor(showTime / 60), ss = Math.floor(showTime % 60);
    $('time-now').textContent = mm + ':' + (ss < 10 ? '0' : '') + ss;
    if (renderer) renderer.render(scene, camera);
  }

  /* ---------- WebAudio ライブサウンド ---------- */

  var AudioEngine = (function () {
    var ctx = null;
    var master = null;
    var noiseBuf = null;
    var nextBeat = 0;
    var schedTimer = 0;

    function init() {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
      var len = ctx.sampleRate * 0.5;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return true;
    }

    function tone(freq, t0, dur, type, vol, dest) {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g); g.connect(dest || master);
      o.start(t0); o.stop(t0 + dur + 0.05);
    }

    function noise(t0, dur, vol, hp) {
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      var f = ctx.createBiquadFilter();
      f.type = 'highpass'; f.frequency.value = hp;
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t0); src.stop(t0 + dur + 0.05);
    }

    function kick(t0) {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.frequency.setValueAtTime(150, t0);
      o.frequency.exponentialRampToValueAtTime(42, t0 + 0.14);
      g.gain.setValueAtTime(0.9, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + 0.35);
    }

    /* セグメントごとのコード進行（半音階度数） */
    var PROGS = {
      opening: [0, -4, -7, -2],
      song1: [0, 5, 7, 5],
      song2: [-3, 2, -5, 0],
      song3: [4, -1, -3, 2],
      ment: [0, 5, -2, 5],
      song4: [0, 3, 5, 7],
      ending: [0, 5, 7, 12],
    };

    function noteHz(semi) { return 220 * Math.pow(2, semi / 12); }

    function scheduleBeat(seg, beatTime, beatInBar, bar) {
      var prog = PROGS[seg.id] || PROGS.opening;
      var root = noteHz(prog[bar % prog.length] - 12);
      if (seg.id === 'ment') {
        if (beatInBar === 0) tone(root, beatTime, 1.2, 'sine', 0.12);
        return;
      }
      kick(beatTime);
      if (beatInBar % 2 === 1) noise(beatTime, 0.16, 0.32, 1800);
      noise(beatTime + seg.bpm / 60 / 2, 0.05, 0.12, 6000);
      tone(root, beatTime, 0.22, 'triangle', 0.28);
      if (beatInBar === 0) {
        for (var h = 0; h < 3; h++) {
          tone(root * Math.pow(2, h) * 2, beatTime, 1.6, 'sawtooth', 0.05);
        }
      }
    }

    function scheduler() {
      if (!playing) return;
      var seg = SC.segmentAt(showTime).seg;
      var spb = 60 / seg.bpm;
      var while_ = ctx.currentTime + 0.35;
      while (nextBeat < while_) {
        var tRel = nextBeat - ctx.currentTime + showTime;
        if (tRel >= 0 && tRel < SC.SHOW_DURATION) {
          var st = SC.segmentAt(tRel);
          var beatInSeg = Math.floor((tRel - st.seg.t0) / (60 / st.seg.bpm));
          scheduleBeat(st.seg, nextBeat, beatInSeg % 4, Math.floor(beatInSeg / 4));
        }
        nextBeat += 60 / st.seg.bpm;
      }
    }

    function start() {
      if (!ctx && !init()) return;
      if (ctx.state === 'suspended') ctx.resume();
      nextBeat = ctx.currentTime + 0.05;
      clearInterval(schedTimer);
      schedTimer = setInterval(scheduler, 90);
    }

    function stop() {
      clearInterval(schedTimer);
    }

    return { start: start, stop: stop };
  })();

  /* ---------- UI ---------- */

  function setPlaying(v) {
    playing = v;
    if (v) AudioEngine.start();
    else AudioEngine.stop();
  }

  function showLoading(msg) {
    $('loading').classList.remove('hidden');
    $('loading-msg').textContent = msg;
    $('retry-btn').classList.add('hidden');
  }

  function hideLoading() { $('loading').classList.add('hidden'); }

  function showError(msg) {
    $('loading').classList.remove('hidden');
    $('loading-msg').textContent = msg;
    $('retry-btn').classList.remove('hidden');
  }

  function handleResize() {
    if (!renderer) return;
    var canvas = $('stage3d');
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function boot() {
    showLoading('Three.jsを読み込み中…');
    ensureThree().then(function () {
      showLoading('アセットを読み込み中…');
      return fetchManifest();
    }).then(function (manifest) {
      return loadAll(manifest);
    }).then(function () {
      buildScene();
      handleResize();
      hideLoading();
      $('title-screen').classList.remove('hidden');
      running = true;
      lastFrame = performance.now();
      tick();
    }).catch(function (err) {
      showError('読み込みに失敗しました: ' + (err && err.message ? err.message : ''));
    });

    $('retry-btn').addEventListener('click', boot);

    $('start-btn').addEventListener('click', function () {
      $('title-screen').classList.add('hidden');
      $('hud').classList.remove('hidden');
      $('hud-hint').classList.remove('hidden');
      showTime = 0;
      setPlaying(true);
    });

    window.addEventListener('keydown', function (e) {
      if (e.code === 'Space' && !$('title-screen').classList.contains('hidden') === false) {
        e.preventDefault();
        if (showTime < SC.SHOW_DURATION) setPlaying(!playing);
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { running = false; AudioEngine.stop(); }
      else if (!running && scene) { running = true; lastFrame = performance.now(); tick(); if (playing) AudioEngine.start(); }
    });

    window.addEventListener('resize', handleResize);
  }

  boot();
})();
