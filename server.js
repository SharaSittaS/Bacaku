'use strict';
// BacaKu server: tanpa dependensi eksternal. Jalankan: node server.js
const os = require('os'), https = require('https'), http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || __dirname;
const DBF = path.join(DATA, 'data.json'), PUB = path.join(__dirname, 'public');
const PROD = process.env.NODE_ENV === 'production';
const AP = process.env.ADMIN_PASSWORD || (PROD ? crypto.randomBytes(9).toString('base64url') : 'Admin12345');
const AE = (process.env.ADMIN_EMAIL || 'admin@bacaku.local').toLowerCase();

const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const useCloudDb = Boolean(UPSTASH_URL && UPSTASH_TOKEN);
const DB_KEY = 'bacaku:db';

const hash = (p, s) => crypto.scryptSync(p, s, 32).toString('hex');
const mkUser = (name, email, pw, role) => {
  const salt = crypto.randomBytes(8).toString('hex');
  return { id: crypto.randomUUID(), name, email: email.toLowerCase(), salt, hash: hash(pw, salt), role };
};
const B = (title, category, author, isbn, text) => ({
  id: crypto.randomUUID(),
  title,
  category,
  author,
  cover: 'https://covers.openlibrary.org/b/isbn/' + isbn + '-L.jpg?default=false',
  pages: [text]
});
const SEED = [
  B('Harry Potter and the Philosopher\'s Stone', 'Fantasi', 'J.K. Rowling', '9780747532699', 'Harry Potter adalah anak yatim yang tinggal bersama bibi dan pamannya. Pada ulang tahun yang ke sebelas, ia mengetahui bahwa dirinya seorang penyihir. Harry pun belajar di sekolah sihir Hogwarts, mendapat sahabat baru, dan menghadapi sebuah misteri besar.'),
  B('The Hobbit', 'Fantasi', 'J.R.R. Tolkien', '9780547928227', 'Bilbo Baggins adalah hobbit yang suka hidup tenang di rumahnya. Suatu hari seorang penyihir mengajaknya berpetualang bersama sekelompok kurcaci. Dalam perjalanan itu Bilbo menemukan keberanian yang tidak pernah ia sangka.'),
  B('The Little Prince', 'Cerita', 'Antoine de Saint-Exupéry', '9780156012195', 'Seorang pilot bertemu pangeran kecil di tengah gurun. Pangeran itu bercerita tentang planetnya, bunga mawarnya, dan perjalanannya ke berbagai planet. Kisah ini mengajarkan bahwa hal terpenting sering tidak terlihat oleh mata.'),
  B('Alice\'s Adventures in Wonderland', 'Fantasi', 'Lewis Carroll', '9780141439761', 'Alice mengikuti seekor kelinci putih ke dalam lubang dan tiba di dunia yang aneh. Di sana ia bertemu makhluk-makhluk lucu dan peraturan yang tidak masuk akal. Petualangan ini penuh teka-teki dan tawa.'),
  B('Charlotte\'s Web', 'Cerita', 'E.B. White', '9780064400558', 'Wilbur adalah anak babi yang takut disembelih. Seekor laba-laba bernama Charlotte berjanji menolongnya dengan menenun kata-kata di jaringnya. Persahabatan mereka menunjukkan bahwa kesetiaan dapat mengubah nasib.'),
  B('Matilda', 'Cerita', 'Roald Dahl', '9780142410370', 'Matilda adalah gadis kecil yang sangat cerdas dan gemar membaca. Keluarganya tidak menghargai kepandaiannya, begitu pula kepala sekolahnya yang galak. Dengan akal dan keberanian, Matilda mengubah keadaan di sekelilingnya.'),
  B('Laskar Pelangi', 'Sastra', 'Andrea Hirata', '9789793062792', 'Sepuluh anak di Belitung belajar di sekolah sederhana yang hampir ditutup. Dengan bimbingan guru yang tulus, mereka tetap bersemangat mengejar mimpi. Kisah ini tentang persahabatan, perjuangan, dan harapan.'),
  B('The Alchemist', 'Motivasi', 'Paulo Coelho', '9780062315007', 'Santiago adalah gembala muda yang bermimpi menemukan harta karun di Mesir. Ia menempuh perjalanan panjang dan belajar mendengarkan hatinya. Cerita ini mengajak pembaca berani mengejar impian pribadi.')
];

async function upstashCmd(...parts) {
  const res = await fetch(`${UPSTASH_URL}/${parts.map(encodeURIComponent).join('/')}`, {
    headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` }
  });
  if (!res.ok) throw new Error('Gagal mengakses database Upstash Redis.');
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data.result;
}

let db = null;

async function loadDb() {
  let raw = null;
  if (useCloudDb) {
    raw = await upstashCmd('get', DB_KEY);
  } else {
    fs.mkdirSync(DATA, { recursive: true });
    try { raw = fs.readFileSync(DBF, 'utf8'); } catch (e) { raw = null; }
  }

  let parsed = null;
  if (raw) {
    try { parsed = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { parsed = null; }
  }

  let createdNew = false;
  if (!parsed) {
    parsed = { users: [mkUser('Admin', AE, AP, 'admin')], books: SEED, history: {}, sessions: {} };
    createdNew = true;
  }

  parsed.books = Array.isArray(parsed.books) ? parsed.books : SEED;
  parsed.books.forEach(b => {
    if (!Array.isArray(b.pages)) {
      b.pages = [b.text || ''];
      delete b.text;
    }
  });
  parsed.history = parsed.history || {};
  parsed.sessions = parsed.sessions || {};

  let cleaned = false;
  for (const k in parsed.sessions) {
    if (!parsed.sessions[k] || parsed.sessions[k].exp < Date.now()) {
      delete parsed.sessions[k];
      cleaned = true;
    }
  }

  db = parsed;
  if (createdNew || cleaned) {
    await save();
  }
  if (createdNew && !useCloudDb) {
    console.log('Akun admin dibuat: ' + AE + ' / ' + AP + (process.env.ADMIN_PASSWORD ? '' : ' (catat, lalu ganti di menu Profil)'));
  }
}

async function save() {
  if (useCloudDb) {
    await upstashCmd('set', DB_KEY, JSON.stringify(db));
    return;
  }
  const tmp = DBF + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, DBF);
}

const fails = new Map();
const th = t => crypto.createHash('sha256').update(t).digest('hex');
async function mkSession(uid) {
  const t = crypto.randomBytes(24).toString('hex');
  db.sessions[th(t)] = { uid, exp: Date.now() + 30 * 864e5 };
  await save();
  return t;
}

const meta = b => ({ id: b.id, title: b.title, category: b.category, author: b.author, cover: b.cover, pageCount: b.pages.length });
const pub = u => ({ id: u.id, name: u.name, email: u.email, role: u.role });
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const getBody = (req, max = 2e6) => new Promise((ok, no) => {
  let b = '', n = 0;
  req.on('data', c => {
    n += c.length;
    if (n > max) { no(new Error('Data terlalu besar')); req.destroy(); }
    else b += c;
  });
  req.on('end', () => {
    try { ok(b ? JSON.parse(b) : {}); } catch (e) { no(new Error('JSON tidak valid')); }
  });
});
const authed = req => {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  if (!t) return null;
  const x = db.sessions[th(t)];
  return x && x.exp > Date.now() ? db.users.find(u => u.id === x.uid) : null;
};
const str = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const MIME = {
  '.json': 'application/json',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

async function api(req, res, url) {
  const m = req.method, p = url.pathname;
  try {
    if (m === 'POST' && p === '/api/register') {
      const b = await getBody(req), name = str(b.name, 80), email = str(b.email, 120).toLowerCase(), pw = str(b.password, 100);
      if (name.length < 2) return send(res, 400, { error: 'Nama minimal 2 karakter.' });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Format email belum benar.' });
      if (pw.length < 8) return send(res, 400, { error: 'Password minimal 8 karakter.' });
      if (db.users.some(u => u.email === email)) return send(res, 409, { error: 'Email sudah terdaftar.' });
      const u = mkUser(name, email, pw, 'user');
      db.users.push(u);
      const t = await mkSession(u.id);
      return send(res, 201, { token: t, user: pub(u) });
    }
    if (m === 'POST' && p === '/api/login') {
      const b = await getBody(req), email = str(b.email, 120).toLowerCase(), f = fails.get(email) || { n: 0, t: 0 };
      if (f.n >= 5 && Date.now() - f.t < 60000) return send(res, 429, { error: 'Terlalu banyak percobaan. Coba lagi dalam 1 menit.' });
      const u = db.users.find(x => x.email === email);
      if (!u || hash(str(b.password, 100), u.salt) !== u.hash) {
        fails.set(email, { n: f.n + 1, t: Date.now() });
        return send(res, 401, { error: 'Email atau password salah.' });
      }
      fails.delete(email);
      const t = await mkSession(u.id);
      return send(res, 200, { token: t, user: pub(u) });
    }
    const me = authed(req);
    if (!me) return send(res, 401, { error: 'Silakan masuk terlebih dahulu.' });
    if (m === 'GET' && p === '/api/me') return send(res, 200, { user: pub(me) });
    if (m === 'POST' && p === '/api/logout') {
      delete db.sessions[th((req.headers.authorization || '').replace('Bearer ', ''))];
      await save();
      return send(res, 200, {});
    }
    let r;
    if (m === 'GET' && p === '/api/books') return send(res, 200, { books: db.books.map(meta) });
    if (m === 'GET' && (r = p.match(/^\/api\/books\/([\w-]+)$/))) {
      const b = db.books.find(x => x.id === r[1]);
      return b ? send(res, 200, { book: { ...meta(b), pages: b.pages } }) : send(res, 404, { error: 'Buku tidak ditemukan.' });
    }
    const H = db.history[me.id] = db.history[me.id] || [];
    if (m === 'GET' && p === '/api/history') return send(res, 200, { history: H.slice().sort((a, b) => b.ts - a.ts) });
    if (m === 'POST' && p === '/api/history') {
      const b = await getBody(req), key = str(b.key, 60), kind = b.kind === 'scan' ? 'scan' : 'book';
      if (!/^[\w:-]+$/.test(key)) return send(res, 400, { error: 'Kunci riwayat tidak valid.' });
      let e = H.find(x => x.key === key);
      if (!e) {
        e = { key, kind, secs: 0 };
        H.push(e);
        if (H.length > 100) H.splice(0, H.length - 100, ...H.slice().sort((a, b) => b.ts - a.ts).slice(0, 100));
      }
      Object.assign(e, {
        bookId: str(b.bookId, 60),
        title: str(b.title, 120),
        page: Math.max(0, parseInt(b.page) || 0),
        idx: Math.max(0, parseInt(b.idx) || 0),
        total: Math.max(1, parseInt(b.total) || 1),
        ts: Date.now()
      });
      if (kind === 'scan' && typeof b.text === 'string') e.text = b.text.slice(0, 100000);
      e.secs += Math.min(3600, Math.max(0, Number(b.secs) || 0));
      await save();
      return send(res, 200, { entry: e });
    }
    if (m === 'DELETE' && p === '/api/history') { db.history[me.id] = []; await save(); return send(res, 200, {}); }
    if (m === 'DELETE' && (r = p.match(/^\/api\/history\/([\w:-]+)$/))) {
      db.history[me.id] = H.filter(x => x.key !== r[1]);
      await save();
      return send(res, 200, {});
    }
    if (m === 'PUT' && p === '/api/profile') {
      const b = await getBody(req), name = str(b.name, 80);
      if (name && name.length < 2) return send(res, 400, { error: 'Nama minimal 2 karakter.' });
      if (b.password) {
        if (hash(str(b.current, 100), me.salt) !== me.hash) return send(res, 400, { error: 'Password saat ini salah.' });
        if (str(b.password, 100).length < 8) return send(res, 400, { error: 'Password baru minimal 8 karakter.' });
        me.salt = crypto.randomBytes(8).toString('hex');
        me.hash = hash(str(b.password, 100), me.salt);
      }
      if (name) me.name = name;
      await save();
      return send(res, 200, { user: pub(me) });
    }
    if (me.role !== 'admin') return send(res, 403, { error: 'Hanya admin yang boleh melakukan ini.' });
    if (m === 'POST' && p === '/api/books') {
      const b = await getBody(req, 30e6), title = str(b.title, 120), cover = str(b.cover, 600000);
      const pages = Array.isArray(b.pages) ? b.pages.slice(0, 3000).map(x => str(x, 20000)).filter(Boolean) : [];
      if (!title || pages.join('').length < 10) return send(res, 400, { error: 'Judul dan isi buku (minimal 10 karakter) wajib diisi.' });
      if (pages.join('').length > 10e6) return send(res, 400, { error: 'Buku terlalu besar (maksimal sekitar 10 juta karakter).' });
      if (cover && !/^(data:image\/|https?:\/\/)/.test(cover)) return send(res, 400, { error: 'Cover tidak valid.' });
      const book = { id: crypto.randomUUID(), title, category: str(b.category, 40) || 'Umum', author: str(b.author, 80), cover, pages };
      db.books.unshift(book);
      await save();
      return send(res, 201, { book: meta(book) });
    }
    if (m === 'DELETE' && (r = p.match(/^\/api\/books\/([\w-]+)$/))) {
      db.books = db.books.filter(x => x.id !== r[1]);
      await save();
      return send(res, 200, {});
    }
    if (m === 'GET' && p === '/api/stats') {
      const hs = Object.values(db.history), all = hs.flat();
      return send(res, 200, {
        books: db.books.length,
        users: db.users.filter(u => u.role === 'user').length,
        admins: db.users.filter(u => u.role === 'admin').length,
        readers: hs.filter(h => h.length).length,
        secs: all.reduce((a, h) => a + (h.secs || 0), 0)
      });
    }
    if (m === 'PUT' && (r = p.match(/^\/api\/books\/([\w-]+)$/))) {
      const bk = db.books.find(x => x.id === r[1]);
      if (!bk) return send(res, 404, { error: 'Buku tidak ditemukan.' });
      const b = await getBody(req, 30e6);
      if ('title' in b) { const t = str(b.title, 120); if (!t) return send(res, 400, { error: 'Judul tidak boleh kosong.' }); bk.title = t; }
      if ('author' in b) bk.author = str(b.author, 80);
      if ('category' in b) bk.category = str(b.category, 40) || 'Umum';
      if ('cover' in b) { const c = str(b.cover, 600000); if (c && !/^(data:image\/|https?:\/\/)/.test(c)) return send(res, 400, { error: 'Cover tidak valid.' }); bk.cover = c; }
      if (Array.isArray(b.pages)) {
        const pg = b.pages.slice(0, 3000).map(x => str(x, 20000)).filter(Boolean);
        if (pg.join('').length < 10) return send(res, 400, { error: 'Isi buku minimal 10 karakter.' });
        if (pg.join('').length > 10e6) return send(res, 400, { error: 'Buku terlalu besar.' });
        bk.pages = pg;
      }
      await save();
      return send(res, 200, { book: meta(bk) });
    }
    if (m === 'POST' && p === '/api/users') {
      const b = await getBody(req), name = str(b.name, 80), email = str(b.email, 120).toLowerCase(), pw = str(b.password, 100), role = b.role === 'admin' ? 'admin' : 'user';
      if (name.length < 2) return send(res, 400, { error: 'Nama minimal 2 karakter.' });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Format email belum benar.' });
      if (pw.length < 8) return send(res, 400, { error: 'Password minimal 8 karakter.' });
      if (db.users.some(u => u.email === email)) return send(res, 409, { error: 'Email sudah terdaftar.' });
      const u = mkUser(name, email, pw, role);
      db.users.push(u);
      await save();
      return send(res, 201, { user: pub(u) });
    }
    if (m === 'PUT' && (r = p.match(/^\/api\/users\/([\w-]+)$/))) {
      const u = db.users.find(x => x.id === r[1]);
      if (!u) return send(res, 404, { error: 'Pengguna tidak ditemukan.' });
      const b = await getBody(req), name = str(b.name, 80), email = str(b.email, 120).toLowerCase(), pw = str(b.password, 100), role = b.role === 'admin' ? 'admin' : 'user';
      if (name.length < 2) return send(res, 400, { error: 'Nama minimal 2 karakter.' });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Format email belum benar.' });
      if (db.users.some(x => x.email === email && x.id !== u.id)) return send(res, 409, { error: 'Email sudah dipakai pengguna lain.' });
      if (u.id === me.id && role !== 'admin') return send(res, 400, { error: 'Admin tidak dapat menurunkan perannya sendiri.' });
      if (pw && pw.length < 8) return send(res, 400, { error: 'Password baru minimal 8 karakter.' });
      u.name = name; u.email = email; u.role = role;
      if (pw) {
        u.salt = crypto.randomBytes(8).toString('hex');
        u.hash = hash(pw, u.salt);
        for (const k in db.sessions) if (db.sessions[k].uid === u.id) delete db.sessions[k];
      }
      await save();
      return send(res, 200, { user: pub(u) });
    }
    if (m === 'GET' && p === '/api/users') return send(res, 200, { users: db.users.map(pub) });
    if (m === 'DELETE' && (r = p.match(/^\/api\/users\/([\w-]+)$/))) {
      if (r[1] === me.id) return send(res, 400, { error: 'Admin tidak dapat menghapus akunnya sendiri.' });
      db.users = db.users.filter(x => x.id !== r[1]);
      for (const k in db.sessions) if (db.sessions[k].uid === r[1]) delete db.sessions[k];
      delete db.history[r[1]];
      await save();
      return send(res, 200, {});
    }
    return send(res, 404, { error: 'Tidak ditemukan.' });
  } catch (e) { return send(res, 400, { error: e.message || 'Permintaan gagal.' }); }
}

const handler = (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/healthz') { res.writeHead(200); return res.end('ok'); }
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  let f = path.normalize(path.join(PUB, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
  if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Tidak ditemukan'); }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(f)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(self), microphone=()'
    });
    res.end(data);
  });
};

const KEY = path.join(__dirname, 'certs', 'key.pem'), CRT = path.join(__dirname, 'certs', 'cert.pem');
if (process.argv.includes('--https') && !(fs.existsSync(KEY) && fs.existsSync(CRT))) {
  try {
    fs.mkdirSync(path.dirname(KEY), { recursive: true });
    require('child_process').execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', KEY, '-out', CRT, '-days', '365', '-subj', '/CN=bacaku'], { stdio: 'ignore' });
    console.log('Sertifikat HTTPS dibuat di folder certs.');
  } catch (e) {
    console.log('Gagal membuat sertifikat (openssl tidak ditemukan). Pakai tunnel atau deploy, lihat README.');
  }
}

async function start() {
  await loadDb();
  const secure = fs.existsSync(KEY) && fs.existsSync(CRT);
  (secure ? https.createServer({ key: fs.readFileSync(KEY), cert: fs.readFileSync(CRT) }, handler) : http.createServer(handler))
    .listen(PORT, '0.0.0.0', () => {
      const proto =
