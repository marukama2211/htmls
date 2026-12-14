/* カーコンフィギュレーター — Three.js r128 + glTFモデル別梱包 */
(function () {
  'use strict';

  var THREE_URL = 'https://unpkg.com/three@0.128.0/build/three.min.js';
  var GLTF_LOADER_URL = 'https://unpkg.com/three@0.128.0/examples/js/loaders/GLTFLoader.js';
  var LOAD_TIMEOUT = 15000;
  var STORE_KEY = 'car-config-v1';

  var PAINTS = [
    { id: 'pearl', label: 'パールホワイト', color: 0xf2f4f7, price: 0 },
    { id: 'black', label: 'ブラック', color: 0x101318, price: 0 },
    { id: 'red', label: 'レッド', color: 0xd0312d, price: 0 },
    { id: 'blue', label: 'ブルー', color: 0x2b6cd4, price: 0 },
    { id: 'green', label: 'グリーン', color: 0x3fae6a, price: 0 },
    { id: 'yellow', label: 'イエロー', color: 0xf0c93c, price: 0 },
    { id: 'orange', label: 'オレンジ', color: 0xef7f2a, price: 60000 },
    { id: 'gray', label: 'グレー', color: 0x8b93a3, price: 0 }
  ];

  var WHEEL_SIZES = [
    { id: '17', label: '17インチ', scale: 0.9, price: 0 },
    { id: '19', label: '19インチ', scale: 1.0, price: 80000 },
    { id: '21', label: '21インチ', scale: 1.12, price: 160000 }
  ];

  var HUBS = [
    { id: 'silver', label: 'シルバー', color: 0xb8bdc6, price: 0 },
    { id: 'black', label: 'ブラック', color: 0x1a1c20, price: 20000 },
    { id: 'gold', label: 'ゴールド', color: 0xc9a227, price: 40000 }
  ];

  var SMOKE_PRICE = 30000;
  var SPOILER_PRICE = 120000;

  var state = {
    model: 'sedan',
    paint: 'pearl',
    wheel: '19',
    hub: 'silver',
    smoke: false,
    spoiler: false
  };

  var manifest = null;
  var scene = null;
  var camera = null;
  var renderer = null;
  var carRoot = null;
  var materials = null;
  var wheelNodes = [];
  var spoilerNode = null;
  var wheelBaseY = 0;
  var animId = 0;
  var running = false;

  var orbit = { yaw: 0.6, pitch: 0.35, dist: 5.2 };
  var orbitTarget = { yaw: 0.6, pitch: 0.35, dist: 5.2 };
  var dragState = null;

  function $(id) { return document.getElementById(id); }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        ['model', 'paint', 'wheel', 'hub'].forEach(function (k) {
          if (typeof saved[k] === 'string') state[k] = saved[k];
        });
        state.smoke = !!saved.smoke;
        state.spoiler = !!saved.spoiler;
      }
    } catch (e) { /* 復元失敗時は既定値 */ }
  }

  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 保存不可環境 */ }
  }

  function fmtPrice(v) {
    return '¥' + v.toLocaleString('ja-JP');
  }

  /* ---- Three.js 遅延ロード ---- */
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var timer = setTimeout(function () {
        s.remove();
        reject(new Error('timeout: ' + src));
      }, LOAD_TIMEOUT);
      s.src = src;
      s.onload = function () { clearTimeout(timer); resolve(); };
      s.onerror = function () {
        clearTimeout(timer);
        s.remove();
        reject(new Error('load error: ' + src));
      };
      document.head.appendChild(s);
    });
  }

  function ensureThree() {
    if (window.THREE && window.THREE.GLTFLoader) return Promise.resolve();
    return loadScript(THREE_URL).then(function () {
      return loadScript(GLTF_LOADER_URL);
    });
  }

  /* ---- シーン構築 ---- */
  function buildScene() {
    var canvas = $('viewport');
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x14161c);

    camera = new THREE.PerspectiveCamera(42, canvas.clientWidth / Math.max(canvas.clientHeight, 1), 0.1, 100);

    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    if (renderer.shadowMap) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    var hemi = new THREE.HemisphereLight(0xdfe6f0, 0x2a2e38, 0.9);
    scene.add(hemi);

    var key = new THREE.DirectionalLight(0xffffff, 0.85);
    key.position.set(4, 7, 3);
    if (key.castShadow !== undefined) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -6;
      key.shadow.camera.right = 6;
      key.shadow.camera.top = 6;
      key.shadow.camera.bottom = -6;
    }
    scene.add(key);

    var fill = new THREE.DirectionalLight(0x8fa4c8, 0.35);
    fill.position.set(-5, 3, -4);
    scene.add(fill);

    var floor = new THREE.Mesh(
      new THREE.CircleGeometry(7, 48),
      new THREE.MeshStandardMaterial({ color: 0x232733, roughness: 0.95, metalness: 0 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    var ring = new THREE.Mesh(
      new THREE.RingGeometry(6.85, 7, 64),
      new THREE.MeshBasicMaterial({ color: 0x3a4052, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    scene.add(ring);
  }

  function clearCar() {
    if (carRoot) {
      scene.remove(carRoot);
      carRoot.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
      });
      carRoot = null;
    }
    materials = null;
    wheelNodes = [];
    spoilerNode = null;
  }

  function loadModel(id) {
    clearCar();
    showLoading('モデルを読み込み中…');
    var loader = new THREE.GLTFLoader();
    return new Promise(function (resolve, reject) {
      loader.load(
        'assets/models/' + id + '.gltf',
        function (gltf) { resolve(gltf.scene); },
        undefined,
        function (err) { reject(err); }
      );
    });
  }

  function findNode(root, prefix) {
    var found = null;
    root.traverse(function (o) {
      if (!found && o.name && o.name.indexOf(prefix) === 0) found = o;
    });
    return found;
  }

  function findAllNodes(root, prefix) {
    var out = [];
    root.traverse(function (o) {
      if (o.name && o.name.indexOf(prefix) === 0) out.push(o);
    });
    return out;
  }

  function setupCar(obj) {
    carRoot = obj;
    scene.add(obj);

    materials = {
      paint: findNode(obj, 'Paint'),
      glass: findNode(obj, 'Glass'),
      hub: findAllNodes(obj, 'Hub_')
    };

    wheelNodes = [];
    ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'].forEach(function (name) {
      var n = findNode(obj, name);
      if (n) {
        wheelNodes.push(n);
        if (wheelBaseY === 0) wheelBaseY = n.position.y;
      }
    });

    spoilerNode = findNode(obj, 'Spoiler');

    obj.traverse(function (o) {
      if (o.isMesh) {
        o.castShadow = true;
        if (o.material && o.material.roughness !== undefined) {
          o.material.roughness = 0.45;
          o.material.metalness = 0.25;
        }
      }
    });
    if (materials.glass && materials.glass.material) {
      materials.glass.material.transparent = true;
      materials.glass.material.opacity = 0.55;
      materials.glass.material.roughness = 0.1;
      materials.glass.material.metalness = 0.1;
    }
    if (materials.paint && materials.paint.material) {
      materials.paint.material.roughness = 0.3;
      materials.paint.material.metalness = 0.55;
    }
  }

  function applyConfig() {
    var paint = PAINTS.filter(function (p) { return p.id === state.paint; })[0] || PAINTS[0];
    var hub = HUBS.filter(function (h) { return h.id === state.hub; })[0] || HUBS[0];
    var size = WHEEL_SIZES.filter(function (w) { return w.id === state.wheel; })[0] || WHEEL_SIZES[1];

    if (materials.paint && materials.paint.material) {
      materials.paint.material.color.setHex(paint.color);
    }
    if (materials.hub && materials.hub.length) {
      materials.hub.forEach(function (n) {
        if (n.material) n.material.color.setHex(hub.color);
      });
    }
    if (materials.glass && materials.glass.material) {
      materials.glass.material.opacity = state.smoke ? 0.3 : 0.55;
    }
    wheelNodes.forEach(function (n) {
      n.scale.setScalar(size.scale);
      n.position.y = wheelBaseY * size.scale;
    });
    if (spoilerNode) spoilerNode.visible = state.spoiler;

    var spoilerRow = $('spoiler-row');
    if (spoilerRow) {
      spoilerRow.classList.toggle('hidden', !spoilerNode);
    }
  }

  function totalPrice() {
    var entry = manifest.filter(function (m) { return m.id === state.model; })[0];
    var paint = PAINTS.filter(function (p) { return p.id === state.paint; })[0] || PAINTS[0];
    var hub = HUBS.filter(function (h) { return h.id === state.hub; })[0] || HUBS[0];
    var size = WHEEL_SIZES.filter(function (w) { return w.id === state.wheel; })[0] || WHEEL_SIZES[1];
    if (!entry) return 0;
    return entry.basePrice + paint.price + hub.price + size.price +
      (state.smoke ? SMOKE_PRICE : 0) +
      (state.spoiler && entry.hasSpoiler ? SPOILER_PRICE : 0);
  }

  function renderSummary() {
    var entry = manifest.filter(function (m) { return m.id === state.model; })[0];
    var paint = PAINTS.filter(function (p) { return p.id === state.paint; })[0] || PAINTS[0];
    var hub = HUBS.filter(function (h) { return h.id === state.hub; })[0] || HUBS[0];
    var size = WHEEL_SIZES.filter(function (w) { return w.id === state.wheel; })[0] || WHEEL_SIZES[1];
    var list = $('summary-list');
    if (!list || !entry) return;

    var rows = [
      ['車両本体 (' + entry.label + ')', entry.basePrice],
      ['ボディカラー (' + paint.label + ')', paint.price],
      ['ホイール (' + size.label + ')', size.price],
      ['ホイールカラー (' + hub.label + ')', hub.price]
    ];
    if (state.smoke) rows.push(['スモークガラス', SMOKE_PRICE]);
    if (state.spoiler && entry.hasSpoiler) rows.push(['リアウイング', SPOILER_PRICE]);

    var html = '';
    rows.forEach(function (r) {
      html += '<li><span>' + r[0] + '</span><span>' + (r[1] ? fmtPrice(r[1]) : '含む') + '</span></li>';
    });
    html += '<li class="total"><span>合計</span><span>' + fmtPrice(totalPrice()) + '</span></li>';
    list.innerHTML = html;
    $('price-value').textContent = fmtPrice(totalPrice());
  }

  /* ---- UI構築 ---- */
  function buildUI() {
    var tabs = $('model-tabs');
    tabs.innerHTML = '';
    manifest.forEach(function (m) {
      var b = document.createElement('button');
      b.className = 'tab-btn';
      b.textContent = m.label;
      b.dataset.id = m.id;
      b.addEventListener('click', function () {
        if (state.model === m.id) return;
        state.model = m.id;
        saveState();
        syncUI();
        reloadModel();
      });
      tabs.appendChild(b);
    });

    var sw = $('color-swatches');
    sw.innerHTML = '';
    PAINTS.forEach(function (p) {
      var b = document.createElement('button');
      b.className = 'swatch';
      b.title = p.label + (p.price ? ' +' + fmtPrice(p.price) : '');
      b.style.background = '#' + ('00000' + p.color.toString(16)).slice(-6);
      b.dataset.id = p.id;
      b.addEventListener('click', function () {
        state.paint = p.id;
        saveState();
        syncUI();
        applyConfig();
        renderSummary();
      });
      sw.appendChild(b);
    });

    var ws = $('wheel-sizes');
    ws.innerHTML = '';
    WHEEL_SIZES.forEach(function (w) {
      var b = document.createElement('button');
      b.className = 'tab-btn';
      b.textContent = w.label;
      b.dataset.id = w.id;
      b.addEventListener('click', function () {
        state.wheel = w.id;
        saveState();
        syncUI();
        applyConfig();
        renderSummary();
      });
      ws.appendChild(b);
    });

    var hs = $('hub-swatches');
    hs.innerHTML = '';
    HUBS.forEach(function (h) {
      var b = document.createElement('button');
      b.className = 'swatch';
      b.title = h.label + (h.price ? ' +' + fmtPrice(h.price) : '');
      b.style.background = '#' + ('00000' + h.color.toString(16)).slice(-6);
      b.dataset.id = h.id;
      b.addEventListener('click', function () {
        state.hub = h.id;
        saveState();
        syncUI();
        applyConfig();
        renderSummary();
      });
      hs.appendChild(b);
    });

    $('opt-smoke').addEventListener('change', function () {
      state.smoke = this.checked;
      saveState();
      applyConfig();
      renderSummary();
    });

    $('opt-spoiler').addEventListener('change', function () {
      state.spoiler = this.checked;
      saveState();
      applyConfig();
      renderSummary();
    });

    $('retry-btn').addEventListener('click', function () {
      retryBtnHide();
      start();
    });

    syncUI();
  }

  function syncUI() {
    var tabs = $('model-tabs');
    Array.prototype.forEach.call(tabs.children, function (b) {
      b.classList.toggle('active', b.dataset.id === state.model);
    });
    Array.prototype.forEach.call($('color-swatches').children, function (b) {
      b.classList.toggle('active', b.dataset.id === state.paint);
    });
    Array.prototype.forEach.call($('wheel-sizes').children, function (b) {
      b.classList.toggle('active', b.dataset.id === state.wheel);
    });
    Array.prototype.forEach.call($('hub-swatches').children, function (b) {
      b.classList.toggle('active', b.dataset.id === state.hub);
    });
    $('opt-smoke').checked = state.smoke;
    $('opt-spoiler').checked = state.spoiler;
  }

  /* ---- ローディングUI ---- */
  function showLoading(msg) {
    $('loading').classList.remove('hidden');
    $('loading-msg').textContent = msg;
    retryBtnHide();
  }

  function hideLoading() {
    $('loading').classList.add('hidden');
  }

  function showError(msg) {
    $('loading').classList.remove('hidden');
    $('loading-msg').textContent = msg;
    $('retry-btn').classList.remove('hidden');
  }

  function retryBtnHide() {
    $('retry-btn').classList.add('hidden');
  }

  function reloadModel() {
    showLoading('モデルを読み込み中…');
    return loadModel(state.model).then(function (obj) {
      setupCar(obj);
      applyConfig();
      renderSummary();
      hideLoading();
    }).catch(function () {
      showError('モデルの読み込みに失敗しました');
    });
  }

  /* ---- オービット操作 ---- */
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function setupOrbit(canvas) {
    canvas.addEventListener('pointerdown', function (e) {
      dragState = { x: e.clientX, y: e.clientY, yaw: orbitTarget.yaw, pitch: orbitTarget.pitch };
      if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragState) return;
      orbitTarget.yaw = dragState.yaw - (e.clientX - dragState.x) * 0.008;
      orbitTarget.pitch = clamp(dragState.pitch + (e.clientY - dragState.y) * 0.006, 0.05, 1.2);
    });
    var end = function () { dragState = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      orbitTarget.dist = clamp(orbitTarget.dist + e.deltaY * 0.004, 3, 11);
    }, { passive: false });
  }

  function updateCamera() {
    orbit.yaw += (orbitTarget.yaw - orbit.yaw) * 0.15;
    orbit.pitch += (orbitTarget.pitch - orbit.pitch) * 0.15;
    orbit.dist += (orbitTarget.dist - orbit.dist) * 0.15;
    var cp = Math.cos(orbit.pitch);
    camera.position.set(
      orbit.dist * cp * Math.sin(orbit.yaw),
      0.75 + orbit.dist * Math.sin(orbit.pitch),
      orbit.dist * cp * Math.cos(orbit.yaw)
    );
    camera.lookAt(0, 0.72, 0);
  }

  function tick() {
    if (!running) return;
    animId = requestAnimationFrame(tick);
    updateCamera();
    if (renderer) renderer.render(scene, camera);
  }

  function startLoop() {
    if (running) return;
    running = true;
    animId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    running = false;
    if (animId) { cancelAnimationFrame(animId); animId = 0; }
  }

  function handleResize() {
    if (!renderer || !camera) return;
    var canvas = $('viewport');
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /* ---- 起動 ---- */
  function start() {
    showLoading('Three.jsを読み込み中…');
    fetchManifest().then(function () {
      buildUI();
      return ensureThree();
    }).then(function () {
      buildScene();
      setupOrbit($('viewport'));
      window.addEventListener('resize', handleResize);
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) stopLoop(); else startLoop();
      });
      return reloadModel().then(function () {
        startLoop();
      });
    }).catch(function (err) {
      showError('ライブラリの読み込みに失敗しました: ' + (err && err.message ? err.message : ''));
    });
  }

  function fetchManifest() {
    return fetch('assets/models/manifest.json').then(function (res) {
      if (!res.ok) throw new Error('manifest HTTP ' + res.status);
      return res.json();
    }).then(function (json) {
      manifest = json;
      if (manifest.filter(function (m) { return m.id === state.model; }).length === 0) {
        state.model = manifest[0].id;
      }
    });
  }

  loadState();
  start();
})();
