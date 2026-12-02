const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const { db, galaxy, PALETTE, getSettings, updateSettings } = require('./db');

const app = express();
const uploadDir = process.env.VERCEL ? '/tmp/uploads' : path.join(__dirname, 'public', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

app.use(express.json({ limit: '100kb' }));
app.use('/uploads', express.static(uploadDir));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/three/build', express.static(path.join(__dirname, 'node_modules', 'three', 'build')));
app.use('/vendor/three/jsm', express.static(path.join(__dirname, 'node_modules', 'three', 'examples', 'jsm')));

const MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif'
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = MIME_EXT[file.mimetype] || '.png';
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!MIME_EXT[file.mimetype]) {
      return cb(bad('Only JPEG, PNG, WebP, and GIF images are supported'));
    }
    cb(null, true);
  }
});

const KINDS = ['School', 'College', 'Hometown', 'Work', 'Family', 'Childhood', 'Custom'];
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function bad(m, status = 400) {
  return Object.assign(new Error(m), { status });
}
const id = v => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw bad('Invalid id');
  return n;
};
const route = fn => (req, res, next) => {
  try { res.json(fn(req, res)); } catch (e) { next(e); }
};
const need = r => {
  if (!r.changes) throw bad('Not found', 404);
  return { ok: true };
};
const exists = (table, n) => !!db.prepare(`SELECT 1 FROM ${table} WHERE id=?`).get(n);

function cleanName(v) {
  const s = String(v ?? '').trim();
  if (!s || s.length > 40) throw bad('Name is required (max 40 characters)');
  return s;
}

function cleanPhotoUrl(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (s.length > 500) throw bad('Photo URL is too long (max 500 characters)');
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(s)) return s;
  if (/^https?:\/\/\S+$/i.test(s)) return s;
  throw bad('Photo URL must be a valid http(s) link or uploaded image');
}

function cleanDate(v, allowFuture = false) {
  if (v === null || v === '') return null;
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw bad('Invalid date');
  return new Date(allowFuture ? t : Math.min(t, Date.now())).toISOString();
}

function cleanColor(v, allowEmpty = true) {
  const s = String(v ?? '').trim();
  if (!s && allowEmpty) return '';
  if (!HEX_COLOR.test(s)) throw bad('Color must be a 6-digit hex code like #6ea8ff');
  return s.toLowerCase();
}

function clean(b, full) {
  const o = {};
  if (full || 'name' in b) {
    const v = String(b.name ?? '').trim();
    if (!v || v.length > 80) throw bad('Name is required (max 80 characters)');
    o.name = v;
  }
  if ('photo_url' in b) o.photo_url = cleanPhotoUrl(b.photo_url);
  if ('notes' in b) {
    const v = String(b.notes ?? '').trim();
    if (v.length > 500) throw bad('Notes are limited to 500 characters');
    o.notes = v;
  }
  if ('last_contacted' in b) o.last_contacted = cleanDate(b.last_contacted, false);
  if ('category' in b) {
    const v = String(b.category ?? '').trim() || 'Friend';
    if (v.length > 40) throw bad('Category is limited to 40 characters');
    o.category = v;
  }
  if ('friends_since' in b) o.friends_since = cleanDate(b.friends_since, false);
  if ('shared_interests' in b) {
    const v = String(b.shared_interests ?? '').trim();
    if (v.length > 240) throw bad('Shared interests are limited to 240 characters');
    o.shared_interests = v;
  }
  if ('star_color' in b) o.star_color = cleanColor(b.star_color, true);
  if ('custom_label' in b) {
    const v = String(b.custom_label ?? '').trim();
    if (v.length > 36) throw bad('Custom label is limited to 36 characters');
    o.custom_label = v;
  }
  return o;
}

const setGroups = db.transaction((pid, ids) => {
  const ok = new Set(db.prepare('SELECT id FROM groups').pluck().all());
  if (!Array.isArray(ids) || ids.some(g => !ok.has(Number(g)))) throw bad('Unknown constellation');
  db.prepare('DELETE FROM memberships WHERE person_id=?').run(pid);
  const ins = db.prepare('INSERT OR IGNORE INTO memberships(person_id,group_id) VALUES (?,?)');
  ids.forEach(g => ins.run(pid, Number(g)));
});

const createPerson = db.transaction((o, ids) => {
  const r = db.prepare(`
    INSERT INTO people(name,photo_url,notes,last_contacted,category,friends_since,shared_interests,star_color,custom_label)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).run(
    o.name,
    o.photo_url ?? '',
    o.notes ?? '',
    o.last_contacted === undefined ? new Date().toISOString() : o.last_contacted,
    o.category ?? 'Friend',
    o.friends_since ?? null,
    o.shared_interests ?? '',
    o.star_color ?? '',
    o.custom_label ?? ''
  );
  if (ids) setGroups(r.lastInsertRowid, ids);
  return r.lastInsertRowid;
});

app.get('/api/galaxy', route(() => galaxy()));

app.post('/api/upload', (req, res, next) => {
  upload.single('photo')(req, res, err => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return next(bad('Image must be 5 MB or smaller'));
      }
      return next(err);
    }
    if (!req.file) return next(bad('No image file provided'));
    res.status(201).json({ url: `/uploads/${req.file.filename}` });
  });
});

app.post('/api/people', route((req, res) => {
  const b = req.body ?? {};
  const pid = createPerson(clean(b, true), b.groupIds);
  res.status(201);
  return { id: pid };
}));

app.put('/api/people/:id', route(req => {
  const pid = id(req.params.id), b = req.body ?? {};
  if (!exists('people', pid)) throw bad('Person not found', 404);
  const o = clean(b, false), keys = Object.keys(o);
  db.transaction(() => {
    if (keys.length) {
      db.prepare(`UPDATE people SET ${keys.map(k => `${k}=@${k}`).join(',')} WHERE id=@id`).run({ ...o, id: pid });
    }
    if (b.groupIds !== undefined) setGroups(pid, b.groupIds);
  })();
  return { ok: true };
}));

app.delete('/api/people/:id', route(req => need(db.prepare('DELETE FROM people WHERE id=?').run(id(req.params.id)))));

app.post('/api/people/:id/contact', route(req =>
  need(db.prepare('UPDATE people SET last_contacted=? WHERE id=?').run(new Date().toISOString(), id(req.params.id)))));

app.get('/api/people/:id/memories', route(req => {
  const pid = id(req.params.id);
  if (!exists('people', pid)) throw bad('Person not found', 404);
  return db.prepare('SELECT * FROM memories WHERE person_id=? ORDER BY COALESCE(memory_date, created_at) DESC, id DESC').all(pid);
}));

app.post('/api/people/:id/memories', route((req, res) => {
  const pid = id(req.params.id);
  if (!exists('people', pid)) throw bad('Person not found', 404);
  const b = req.body ?? {};
  const title = String(b.title ?? '').trim();
  if (!title || title.length > 100) throw bad('Memory title is required (max 100 characters)');
  const description = String(b.description ?? '').trim();
  if (description.length > 800) throw bad('Description is limited to 800 characters');
  const memory_date = cleanDate(b.memory_date ?? null, true);
  const photo_url = cleanPhotoUrl(b.photo_url ?? '');
  const is_milestone = b.is_milestone ? 1 : 0;

  const r = db.prepare(`
    INSERT INTO memories(person_id, title, description, memory_date, photo_url, is_milestone)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(pid, title, description, memory_date, photo_url, is_milestone);
  res.status(201);
  return { id: r.lastInsertRowid };
}));

app.delete('/api/memories/:id', route(req => need(db.prepare('DELETE FROM memories WHERE id=?').run(id(req.params.id)))));

app.post('/api/groups', route((req, res) => {
  const b = req.body ?? {};
  const kind = KINDS.includes(b.kind) ? b.kind : 'Custom';
  const defaultColor = PALETTE[db.prepare('SELECT COUNT(*) FROM groups').pluck().get() % PALETTE.length];
  const color = b.color ? cleanColor(b.color, false) : defaultColor;
  const r = db.prepare('INSERT INTO groups(name,kind,color) VALUES (?,?,?)').run(cleanName(b.name), kind, color);
  res.status(201);
  return { id: r.lastInsertRowid };
}));

app.put('/api/groups/:id', route(req => {
  const gid = id(req.params.id);
  if (!exists('groups', gid)) throw bad('Constellation not found', 404);
  const b = req.body ?? {};
  const updates = {};
  if ('name' in b) updates.name = cleanName(b.name);
  if ('kind' in b && KINDS.includes(b.kind)) updates.kind = b.kind;
  if ('color' in b) updates.color = cleanColor(b.color, false);
  const keys = Object.keys(updates);
  if (!keys.length) throw bad('No constellation updates provided');
  return need(db.prepare(`UPDATE groups SET ${keys.map(k => `${k}=@${k}`).join(',')} WHERE id=@id`).run({ ...updates, id: gid }));
}));

app.delete('/api/groups/:id', route(req => need(db.prepare('DELETE FROM groups WHERE id=?').run(id(req.params.id)))));

const pair = b => {
  const p = id(b?.person_id), g = id(b?.group_id);
  if (!exists('people', p) || !exists('groups', g)) throw bad('Person or constellation not found', 404);
  return [p, g];
};
app.post('/api/memberships', route((req, res) => {
  db.prepare('INSERT OR IGNORE INTO memberships(person_id,group_id) VALUES (?,?)').run(...pair(req.body));
  res.status(201);
  return { ok: true };
}));
app.delete('/api/memberships', route(req => {
  db.prepare('DELETE FROM memberships WHERE person_id=? AND group_id=?').run(...pair(req.body));
  return { ok: true };
}));

app.get('/api/settings', route(() => getSettings()));
app.put('/api/settings', route(req => updateSettings(req.body ?? {})));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Server error' });
});

const PORT = process.env.PORT || 3000;
if (require.main === module) app.listen(PORT, () => console.log(`Friendship Galaxy running at http://localhost:${PORT}`));
module.exports = app;
