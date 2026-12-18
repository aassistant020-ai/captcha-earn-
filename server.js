const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
// Vercel serverless e project folder pora jay na likhte — tai /tmp use kori.
// Local/Render e normal data/db.json thakbe.
const DB_FILE = process.env.DB_FILE || (process.env.VERCEL ? '/tmp/captcha-earn-db.json' : path.join(DATA_DIR, 'db.json'));

// ---------- Owner income rates (Rs) ----------
// Eita owner er income model. Ad network / sponsor theke eirokom dhore neoya hoyeche.
const RATES = {
  perVisitOwner: 2.0,      // keu website visit korle owner Rs 2 pabe (sponsor traffic)
  perGameOwner: 1.2,       // captcha/puzzle khelle owner Rs 1.2, user pabe Rs 0.5
  perAdOwner: 2.5,         // ad dekhle owner Rs 2.5, user pabe Rs 0.5
  perGameUser: 0.5,
  perAdUser: 0.5,
  minWithdraw: 10,
};

// ---------- DB (simple JSON file, hosting e free te cholbe) ----------
try { fs.mkdirSync(path.dirname(DB_FILE), { recursive: true }); } catch {}
function loadDB() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch {
    return {
      users: {},        // phone -> {phone,name,balance,games,captchas,ads,createdAt}
      tokens: {},       // token -> phone
      otps: {},         // phone -> {code,expiresAt}
      captchas: {},     // id -> {answer,phone,used}
      transactions: [], // {phone,type,amount,detail,at}
      withdrawals: [],  // {id,phone,upiId,amount,status,at,decidedAt}
      notifications: [],// owner notifications
      stats: { visits: 0, ownerIncome: 0, visitIncome: 0, gameIncome: 0, adIncome: 0, paidOut: 0 },
    };
  }
}
let db = loadDB();
function saveDB() { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }
function round2(n) { return Math.round(n * 100) / 100; }
function notify(title, msg) {
  db.notifications.unshift({ id: crypto.randomBytes(4).toString('hex'), title, msg, at: new Date().toISOString(), read: false });
  db.notifications = db.notifications.slice(0, 100);
  // Telegram e pathao jodi token set thake
  const t = process.env.TELEGRAM_BOT_TOKEN, c = process.env.TELEGRAM_CHAT_ID;
  if (t && c) {
    fetch(`https://api.telegram.org/bot${t}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: c, text: `${title}\n${msg}` }),
    }).catch(() => {});
  }
}

// ---------- Helpers ----------
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'application/javascript', '.json':'application/json', '.png':'image/png', '.svg':'image/svg+xml', '.ico':'image/x-icon' };
function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
  });
}
function getUserFromReq(req) {
  const token = (req.headers.authorization || '').replace('Bearer ', '') || req.headers['x-token'];
  const phone = db.tokens[token];
  return phone ? db.users[phone] : null;
}
function isAdmin(req) { return (req.headers['x-admin-password'] || '') === ADMIN_PASSWORD; }
function credit(user, amount, type, detail) {
  user.balance = round2((user.balance || 0) + amount);
  db.transactions.unshift({ phone: user.phone, type, amount, detail, at: new Date().toISOString() });
  db.transactions = db.transactions.slice(0, 2000);
}

// ---------- API ----------
async function handleAPI(req, res, url) {
  const body = req.method === 'POST' ? await readBody(req) : {};
  const p = url.pathname;

  // Visit track (owner income)
  if (p === '/api/track-visit' && req.method === 'POST') {
    db.stats.visits += 1;
    db.stats.visitIncome = round2(db.stats.visitIncome + RATES.perVisitOwner);
    db.stats.ownerIncome = round2(db.stats.ownerIncome + RATES.perVisitOwner);
    saveDB();
    return sendJSON(res, 200, { ok: true });
  }

  // OTP send
  if (p === '/api/auth/send-otp') {
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    if (phone.length !== 10) return sendJSON(res, 400, { error: 'Sothik 10 digit phone number dao' });
    const code = String(Math.floor(100000 + Math.random() * 900000));
    db.otps[phone] = { code, expiresAt: Date.now() + 5 * 60 * 1000 };
    saveDB();
    console.log(`[OTP] ${phone} -> ${code}`);
    // Demo mode: SMS provider na thakle OTP response e dekhano hobe.
    // Live e MSG91/Twilio key dile ekhane SMS pathabe, demoOtp ar dekhabe na.
    const live = !!process.env.SMS_PROVIDER;
    return sendJSON(res, 200, { ok: true, message: 'OTP pathano hoyeche', demoOtp: live ? undefined : code });
  }

  // OTP verify / login
  if (p === '/api/auth/verify-otp') {
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    const otp = String(body.otp || '').trim();
    const rec = db.otps[phone];
    if (!rec || rec.expiresAt < Date.now()) return sendJSON(res, 400, { error: 'OTP expire hoye geche, abar try koro' });
    if (rec.code !== otp) return sendJSON(res, 400, { error: 'Vul OTP, abar try koro' });
    delete db.otps[phone];
    if (!db.users[phone]) db.users[phone] = { phone, name: body.name || '', balance: 0, games: 0, captchas: 0, ads: 0, createdAt: new Date().toISOString() };
    const token = crypto.randomBytes(24).toString('hex');
    db.tokens[token] = phone;
    saveDB();
    return sendJSON(res, 200, { ok: true, token, user: db.users[phone] });
  }

  // My profile
  if (p === '/api/me' && req.method === 'GET') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Login koro age' });
    const myTx = db.transactions.filter(t => t.phone === user.phone).slice(0, 30);
    const myWd = db.withdrawals.filter(w => w.phone === user.phone).slice(0, 20);
    return sendJSON(res, 200, { ok: true, user, transactions: myTx, withdrawals: myWd, rates: RATES });
  }

  // Captcha generate
  if (p === '/api/captcha' && req.method === 'GET') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Login koro age' });
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let answer = '';
    for (let i = 0; i < 6; i++) answer += chars[Math.floor(Math.random() * chars.length)];
    const id = crypto.randomBytes(8).toString('hex');
    db.captchas[id] = { answer, phone: user.phone, used: false, at: Date.now() };
    saveDB();
    // Demo site e captcha image browser e draw korte hoy, tai answer pathano hoy.
    // Live production e server-side image generate kore answer pathabe na — README te note ache.
    return sendJSON(res, 200, { ok: true, id, captchaText: answer });
  }

  // Captcha typesetting hmm: frontend canvas e answer dekhabe, server miliye dekhbe
  if (p === '/api/captcha/verify') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Login koro age' });
    const rec = db.captchas[body.id];
    if (!rec || rec.used) return sendJSON(res, 400, { error: 'Captcha expire, notun nao' });
    rec.used = true;
    if (String(body.answer || '').toUpperCase().trim() !== rec.answer) { saveDB(); return sendJSON(res, 400, { error: 'Vul captcha, abar try koro' }); }
    user.captchas++; user.games++;
    credit(user, RATES.perGameUser, 'captcha', 'Captcha typing complete');
    db.stats.gameIncome = round2(db.stats.gameIncome + RATES.perGameOwner);
    db.stats.ownerIncome = round2(db.stats.ownerIncome + RATES.perGameOwner);
    saveDB();
    return sendJSON(res, 200, { ok: true, earned: RATES.perGameUser, balance: user.balance, message: `Ekdom thik! Rs ${RATES.perGameUser} peye gele` });
  }

  // Puzzle complete
  if (p === '/api/game/puzzle-complete') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Login koro age' });
    user.games++;
    credit(user, RATES.perGameUser, 'puzzle', 'Puzzle solve complete');
    db.stats.gameIncome = round2(db.stats.gameIncome + RATES.perGameOwner);
    db.stats.ownerIncome = round2(db.stats.ownerIncome + RATES.perGameOwner);
    saveDB();
    return sendJSON(res, 200, { ok: true, earned: RATES.perGameUser, balance: user.balance });
  }

  // Ad watch complete
  if (p === '/api/ad/complete') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Login koro age' });
    user.ads++; user.games++;
    credit(user, RATES.perAdUser, 'ad', 'Ad dekha complete');
    db.stats.adIncome = round2(db.stats.adIncome + RATES.perAdOwner);
    db.stats.ownerIncome = round2(db.stats.ownerIncome + RATES.perAdOwner);
    saveDB();
    return sendJSON(res, 200, { ok: true, earned: RATES.perAdUser, balance: user.balance });
  }

  // UPI Withdrawal request
  if (p === '/api/withdraw') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Login koro age' });
    const upiId = String(body.upiId || '').trim();
    const amount = round2(parseFloat(body.amount));
    if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(upiId)) return sendJSON(res, 400, { error: 'Sothik UPI ID dao (jemon: naam@okhdfcbank)' });
    if (!amount || amount < RATES.minWithdraw) return sendJSON(res, 400, { error: `Minimum withdrawal Rs ${RATES.minWithdraw}` });
    if (amount > user.balance) return sendJSON(res, 400, { error: 'Balance e eto taka nei' });
    user.balance = round2(user.balance - amount);
    const w = { id: crypto.randomBytes(5).toString('hex'), phone: user.phone, upiId, amount, status: 'pending', at: new Date().toISOString() };
    db.withdrawals.unshift(w);
    notify('💸 New Withdrawal Request!', `Phone: ${user.phone}\nUPI: ${upiId}\nAmount: Rs ${amount}\nSite er Admin Panel e giye approve koro.`);
    saveDB();
    return sendJSON(res, 200, { ok: true, withdrawal: w, balance: user.balance, message: 'Withdrawal request pathano hoyeche. Owner approve korle UPI te taka jabe.' });
  }

  // ---- Admin ----
  if (p === '/api/admin/telegram-status') {
    if (!isAdmin(req)) return sendJSON(res, 401, { error: 'Admin password vul' });
    const ok = !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
    return sendJSON(res, 200, { ok, configured: ok, message: ok ? 'Telegram set ache ✅' : 'Telegram token/chat-id set nei — DEPLOY-BN.md er Telegram step dekho' });
  }
  if (p === '/api/admin/test-telegram') {
    if (!isAdmin(req)) return sendJSON(res, 401, { error: 'Admin password vul' });
    const t = process.env.TELEGRAM_BOT_TOKEN, c = process.env.TELEGRAM_CHAT_ID;
    if (!t || !c) return sendJSON(res, 400, { error: 'Age TELEGRAM_BOT_TOKEN ar TELEGRAM_CHAT_ID env te dao (DEPLOY-BN.md dekho), tarpor abar try koro' });
    try {
      const r = await fetch(`https://api.telegram.org/bot${t}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: c, text: '✅ CaptchaEarn test notification! Withdrawal request ele ekhane message asbe.' }),
      });
      const d = await r.json();
      if (!d.ok) return sendJSON(res, 400, { error: 'Telegram bollo: ' + (d.description || 'unknown error') + ' — bot ke age nijer chat e ekta message pathao, ar chat-id thik ache kina check koro' });
      return sendJSON(res, 200, { ok: true, message: 'Telegram e test message geche, phone check koro ✅' });
    } catch (e) { return sendJSON(res, 500, { error: 'Telegram e connect hote parini: ' + e.message }); }
  }
  if (p === '/api/admin/stats') {
    if (!isAdmin(req)) return sendJSON(res, 401, { error: 'Admin password vul' });
    const pending = db.withdrawals.filter(w => w.status === 'pending').length;
    return sendJSON(res, 200, {
      ok: true, rates: RATES, stats: db.stats,
      totalUsers: Object.keys(db.users).length, totalGames: Object.values(db.users).reduce((s,u)=>s+(u.games||0),0),
      pendingWithdrawals: pending,
      users: Object.values(db.users).slice(-50).reverse(),
      withdrawals: db.withdrawals.slice(0, 100),
      notifications: db.notifications.slice(0, 30),
    });
  }
  if (p.startsWith('/api/admin/withdrawals/')) {
    if (!isAdmin(req)) return sendJSON(res, 401, { error: 'Admin password vul' });
    const id = p.split('/').pop();
    const w = db.withdrawals.find(x => x.id === id);
    if (!w) return sendJSON(res, 404, { error: 'Request pawa jaini' });
    if (body.status === 'approved') { w.status = 'approved'; w.decidedAt = new Date().toISOString(); db.stats.paidOut = round2(db.stats.paidOut + w.amount); }
    else if (body.status === 'rejected') {
      w.status = 'rejected'; w.decidedAt = new Date().toISOString();
      const u = db.users[w.phone]; if (u) u.balance = round2(u.balance + w.amount); // taka fire gelo
    } else return sendJSON(res, 400, { error: 'Invalid status' });
    notify('Withdrawal ' + w.status, `${w.phone} - Rs ${w.amount} UPI ${w.upiId} (${w.status})`);
    saveDB();
    return sendJSON(res, 200, { ok: true, withdrawal: w });
  }

  return sendJSON(res, 404, { error: 'Not found' });
}

// ---------- Server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-password');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  if (url.pathname.startsWith('/api/')) {
    try { await handleAPI(req, res, url); } catch (e) { console.error(e); sendJSON(res, 500, { error: 'Server error' }); }
    return;
  }

  // Static files
  let filePath = url.pathname === '/' ? '/index.html' : url.pathname;
  const full = path.join(PUBLIC_DIR, path.normalize(filePath));
  if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});

// Local e chalale listen koro; Vercel (api/index.js) theke import korle listen koro na, server ta export koro.
if (require.main === module) {
  server.listen(PORT, () => console.log(`✅ CaptchaEarn running: http://localhost:${PORT}  (Admin: /admin.html)`));
}
module.exports = server;
