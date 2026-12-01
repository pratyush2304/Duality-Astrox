import { api, uploadPhoto } from './api.js';
import { Galaxy3D } from './galaxy3d.js';
import { Galaxy2DFallback } from './galaxy2d.js';
import { renderPosterCanvas } from './poster.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fmtDate = iso => iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const toDateInput = iso => iso ? new Date(iso).toLocaleDateString('en-CA') : '';
const agoText = d => d === null || d === undefined ? 'never' : d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;

const S = {
  people: [],
  groups: [],
  memories: [],
  settings: {},
  selectedId: null,
  focusedGroupId: null,
  filter: null,
  query: '',
  editPersonId: null,
  exportRatio: '16:9',
  snapshotUrl: null,
  engine: null,
  is3D: true
};

// Light-dismiss fallback for browsers without <dialog closedby="any">
if (!('closedBy' in HTMLDialogElement.prototype)) {
  const outside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of $$('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', e => { pressedOutside = outside(e, dialog); });
    dialog.addEventListener('pointerup', e => { if (pressedOutside && outside(e, dialog)) dialog.close(); });
  }
}

// Toast
let toastTimer;
function toast(msg, isError = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast show' + (isError ? ' bad' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 3200);
}

async function runAction(fn, successMsg) {
  try {
    const res = await fn();
    await loadGalaxy();
    if (successMsg) toast(successMsg);
    return res;
  } catch (err) {
    toast(err.message || 'Action failed', true);
    return null;
  }
}

// Initialize 3D WebGL Engine with graceful 2D fallback
function initEngine() {
  const canvas = $('#galaxyCanvas');
  const callbacks = {
    onSelectStar: id => selectStar(id, true),
    onClearSelection: () => {
      if (S.selectedId !== null) {
        S.selectedId = null;
        S.engine?.setSelected(null);
        renderProfileSheet();
      }
    },
    onHoverStar: (person, x, y) => renderTooltip(person, x, y),
    onProjectLabels: labels => renderProjectedLabels(labels)
  };

  try {
    S.engine = new Galaxy3D(canvas, callbacks);
    S.is3D = true;
    $('#renderModeBadge').textContent = '3D WebGL';
  } catch (err) {
    console.warn('WebGL unavailable, using 2D Canvas fallback:', err);
    S.engine = new Galaxy2DFallback(canvas, callbacks);
    S.is3D = false;
    $('#renderModeBadge').textContent = '2D Fallback';
    $('#orbitToggleBtn').hidden = true;
  }
}

// Apply personalization settings to document & engine
function applySettingsToUI(settings) {
  S.settings = settings || {};
  document.documentElement.dataset.theme = S.settings.theme || 'astral-indigo';
  document.documentElement.dataset.bg = S.settings.bg_theme || 'deep-cosmos';
  const title = S.settings.galaxy_title || 'Friendship Galaxy';
  $('#galaxyTitleText').textContent = title;
  $('#expTitleInput').value = title;
  $('#labelsToggleBtn').setAttribute('aria-pressed', String(S.settings.show_labels !== 'false'));

  const isOrbiting = S.settings.auto_orbit !== 'false' && !(S.engine?.userPausedOrbit);
  $('#orbitToggleBtn').textContent = isOrbiting ? '❚❚' : '▶';
  $('#orbitToggleBtn').setAttribute('aria-label', isOrbiting ? 'Pause gentle cosmic orbit' : 'Resume gentle cosmic orbit');
}

// Projected 3D constellation labels
let lastLabelHtml = '';
function renderProjectedLabels(labels) {
  const layer = $('#constellationLabels');
  if (!labels.length) {
    if (lastLabelHtml !== '') { layer.innerHTML = ''; lastLabelHtml = ''; }
    return;
  }
  // Update efficiently without trashing DOM if unchanged
  const map = new Map(labels.map(l => [String(l.id), l]));
  const existing = new Map($$('.constellation-tag', layer).map(el => [el.dataset.gid, el]));

  existing.forEach((el, gid) => {
    if (!map.has(gid)) el.remove();
  });

  labels.forEach(l => {
    let el = existing.get(String(l.id));
    if (!el) {
      el = document.createElement('button');
      el.type = 'button';
      el.className = 'constellation-tag';
      el.dataset.gid = String(l.id);
      el.innerHTML = `<span class="ct-dot" aria-hidden="true"></span><span class="ct-name"></span><span class="ct-count"></span>`;
      layer.appendChild(el);
    }
    el.style.setProperty('--c', l.color);
    el.style.left = `${l.x.toFixed(1)}px`;
    el.style.top = `${l.y.toFixed(1)}px`;
    el.classList.toggle('active', Boolean(l.active));
    el.querySelector('.ct-name').textContent = l.name;
    el.querySelector('.ct-count').textContent = l.stars;
  });
  lastLabelHtml = 'active';
}

function renderTooltip(person, x, y) {
  const tt = $('#hoverTooltip');
  if (!person) {
    tt.hidden = true;
    return;
  }
  const gNames = person.groupIds.map(id => S.groups.find(g => g.id === id)?.name).filter(Boolean);
  tt.innerHTML = `
    <div class="ht-head">
      <span class="ht-name">${esc(person.name)}</span>
      <span class="badge ${person.health.toLowerCase()}">${person.health}</span>
    </div>
    <div class="ht-meta">
      ${esc(person.category || 'Friend')}${person.bridge ? ' · ✦ Bridge' : ''}
    </div>
    <div class="ht-meta">
      ${gNames.length ? esc(gNames.join(' · ')) : 'Unassigned'} · ${person.last_contacted ? agoText(person.days) : 'Never contacted'}
    </div>
  `;
  const left = Math.max(110, Math.min(window.innerWidth - 120, x));
  const top = Math.max(90, y);
  tt.style.left = `${left}px`;
  tt.style.top = `${top}px`;
  tt.hidden = false;
}

// Bottom Constellation & Health Strip
function renderBottomDock() {
  const strip = $('#constellationStrip');
  const allBtn = `<button type="button" class="c-pill${S.focusedGroupId === null ? ' active' : ''}" data-focus-group="0" style="--c:var(--accent)">✦ All (${S.people.length})</button>`;
  const groupBtns = S.groups.map(g =>
    `<button type="button" class="c-pill${S.focusedGroupId === g.id ? ' active' : ''}" data-focus-group="${g.id}" style="--c:${esc(g.color)}"><span class="c-dot" aria-hidden="true"></span>${esc(g.name)} <small>(${g.stars})</small></button>`
  ).join('');
  strip.innerHTML = allBtn + groupBtns;

  $$('#healthStrip .filter-chip').forEach(btn => {
    btn.setAttribute('aria-pressed', String(S.filter === btn.dataset.filter));
  });
}

// Focused Constellation Spotlight Banner
function renderGroupSpotlight() {
  const box = $('#groupSpotlight');
  const g = S.groups.find(x => x.id === S.focusedGroupId);
  if (!g) {
    box.hidden = true;
    return;
  }
  const members = S.people.filter(p => p.groupIds.includes(g.id));
  box.innerHTML = `
    <div class="gs-head">
      <div class="gs-title">
        <span class="c-dot" style="--c:${esc(g.color)};width:12px;height:12px"></span>
        <h2>${esc(g.name)}</h2>
      </div>
      <button type="button" class="close-btn" data-focus-group="0" aria-label="Exit constellation view">✕</button>
    </div>
    <div class="gs-stats">
      <span>${plural(g.stars, 'star')}</span>
      <span>${plural(g.bridges, 'bridge')}</span>
      <span>${g.bright} bright</span>
      <span>${g.fading} fading</span>
    </div>
    <div class="gs-members">
      ${members.slice(0, 24).map(m =>
        `<button type="button" class="mini-star-btn" data-pick-star="${m.id}"><span class="status-dot ${m.health.toLowerCase()}"></span>${esc(m.name)}</button>`
      ).join('')}
      ${members.length > 24 ? `<span class="muted">+${members.length - 24} more</span>` : ''}
    </div>
  `;
  box.hidden = false;
}

// Right Contextual Friend Profile & Memories Sheet
function renderProfileSheet() {
  const sheet = $('#profileSheet');
  const p = S.people.find(x => x.id === S.selectedId);
  if (!p) {
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    return;
  }

  const primaryGroup = S.groups.find(g => g.id === p.groupIds[0]);
  const starColor = p.star_color || primaryGroup?.color || '#74afff';
  const interests = (p.shared_interests || '').split(',').map(s => s.trim()).filter(Boolean);
  const mems = S.memories.filter(m => m.person_id === p.id);

  sheet.innerHTML = `
    <button type="button" class="close-btn ps-close" data-act="close-profile" aria-label="Close profile">✕</button>

    <div class="ps-hero">
      <div class="ps-avatar" style="--star-c:${esc(starColor)}">
        <span>${esc([...p.name][0]?.toUpperCase() || '✦')}</span>
        ${p.photo_url ? `<img src="${esc(p.photo_url)}" alt="${esc(p.name)}" referrerpolicy="no-referrer">` : ''}
      </div>
      <div>
        <h2 class="ps-name">${esc(p.name)}</h2>
        <div class="ps-badges">
          <span class="badge ${p.health.toLowerCase()}">${esc(p.health)}</span>
          ${p.bridge ? '<span class="badge bridge">✦ Bridge Star</span>' : ''}
          <span class="badge category">${esc(p.category || 'Friend')}</span>
          ${p.custom_label ? `<span class="badge category">${esc(p.custom_label)}</span>` : ''}
        </div>
      </div>
    </div>

    <div class="ps-telemetry">
      <div class="tel-box">
        <small>Last Connected</small>
        <strong>${p.last_contacted ? `${agoText(p.days)} (${fmtDate(p.last_contacted)})` : 'Not recorded'}</strong>
      </div>
      <div class="tel-box">
        <small>Friendship Duration</small>
        <strong>${p.durationText ? `${p.durationText}` : 'Not set'}</strong>
        ${p.friends_since ? `<span class="muted small-note">Since ${fmtDate(p.friends_since)}</span>` : ''}
      </div>
    </div>

    ${interests.length ? `
      <div class="ps-section">
        <div class="ps-section-head"><h3>Shared Interests</h3></div>
        <div class="interest-tags">
          ${interests.map(tag => `<span class="interest-tag">${esc(tag)}</span>`).join('')}
        </div>
      </div>
    ` : ''}

    ${p.notes ? `
      <div class="ps-section">
        <div class="ps-section-head"><h3>Personal Notes</h3></div>
        <p class="notes-box">${esc(p.notes)}</p>
      </div>
    ` : ''}

    <div class="ps-section">
      <div class="ps-section-head"><h3>Associated Constellations</h3></div>
      <div class="chip-grid" role="group" aria-label="Constellation memberships">
        ${S.groups.map(g => {
          const on = p.groupIds.includes(g.id);
          return `<button type="button" class="chip${on ? ' on' : ''}" data-toggle-membership="${g.id}" aria-pressed="${on}" style="--c:${esc(g.color)}">${esc(g.name)}</button>`;
        }).join('')}
      </div>
    </div>

    <div class="ps-actions">
      <button type="button" class="pill primary" data-act="reignite" data-id="${p.id}">✦ Mark Reconnected</button>
      <button type="button" class="pill" data-act="edit-person" data-id="${p.id}">Edit Profile</button>
      <button type="button" class="pill danger" data-act="delete-person" data-id="${p.id}">Delete</button>
    </div>

    <div class="ps-section">
      <div class="ps-section-head">
        <h3>Memories &amp; Timeline (${mems.length})</h3>
        <button type="button" class="pill sm" data-act="add-memory" data-id="${p.id}">+ Add Memory</button>
      </div>
      ${mems.length ? `
        <div class="timeline">
          ${mems.map(m => `
            <article class="memory-card${m.is_milestone ? ' milestone' : ''}">
              <div class="memory-top">
                <div>
                  <strong>${m.is_milestone ? '★ ' : ''}${esc(m.title)}</strong>
                  <div class="memory-date">${m.memory_date ? fmtDate(m.memory_date) : fmtDate(m.created_at)}</div>
                </div>
                <button type="button" class="del-mem-btn" data-del-memory="${m.id}" aria-label="Delete memory">✕</button>
              </div>
              ${m.photo_url ? `<img class="memory-img" src="${esc(m.photo_url)}" alt="${esc(m.title)}" loading="lazy">` : ''}
              ${m.description ? `<p class="memory-desc">${esc(m.description)}</p>` : ''}
            </article>
          `).join('')}
        </div>
      ` : '<p class="muted small-note">No memories recorded yet. Capture a milestone, photo, or favorite story together.</p>'}
    </div>

    <p class="health-footnote">Orbit status is user-defined from your contact date (${p.health === 'Bright' ? '≤ 30d' : p.health === 'Fading' ? '31–90d' : '> 90d / unset'}) and is purely illustrative.</p>
  `;

  const avatarImg = sheet.querySelector('.ps-avatar img');
  if (avatarImg) avatarImg.onerror = () => avatarImg.remove();

  sheet.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => sheet.classList.add('open'));
}

// Search Dropdown
function getSearchMatches(q) {
  if (!q) return { people: [], groups: [] };
  const ql = q.toLowerCase();
  const groups = S.groups.filter(g => g.name.toLowerCase().includes(ql));
  const people = S.people.filter(p =>
    p.name.toLowerCase().includes(ql) ||
    (p.category || '').toLowerCase().includes(ql) ||
    (p.shared_interests || '').toLowerCase().includes(ql) ||
    (p.custom_label || '').toLowerCase().includes(ql) ||
    (p.health || '').toLowerCase() === ql ||
    (ql === 'bridge' && p.bridge) ||
    p.groupIds.some(gid => (S.groups.find(g => g.id === gid)?.name || '').toLowerCase().includes(ql))
  );
  return { people, groups };
}

function renderSearchDropdown() {
  const dd = $('#searchDropdown');
  $('#clearSearchBtn').hidden = !S.query;
  if (!S.query) {
    dd.hidden = true;
    dd.innerHTML = '';
    return;
  }
  const { people, groups } = getSearchMatches(S.query);
  if (!people.length && !groups.length) {
    dd.innerHTML = `<div class="sd-head">No stars or constellations match “${esc(S.query)}”</div>`;
    dd.hidden = false;
    return;
  }
  let html = '';
  if (groups.length) {
    html += `<div class="sd-head">Constellations (${groups.length})</div>`;
    html += groups.slice(0, 4).map(g => `
      <button type="button" class="sd-item" data-focus-group="${g.id}">
        <span class="c-dot" style="--c:${esc(g.color)}"></span>
        <span class="sd-main"><b>${esc(g.name)}</b><small>${plural(g.stars, 'star')} · ${plural(g.bridges, 'bridge')}</small></span>
      </button>
    `).join('');
  }
  if (people.length) {
    html += `<div class="sd-head">Stars (${people.length})</div>`;
    html += people.slice(0, 18).map(p => {
      const gNames = p.groupIds.map(id => S.groups.find(g => g.id === id)?.name).filter(Boolean).join(', ');
      return `
        <button type="button" class="sd-item" data-pick-star="${p.id}">
          <span class="status-dot ${p.health.toLowerCase()}"></span>
          <span class="sd-main">
            <b>${esc(p.name)}${p.bridge ? ' ✦' : ''}</b>
            <small>${esc(p.category || 'Friend')}${gNames ? ` · ${esc(gNames)}` : ''}</small>
          </span>
          <span class="badge ${p.health.toLowerCase()}">${p.health}</span>
        </button>
      `;
    }).join('');
  }
  dd.innerHTML = html;
  dd.hidden = false;
}

// Selection & Focus
function selectStar(id, fly = true) {
  S.selectedId = id;
  S.engine?.setSelected(id);
  if (fly) S.engine?.focusStar(id, true);
  renderProfileSheet();
  $('#searchDropdown').hidden = true;
}

function focusConstellation(gid) {
  S.focusedGroupId = gid || null;
  S.engine?.focusGroup(S.focusedGroupId);
  renderBottomDock();
  renderGroupSpotlight();
  $('#searchDropdown').hidden = true;
}

// Person Form Modal (Add / Edit)
function openPersonModal(person = null) {
  S.editPersonId = person ? person.id : null;
  $('#personDialogTitle').textContent = person ? `Edit ${person.name}` : 'Add a New Star';
  $('#fSaveBtn').textContent = person ? 'Save Changes' : 'Add Star to Galaxy';

  $('#fName').value = person?.name || '';
  $('#fCategory').value = person?.category || 'Friend';
  $('#fFriendsSince').value = toDateInput(person?.friends_since);
  $('#fLastContacted').value = person ? toDateInput(person.last_contacted) : toDateInput(new Date().toISOString());
  $('#fFriendsSince').max = toDateInput(new Date().toISOString());
  $('#fLastContacted').max = toDateInput(new Date().toISOString());
  $('#fLabel').value = person?.custom_label || '';
  $('#fInterests').value = person?.shared_interests || '';
  $('#fNotes').value = person?.notes || '';
  $('#fPhotoUrl').value = person?.photo_url || '';

  const hasCustomColor = Boolean(person?.star_color);
  $('#fUseCustomColor').checked = hasCustomColor;
  $('#fStarColor').value = person?.star_color || '#6ea8ff';
  updatePhotoPreview('#fPhotoPreview', person?.photo_url || '', person?.name?.[0] || '✦');

  const checked = new Set(person?.groupIds || (S.focusedGroupId ? [S.focusedGroupId] : []));
  $('#fGroups').innerHTML = S.groups.length
    ? S.groups.map(g => `<label class="chip" style="--c:${esc(g.color)}"><input type="checkbox" value="${g.id}"${checked.has(g.id) ? ' checked' : ''}> ${esc(g.name)}</label>`).join('')
    : '<p class="muted small-note">No constellations yet. Create one in Constellations first.</p>';

  $('#personDialog').showModal();
}

function updatePhotoPreview(selector, url, fallback = '✦') {
  const el = $(selector);
  if (url) {
    el.innerHTML = `<img src="${esc(url)}" alt="Preview">`;
    el.querySelector('img').onerror = () => { el.textContent = fallback; };
  } else {
    el.textContent = fallback;
  }
}

// Constellation Manager Modal
function renderGroupsManager() {
  const list = $('#groupsManagerList');
  if (!S.groups.length) {
    list.innerHTML = '<p class="muted">No constellations yet. Create one above to organize your stars.</p>';
    return;
  }
  list.innerHTML = S.groups.map(g => `
    <form class="gm-row" data-update-group="${g.id}">
      <input type="color" name="color" value="${esc(g.color)}" aria-label="Color for ${esc(g.name)}">
      <input type="text" name="name" value="${esc(g.name)}" maxlength="40" required aria-label="Rename ${esc(g.name)}">
      <button type="submit" class="pill sm">Save</button>
      <button type="button" class="pill sm" data-focus-from-mgr="${g.id}">Explore</button>
      <button type="button" class="pill sm danger" data-delete-group="${g.id}">Delete</button>
      <div class="gm-meta">
        <span>Type: ${esc(g.kind)}</span>
        <span>${plural(g.stars, 'star')} · ${plural(g.bridges, 'bridge')} · ${g.bright} bright</span>
      </div>
    </form>
  `).join('');
}

// Friendship Intelligence Observatory
function renderIntelligence() {
  const total = S.people.length || 1;
  const bright = S.people.filter(p => p.health === 'Bright');
  const fading = S.people.filter(p => p.health === 'Fading');
  const dark = S.people.filter(p => p.health === 'Dark');
  const bridges = S.people.filter(p => p.bridge).sort((a, b) => b.groupIds.length - a.groupIds.length);

  const pB = (bright.length / total) * 100;
  const pF = (fading.length / total) * 100;
  const donutBg = `conic-gradient(#ffffff 0% ${pB}%, #8fb4ff ${pB}% ${pB + pF}%, #27365e ${pB + pF}% 100%)`;

  const needAttention = S.people
    .filter(p => p.health !== 'Bright' && p.days !== null)
    .sort((a, b) => b.days - a.days)
    .slice(0, 6);

  const pulse = needAttention[0] || fading[0] || dark[0];

  const upcomingAnniv = S.people
    .filter(p => p.nextAnniversaryDays !== null)
    .sort((a, b) => a.nextAnniversaryDays - b.nextAnniversaryDays)
    .slice(0, 5);

  const milestones = S.memories.filter(m => m.is_milestone).slice(0, 5);

  const longest = S.people
    .filter(p => p.friendshipDays !== null)
    .sort((a, b) => b.friendshipDays - a.friendshipDays)
    .slice(0, 4);

  $('#intelContent').innerHTML = `
    <section class="intel-card">
      <h2>Orbit Health Distribution</h2>
      <div class="ring-stats">
        <div class="orbit-donut" style="background:${donutBg}">
          <div class="orbit-donut-inner">
            <strong>${S.people.length}</strong>
            <span>Stars</span>
          </div>
        </div>
        <div class="metric-bars">
          <div class="m-bar-row"><span><span class="status-dot bright"></span> Bright (≤ 30d)</span><b>${bright.length}</b></div>
          <div class="m-bar-row"><span><span class="status-dot fading"></span> Fading (31–90d)</span><b>${fading.length}</b></div>
          <div class="m-bar-row"><span><span class="status-dot dark"></span> Dark (&gt; 90d / unset)</span><b>${dark.length}</b></div>
          <div class="m-bar-row"><span><span class="status-dot bridge"></span> Bridge Stars</span><b>${bridges.length}</b></div>
        </div>
      </div>
    </section>

    <section class="intel-card">
      <h2>Friendship Pulse Spotlight</h2>
      ${pulse ? `
        <div class="intel-row">
          <div class="intel-row-info">
            <span class="status-dot ${pulse.health.toLowerCase()}"></span>
            <div>
              <b>${esc(pulse.name)}</b>
              <small>${pulse.days !== null ? `Last connected ${pulse.days} days ago` : 'No contact date yet'}</small>
            </div>
          </div>
          <button type="button" class="pill sm primary" data-intel-visit="${pulse.id}">Visit Star</button>
        </div>
        <p class="muted small-note">A gentle prompt toward a thoughtful hello—never a score or streak.</p>
      ` : '<p class="muted small-note">Every star in your galaxy is glowing bright!</p>'}
      ${longest.length ? `
        <h2 style="margin-top:8px">Longest Orbits</h2>
        <div class="intel-list">
          ${longest.map(p => `
            <div class="intel-row">
              <div class="intel-row-info">
                <div><b>${esc(p.name)}</b><small>${esc(p.durationText)}</small></div>
              </div>
              <button type="button" class="pill sm" data-intel-visit="${p.id}">Open</button>
            </div>
          `).join('')}
        </div>
      ` : ''}
    </section>

    <section class="intel-card">
      <h2>Needs Attention (${needAttention.length})</h2>
      ${needAttention.length ? `
        <div class="intel-list">
          ${needAttention.map(p => `
            <div class="intel-row">
              <div class="intel-row-info">
                <span class="status-dot ${p.health.toLowerCase()}"></span>
                <div><b>${esc(p.name)}</b><small>${p.days}d ago</small></div>
              </div>
              <div style="display:flex;gap:6px">
                <button type="button" class="pill sm" data-intel-visit="${p.id}">View</button>
                <button type="button" class="pill sm primary" data-act="reignite" data-id="${p.id}">✦</button>
              </div>
            </div>
          `).join('')}
        </div>
      ` : '<p class="muted small-note">No fading connections right now.</p>'}
    </section>

    <section class="intel-card">
      <h2>Friendship Bridges (${bridges.length})</h2>
      ${bridges.length ? `
        <div class="intel-list">
          ${bridges.slice(0, 6).map(p => {
            const gNames = p.groupIds.map(id => S.groups.find(g => g.id === id)?.name).filter(Boolean).join(' ↔ ');
            return `
              <div class="intel-row">
                <div class="intel-row-info">
                  <span class="status-dot bridge"></span>
                  <div><b>${esc(p.name)}</b><small>${esc(gNames)}</small></div>
                </div>
                <button type="button" class="pill sm" data-intel-visit="${p.id}">Fly</button>
              </div>
            `;
          }).join('')}
        </div>
      ` : '<p class="muted small-note">Assign a friend to 2+ constellations to create a bridge star.</p>'}
    </section>

    <section class="intel-card span-2">
      <h2>Milestones &amp; Upcoming Anniversaries</h2>
      <div class="intel-grid" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr))">
        <div class="intel-list">
          ${upcomingAnniv.length ? upcomingAnniv.map(p => `
            <div class="intel-row">
              <div class="intel-row-info">
                <div>
                  <b>${esc(p.name)} — ${p.yearsCount + (p.nextAnniversaryDays === 0 ? 0 : 1)} yr orbit</b>
                  <small>${p.nextAnniversaryDays === 0 ? 'Anniversary today!' : `In ${p.nextAnniversaryDays} days (since ${fmtDate(p.friends_since)})`}</small>
                </div>
              </div>
              <button type="button" class="pill sm" data-intel-visit="${p.id}">Open</button>
            </div>
          `).join('') : '<p class="muted small-note">Add “Friends Since” dates to track friendship anniversaries.</p>'}
        </div>
        <div class="intel-list">
          ${milestones.length ? milestones.map(m => {
            const person = S.people.find(x => x.id === m.person_id);
            return `
              <div class="intel-row">
                <div class="intel-row-info">
                  <div>
                    <b>★ ${esc(m.title)}</b>
                    <small>${esc(person?.name || 'Friend')} · ${fmtDate(m.memory_date || m.created_at)}</small>
                  </div>
                </div>
                ${person ? `<button type="button" class="pill sm" data-intel-visit="${person.id}">Visit</button>` : ''}
              </div>
            `;
          }).join('') : '<p class="muted small-note">Mark memories as Milestones ★ to feature them here.</p>'}
        </div>
      </div>
    </section>
  `;
}

// Global Memories Archive Dialog
function renderGlobalMemories() {
  const box = $('#globalMemoriesContent');
  if (!S.memories.length) {
    box.innerHTML = '<p class="muted">No memories yet. Select any star in the galaxy to capture a shared moment or photo.</p>';
    return;
  }
  box.innerHTML = S.memories.map(m => {
    const p = S.people.find(x => x.id === m.person_id);
    return `
      <article class="memory-card${m.is_milestone ? ' milestone' : ''}">
        <div class="memory-top">
          <div>
            <strong>${m.is_milestone ? '★ ' : ''}${esc(m.title)}</strong>
            <div class="memory-date">${esc(p?.name || 'Friend')} · ${fmtDate(m.memory_date || m.created_at)}</div>
          </div>
          ${p ? `<button type="button" class="pill sm" data-intel-visit="${p.id}">Visit</button>` : ''}
        </div>
        ${m.photo_url ? `<img class="memory-img" src="${esc(m.photo_url)}" alt="${esc(m.title)}" loading="lazy">` : ''}
        ${m.description ? `<p class="memory-desc">${esc(m.description)}</p>` : ''}
      </article>
    `;
  }).join('');
}

// Personalization Modal Sync
function openThemeModal() {
  $('#sGalaxyTitle').value = S.settings.galaxy_title || 'My Friendship Galaxy';
  $('#sGlowRange').value = S.settings.star_glow || '1';
  $('#sGlowVal').textContent = `${Number($('#sGlowRange').value).toFixed(1)}×`;
  const hasTint = Boolean(S.settings.default_star_color);
  $('#sUseDefaultColor').checked = hasTint;
  $('#sDefaultStarColor').value = S.settings.default_star_color || '#82b6ff';
  $('#sShowLabels').checked = S.settings.show_labels !== 'false';
  $('#sShowConnections').checked = S.settings.show_connections !== 'false';
  $('#sShowNebulae').checked = S.settings.show_nebulae !== 'false';
  $('#sAutoOrbit').checked = S.settings.auto_orbit !== 'false';

  $$('#themeChoices .theme-card').forEach(b => b.classList.toggle('active', b.dataset.themeChoice === (S.settings.theme || 'astral-indigo')));
  $$('#bgChoices .bg-card').forEach(b => b.classList.toggle('active', b.dataset.bgChoice === (S.settings.bg_theme || 'deep-cosmos')));
  $('#themeDialog').showModal();
}

// Export Poster Studio
async function refreshPosterPreview() {
  if (!S.snapshotUrl && S.engine) {
    S.snapshotUrl = S.engine.getCameraSnapshot();
  }
  await renderPosterCanvas({
    snapshotUrl: S.snapshotUrl,
    ratio: S.exportRatio,
    title: $('#expTitleInput').value.trim(),
    subtitle: $('#expSubtitleInput').value.trim(),
    groups: S.groups,
    people: S.people,
    bgTheme: S.settings.bg_theme || 'deep-cosmos',
    showNames: $('#expShowNames').checked,
    showLegend: $('#expShowLegend').checked,
    targetCanvas: $('#exportPreviewCanvas'),
    previewScale: 0.3
  });
}

async function downloadHighResPoster() {
  const btn = $('#confirmExportBtn');
  btn.disabled = true;
  btn.textContent = 'Rendering 2× High-Res Poster…';
  try {
    const cv = await renderPosterCanvas({
      snapshotUrl: S.snapshotUrl || S.engine?.getCameraSnapshot(),
      ratio: S.exportRatio,
      title: $('#expTitleInput').value.trim(),
      subtitle: $('#expSubtitleInput').value.trim(),
      groups: S.groups,
      people: S.people,
      bgTheme: S.settings.bg_theme || 'deep-cosmos',
      showNames: $('#expShowNames').checked,
      showLegend: $('#expShowLegend').checked,
      previewScale: 1
    });
    cv.toBlob(blob => {
      if (!blob) return toast('Poster export failed', true);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `friendship-galaxy-poster-${S.exportRatio.replace(':', 'x')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast(`Downloaded ${S.exportRatio} Space Poster!`);
    }, 'image/png');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Download High-Res Poster (PNG)';
  }
}

// Load data from backend
async function loadGalaxy() {
  try {
    const data = await api('/api/galaxy');
    S.people = data.people || [];
    S.groups = data.groups || [];
    S.memories = data.memories || [];
    applySettingsToUI(data.settings);

    if (S.selectedId && !S.people.some(p => p.id === S.selectedId)) S.selectedId = null;
    if (S.focusedGroupId && !S.groups.some(g => g.id === S.focusedGroupId)) S.focusedGroupId = null;

    S.engine?.setData({ people: S.people, groups: S.groups, settings: S.settings });
    S.engine?.setSelected(S.selectedId);
    S.engine?.setFocusedGroup(S.focusedGroupId);

    const stageState = $('#stageState');
    if (!S.people.length) {
      stageState.innerHTML = `
        <div class="empty-box">
          <div class="empty-orb" aria-hidden="true">✦</div>
          <h2 class="serif-heading">Your Galaxy Awaits</h2>
          <p class="muted">Add your first friend to ignite a star in 3D space.</p>
          <button type="button" class="pill primary" id="emptyAddBtn">+ Add First Star</button>
        </div>`;
      stageState.hidden = false;
      $('#emptyAddBtn').onclick = () => openPersonModal(null);
    } else {
      stageState.hidden = true;
    }

    renderBottomDock();
    renderGroupSpotlight();
    renderProfileSheet();
    if ($('#groupsDialog').open) renderGroupsManager();
    if ($('#intelDialog').open) renderIntelligence();
    if ($('#memoriesDialog').open) renderGlobalMemories();
  } catch (err) {
    const stageState = $('#stageState');
    stageState.innerHTML = `
      <div class="empty-box">
        <div class="empty-orb" aria-hidden="true">⚠</div>
        <h2>Could not load galaxy</h2>
        <p class="muted">${esc(err.message)}</p>
        <button type="button" class="pill primary" id="retryBtn">Retry</button>
      </div>`;
    stageState.hidden = false;
    $('#retryBtn').onclick = loadGalaxy;
  } finally {
    requestAnimationFrame(() => $('#introVeil').classList.add('done'));
  }
}

// Event Listeners
function bindEvents() {
  // Dialog close buttons
  document.addEventListener('click', e => {
    const closeId = e.target.closest('[data-close-dialog]')?.dataset.closeDialog;
    if (closeId) {
      document.getElementById(closeId)?.close();
      return;
    }

    const pickStarBtn = e.target.closest('[data-pick-star]');
    if (pickStarBtn) {
      selectStar(Number(pickStarBtn.dataset.pickStar), true);
      return;
    }

    const visitBtn = e.target.closest('[data-intel-visit]');
    if (visitBtn) {
      $('#intelDialog').close();
      $('#memoriesDialog').close();
      selectStar(Number(visitBtn.dataset.intelVisit), true);
      return;
    }

    const focusGrpBtn = e.target.closest('[data-focus-group], .constellation-tag');
    if (focusGrpBtn) {
      const gid = Number(focusGrpBtn.dataset.focusGroup || focusGrpBtn.dataset.gid || 0);
      focusConstellation(gid || null);
      return;
    }

    const filterChip = e.target.closest('.filter-chip');
    if (filterChip) {
      const val = filterChip.dataset.filter;
      S.filter = S.filter === val ? null : val;
      S.engine?.setFilter(S.filter);
      renderBottomDock();
      return;
    }

    const toggleMemBtn = e.target.closest('[data-toggle-membership]');
    if (toggleMemBtn && S.selectedId) {
      const gid = Number(toggleMemBtn.dataset.toggleMembership);
      const p = S.people.find(x => x.id === S.selectedId);
      if (!p) return;
      const on = p.groupIds.includes(gid);
      runAction(() => api('/api/memberships', on ? 'DELETE' : 'POST', { person_id: p.id, group_id: gid }), on ? 'Removed from constellation' : 'Added to constellation');
      return;
    }

    const delMemBtn = e.target.closest('[data-del-memory]');
    if (delMemBtn) {
      const mid = Number(delMemBtn.dataset.delMemory);
      if (confirm('Delete this memory?')) {
        runAction(() => api(`/api/memories/${mid}`, 'DELETE'), 'Memory removed');
      }
      return;
    }

    const delGrpBtn = e.target.closest('[data-delete-group]');
    if (delGrpBtn) {
      const gid = Number(delGrpBtn.dataset.deleteGroup);
      const g = S.groups.find(x => x.id === gid);
      if (g && confirm(`Delete constellation "${g.name}"? Stars inside will remain in your galaxy.`)) {
        runAction(() => api(`/api/groups/${gid}`, 'DELETE'), 'Constellation deleted');
      }
      return;
    }

    const focusMgrBtn = e.target.closest('[data-focus-from-mgr]');
    if (focusMgrBtn) {
      $('#groupsDialog').close();
      focusConstellation(Number(focusMgrBtn.dataset.focusFromMgr));
      return;
    }

    const actEl = e.target.closest('[data-act]');
    if (actEl) {
      const act = actEl.dataset.act;
      const pid = Number(actEl.dataset.id || S.selectedId);
      const p = S.people.find(x => x.id === pid);
      if (act === 'close-profile') {
        S.selectedId = null;
        S.engine?.setSelected(null);
        renderProfileSheet();
      } else if (act === 'reignite' && pid) {
        runAction(async () => {
          await api(`/api/people/${pid}/contact`, 'POST');
          S.engine?.triggerSupernova(pid);
        }, 'Star reignited!');
      } else if (act === 'edit-person' && p) {
        openPersonModal(p);
      } else if (act === 'delete-person' && p) {
        if (confirm(`Delete ${p.name} from your galaxy? This cannot be undone.`)) {
          runAction(async () => {
            await api(`/api/people/${p.id}`, 'DELETE');
            if (S.selectedId === p.id) S.selectedId = null;
          }, 'Star removed');
        }
      } else if (act === 'add-memory' && p) {
        $('#memoryForm').reset();
        $('#mPersonId').value = String(p.id);
        $('#mDate').value = toDateInput(new Date().toISOString());
        updatePhotoPreview('#mPhotoPreview', '', '📷');
        $('#memoryDialog').showModal();
      }
      return;
    }

    // Close search dropdown when clicking outside
    if (!e.target.closest('.search-cluster')) {
      $('#searchDropdown').hidden = true;
    }
  });

  // Top HUD actions
  $('#brandReset').onclick = () => focusConstellation(null);
  $('#openAddBtn').onclick = () => openPersonModal(null);
  $('#openGroupsBtn').onclick = () => { renderGroupsManager(); $('#groupsDialog').showModal(); };
  $('#openIntelBtn').onclick = () => { renderIntelligence(); $('#intelDialog').showModal(); };
  $('#openMemoriesBtn').onclick = () => { renderGlobalMemories(); $('#memoriesDialog').showModal(); };
  $('#openThemeBtn').onclick = openThemeModal;
  $('#openExportBtn').onclick = () => {
    S.snapshotUrl = S.engine?.getCameraSnapshot() || null;
    $('#exportDialog').showModal();
    refreshPosterPreview();
  };

  // Camera Controls
  $('#zoomInBtn').onclick = () => S.engine?.zoomBy(0.74);
  $('#zoomOutBtn').onclick = () => S.engine?.zoomBy(1.35);
  $('#resetViewBtn').onclick = () => focusConstellation(null);
  $('#orbitToggleBtn').onclick = () => {
    const running = S.engine?.toggleOrbitPause();
    $('#orbitToggleBtn').textContent = running ? '❚❚' : '▶';
    $('#orbitToggleBtn').setAttribute('aria-label', running ? 'Pause gentle cosmic orbit' : 'Resume gentle cosmic orbit');
  };
  $('#labelsToggleBtn').onclick = async () => {
    const next = S.settings.show_labels === 'false' ? 'true' : 'false';
    const updated = await api('/api/settings', 'PUT', { show_labels: next });
    applySettingsToUI(updated);
    S.engine?.setSettings(updated, false);
  };

  // Search
  $('#searchInput').addEventListener('input', e => {
    S.query = e.target.value.trim();
    S.engine?.setSearch(S.query);
    renderSearchDropdown();
  });
  $('#searchInput').addEventListener('focus', () => {
    if (S.query) renderSearchDropdown();
  });
  $('#searchInput').addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      const { people, groups } = getSearchMatches(S.query);
      if (people[0]) selectStar(people[0].id, true);
      else if (groups[0]) focusConstellation(groups[0].id);
    }
  });
  $('#clearSearchBtn').onclick = () => {
    $('#searchInput').value = '';
    S.query = '';
    S.engine?.setSearch('');
    renderSearchDropdown();
    $('#searchInput').focus();
  };

  // Global keyboard shortcuts
  document.addEventListener('keydown', e => {
    const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (e.key === '/' && !inInput) {
      e.preventDefault();
      $('#searchInput').focus();
    } else if ((e.key === 'r' || e.key === 'R') && !inInput && !$$('dialog[open]').length) {
      focusConstellation(null);
    } else if (e.key === 'Escape') {
      if (!$('#searchDropdown').hidden) $('#searchDropdown').hidden = true;
      else if (S.selectedId !== null && !$$('dialog[open]').length) {
        S.selectedId = null;
        S.engine?.setSelected(null);
        renderProfileSheet();
      }
    }
  });

  // Photo Uploads
  $('#fPhotoFile').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      toast('Uploading photo…');
      const url = await uploadPhoto(file);
      $('#fPhotoUrl').value = url;
      updatePhotoPreview('#fPhotoPreview', url, $('#fName').value?.[0] || '✦');
      toast('Photo uploaded!');
    } catch (err) {
      toast(err.message, true);
    }
  });
  $('#fPhotoUrl').addEventListener('input', e => {
    updatePhotoPreview('#fPhotoPreview', e.target.value.trim(), $('#fName').value?.[0] || '✦');
  });

  $('#mPhotoFile').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      toast('Uploading memory photo…');
      const url = await uploadPhoto(file);
      $('#mPhotoUrl').value = url;
      updatePhotoPreview('#mPhotoPreview', url, '📷');
      toast('Memory photo attached!');
    } catch (err) {
      toast(err.message, true);
    }
  });
  $('#mPhotoUrl').addEventListener('input', e => {
    updatePhotoPreview('#mPhotoPreview', e.target.value.trim(), '📷');
  });

  // Submit Friend Form
  $('#personForm').addEventListener('submit', async e => {
    e.preventDefault();
    const editing = S.editPersonId;
    const lc = $('#fLastContacted').value;
    const fs = $('#fFriendsSince').value;
    const body = {
      name: $('#fName').value,
      category: $('#fCategory').value,
      photo_url: $('#fPhotoUrl').value,
      friends_since: fs ? new Date(fs + 'T12:00:00').toISOString() : null,
      last_contacted: lc ? new Date(lc + 'T12:00:00').toISOString() : null,
      custom_label: $('#fLabel').value,
      star_color: $('#fUseCustomColor').checked ? $('#fStarColor').value : '',
      shared_interests: $('#fInterests').value,
      notes: $('#fNotes').value,
      groupIds: $$('#fGroups input:checked').map(i => Number(i.value))
    };
    const btn = $('#fSaveBtn');
    btn.disabled = true;
    const res = await runAction(
      () => editing ? api(`/api/people/${editing}`, 'PUT', body) : api('/api/people', 'POST', body),
      editing ? 'Star profile updated' : 'New star ignited in galaxy!'
    );
    btn.disabled = false;
    if (res) {
      $('#personDialog').close();
      selectStar(editing || res.id, true);
    }
  });

  // Submit Memory Form
  $('#memoryForm').addEventListener('submit', async e => {
    e.preventDefault();
    const pid = Number($('#mPersonId').value);
    const dt = $('#mDate').value;
    const body = {
      title: $('#mTitle').value,
      memory_date: dt ? new Date(dt + 'T12:00:00').toISOString() : null,
      photo_url: $('#mPhotoUrl').value,
      description: $('#mDescription').value,
      is_milestone: $('#mMilestone').checked
    };
    const btn = $('#mSaveBtn');
    btn.disabled = true;
    const res = await runAction(() => api(`/api/people/${pid}/memories`, 'POST', body), 'Memory saved to timeline!');
    btn.disabled = false;
    if (res) $('#memoryDialog').close();
  });

  // Create Constellation
  $('#newGroupForm').addEventListener('submit', async e => {
    e.preventDefault();
    const body = {
      kind: $('#gKind').value,
      name: $('#gName').value.trim(),
      color: $('#gColor').value
    };
    const res = await runAction(() => api('/api/groups', 'POST', body), 'Constellation created!');
    if (res) $('#gName').value = '';
  });

  // Update Constellation (Rename + Color)
  document.addEventListener('submit', e => {
    const form = e.target.closest('[data-update-group]');
    if (!form) return;
    e.preventDefault();
    const gid = Number(form.dataset.updateGroup);
    const body = {
      name: form.querySelector('input[name="name"]').value.trim(),
      color: form.querySelector('input[name="color"]').value
    };
    runAction(() => api(`/api/groups/${gid}`, 'PUT', body), 'Constellation updated');
  });

  // Personalization Form
  $$('#themeChoices .theme-card').forEach(btn => {
    btn.onclick = () => {
      $$('#themeChoices .theme-card').forEach(b => b.classList.toggle('active', b === btn));
      document.documentElement.dataset.theme = btn.dataset.themeChoice;
    };
  });
  $$('#bgChoices .bg-card').forEach(btn => {
    btn.onclick = () => {
      $$('#bgChoices .bg-card').forEach(b => b.classList.toggle('active', b === btn));
      document.documentElement.dataset.bg = btn.dataset.bgChoice;
    };
  });
  $('#sGlowRange').addEventListener('input', e => {
    $('#sGlowVal').textContent = `${Number(e.target.value).toFixed(1)}×`;
  });
  $('#settingsForm').addEventListener('submit', async e => {
    e.preventDefault();
    const activeTheme = $('#themeChoices .theme-card.active')?.dataset.themeChoice || 'astral-indigo';
    const activeBg = $('#bgChoices .bg-card.active')?.dataset.bgChoice || 'deep-cosmos';
    const patch = {
      galaxy_title: $('#sGalaxyTitle').value.trim() || 'My Friendship Galaxy',
      theme: activeTheme,
      bg_theme: activeBg,
      star_glow: $('#sGlowRange').value,
      default_star_color: $('#sUseDefaultColor').checked ? $('#sDefaultStarColor').value : '',
      show_labels: String($('#sShowLabels').checked),
      show_connections: String($('#sShowConnections').checked),
      show_nebulae: String($('#sShowNebulae').checked),
      auto_orbit: String($('#sAutoOrbit').checked)
    };
    const updated = await api('/api/settings', 'PUT', patch);
    applySettingsToUI(updated);
    S.engine?.setSettings(updated, true);
    $('#themeDialog').close();
    toast('Galaxy appearance saved');
  });

  // Export Studio Controls
  $$('.ratio-btn').forEach(btn => {
    btn.onclick = () => {
      S.exportRatio = btn.dataset.ratio;
      $$('.ratio-btn').forEach(b => b.classList.toggle('active', b === btn));
      refreshPosterPreview();
    };
  });
  $('#expTitleInput').addEventListener('input', refreshPosterPreview);
  $('#expSubtitleInput').addEventListener('input', refreshPosterPreview);
  $('#expShowNames').addEventListener('change', refreshPosterPreview);
  $('#expShowLegend').addEventListener('change', refreshPosterPreview);
  $('#confirmExportBtn').onclick = downloadHighResPoster;
}

// Boot
initEngine();
bindEvents();
loadGalaxy();
