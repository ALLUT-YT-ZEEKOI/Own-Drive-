/* ==========================================================================
   OwnDrive · 3D hero (studio render, tuned for smooth playback)
   - Studio lighting built in code (softbox strips + orange rim) baked once
     into a PMREM environment: real reflections, zero extra downloads.
   - Physical paint (metallic + clear coat), chrome rims, tinted glass.
   - Floor reflection = a mirrored copy of the car under a dark veil
     (one extra draw, no second render pass).
   - Car turns slowly on a turntable; each slide moves the camera + paint.

   Performance guards:
   - Loads three.js + model only when the page is idle, only with real GPU
     acceleration (Chrome's software renderer is skipped), never with Data
     Saver on. Otherwise the photo poster stays.
   - Resolution capped (1.25x desktop, 1x phones), no costly passes.
   - Renders only while the banner is on screen and the tab is visible,
     and pauses while the page is being scrolled fast.
   - Watches the frame time: steps down resolution, drops the reflection,
     then caps to 30 fps; if it is still too slow it falls back to the photo.

   PLACEHOLDER MODEL: "Ferrari 458 Italia" by vicent091036 (CC BY 4.0), the
   sample model from the three.js examples, served from jsDelivr. Replace with
   a licensed model and self-host three.js + the .glb before launch.
   ========================================================================== */
const banner = document.querySelector('[data-banner]');
const canvas = document.querySelector('[data-car3d]');

const MODEL = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/models/gltf/';
const DRACO = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/gltf/';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const saveData = navigator.connection && navigator.connection.saveData;

// Real GPU? (Chrome with hardware acceleration off uses SwiftShader = very slow)
function gpuOK() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch { return false; }
}

if (banner && canvas && !saveData && gpuOK()) {
  const go = () => init().catch(() => banner.classList.add('no-3d'));
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 2000 });
  else setTimeout(go, 800);
}

async function init() {
  const [THREE, { GLTFLoader }, { DRACOLoader }] = await Promise.all([
    import('three'),
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/loaders/DRACOLoader.js'),
  ]);

  // quality level: 2 = full, 1 = lower res + no reflection, 0 = 30 fps cap
  const phone = canvas.clientWidth < 720 || !window.matchMedia('(pointer: fine)').matches;
  let level = phone ? 1 : 2;
  const dpr = () => (level === 2 ? Math.min(window.devicePixelRatio, 1.25) : 1);

  const slides = [...banner.querySelectorAll('[data-slide]')];
  const looks = slides.map((s) => ({
    paint: new THREE.Color(s.dataset.paint || '#F47726'),
    cam: new THREE.Vector3(...(s.dataset.cam || '5.3,1.5,-5.6').split(',').map(Number)),
  }));

  /* ---------- renderer ---------- */
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: true, powerPreference: 'high-performance', stencil: false,
  });
  renderer.setPixelRatio(dpr());
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();

  /* ---------- studio environment (baked once) ---------- */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x020202);
  const plane = new THREE.PlaneGeometry(1, 1);
  const light = (hex, power, w, h, x, y, z) => {
    const m = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(power), side: THREE.DoubleSide }));
    m.scale.set(w, h, 1);
    m.position.set(x, y, z);
    m.lookAt(0, 0.5, 0);
    studio.add(m);
  };
  light(0xffffff, 4, 14, 0.9, 0, 7, -3.2);
  light(0xffffff, 5, 14, 1.2, 0, 7, 0);
  light(0xffffff, 4, 14, 0.9, 0, 7, 3.2);
  light(0xffffff, 1.6, 2.5, 4, -8, 2.5, 0);
  light(0xffffff, 1.6, 2.5, 4, 8, 2.5, 0);
  light(0xffffff, 0.8, 10, 2.5, 0, 2, 9);
  light(0xF47726, 6, 1.4, 6, 7, 1.5, -7);
  light(0xF47726, 3, 1.4, 6, -7, 1.5, 7);
  scene.environment = pmrem.fromScene(studio, 0.015).texture;
  pmrem.dispose();
  studio.traverse((o) => o.material?.dispose());
  plane.dispose();

  /* ---------- camera ---------- */
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  const target = new THREE.Vector3(0, 0.5, 0);
  const camPos = looks[0].cam.clone().multiplyScalar(1.8);
  camera.position.copy(camPos);

  /* ---------- floor: dark veil (fades to the page) + orange pool ---------- */
  const radial = (stops, size) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([p, col]) => grd.addColorStop(p, col));
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const veil = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshBasicMaterial({
    map: radial([[0, 'rgba(10,7,6,.62)'], [0.3, 'rgba(10,7,6,.78)'], [1, 'rgba(10,7,6,1)']], 256),
    transparent: true, depthWrite: false,
  }));
  veil.rotation.x = -Math.PI / 2;
  veil.renderOrder = 1;
  scene.add(veil);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(4.2, 48), new THREE.MeshBasicMaterial({
    map: radial([[0, 'rgba(244,119,38,.5)'], [0.5, 'rgba(244,119,38,.16)'], [1, 'rgba(244,119,38,0)']], 128),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.003;
  pool.renderOrder = 2;
  scene.add(pool);

  /* ---------- materials ---------- */
  const paint = new THREE.MeshPhysicalMaterial({
    color: looks[0].paint, metalness: 0.65, roughness: 0.28,
    clearcoat: 1, clearcoatRoughness: 0.015, envMapIntensity: 1.25,
  });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe6e6e6, metalness: 1, roughness: 0.12, envMapIntensity: 1.4 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x0a0a0c, metalness: 0.2, roughness: 0.02, transparent: true, opacity: 0.55, envMapIntensity: 2.2,
  });

  /* ---------- the car ---------- */
  const draco = new DRACOLoader().setDecoderPath(DRACO);
  const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(`${MODEL}ferrari.glb`);
  draco.dispose();
  const car = gltf.scene.children[0];
  const set = (name, mat) => { const o = car.getObjectByName(name); if (o) o.material = mat; };
  set('body', paint);
  ['rim_fl', 'rim_fr', 'rim_rr', 'rim_rl', 'trim'].forEach((n) => set(n, chrome));
  set('glass', glass);
  car.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = true;
      if (o.material && ![paint, glass, chrome].includes(o.material)) o.material.envMapIntensity = 1.1;
    }
  });

  const turntable = new THREE.Group();
  turntable.add(car);
  // cheap floor reflection: mirrored copy under the semi-transparent veil
  const mirror = car.clone();
  mirror.scale.y *= -1;
  turntable.add(mirror);
  scene.add(turntable);

  new THREE.TextureLoader().load(`${MODEL}ferrari_ao.png`, (ao) => {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.655 * 4, 1.3 * 4),
      new THREE.MeshBasicMaterial({ map: ao, blending: THREE.MultiplyBlending, toneMapped: false, transparent: true, premultipliedAlpha: true, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.005;
    shadow.renderOrder = 3;
    car.add(shadow);
  });

  /* ---------- layout ---------- */
  let camScale = 1;
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(dpr());
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (w >= 1025) camera.setViewOffset(w, h, -w * 0.2, h * 0.02, w, h);
    else camera.setViewOffset(w, h, 0, -h * 0.13, w, h);
    camera.fov = w < 720 ? 44 : 34;
    camScale = w < 720 ? 1.55 : w < 1025 ? 1.2 : 1;
    camera.updateProjectionMatrix();
    needsFrame = true;
  }
  let needsFrame = true;
  let rzTimer = 0;
  new ResizeObserver(() => { clearTimeout(rzTimer); rzTimer = setTimeout(resize, 120); }).observe(canvas);
  resize();

  const applyLevel = () => {
    mirror.visible = level === 2;
    resize();
  };
  applyLevel();

  renderer.compile(scene, camera); // no shader hitch on the first visible frame
  banner.classList.add('is-3d');

  /* ---------- slide sync + pointer sway ---------- */
  let look = looks[0];
  banner.addEventListener('od:slide', (e) => { look = looks[e.detail] || looks[0]; });
  let mx = 0;
  let my = 0;
  banner.addEventListener('pointermove', (e) => {
    const r = banner.getBoundingClientRect();
    mx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    my = ((e.clientY - r.top) / r.height - 0.5) * 2;
  }, { passive: true });
  banner.addEventListener('pointerleave', () => { mx = 0; my = 0; });

  // pause while the page is scrolling fast (keeps scrolling buttery)
  let scrolling = false;
  let scrollTimer = 0;
  window.addEventListener('scroll', () => {
    scrolling = true;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { scrolling = false; }, 140);
  }, { passive: true });

  /* ---------- adaptive quality (measures real frame time) ---------- */
  let samples = 0;
  let slow = 0;
  let prev = 0;
  function watch(now) {
    const dt = prev ? now - prev : 16;
    prev = now;
    if (dt > 250) return; // tab switch / pause, ignore
    samples++;
    if (dt > (level === 0 ? 40 : 22)) slow++;
    if (samples >= 90) {
      if (slow > 35) {
        if (level > 0) { level -= 1; applyLevel(); }
        else { stop = true; banner.classList.remove('is-3d'); banner.classList.add('no-3d'); } // give up: photo
      }
      samples = 0;
      slow = 0;
    }
  }

  /* ---------- render loop ---------- */
  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3();
  let swayX = 0;
  let swayY = 0;
  let visible = true;
  let running = false;
  let stop = false;
  let elapsed = 0;
  let skip = false;

  function frame(now) {
    watch(now);
    if (level === 0) { skip = !skip; if (skip) return; } // 30 fps cap on weak devices
    const delta = Math.min(clock.getDelta(), 0.05);
    if (scrolling && !needsFrame) return;
    elapsed += delta;
    if (!reduced) turntable.rotation.y = 0.35 + elapsed * 0.12;
    paint.color.lerp(look.paint, 0.045);
    swayX += (mx - swayX) * 0.05;
    swayY += (my - swayY) * 0.05;
    tmp.copy(look.cam).multiplyScalar(camScale).applyAxisAngle(THREE.Object3D.DEFAULT_UP, reduced ? 0 : swayX * 0.22);
    tmp.y += -swayY * 0.22;
    camPos.lerp(tmp, reduced ? 1 : 0.035);
    camera.position.copy(camPos);
    camera.lookAt(target);
    renderer.render(scene, camera);
    needsFrame = false;
  }
  function loop() {
    if (running || stop) return;
    running = true;
    clock.getDelta();
    prev = 0;
    const tick = (now) => {
      if (!visible || document.hidden || stop) { running = false; return; }
      frame(now);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) loop(); }, { threshold: 0.05 }).observe(banner);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loop(); });
  loop();
}
