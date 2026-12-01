function seededRandom(seed) {
  let s = (seed + 0x6d2b79f5) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Galaxy2DFallback {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks;
    this.people = [];
    this.groups = [];
    this.settings = { show_labels: 'true', show_connections: 'true', show_nebulae: 'true' };
    this.nodes = [];
    this.edges = [];
    this.groupCenters = new Map();
    this.cam = { x: 0, y: 0, k: 1 };
    this.selectedId = null;
    this.focusedGroupId = null;
    this.hoveredId = null;
    this.filter = null;
    this.searchQuery = '';
    this.drag = null;
    this.bursts = [];
    this.disposed = false;

    this._resize();
    this._bindEvents();
    this._loop();
  }

  _resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
  };

  _bindEvents() {
    window.addEventListener('resize', this._resize);
    this._down = e => {
      this.drag = { sx: e.clientX, sy: e.clientY, cx: this.cam.x, cy: this.cam.y, moved: false };
    };
    this._move = e => {
      if (this.drag) {
        const dx = e.clientX - this.drag.sx;
        const dy = e.clientY - this.drag.sy;
        if (Math.hypot(dx, dy) > 4) this.drag.moved = true;
        this.cam.x = this.drag.cx + dx;
        this.cam.y = this.drag.cy + dy;
        return;
      }
      const hit = this._pick(e.clientX, e.clientY);
      this.hoveredId = hit?.person.id ?? null;
      this.canvas.style.cursor = hit ? 'pointer' : 'grab';
      this.cb.onHoverStar?.(hit ? hit.person : null, e.clientX, e.clientY);
    };
    this._up = e => {
      if (!this.drag) return;
      const moved = this.drag.moved;
      this.drag = null;
      if (moved) return;
      const hit = this._pick(e.clientX, e.clientY);
      if (hit) this.cb.onSelectStar?.(hit.person.id);
      else this.cb.onClearSelection?.();
    };
    this._wheel = e => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      this.zoomBy(1 / factor);
    };
    this.canvas.addEventListener('pointerdown', this._down);
    this.canvas.addEventListener('pointermove', this._move);
    this.canvas.addEventListener('pointerup', this._up);
    this.canvas.addEventListener('wheel', this._wheel, { passive: false });
  }

  _toScreen(wx, wy) {
    return [this.w / 2 + this.cam.x + wx * this.cam.k, this.h / 2 + this.cam.y + wy * this.cam.k];
  }

  _pick(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    const px = cx - r.left, py = cy - r.top;
    let best = null, bestD = 18;
    for (const n of this.nodes) {
      const [sx, sy] = this._toScreen(n.x, n.y);
      const d = Math.hypot(px - sx, py - sy);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  setData({ people, groups, settings }) {
    this.people = people || [];
    this.groups = groups || [];
    if (settings) this.settings = { ...this.settings, ...settings };
    this._layout();
  }

  setSettings(settings) {
    this.settings = { ...this.settings, ...settings };
  }

  _layout() {
    this.nodes = [];
    this.edges = [];
    this.groupCenters.clear();
    const nG = this.groups.length;
    const R = nG > 1 ? 150 + nG * 35 : 0;
    const anchors = new Map();
    this.groups.forEach((g, i) => {
      const a = (Math.PI * 2 * i) / Math.max(1, nG) - Math.PI / 2;
      anchors.set(g.id, { x: Math.cos(a) * R, y: Math.sin(a) * R, group: g, members: [] });
    });

    const gById = new Map(this.groups.map(g => [g.id, g]));
    this.people.forEach((p, idx) => {
      const rng = seededRandom(p.id * 7919);
      let x = 0, y = 0;
      if (p.groupIds.length) {
        const pts = p.groupIds.map(id => anchors.get(id)).filter(Boolean);
        const ax = pts.reduce((s, q) => s + q.x, 0) / pts.length;
        const ay = pts.reduce((s, q) => s + q.y, 0) / pts.length;
        const ang = rng() * Math.PI * 2;
        const rad = 18 + Math.pow(rng(), 0.7) * 95;
        x = ax + Math.cos(ang) * rad;
        y = ay + Math.sin(ang) * rad;
      } else {
        const ang = idx * 2.4;
        x = Math.cos(ang) * (R + 120);
        y = Math.sin(ang) * (R + 120);
      }
      const primary = gById.get(p.groupIds[0]);
      const color = p.star_color || this.settings.default_star_color || primary?.color || '#8fb4ff';
      const node = { person: p, x, y, color };
      this.nodes.push(node);
      p.groupIds.forEach(gid => anchors.get(gid)?.members.push(node));
    });

    anchors.forEach((a, gid) => {
      this.groupCenters.set(gid, a);
      a.members.forEach((m, i) => {
        if (a.members[i + 1]) this.edges.push({ a: m, b: a.members[i + 1], color: a.group.color, gid });
      });
    });
  }

  setFilter(f) { this.filter = f || null; }
  setSearch(q) { this.searchQuery = (q || '').trim().toLowerCase(); }
  setSelected(id) { this.selectedId = id ?? null; }
  setFocusedGroup(id) { this.focusedGroupId = id ?? null; }
  toggleOrbitPause() { return false; }

  focusStar(id) {
    const n = this.nodes.find(x => x.person.id === id);
    if (!n) return;
    this.cam.k = Math.max(1.6, this.cam.k);
    this.cam.x = -n.x * this.cam.k;
    this.cam.y = -n.y * this.cam.k;
  }

  focusGroup(gid) {
    this.focusedGroupId = gid ?? null;
    if (!gid) return this.resetView();
    const g = this.groupCenters.get(gid);
    if (!g) return;
    this.cam.k = 1.25;
    this.cam.x = -g.x * this.cam.k;
    this.cam.y = -g.y * this.cam.k;
  }

  resetView() {
    this.focusedGroupId = null;
    this.cam = { x: 0, y: 0, k: 0.85 };
  }

  zoomBy(factor) {
    this.cam.k = Math.max(0.3, Math.min(4, this.cam.k / factor));
  }

  triggerSupernova(id) {
    const n = this.nodes.find(x => x.person.id === id);
    if (n) this.bursts.push({ x: n.x, y: n.y, r: 4, a: 1 });
  }

  _match(p) {
    if (this.focusedGroupId && !p.groupIds.includes(this.focusedGroupId)) return false;
    if (this.filter === 'Bridge' && !p.bridge) return false;
    if (this.filter && this.filter !== 'Bridge' && p.health !== this.filter) return false;
    if (this.searchQuery) {
      const q = this.searchQuery;
      const gHit = p.groupIds.some(gid => (this.groupCenters.get(gid)?.group.name || '').toLowerCase().includes(q));
      if (!p.name.toLowerCase().includes(q) && !gHit && !(p.shared_interests || '').toLowerCase().includes(q)) return false;
    }
    return true;
  }

  _loop = () => {
    if (this.disposed) return;
    requestAnimationFrame(this._loop);
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#030612';
    ctx.fillRect(0, 0, this.w, this.h);

    if (this.settings.show_nebulae !== 'false') {
      this.groupCenters.forEach(g => {
        const [sx, sy] = this._toScreen(g.x, g.y);
        const rad = 140 * this.cam.k;
        const grd = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
        grd.addColorStop(0, g.group.color + '2e');
        grd.addColorStop(1, 'transparent');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    if (this.settings.show_connections !== 'false') {
      ctx.lineWidth = 1;
      for (const e of this.edges) {
        const [ax, ay] = this._toScreen(e.a.x, e.a.y);
        const [bx, by] = this._toScreen(e.b.x, e.b.y);
        ctx.strokeStyle = e.color + '44';
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
    }

    const hasF = Boolean(this.filter || this.searchQuery || this.focusedGroupId);
    for (const n of this.nodes) {
      const [sx, sy] = this._toScreen(n.x, n.y);
      const ok = this._match(n.person);
      ctx.globalAlpha = hasF ? (ok ? 1 : 0.14) : (n.person.health === 'Bright' ? 1 : n.person.health === 'Fading' ? 0.65 : 0.35);
      const r = n.person.bridge ? 5.5 : 4;
      ctx.fillStyle = n.color;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
      if (n.person.bridge) {
        ctx.strokeStyle = '#ffd479';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sx, sy, r + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (n.person.id === this.selectedId) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(sx, sy, r + 7, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.r += 1.8;
      b.a -= 0.03;
      if (b.a <= 0) { this.bursts.splice(i, 1); continue; }
      const [sx, sy] = this._toScreen(b.x, b.y);
      ctx.strokeStyle = `rgba(255, 226, 150, ${b.a})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (this.cb.onProjectLabels) {
      if (this.settings.show_labels === 'false') this.cb.onProjectLabels([]);
      else {
        const lbls = [];
        this.groupCenters.forEach((g, id) => {
          const [x, y] = this._toScreen(g.x, g.y - 90);
          lbls.push({ id, name: g.group.name, color: g.group.color, stars: g.group.stars, x, y, active: this.focusedGroupId === id });
        });
        this.cb.onProjectLabels(lbls);
      }
    }
  };

  getCameraSnapshot() {
    return this.canvas.toDataURL('image/png');
  }

  destroy() {
    this.disposed = true;
    window.removeEventListener('resize', this._resize);
    this.canvas.removeEventListener('pointerdown', this._down);
    this.canvas.removeEventListener('pointermove', this._move);
    this.canvas.removeEventListener('pointerup', this._up);
    this.canvas.removeEventListener('wheel', this._wheel);
  }
}
