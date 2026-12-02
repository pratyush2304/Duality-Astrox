const Database = require('better-sqlite3');
const assert = require('assert');
const path = require('path');

const db = new Database(process.env.VERCEL ? '/tmp/galaxy.db' : path.join(__dirname, 'galaxy.db'));
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  photo_url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  last_contacted TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,            -- the constellation name (renamable)
  kind TEXT NOT NULL DEFAULT 'Custom',
  color TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  group_id  INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  PRIMARY KEY (person_id, group_id)
);
CREATE INDEX IF NOT EXISTS idx_memberships_group ON memberships(group_id);

CREATE TABLE IF NOT EXISTS memories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  memory_date TEXT,
  photo_url TEXT NOT NULL DEFAULT '',
  is_milestone INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_memories_person ON memories(person_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

// Safe idempotent migrations for existing databases
const personCols = new Set(db.prepare('PRAGMA table_info(people)').all().map(c => c.name));
const migrations = [
  ['category', "ALTER TABLE people ADD COLUMN category TEXT NOT NULL DEFAULT 'Friend'"],
  ['friends_since', 'ALTER TABLE people ADD COLUMN friends_since TEXT'],
  ['shared_interests', "ALTER TABLE people ADD COLUMN shared_interests TEXT NOT NULL DEFAULT ''"],
  ['star_color', "ALTER TABLE people ADD COLUMN star_color TEXT NOT NULL DEFAULT ''"],
  ['custom_label', "ALTER TABLE people ADD COLUMN custom_label TEXT NOT NULL DEFAULT ''"]
];
for (const [col, sql] of migrations) {
  if (!personCols.has(col)) db.exec(sql);
}

const DAY = 864e5;
const PALETTE = [
  '#6ea8ff', '#c084fc', '#34d399', '#f472b6',
  '#22d3ee', '#a3e635', '#f87171', '#e879f9',
  '#fbbf24', '#818cf8'
];

const DEFAULT_SETTINGS = {
  theme: 'astral-indigo',
  bg_theme: 'deep-cosmos',
  galaxy_title: 'My Friendship Galaxy',
  show_labels: 'true',
  show_connections: 'true',
  show_nebulae: 'true',
  auto_orbit: 'true',
  star_glow: '1',
  default_star_color: ''
};

function ensureSettings() {
  const ins = db.prepare('INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)');
  db.transaction(() => {
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) ins.run(k, String(v));
  })();
}
ensureSettings();

// Bright <= 30 days, Fading 31-90, Dark > 90 or never.
function health(lc) {
  if (!lc) return { days: null, health: 'Dark' };
  const days = Math.max(0, Math.floor((Date.now() - Date.parse(lc)) / DAY));
  return { days, health: days <= 30 ? 'Bright' : days <= 90 ? 'Fading' : 'Dark' };
}

function durationInfo(friendsSince) {
  if (!friendsSince) return { friendshipDays: null, durationText: '', nextAnniversaryDays: null, yearsCount: 0 };
  const start = Date.parse(friendsSince);
  if (Number.isNaN(start)) return { friendshipDays: null, durationText: '', nextAnniversaryDays: null, yearsCount: 0 };
  const now = new Date();
  const then = new Date(start);
  const friendshipDays = Math.max(0, Math.floor((now.getTime() - then.getTime()) / DAY));
  const years = Math.floor(friendshipDays / 365.25);
  const remDays = Math.floor(friendshipDays - years * 365.25);
  const months = Math.floor(remDays / 30.44);

  let durationText = '';
  if (years >= 1) {
    durationText = `${years} ${years === 1 ? 'year' : 'years'}${months > 0 ? `, ${months} ${months === 1 ? 'mo' : 'mos'}` : ''}`;
  } else if (months >= 1) {
    durationText = `${months} ${months === 1 ? 'month' : 'months'}`;
  } else if (friendshipDays >= 1) {
    durationText = `${friendshipDays} ${friendshipDays === 1 ? 'day' : 'days'}`;
  } else {
    durationText = 'Just connected';
  }

  // Days until next friendship anniversary
  const nextAnniv = new Date(now.getFullYear(), then.getMonth(), then.getDate());
  if (nextAnniv.getTime() < now.getTime() - DAY) {
    nextAnniv.setFullYear(now.getFullYear() + 1);
  }
  const nextAnniversaryDays = Math.max(0, Math.ceil((nextAnniv.getTime() - now.getTime()) / DAY));

  return { friendshipDays, durationText, nextAnniversaryDays, yearsCount: years };
}

// Boundary self-check (runs on every start).
const ago = n => new Date(Date.now() - n * DAY - 1000).toISOString();
assert.strictEqual(health(ago(30)).health, 'Bright');
assert.strictEqual(health(ago(31)).health, 'Fading');
assert.strictEqual(health(ago(90)).health, 'Fading');
assert.strictEqual(health(ago(91)).health, 'Dark');
assert.strictEqual(health(null).health, 'Dark');

function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

function updateSettings(patch) {
  const upsert = db.prepare('INSERT INTO settings(key, value) VALUES (@key, @value) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  db.transaction(() => {
    for (const [k, v] of Object.entries(patch)) {
      if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, k)) {
        upsert.run({ key: k, value: String(v ?? '') });
      }
    }
  })();
  return getSettings();
}

function galaxy() {
  const people = db.prepare('SELECT * FROM people ORDER BY id').all();
  const groups = db.prepare('SELECT * FROM groups ORDER BY id').all();
  const memberships = db.prepare('SELECT person_id, group_id FROM memberships ORDER BY person_id, group_id').all();
  const memories = db.prepare('SELECT * FROM memories ORDER BY COALESCE(memory_date, created_at) DESC, id DESC').all();

  const gids = new Map(people.map(p => [p.id, []]));
  memberships.forEach(m => gids.get(m.person_id)?.push(m.group_id));

  const memCount = new Map(people.map(p => [p.id, { total: 0, milestones: 0 }]));
  memories.forEach(m => {
    const c = memCount.get(m.person_id);
    if (c) {
      c.total++;
      if (m.is_milestone) c.milestones++;
    }
  });

  const outPeople = people.map(p => {
    const groupIds = gids.get(p.id) || [];
    const h = health(p.last_contacted);
    const d = durationInfo(p.friends_since);
    const mc = memCount.get(p.id) || { total: 0, milestones: 0 };
    return {
      ...p,
      ...h,
      ...d,
      groupIds,
      bridge: groupIds.length >= 2,
      memoryCount: mc.total,
      milestoneCount: mc.milestones
    };
  });

  const stats = new Map(groups.map(g => [g.id, { stars: 0, bridges: 0, bright: 0, fading: 0, dark: 0 }]));
  outPeople.forEach(p => p.groupIds.forEach(id => {
    const s = stats.get(id);
    if (!s) return;
    s.stars++;
    if (p.bridge) s.bridges++;
    if (p.health === 'Bright') s.bright++;
    else if (p.health === 'Fading') s.fading++;
    else s.dark++;
  }));

  return {
    people: outPeople,
    groups: groups.map(g => ({ ...g, ...stats.get(g.id) })),
    memberships,
    memories,
    settings: getSettings()
  };
}

function seed() {
  if (db.prepare('SELECT COUNT(*) FROM groups').pluck().get()) return; // only on first run
  let s = 20260601; // mulberry32: deterministic demo data
  const rnd = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const first = ['Aarav', 'Vivaan', 'Aditya', 'Ishaan', 'Kabir', 'Reyansh', 'Arjun', 'Rohan', 'Dev', 'Karan', 'Rahul', 'Nikhil', 'Aman', 'Yash', 'Mohit', 'Varun', 'Siddharth', 'Harsh', 'Pranav', 'Tushar', 'Ananya', 'Diya', 'Ira', 'Meera', 'Saanvi', 'Kiara', 'Riya', 'Tara', 'Zoya', 'Naina', 'Priya', 'Neha', 'Simran', 'Jasleen', 'Manpreet', 'Sneha', 'Pooja', 'Tanvi', 'Ishita', 'Kritika', 'Maya', 'Liam', 'Noah', 'Emma', 'Olivia', 'Lucas', 'Sofia', 'Ethan', 'Mia', 'Leo', 'Hannah', 'Omar', 'Fatima', 'Yuki', 'Amara', 'Mateo', 'Zara', 'Ayaan', 'Aisha', 'Harpreet'];
  const last = ['Sharma', 'Verma', 'Singh', 'Gill', 'Sandhu', 'Kaur', 'Mehta', 'Kapoor', 'Malhotra', 'Bansal', 'Chopra', 'Arora', 'Bhatia', 'Joshi', 'Nair', 'Reddy', 'Iyer', 'Das', 'Sethi', 'Khanna', 'Grewal', 'Dhillon', 'Bajwa', 'Thakur', 'Yadav', 'Patel', 'Shah', 'Rao', 'Menon', 'Saxena'];
  const defs = [
    ['Class of 2019', 'School', 38, ['Back-bench partner in class 12', 'Cricket in the school ground', 'Farewell day photo crew', 'Science fair teammate', 'Still owes me a notebook'], 'School Friend', 2015, 'Cricket, Physics, Retro Games, Debate'],
    ['College Crew', 'College', 44, ['Hostel floor mate', 'Hackathon teammate', 'Canteen chai regular', 'Project group partner', 'Fest volunteer crew'], 'College Friend', 2019, 'Hackathons, Late-night Chai, Indie Music, Design'],
    ['Hometown Gang', 'Hometown', 34, ['Evening walks in the neighbourhood', "Cousin's wedding crew", 'Local cricket league', 'Gully cricket since childhood', 'Family friend'], 'Childhood Friend', 2012, 'Street Food, Cycling, Cinema, Road Trips'],
    ['Work Orbit', 'Work', 34, ['First internship mentor', 'Lunch buddy', 'Shipped a release together', 'Coffee-run regular', 'Sat next to me on the first team'], 'Work Friend', 2023, 'System Design, Specialty Coffee, Hiking, Photography']
  ];
  const categoriesPool = ['Close Friend', 'Best Friend', 'Friend', 'Mentor'];
  const labelsPool = ['Day One', 'Hackathon Duo', '3 AM Listener', 'Road Trip Captain', 'Chai Partner', 'Creative Spark'];
  const interestPool = ['Stargazing', 'Indie Film', 'Photography', 'Coffee', 'Music', 'Hiking', 'Gaming', 'Books', 'Cooking', 'Design', 'Cricket', 'Travel'];

  const insG = db.prepare('INSERT INTO groups(name,kind,color) VALUES (?,?,?)');
  const insP = db.prepare('INSERT INTO people(name,notes,last_contacted,category,friends_since,shared_interests,custom_label) VALUES (?,?,?,?,?,?,?)');
  const insM = db.prepare('INSERT OR IGNORE INTO memberships(person_id,group_id) VALUES (?,?)');
  const insMem = db.prepare('INSERT INTO memories(person_id,title,description,memory_date,is_milestone) VALUES (?,?,?,?,?)');

  db.transaction(() => {
    const used = new Set(), gids = [], all = [];
    defs.forEach(([name, kind, count, notes, defaultCat, baseYear, baseInterests], gi) => {
      const gid = insG.run(name, kind, PALETTE[gi]).lastInsertRowid;
      gids.push(gid);
      for (let i = 0; i < count; i++) {
        let n;
        do { n = pick(first) + ' ' + pick(last); } while (used.has(n));
        used.add(n);
        const r = rnd();
        const days = r < .38 ? Math.floor(rnd() * 29) : r < .72 ? 31 + Math.floor(rnd() * 58) : r < .92 ? 95 + Math.floor(rnd() * 300) : null;
        const lc = days === null ? null : new Date(Date.now() - days * DAY - Math.floor(rnd() * DAY * .5)).toISOString();
        const cat = rnd() < .65 ? defaultCat : pick(categoriesPool);
        const yr = baseYear + Math.floor(rnd() * 3);
        const mo = String(1 + Math.floor(rnd() * 12)).padStart(2, '0');
        const dy = String(1 + Math.floor(rnd() * 28)).padStart(2, '0');
        const fs = `${Math.min(yr, 2025)}-${mo}-${dy}`;
        const interests = rnd() < .6 ? `${pick(interestPool)}, ${pick(interestPool)}` : baseInterests.split(', ').slice(0, 2).join(', ');
        const clabel = rnd() < .15 ? pick(labelsPool) : '';
        const pid = insP.run(n, rnd() < .45 ? pick(notes) : '', lc, cat, fs, interests, clabel).lastInsertRowid;
        insM.run(pid, gid);
        all.push({ pid, gi, name: n, fs });
      }
    });

    // exactly 15 bridge people (3 of them in three constellations)
    const chosen = new Set();
    while (chosen.size < 15) chosen.add(Math.floor(rnd() * all.length));
    const bridgeArr = [...chosen];
    bridgeArr.forEach((idx, k) => {
      const { pid, gi } = all[idx];
      const others = gids.filter((_, j) => j !== gi);
      const a = pick(others);
      insM.run(pid, a);
      if (k < 3) insM.run(pid, pick(others.filter(x => x !== a)));
    });

    // Seed sample memories & milestones for showcase stars
    const sampleMemories = [
      ['36-Hour College Hackathon Finale', 'Built our first prototype at 4 AM fueled by instant coffee and laughter.', '2022-11-14', 1],
      ['Rooftop Stargazing After Finals', 'Watched the Perseids from the terrace and talked about future plans.', '2023-08-12', 1],
      ['Spontaneous Monsoon Road Trip', 'Got caught in heavy rain near the hills and found the best roadside dhaba.', '2024-07-20', 0],
      ['First Shipped Product Launch', 'Celebrated our first big release together after weeks of debugging.', '2025-02-08', 1],
      ['School Farewell Polaroid', 'Signed each other’s shirts and promised to meet every winter break.', '2019-03-22', 1],
      ['Midnight Chai at the Canteen', 'Turned a stressful exam week into our favorite core memory.', '2021-12-03', 0]
    ];
    for (let i = 0; i < Math.min(12, bridgeArr.length); i++) {
      const person = all[bridgeArr[i]];
      const mem = sampleMemories[i % sampleMemories.length];
      insMem.run(person.pid, mem[0], mem[1], mem[2], mem[3]);
    }
    // Also add memories to first few stars
    for (let i = 0; i < 6; i++) {
      const person = all[i * 5];
      const mem = sampleMemories[(i + 2) % sampleMemories.length];
      insMem.run(person.pid, mem[0], mem[1], mem[2], mem[3]);
    }
  })();
}
seed();

module.exports = { db, galaxy, PALETTE, getSettings, updateSettings };
