/* photogrammetry-viewer.js - loaded by _includes/photogrammetry-viewer.html.
   Kept in an EXTERNAL file on purpose: the site's `compress` layout collapses all whitespace in inline <script> blocks
   on GitHub Pages (production), which turns every // comment into a comment for the whole rest of the script. */
  import * as THREE from 'three';
  import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
  import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
  import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
  import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
  import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
  import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
  import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
  import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
  import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';

  const dirOf = u => u.slice(0, u.lastIndexOf('/') + 1);
  const fileOf = u => u.slice(u.lastIndexOf('/') + 1);
  const num = (v, d) => (v === undefined || v === '' || isNaN(parseFloat(v)) ? d : parseFloat(v));
  const rad = THREE.MathUtils.degToRad;

  // TUM lines "t tx ty tz qx qy qz qw" (camera-to-world) -> Matrix4[]
  function parseTUM(text, flip) {
    const F = new THREE.Matrix4().makeScale(1, -1, -1), out = [];
    text.split('\n').forEach(line => {
      line = line.trim();
      if (!line || line[0] === '#') return;
      const p = line.split(/\s+/).map(Number);
      if (p.length < 8 || p.slice(1, 8).some(isNaN)) return;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(p[1], p[2], p[3]),
                  new THREE.Quaternion(p[4], p[5], p[6], p[7]).normalize(), new THREE.Vector3(1, 1, 1));
      out.push(flip ? new THREE.Matrix4().copy(F).multiply(m).multiply(F) : m);
    });
    return out;
  }

  const pct = (arr, p) => { const a = Float64Array.from(arr).sort(); return a[Math.min(a.length - 1, Math.max(0, Math.floor(p * (a.length - 1))))]; };

  function init(root) {
    const ds = root.dataset;
    const stage = root.querySelector('.pgv-stage'), host = root.querySelector('.pgv-canvas'), msg = root.querySelector('.pgv-msg');
    const say = t => { msg.textContent = t; msg.style.display = t ? '' : 'none'; };
    say('Initializing 3D viewer...');

    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
    catch (e) { say('This 3D viewer needs WebGL, which is disabled in this browser (check hardware acceleration).'); console.error(e); return; }
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b2a3f);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 1000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.screenSpacePanning = true;
    scene.add(new THREE.AmbientLight(0xffffff, 1.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(1, 2, 1); scene.add(sun);

    // mesh, cloud and trajectory live in ONE group: same frame, same rotation, same centring
    const group = new THREE.Group();
    scene.add(group);
    const unlit = ds.unlit !== 'false';
    const hasMesh = !!(ds.glb || ds.obj), hasCloud = !!ds.ply, hasTraj = !!ds.traj, hasFrames = !!ds.frames;
    const vis = { mesh: hasMesh, cloud: !hasMesh && hasCloud, traj: hasTraj, frames: hasFrames };
    if (ds.show) { const s = ds.show.split(',').map(x => x.trim()); Object.keys(vis).forEach(k => { vis[k] = s.includes(k); }); }
    const layers = {};
    const sets = {};                                   // pose sets: sets.traj (ordered) and sets.frames (unordered)
    const allPoses = () => [].concat(...Object.values(sets).map(x => x.poses));
    let diag = 1, dir = new THREE.Vector3(0, 0.6, 1), pending = 0;
    const failed = [];

    // ---- orientation: optional automatic "up" from the cameras + manual extra rotation
    const orient = ds.orient || (hasTraj || hasFrames ? 'auto' : 'none');
    const rot = { x: num(ds.rotateX, 0), y: num(ds.rotateY, 0), z: num(ds.rotateZ, 0) };
    const camUpSign = ds.trajCamera === 'opengl' ? 1 : -1;     // COLMAP cameras have y pointing DOWN
    function baseQuaternion() {
      const poses = allPoses();
      if (orient !== 'auto' || !poses.length) return new THREE.Quaternion();
      const up = new THREE.Vector3(), t = new THREE.Vector3();
      poses.forEach(m => up.add(t.set(0, camUpSign, 0).transformDirection(m)));
      if (up.lengthSq() < 1e-12) return new THREE.Quaternion();
      return new THREE.Quaternion().setFromUnitVectors(up.normalize(), new THREE.Vector3(0, 1, 0));
    }
    function applyRotation() {
      const user = new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(rot.x), rad(rot.y), rad(rot.z), 'XYZ'));
      group.quaternion.copy(user).multiply(baseQuaternion());
    }

    // ---- build the trajectory (needs the scene size for frustum scale)
    const lineMats = new Set();                       // fat-line materials need the canvas size (pixels) to draw their width
    function setLineRes() { const sz = renderer.getSize(new THREE.Vector2()); lineMats.forEach(m => m.resolution.set(sz.x, sz.y)); }
    function disposeGroup(g) { g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { lineMats.delete(o.material); o.material.dispose(); } }); }
    function buildPoseGroup(name) {
      const set = sets[name], poses = set.poses, ordered = name === 'traj';
      const color = new THREE.Color(ordered ? (ds.trajColor || '#ffd400') : (ds.framesColor || '#4fc3f7'));
      const style = ordered ? (ds.trajStyle || 'both') : 'frustum';      // unordered cameras are never linked by a line
      const onTop = ds.trajOccluded !== 'true';
      const g = new THREE.Group();
      let lineObj = null, frObj = null; const sel = [];
      // thickness in screen pixels: line_width (trajectory line) and frustum_width (camera pyramids)
      const fatLine = (positions, width) => {
        const geo = new LineSegmentsGeometry(); geo.setPositions(positions);
        const mat = new LineMaterial({ color, linewidth: width, depthTest: !onTop, transparent: onTop });
        lineMats.add(mat);
        const obj = new LineSegments2(geo, mat); obj.renderOrder = 10; return obj;
      };
      if (style !== 'frustum') {
        const seg = [];
        for (let i = 0; i + 1 < poses.length; i++) {
          const a = new THREE.Vector3().setFromMatrixPosition(poses[i]), b = new THREE.Vector3().setFromMatrixPosition(poses[i + 1]);
          seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
        if (seg.length) { lineObj = fatLine(seg, num(ds.lineWidth, 2)); g.add(lineObj); }
      }
      if (style !== 'line') {
        const s = num(ds.frustumScale, 0.03) * diag, w = s * 0.5, h = s * 0.375, d = s * 0.7 * (ds.trajCamera === 'opengl' ? -1 : 1);
        // how many cameras get a frustum: frustum_fraction (0-1, e.g. 0.3 = 30 %, 1 = every camera) wins; otherwise
        // frustums="all" or a number of cameras (default about 60 for traj, 200 for frames)
        const fr = parseFloat(ds.frustumFraction);
        const frac = !isNaN(fr) ? Math.min(1, Math.max(0, fr))
                   : ds.frustums === 'all' ? 1
                   : Math.min(1, num(ds.frustums, ordered ? 60 : 200) / poses.length);
        const corner = [[-w, -h, d], [w, -h, d], [w, h, d], [-w, h, d]];
        const v = [], apex = new THREE.Vector3(), c = [0, 1, 2, 3].map(() => new THREE.Vector3());
        for (let i = 0; i < poses.length; i++) {
          if (Math.floor((i + 1) * frac + 1e-9) === Math.floor(i * frac + 1e-9)) continue;   // evenly spread selection
          sel.push(i);
          apex.setFromMatrixPosition(poses[i]);
          corner.forEach((k, j) => c[j].set(k[0], k[1], k[2]).applyMatrix4(poses[i]));
          for (let j = 0; j < 4; j++) { const n = c[(j + 1) % 4]; v.push(apex.x, apex.y, apex.z, c[j].x, c[j].y, c[j].z, c[j].x, c[j].y, c[j].z, n.x, n.y, n.z); }
        }
        if (v.length) { frObj = fatLine(v, num(ds.frustumWidth, 1.5)); g.add(frObj); }
      }
      if (ordered) {                                  // start (green) and end (red) markers only make sense for an ordered sequence
        const r = diag * 0.008;
        [[0, 0x2ecc71], [poses.length - 1, 0xe74c3c]].forEach(([i, col]) => {
          const sph = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: col, depthTest: !onTop, transparent: onTop }));
          sph.position.setFromMatrixPosition(poses[i]); sph.renderOrder = 11; g.add(sph);
        });
      }
      if (ordered) {                                  // data for the Play animation (see applyReveal)
        const marker = new THREE.Mesh(new THREE.SphereGeometry(diag * 0.011, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: !onTop, transparent: onTop }));
        marker.renderOrder = 12; marker.visible = false; g.add(marker);
        g.userData.anim = { line: lineObj, fr: frObj, sel, marker, poses };
      }
      g.visible = !!vis[name];
      setLineRes();
      return g;
    }

    // ---- Play animation of the ordered trajectory: line and camera frustums appear one after the other at a fixed speed
    const anim = { playing: false, complete: true, pos: 0, last: 0 };
    const playBtn = root.querySelector('[data-play]');
    function setPlayLabel() { if (playBtn) playBtn.innerHTML = anim.playing ? '&#10074;&#10074; Pause' : '&#9654; Play'; }
    function applyReveal() {
      const L = layers.traj, a = L && L.userData.anim; if (!a) return;
      const n = a.poses.length;
      if (anim.complete) {                              // normal view: everything visible
        if (a.line) a.line.geometry.instanceCount = Math.max(0, n - 1);
        if (a.fr) a.fr.geometry.instanceCount = a.sel.length * 8;
        a.marker.visible = false; return;
      }
      const i = Math.min(n - 1, Math.floor(anim.pos));
      if (a.line) a.line.geometry.instanceCount = i;
      let k = 0; while (k < a.sel.length && a.sel[k] <= i) k++;
      if (a.fr) a.fr.geometry.instanceCount = k * 8;
      a.marker.position.setFromMatrixPosition(a.poses[i]); a.marker.visible = true;
    }
    function playTick(now) {
      const dt = Math.min(0.1, (now - anim.last) / 1000); anim.last = now;
      if (!anim.playing) return;
      const L = layers.traj, a = L && L.userData.anim; if (!a) return;
      const n = a.poses.length, speed = ds.playSpeed ? num(ds.playSpeed, 50) : (n - 1) / Math.max(1, num(ds.playDuration, 20));
      anim.pos += dt * speed;
      if (anim.pos >= n - 1) { anim.playing = false; anim.complete = true; setPlayLabel(); }
      applyReveal();
    }
    if (playBtn) playBtn.addEventListener('click', () => {
      const L = layers.traj; if (!L) return;
      if (anim.playing) { anim.playing = false; setPlayLabel(); return; }
      if (!vis.traj) {                                  // animation needs the trajectory layer: turn it on
        vis.traj = true; L.visible = true;
        const tb = root.querySelector('[data-layer="traj"]'); if (tb) tb.setAttribute('aria-pressed', 'true');
      }
      if (anim.complete) { anim.pos = 0; anim.complete = false; }
      anim.playing = true; anim.last = performance.now(); setPlayLabel(); applyReveal();
    });

    // ---- robust fit: ignores stray points far from the scene (1%..99% of the samples on every axis)
    function fit() {
      Object.keys(sets).forEach(k => { if (layers[k]) { group.remove(layers[k]); disposeGroup(layers[k]); layers[k] = null; } });
      applyRotation();
      group.position.set(0, 0, 0);
      group.updateMatrixWorld(true);
      const xs = [], ys = [], zs = [], v = new THREE.Vector3();
      const sample = (o, cap) => {
        const p = o.geometry && o.geometry.attributes.position; if (!p) return;
        const step = Math.max(1, Math.floor(p.count / cap));
        for (let i = 0; i < p.count; i += step) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); xs.push(v.x); ys.push(v.y); zs.push(v.z); }
      };
      ['mesh', 'cloud'].forEach(k => { if (layers[k]) layers[k].traverse(o => { if (o.isMesh || o.isPoints) sample(o, 40000); }); });
      allPoses().forEach(m => { v.setFromMatrixPosition(m).applyMatrix4(group.matrixWorld); xs.push(v.x); ys.push(v.y); zs.push(v.z); });
      if (!xs.length) return;
      const cut = xs.length < 200 ? 0 : 0.01;      // tiny meshes: use the exact bounding box
      const lo = [xs, ys, zs].map(a => pct(a, cut)), hi = [xs, ys, zs].map(a => pct(a, 1 - cut));
      const center = new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
      diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
      group.position.copy(center).negate();
      camera.near = diag / 500; camera.far = diag * 100; camera.updateProjectionMatrix();
      controls.minDistance = diag * 0.02; controls.maxDistance = diag * 10;
      Object.keys(sets).forEach(k => { layers[k] = buildPoseGroup(k); group.add(layers[k]); });
      applyReveal();
      resetView();
    }
    function resetView() {
      const view = ds.view || 'oblique';
      dir.set(...(view === 'top' ? [0, 1, 0.02] : view === 'front' ? [0, 0, 1] : [0, 0.6, 1])).normalize();
      camera.up.set(0, 1, 0);
      camera.position.copy(dir).multiplyScalar(diag * 1.0);
      controls.target.set(0, 0, 0);
      controls.update();
    }
    function settle(name, err) {
      if (err) { failed.push(name); console.error(name, err); }
      if (--pending > 0) return;
      fit();
      say(failed.length ? 'Could not load: ' + failed.join(', ') + ' (check the file paths).' : '');
    }

    // ---- mesh (glb or obj+mtl)
    function onMesh(obj) {
      const maxAniso = renderer.capabilities && renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1;
      obj.traverse(o => {
        if (!o.isMesh) return;
        const list = Array.isArray(o.material) ? o.material : [o.material];
        const out = list.map(m => {
          if (m.map) { m.map.colorSpace = THREE.SRGBColorSpace; m.map.anisotropy = Math.min(8, maxAniso); }
          if (unlit) return new THREE.MeshBasicMaterial({ map: m.map || null, color: m.map ? 0xffffff : (m.color || 0xcccccc),
                                                          vertexColors: !!m.vertexColors, side: THREE.DoubleSide });
          m.side = THREE.DoubleSide; return m;
        });
        o.material = Array.isArray(o.material) ? out : out[0];
      });
      obj.visible = vis.mesh; layers.mesh = obj; group.add(obj);
    }
    if (ds.glb) {
      pending++;
      const draco = new DRACOLoader(); draco.setDecoderPath('https://unpkg.com/three@0.160.0/examples/jsm/libs/draco/gltf/');
      const gl = new GLTFLoader(); gl.setDRACOLoader(draco);
      gl.load(
        ds.glb,
        g => {
          try { onMesh(g.scene); } catch (e) { settle('mesh', e); return; }
          settle('mesh');
        },
        undefined,
        e => settle('mesh', e)
      );
    } else if (ds.obj) {
      pending++;
      const loadObj = mats => {
        const l = new OBJLoader(); if (mats) l.setMaterials(mats);
        l.setPath(dirOf(ds.obj)).load(fileOf(ds.obj), o => { onMesh(o); settle('mesh'); }, undefined, e => settle('mesh', e));
      };
      if (ds.mtl) new MTLLoader().setPath(dirOf(ds.mtl)).load(fileOf(ds.mtl), m => { m.preload(); loadObj(m); }, undefined, e => settle('mesh', e));
      else loadObj(null);
    }

    // ---- point cloud
    if (ds.ply) {
      pending++;
      new PLYLoader().load(ds.ply, g => {
        const hasColor = g.hasAttribute('color');
        const mat = new THREE.PointsMaterial({ size: num(ds.pointSize, 1.5) * pixelRatio, sizeAttenuation: false,
                                               vertexColors: hasColor, color: hasColor ? 0xffffff : 0x99ddff });
        const pts = new THREE.Points(g, mat); pts.visible = vis.cloud; layers.cloud = pts; group.add(pts); settle('point cloud');
      }, undefined, e => settle('point cloud', e));
    }

    // ---- poses: traj = ordered sequence, frames = unordered cameras (same TUM file format)
    [['traj', 'trajectory'], ['frames', 'camera poses']].forEach(([key, label]) => {
      if (!ds[key]) return;
      pending++;
      fetch(ds[key]).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then(t => { const p = parseTUM(t, ds.trajFlip === 'true'); if (!p.length) throw new Error('no poses found'); sets[key] = { poses: p }; settle(label); })
        .catch(e => settle(label, e));
    });
    if (!pending) say('Nothing to show: give glb, obj, ply, traj or frames to the include.');

    // ---- buttons
    root.querySelectorAll('[data-layer]').forEach(b => {
      const k = b.dataset.layer;
      b.setAttribute('aria-pressed', String(!!vis[k]));
      b.addEventListener('click', () => {
        vis[k] = !vis[k]; b.setAttribute('aria-pressed', String(vis[k]));
        if (layers[k]) layers[k].visible = vis[k];
      });
    });
    const reset = root.querySelector('[data-reset]'); if (reset) reset.addEventListener('click', resetView);

    // ---- debug helper: rotate in 90 degree steps and print the include parameters
    if (ds.debug === 'true') {
      const bar = root.querySelector('.pgv-toolbar'), out = document.createElement('code'); out.className = 'pgv-debug';
      const show = () => { out.textContent = 'orient="' + orient + '" rotate_x="' + rot.x + '" rotate_y="' + rot.y + '" rotate_z="' + rot.z + '"'; };
      ['x', 'y', 'z'].forEach(ax => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn--toggle'; b.textContent = ax.toUpperCase() + ' +90\u00b0';
        b.addEventListener('click', () => { rot[ax] = (rot[ax] + 90) % 360; show(); fit(); });
        bar.appendChild(b);
      });
      bar.appendChild(out); show();
    }

    // ---- size + render loop (paused while the viewer is off-screen)
    let onScreen = true;
    if (window.IntersectionObserver) new IntersectionObserver(e => { onScreen = e[0].isIntersecting; }).observe(stage);
    new ResizeObserver(() => {
      const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
      renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); setLineRes();
    }).observe(stage);
    (function loop(now) { requestAnimationFrame(loop); playTick(now || performance.now()); if (!onScreen) return; controls.update(); renderer.render(scene, camera); })();
  }

  // Initialize viewers only after their HTML elements exist.
  function initializeViewers() {
    document.querySelectorAll('.pgv').forEach(root => {
      if (root.dataset.pgvInitialized === 'true') return;
      root.dataset.pgvInitialized = 'true';
      try {
        init(root);
      } catch (error) {
        const msg = root.querySelector('.pgv-msg');
        if (msg) { msg.style.display = 'block'; msg.textContent = 'Viewer initialization failed: ' + error.message; }
        console.error('[PGV] Initialization failed:', error);
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeViewers, { once: true });
  else initializeViewers();