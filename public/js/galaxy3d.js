import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const THEME_BG = {
  'deep-cosmos': 0x03050c,
  'midnight-abyss': 0x010207,
  'astral-violet': 0x070314
};

const THEME_ACCENTS = {
  'astral-indigo': [0x6ea8ff, 0xc084fc],
  'aurora-cyan': [0x22d3ee, 0x34d399],
  'supernova-violet': [0xe879f9, 0xf472b6],
  'solaris-gold': [0xffd479, 0xfb923c]
};

function seededRandom(seed) {
  let s = (seed + 0x6d2b79f5) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeFlareTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const cx = 128;

  const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.14, 'rgba(255,255,255,0.88)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.26)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.05)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle 4-point astronomical diffraction spikes
  ctx.save();
  ctx.translate(cx, cx);
  for (let i = 0; i < 2; i++) {
    ctx.rotate(Math.PI / 2);
    const sg = ctx.createLinearGradient(-116, 0, 116, 0);
    sg.addColorStop(0, 'rgba(255,255,255,0)');
    sg.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    sg.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    sg.addColorStop(0.55, 'rgba(255,255,255,0.55)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.ellipse(0, 0, 116, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNebulaTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const lobes = [
    [128, 128, 124, 0.36],
    [98, 110, 86, 0.25],
    [156, 140, 92, 0.24],
    [136, 94, 72, 0.2]
  ];
  for (const [x, y, r, a] of lobes) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.48, `rgba(255,255,255,${a * 0.4})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDiscTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Galaxy3D {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.cb = callbacks;
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.isMobile = window.innerWidth < 768 || window.matchMedia('(pointer: coarse)').matches;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isMobile,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(THEME_BG['deep-cosmos']);
    this.scene.fog = new THREE.FogExp2(THEME_BG['deep-cosmos'], 0.0022);

    const aspect = (canvas.clientWidth || window.innerWidth) / Math.max(1, canvas.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(54, aspect, 0.5, 1400);
    this.camera.position.set(0, 68, 178);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.92;
    this.controls.panSpeed = 0.75;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 300;
    this.controls.autoRotate = !this.reduceMotion;
    this.controls.autoRotateSpeed = 0.35;

    this.texFlare = makeFlareTexture();
    this.texNebula = makeNebulaTexture();
    this.texDisc = makeDiscTexture();

    this.bgGroup = new THREE.Group();
    this.nebulaGroup = new THREE.Group();
    this.linesGroup = new THREE.Group();
    this.starsGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.scene.add(this.bgGroup, this.nebulaGroup, this.linesGroup, this.starsGroup, this.fxGroup);

    // Selection reticle
    this.reticle = new THREE.Group();
    const rMat1 = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
    const rMat2 = new THREE.MeshBasicMaterial({ color: 0xffd479, transparent: true, opacity: 0.7 });
    this.reticleRing1 = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.06, 8, 48), rMat1);
    this.reticleRing2 = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.04, 8, 48), rMat2);
    this.reticle.add(this.reticleRing1, this.reticleRing2);
    this.reticle.visible = false;
    this.scene.add(this.reticle);

    // State
    this.people = [];
    this.groups = [];
    this.settings = {
      theme: 'astral-indigo',
      bg_theme: 'deep-cosmos',
      show_labels: 'true',
      show_connections: 'true',
      show_nebulae: 'true',
      auto_orbit: 'true',
      star_glow: '1',
      default_star_color: ''
    };
    this.filter = null;
    this.searchQuery = '';
    this.selectedId = null;
    this.focusedGroupId = null;
    this.hoveredId = null;
    this.userPausedOrbit = false;
    this.introPlayed = false;

    this.starMap = new Map();
    this.hitMeshes = [];
    this.groupMeta = new Map();
    this.edges = [];
    this.pulsePoints = null;
    this.pulseData = [];
    this.bursts = [];
    this.warpLines = null;
    this.warpAlpha = 0;
    this.flight = null;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(-99, -99);
    this.pointerDownPos = null;
    this.clock = new THREE.Clock();
    this.disposed = false;

    this._buildStarfield();
    this._bindEvents();
    this._animate();
  }

  _buildStarfield() {
    const count = this.isMobile ? 850 : 2300;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const rng = seededRandom(998877);
    const tints = [
      new THREE.Color('#ffffff'),
      new THREE.Color('#cfe4ff'),
      new THREE.Color('#e3ccff'),
      new THREE.Color('#b8f3ff'),
      new THREE.Color('#ffe8ba')
    ];

    for (let i = 0; i < count; i++) {
      const r = 200 + rng() * 380;
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const c = tints[Math.floor(rng() * tints.length)];
      const dim = 0.45 + rng() * 0.55;
      colors[i * 3] = c.r * dim;
      colors[i * 3 + 1] = c.g * dim;
      colors[i * 3 + 2] = c.b * dim;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: this.isMobile ? 1.8 : 2.1,
      map: this.texDisc,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.starfield = new THREE.Points(geo, mat);
    this.bgGroup.add(this.starfield);
  }

  _bindEvents() {
    this._onResize = () => {
      if (this.disposed) return;
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    };

    this._onPointerDown = e => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.flight = null; // user takes direct camera control immediately
    };

    this._onPointerMove = e => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._pickHover(e.clientX, e.clientY);
    };

    this._onPointerUp = e => {
      if (!this.pointerDownPos) return;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      this.pointerDownPos = null;
      if (dist > 6) return; // drag/orbit, not click

      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const hitId = this._raycastStar();
      if (hitId !== null) {
        this.cb.onSelectStar?.(hitId);
      } else {
        this.cb.onClearSelection?.();
      }
    };

    this._onWheel = () => {
      this.flight = null;
    };

    window.addEventListener('resize', this._onResize);
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('pointermove', this._onPointerMove);
    this.canvas.addEventListener('pointerup', this._onPointerUp);
    this.canvas.addEventListener('wheel', this._onWheel, { passive: true });
  }

  _raycastStar() {
    if (!this.hitMeshes.length) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (!hits.length) return null;
    for (const h of hits) {
      const pid = h.object.userData.personId;
      const node = this.starMap.get(pid);
      if (node && node.visibleOpacity > 0.08) return pid;
    }
    return hits[0].object.userData.personId ?? null;
  }

  _pickHover(clientX, clientY) {
    const hitId = this._raycastStar();
    if (hitId !== this.hoveredId) {
      this.hoveredId = hitId;
      this._refreshVisualStates();
    }
    this.canvas.style.cursor = hitId !== null ? 'pointer' : 'grab';
    if (hitId !== null) {
      const node = this.starMap.get(hitId);
      this.cb.onHoverStar?.(node ? node.person : null, clientX, clientY);
    } else {
      this.cb.onHoverStar?.(null, clientX, clientY);
    }
  }

  _clearGroup(grp) {
    while (grp.children.length) {
      const obj = grp.children.pop();
      obj.traverse(child => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
          else child.material.dispose();
        }
      });
    }
  }

  setData({ people, groups, settings }) {
    this.people = people || [];
    this.groups = groups || [];
    if (settings) this.setSettings(settings, false);

    this._rebuildScene();

    if (!this.introPlayed) {
      this.introPlayed = true;
      if (this.reduceMotion) {
        this.resetView(false);
      } else {
        this.camera.position.set(0, 115, 245);
        this.controls.target.set(0, 0, 0);
        this.flyTo(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 44, 132), 1600, false);
      }
    }
  }

  setSettings(settings, refresh = true) {
    this.settings = { ...this.settings, ...settings };
    const bgHex = THEME_BG[this.settings.bg_theme] ?? THEME_BG['deep-cosmos'];
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog.color.setHex(bgHex);

    this.nebulaGroup.visible = this.settings.show_nebulae !== 'false';
    this.linesGroup.visible = this.settings.show_connections !== 'false';
    this._syncAutoRotate();

    if (refresh && this.people.length) {
      this._rebuildScene();
    } else {
      this._refreshNebulaeTheme();
    }
  }

  _syncAutoRotate() {
    const enabled = this.settings.auto_orbit !== 'false' && !this.userPausedOrbit && !this.reduceMotion && !this.selectedId;
    this.controls.autoRotate = enabled;
  }

  toggleOrbitPause() {
    this.userPausedOrbit = !this.userPausedOrbit;
    this._syncAutoRotate();
    return !this.userPausedOrbit;
  }

  _refreshNebulaeTheme() {
    // Theme accent glow is updated on rebuild
  }

  _rebuildScene() {
    this._clearGroup(this.nebulaGroup);
    this._clearGroup(this.linesGroup);
    this._clearGroup(this.starsGroup);
    this.starMap.clear();
    this.hitMeshes = [];
    this.groupMeta.clear();
    this.edges = [];
    this.pulsePoints = null;
    this.pulseData = [];

    const gById = new Map(this.groups.map(g => [g.id, g]));
    const nGroups = this.groups.length;
    const orbitR = nGroups > 1 ? 38 + nGroups * 6.5 : 0;

    // 1. Constellation 3D anchors
    this.groups.forEach((g, idx) => {
      const ang = (Math.PI * 2 * idx) / Math.max(1, nGroups) - Math.PI / 2;
      const elevation = nGroups > 1 ? Math.sin(idx * 1.9) * 14 : 0;
      const cx = orbitR * Math.cos(ang);
      const cz = orbitR * Math.sin(ang);
      this.groupMeta.set(g.id, {
        group: g,
        anchor: new THREE.Vector3(cx, elevation, cz),
        members: [],
        centroid: new THREE.Vector3(cx, elevation, cz),
        radius: 24
      });
    });

    // 2. Volumetric-feel 3D nebulae
    const [accA, accB] = THEME_ACCENTS[this.settings.theme] || THEME_ACCENTS['astral-indigo'];
    const coreSprites = [
      { pos: [0, 0, 0], scale: 98, color: accA, op: 0.22 },
      { pos: [14, -8, -14], scale: 86, color: accB, op: 0.18 }
    ];
    for (const s of coreSprites) {
      const mat = new THREE.SpriteMaterial({
        map: this.texNebula,
        color: s.color,
        transparent: true,
        opacity: s.op,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(...s.pos);
      sp.scale.set(s.scale, s.scale * 0.72, 1);
      this.nebulaGroup.add(sp);
    }

    this.groupMeta.forEach(meta => {
      const col = new THREE.Color(meta.group.color);
      const rng = seededRandom(meta.group.id * 97);
      for (let i = 0; i < 3; i++) {
        const mat = new THREE.SpriteMaterial({
          map: this.texNebula,
          color: i === 2 ? new THREE.Color(accB).lerp(col, 0.55) : col,
          transparent: true,
          opacity: 0.25 - i * 0.04,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const sp = new THREE.Sprite(mat);
        sp.position.set(
          meta.anchor.x + (rng() - 0.5) * 18,
          meta.anchor.y + (rng() - 0.5) * 12,
          meta.anchor.z + (rng() - 0.5) * 18
        );
        const sc = 42 + rng() * 24;
        sp.scale.set(sc, sc * (0.7 + rng() * 0.35), 1);
        this.nebulaGroup.add(sp);
      }
    });

    // 3. Deterministic 3D positions & Star objects
    const glowScale = Number(this.settings.star_glow || 1);
    const defaultTint = this.settings.default_star_color;

    const coreGeo = new THREE.SphereGeometry(0.55, 14, 14);
    const hitGeo = new THREE.SphereGeometry(2.35, 8, 8);
    const bridgeGeo = new THREE.TorusGeometry(1.35, 0.06, 8, 32);
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });

    this.people.forEach((p, idx) => {
      const rng = seededRandom(p.id * 7919 + 13);
      let pos = new THREE.Vector3();

      if (p.groupIds.length) {
        const anchors = p.groupIds.map(gid => this.groupMeta.get(gid)?.anchor).filter(Boolean);
        const avg = new THREE.Vector3();
        anchors.forEach(a => avg.add(a));
        avg.divideScalar(Math.max(1, anchors.length));

        if (p.bridge && anchors.length >= 2) {
          // Bridge stars float slightly elevated in the luminous bridge corridor
          pos.copy(avg).add(new THREE.Vector3(
            (rng() - 0.5) * 12,
            4 + (rng() - 0.5) * 9,
            (rng() - 0.5) * 12
          ));
        } else {
          // 3D spiral cloud around constellation anchor
          const localAngle = rng() * Math.PI * 2;
          const localRadius = 4 + Math.pow(rng(), 0.65) * 21;
          const localY = (rng() - 0.5) * 16;
          pos.set(
            avg.x + Math.cos(localAngle) * localRadius,
            avg.y + localY,
            avg.z + Math.sin(localAngle) * localRadius
          );
        }
      } else {
        const ang = (idx * 2.39996) % (Math.PI * 2);
        const rad = orbitR + 28 + rng() * 14;
        pos.set(Math.cos(ang) * rad, (rng() - 0.5) * 18, Math.sin(ang) * rad);
      }

      const primaryGroup = gById.get(p.groupIds[0]);
      const baseHex = p.star_color || defaultTint || (primaryGroup ? primaryGroup.color : '#8fb4ff');
      const starColor = new THREE.Color(baseHex);
      const healthScale = p.health === 'Bright' ? 1.25 : p.health === 'Fading' ? 0.92 : 0.66;
      const coreTint = p.health === 'Bright'
        ? new THREE.Color('#ffffff').lerp(starColor, 0.35)
        : p.health === 'Fading'
          ? new THREE.Color('#dbe8ff').lerp(starColor, 0.55)
          : new THREE.Color('#6c7ea8').lerp(starColor, 0.35);

      const starGroup = new THREE.Group();
      starGroup.position.copy(pos);

      const coreMat = new THREE.MeshBasicMaterial({
        color: coreTint,
        transparent: true,
        opacity: p.health === 'Bright' ? 1 : p.health === 'Fading' ? 0.85 : 0.52
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreMesh.scale.setScalar(healthScale * (p.bridge ? 1.18 : 1));
      starGroup.add(coreMesh);

      const flareMat = new THREE.SpriteMaterial({
        map: this.texFlare,
        color: p.bridge ? new THREE.Color('#ffd479').lerp(starColor, 0.4) : starColor,
        transparent: true,
        opacity: (p.health === 'Bright' ? 0.95 : p.health === 'Fading' ? 0.52 : 0.22),
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const flare = new THREE.Sprite(flareMat);
      const flareSize = (p.bridge ? 7.2 : 5.4) * healthScale * glowScale;
      flare.scale.set(flareSize, flareSize, 1);
      starGroup.add(flare);

      let bridgeRing = null;
      if (p.bridge) {
        const bMat = new THREE.MeshBasicMaterial({
          color: 0xffd479,
          transparent: true,
          opacity: 0.72
        });
        bridgeRing = new THREE.Mesh(bridgeGeo, bMat);
        bridgeRing.rotation.set(rng() * Math.PI, rng() * Math.PI, 0);
        starGroup.add(bridgeRing);
      }

      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.userData.personId = p.id;
      starGroup.add(hit);
      this.hitMeshes.push(hit);

      this.starsGroup.add(starGroup);
      const node = {
        person: p,
        group: starGroup,
        coreMesh,
        coreMat,
        flare,
        flareMat,
        baseFlareSize: flareSize,
        baseFlareOpacity: flareMat.opacity,
        baseCoreOpacity: coreMat.opacity,
        bridgeRing,
        pos,
        phase: rng() * Math.PI * 2,
        visibleOpacity: 1
      };
      this.starMap.set(p.id, node);

      p.groupIds.forEach(gid => {
        this.groupMeta.get(gid)?.members.push(node);
      });
    });

    // Compute accurate group centroids & radii
    this.groupMeta.forEach(meta => {
      if (!meta.members.length) return;
      const c = new THREE.Vector3();
      meta.members.forEach(m => c.add(m.pos));
      c.divideScalar(meta.members.length);
      meta.centroid.copy(c);
      let maxD = 12;
      meta.members.forEach(m => { maxD = Math.max(maxD, m.pos.distanceTo(c)); });
      meta.radius = maxD;
    });

    // 4. Constellation Filaments & Bridge Arcs
    const linePositions = [];
    const lineColors = [];

    this.groupMeta.forEach(meta => {
      const arr = meta.members;
      if (arr.length < 2) return;
      const col = new THREE.Color(meta.group.color);

      // Connect each star to its nearest neighbor + occasional secondary chord for clean constellation geometry
      const seen = new Set();
      arr.forEach((a, i) => {
        const sorted = arr
          .map((b, j) => ({ b, j, d: i === j ? Infinity : a.pos.distanceToSquared(b.pos) }))
          .sort((u, v) => u.d - v.d);
        const picks = i % 3 === 0 ? sorted.slice(0, 2) : sorted.slice(0, 1);
        for (const { b } of picks) {
          const key = a.person.id < b.person.id
            ? `${meta.group.id}:${a.person.id}-${b.person.id}`
            : `${meta.group.id}:${b.person.id}-${a.person.id}`;
          if (seen.has(key)) continue;
          seen.add(key);

          linePositions.push(a.pos.x, a.pos.y, a.pos.z, b.pos.x, b.pos.y, b.pos.z);
          lineColors.push(col.r, col.g, col.b, col.r, col.g, col.b);
          this.edges.push({ a, b, gid: meta.group.id, color: col, isBridge: false });
        }
      });
    });

    // Bridge star inter-constellation golden links
    const goldCol = new THREE.Color('#ffd479');
    this.starMap.forEach(node => {
      if (!node.person.bridge) return;
      node.person.groupIds.forEach(gid => {
        const meta = this.groupMeta.get(gid);
        if (!meta || !meta.members.length) return;
        let closest = null;
        let best = Infinity;
        for (const m of meta.members) {
          if (m.person.id === node.person.id) continue;
          const d = m.pos.distanceToSquared(node.pos);
          if (d < best) { best = d; closest = m; }
        }
        if (closest) {
          linePositions.push(node.pos.x, node.pos.y, node.pos.z, closest.pos.x, closest.pos.y, closest.pos.z);
          lineColors.push(goldCol.r, goldCol.g, goldCol.b, goldCol.r, goldCol.g, goldCol.b);
          this.edges.push({ a: node, b: closest, gid, color: goldCol, isBridge: true });
        }
      });
    });

    if (linePositions.length) {
      const lGeo = new THREE.BufferGeometry();
      lGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      lGeo.setAttribute('color', new THREE.Float32BufferAttribute(lineColors, 3));
      this.baseLineColors = new Float32Array(lineColors);
      this.linesMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      this.linesMesh = new THREE.LineSegments(lGeo, this.linesMat);
      this.linesGroup.add(this.linesMesh);
    }

    // Animated pulse dots along edges
    if (this.edges.length && !this.reduceMotion) {
      const maxPulses = Math.min(this.edges.length, this.isMobile ? 28 : 65);
      const pPos = new Float32Array(maxPulses * 3);
      const pCol = new Float32Array(maxPulses * 3);
      for (let i = 0; i < maxPulses; i++) {
        this.pulseData.push({
          edgeIdx: i % this.edges.length,
          t: (i * 0.37) % 1,
          speed: 0.16 + (i % 5) * 0.04
        });
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
      const pMat = new THREE.PointsMaterial({
        size: 1.7,
        map: this.texDisc,
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      this.pulsePoints = new THREE.Points(pGeo, pMat);
      this.linesGroup.add(this.pulsePoints);
    }

    this._refreshVisualStates();
  }

  setFilter(filter) {
    this.filter = filter || null;
    this._refreshVisualStates();
  }

  setSearch(query) {
    this.searchQuery = (query || '').trim().toLowerCase();
    this._refreshVisualStates();
  }

  setSelected(personId) {
    this.selectedId = personId ?? null;
    this._syncAutoRotate();
    this._refreshVisualStates();
    if (this.selectedId !== null) {
      const node = this.starMap.get(this.selectedId);
      if (node) {
        this.reticle.position.copy(node.pos);
        this.reticle.visible = true;
      }
    } else {
      this.reticle.visible = false;
    }
  }

  setFocusedGroup(groupId) {
    this.focusedGroupId = groupId ?? null;
    this._refreshVisualStates();
  }

  _matchesQuery(person) {
    if (!this.searchQuery) return true;
    const q = this.searchQuery;
    if (person.name.toLowerCase().includes(q)) return true;
    if ((person.category || '').toLowerCase().includes(q)) return true;
    if ((person.shared_interests || '').toLowerCase().includes(q)) return true;
    if ((person.custom_label || '').toLowerCase().includes(q)) return true;
    if ((person.health || '').toLowerCase() === q) return true;
    if (q === 'bridge' && person.bridge) return true;
    return person.groupIds.some(gid => {
      const g = this.groupMeta.get(gid)?.group;
      return g && g.name.toLowerCase().includes(q);
    });
  }

  _matchesFilter(person) {
    if (!this.filter) return true;
    if (this.filter === 'Bridge') return person.bridge;
    return person.health === this.filter;
  }

  _refreshVisualStates() {
    const hasFilter = Boolean(this.filter || this.searchQuery || this.focusedGroupId);
    const hoverNode = this.hoveredId !== null ? this.starMap.get(this.hoveredId) : null;
    const selNode = this.selectedId !== null ? this.starMap.get(this.selectedId) : null;
    const activeNode = hoverNode || selNode;
    const activeGroups = activeNode ? new Set(activeNode.person.groupIds) : null;

    this.starMap.forEach(node => {
      const p = node.person;
      let match = this._matchesQuery(p) && this._matchesFilter(p);
      if (this.focusedGroupId && !p.groupIds.includes(this.focusedGroupId)) match = false;

      let mult = 1;
      if (hasFilter && !match) mult = 0.1;
      else if (activeNode && node.person.id !== activeNode.person.id) {
        const sharesGroup = activeGroups && p.groupIds.some(g => activeGroups.has(g));
        if (!sharesGroup) mult = hasFilter ? 0.14 : 0.28;
      }

      node.visibleOpacity = mult;
      node.coreMat.opacity = node.baseCoreOpacity * mult;
      node.flareMat.opacity = node.baseFlareOpacity * (node.person.id === this.selectedId || node.person.id === this.hoveredId ? 1.25 : mult);
      if (node.bridgeRing) node.bridgeRing.material.opacity = 0.72 * mult;
    });

    // Update line brightness per edge
    if (this.linesMesh && this.baseLineColors) {
      const colAttr = this.linesMesh.geometry.getAttribute('color');
      const arr = colAttr.array;
      for (let i = 0; i < this.edges.length; i++) {
        const e = this.edges[i];
        let edgeMult = 0.45;
        if (this.focusedGroupId) {
          edgeMult = e.gid === this.focusedGroupId ? 1.2 : 0.08;
        } else if (activeNode) {
          const touches = e.a.person.id === activeNode.person.id || e.b.person.id === activeNode.person.id;
          const sameGrp = activeGroups?.has(e.gid);
          edgeMult = touches ? 1.45 : sameGrp ? 0.95 : 0.08;
        } else if (hasFilter) {
          const bothMatch = e.a.visibleOpacity > 0.5 && e.b.visibleOpacity > 0.5;
          edgeMult = bothMatch ? 0.9 : 0.1;
        }
        const idx = i * 6;
        for (let k = 0; k < 6; k++) {
          arr[idx + k] = Math.min(1, this.baseLineColors[idx + k] * edgeMult);
        }
      }
      colAttr.needsUpdate = true;
    }
  }

  focusStar(personId, triggerWarpEffect = true) {
    const node = this.starMap.get(personId);
    if (!node) return;
    const dist = this.camera.position.distanceTo(node.pos);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    if (dir.lengthSq() < 0.01) dir.set(0, 0.35, 1).normalize();
    const camDist = 22;
    const destCam = node.pos.clone().add(dir.multiplyScalar(camDist));
    destCam.y += 4;
    if (triggerWarpEffect && dist > 55) this._triggerWarp();
    this.flyTo(node.pos, destCam, 950);
  }

  focusGroup(groupId) {
    if (!groupId) {
      this.setFocusedGroup(null);
      this.resetView(true);
      return;
    }
    this.setFocusedGroup(groupId);
    const meta = this.groupMeta.get(groupId);
    if (!meta) return;
    const dist = Math.max(38, meta.radius * 2.15);
    const dir = meta.centroid.clone().normalize();
    if (dir.lengthSq() < 0.01) dir.set(0, 0.25, 1).normalize();
    const destCam = meta.centroid.clone().add(dir.multiplyScalar(dist));
    destCam.y += dist * 0.26;
    this._triggerWarp();
    this.flyTo(meta.centroid, destCam, 1050);
  }

  resetView(animate = true) {
    this.focusedGroupId = null;
    this._refreshVisualStates();
    const nGroups = this.groups.length;
    const dist = nGroups > 1 ? 92 + nGroups * 10 : 75;
    const target = new THREE.Vector3(0, 0, 0);
    const camPos = new THREE.Vector3(0, dist * 0.36, dist);
    if (animate && !this.reduceMotion) {
      this.flyTo(target, camPos, 900);
    } else {
      this.flight = null;
      this.controls.target.copy(target);
      this.camera.position.copy(camPos);
      this.controls.update();
    }
  }

  zoomBy(factor) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const len = THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(len);
    const dest = this.controls.target.clone().add(offset);
    if (this.reduceMotion) {
      this.camera.position.copy(dest);
      this.controls.update();
    } else {
      this.flyTo(this.controls.target, dest, 320);
    }
  }

  flyTo(targetVec, camPosVec, duration = 900) {
    if (this.reduceMotion) {
      this.flight = null;
      this.controls.target.copy(targetVec);
      this.camera.position.copy(camPosVec);
      this.controls.update();
      return;
    }
    this.flight = {
      startTime: performance.now(),
      duration,
      fromTarget: this.controls.target.clone(),
      toTarget: targetVec.clone(),
      fromCam: this.camera.position.clone(),
      toCam: camPosVec.clone()
    };
  }

  triggerSupernova(personId) {
    if (this.reduceMotion) return;
    const node = this.starMap.get(personId);
    if (!node) return;

    const count = 48;
    const positions = new Float32Array(count * 3);
    const velocities = [];
    const rng = seededRandom(Date.now() & 0xffff);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = node.pos.x;
      positions[i * 3 + 1] = node.pos.y;
      positions[i * 3 + 2] = node.pos.z;
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const sp = 0.25 + rng() * 0.55;
      velocities.push(new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * sp,
        Math.cos(phi) * sp,
        Math.sin(phi) * Math.sin(theta) * sp
      ));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      size: 2.3,
      map: this.texFlare,
      color: 0xffeba8,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const pts = new THREE.Points(geo, mat);
    this.fxGroup.add(pts);
    this.bursts.push({ pts, geo, mat, velocities, age: 0, maxAge: 1.15 });
  }

  _triggerWarp() {
    if (this.reduceMotion) return;
    if (this.warpLines) {
      this.fxGroup.remove(this.warpLines);
      this.warpLines.geometry.dispose();
      this.warpLines.material.dispose();
    }
    const count = 90;
    const pos = new Float32Array(count * 6);
    const rng = seededRandom(Date.now() & 0xffff);
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const center = this.camera.position.clone().add(forward.clone().multiplyScalar(42));
    for (let i = 0; i < count; i++) {
      const ang = rng() * Math.PI * 2;
      const r = 10 + rng() * 34;
      const rx = Math.cos(ang) * r;
      const ry = Math.sin(ang) * r;
      const p1 = center.clone().add(new THREE.Vector3(rx, ry, (rng() - 0.5) * 35));
      const p2 = p1.clone().add(forward.clone().multiplyScalar(14 + rng() * 14));
      pos[i * 6] = p1.x; pos[i * 6 + 1] = p1.y; pos[i * 6 + 2] = p1.z;
      pos[i * 6 + 3] = p2.x; pos[i * 6 + 4] = p2.y; pos[i * 6 + 5] = p2.z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xcbe4ff,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.warpLines = new THREE.LineSegments(geo, mat);
    this.warpAlpha = 0.55;
    this.fxGroup.add(this.warpLines);
  }

  _projectLabels() {
    if (!this.cb.onProjectLabels) return;
    if (this.settings.show_labels === 'false') {
      this.cb.onProjectLabels([]);
      return;
    }
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const out = [];
    this.groupMeta.forEach(meta => {
      if (!meta.members.length) return;
      const v = meta.centroid.clone().add(new THREE.Vector3(0, meta.radius * 0.45 + 6, 0));
      v.project(this.camera);
      if (v.z > 1 || v.z < -1) return;
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      if (x < -80 || x > w + 80 || y < 56 || y > h - 76) return;
      out.push({
        id: meta.group.id,
        name: meta.group.name,
        color: meta.group.color,
        stars: meta.group.stars,
        x,
        y,
        active: this.focusedGroupId === meta.group.id
      });
    });
    this.cb.onProjectLabels(out);
  }

  _animate = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this._animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    // Smooth camera flight
    if (this.flight) {
      const raw = (performance.now() - this.flight.startTime) / this.flight.duration;
      const t = Math.min(1, raw);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.controls.target.lerpVectors(this.flight.fromTarget, this.flight.toTarget, ease);
      this.camera.position.lerpVectors(this.flight.fromCam, this.flight.toCam, ease);
      if (t >= 1) this.flight = null;
    }

    this.controls.update();

    // Subtle organic pulsing & bridge ring rotation
    if (!this.reduceMotion) {
      this.starMap.forEach(node => {
        if (node.person.health === 'Bright' && node.visibleOpacity > 0.2) {
          const pulse = 1 + Math.sin(elapsed * 2.1 + node.phase) * 0.12;
          node.flare.scale.set(node.baseFlareSize * pulse, node.baseFlareSize * pulse, 1);
        }
        if (node.bridgeRing) {
          node.bridgeRing.rotation.z += dt * 0.65;
          node.bridgeRing.rotation.x += dt * 0.3;
        }
      });

      if (this.reticle.visible) {
        this.reticleRing1.rotation.z += dt * 1.1;
        this.reticleRing2.rotation.x += dt * 0.8;
        this.reticleRing2.rotation.y -= dt * 0.6;
        const sc = 1 + Math.sin(elapsed * 3.5) * 0.08;
        this.reticle.scale.setScalar(sc);
      }

      // Animated pulse dots along active or visible constellation edges
      if (this.pulsePoints && this.edges.length && this.linesGroup.visible) {
        const activeId = this.hoveredId ?? this.selectedId;
        const posAttr = this.pulsePoints.geometry.getAttribute('position');
        const colAttr = this.pulsePoints.geometry.getAttribute('color');
        const pArr = posAttr.array;
        const cArr = colAttr.array;

        const filteredEdges = activeId
          ? this.edges.filter(e => e.a.person.id === activeId || e.b.person.id === activeId || e.gid === this.focusedGroupId)
          : this.focusedGroupId
            ? this.edges.filter(e => e.gid === this.focusedGroupId)
            : this.edges;
        const pool = filteredEdges.length ? filteredEdges : this.edges;

        for (let i = 0; i < this.pulseData.length; i++) {
          const pd = this.pulseData[i];
          pd.t = (pd.t + dt * pd.speed * (activeId ? 2.1 : 1)) % 1;
          const edge = pool[i % pool.length];
          const x = THREE.MathUtils.lerp(edge.a.pos.x, edge.b.pos.x, pd.t);
          const y = THREE.MathUtils.lerp(edge.a.pos.y, edge.b.pos.y, pd.t);
          const z = THREE.MathUtils.lerp(edge.a.pos.z, edge.b.pos.z, pd.t);
          pArr[i * 3] = x;
          pArr[i * 3 + 1] = y;
          pArr[i * 3 + 2] = z;
          cArr[i * 3] = edge.color.r;
          cArr[i * 3 + 1] = edge.color.g;
          cArr[i * 3 + 2] = edge.color.b;
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
      }

      // Supernova bursts
      for (let i = this.bursts.length - 1; i >= 0; i--) {
        const b = this.bursts[i];
        b.age += dt;
        const posAttr = b.geo.getAttribute('position');
        const arr = posAttr.array;
        for (let j = 0; j < b.velocities.length; j++) {
          arr[j * 3] += b.velocities[j].x;
          arr[j * 3 + 1] += b.velocities[j].y;
          arr[j * 3 + 2] += b.velocities[j].z;
        }
        posAttr.needsUpdate = true;
        b.mat.opacity = Math.max(0, 1 - b.age / b.maxAge);
        if (b.age >= b.maxAge) {
          this.fxGroup.remove(b.pts);
          b.geo.dispose();
          b.mat.dispose();
          this.bursts.splice(i, 1);
        }
      }

      // Warp streak fade
      if (this.warpLines) {
        this.warpAlpha -= dt * 0.9;
        if (this.warpAlpha <= 0) {
          this.fxGroup.remove(this.warpLines);
          this.warpLines.geometry.dispose();
          this.warpLines.material.dispose();
          this.warpLines = null;
        } else {
          this.warpLines.material.opacity = this.warpAlpha;
        }
      }

      this.starfield.rotation.y += dt * 0.004;
    }

    this.renderer.render(this.scene, this.camera);
    this._projectLabels();
  };

  getCameraSnapshot() {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL('image/png');
  }

  destroy() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('pointerup', this._onPointerUp);
    this.canvas.removeEventListener('wheel', this._onWheel);
    this.controls.dispose();
    this.texFlare.dispose();
    this.texNebula.dispose();
    this.texDisc.dispose();
    this.renderer.dispose();
  }
}
