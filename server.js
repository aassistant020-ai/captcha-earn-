const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

// ---------- Real SMS (MSG91) ----------
// Demo mode: no keys -> OTP is shown on screen for testing.
// Live mode: MSG91_AUTHKEY + MSG91_OTP_TEMPLATE_ID set -> OTP is sent by real SMS and verified by MSG91.
const MSG91_AUTHKEY = process.env.MSG91_AUTHKEY || '';
const MSG91_TEMPLATE_ID = process.env.MSG91_OTP_TEMPLATE_ID || process.env.MSG91_TEMPLATE_ID || '';
const SMS_COUNTRY_CODE = process.env.SMS_COUNTRY_CODE || '91';
const SMS_LIVE = !!(MSG91_AUTHKEY && MSG91_TEMPLATE_ID);

// ---------- Monetisation ----------
// Real money comes from AdSense/sponsors. The rates below are ONLY an estimate model.
const ADSENSE_CLIENT_ID = process.env.ADSENSE_CLIENT_ID || '';
const ADSENSE_SLOT_ID = process.env.ADSENSE_SLOT_ID || '';

const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
// Vercel serverless e project folder pora jay na likhte — tai /tmp use kori.
// Local/Render e normal data/db.json thakbe.
const DB_FILE = process.env.DB_FILE || (process.env.VERCEL ? '/tmp/captcha-earn-db.json' : path.join(DATA_DIR, 'db.json'));

// ---------- Estimated owner income rates (Rs) ----------
// These are illustrative only. Actual payout depends on your real AdSense/sponsor revenue.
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
      sponsors: [],     // {id,title,url,description,icon,estimate,active,clicks,lastClickedAt,createdAt}
      stats: { visits: 0, ownerIncome: 0, visitIncome: 0, gameIncome: 0, adIncome: 0, sponsorClicks: 0, paidOut: 0 },
    };
  }
}
let db = loadDB();
// Migration for databases created before the sponsor system existed.
if (!Array.isArray(db.sponsors)) db.sponsors = [];
if (!db.stats) db.stats = { visits: 0, ownerIncome: 0, visitIncome: 0, gameIncome: 0, adIncome: 0, sponsorClicks: 0, paidOut: 0 };
if (typeof db.stats.sponsorClicks !== 'number') db.stats.sponsorClicks = 0;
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

// ---------- MSG91 helpers ----------
function msg91Url(endpoint, params) {
  const q = new URLSearchParams(params).toString();
  return `https://control.msg91.com/api/v5/otp${endpoint}?${q}`;
}
async function msg91Send(phone) {
  const r = await fetch(msg91Url('', {
    template_id: MSG91_TEMPLATE_ID,
    mobile: `${SMS_COUNTRY_CODE}${phone}`,
  }), { method: 'POST', headers: { authkey: MSG91_AUTHKEY, 'Content-Type': 'application/json' } });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok && /success/i.test(String(data.type || '')), data };
}
async function msg91Verify(phone, otp) {
  const r = await fetch(msg91Url('/verify', {
    otp,
    mobile: `${SMS_COUNTRY_CODE}${phone}`,
  }), { headers: { authkey: MSG91_AUTHKEY } });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok && /success/i.test(String(data.type || '')), data };
}
function otpConfig() {
  return { smsLive: SMS_LIVE, adsense: { enabled: !!(ADSENSE_CLIENT_ID && ADSENSE_SLOT_ID), clientId: ADSENSE_CLIENT_ID, slotId: ADSENSE_SLOT_ID }, incomeMode: 'estimated' };
}

// ---------- Sponsor links ----------
// Only http(s) URLs are allowed — no javascript:/data: schemes.
function safeSponsorUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.toString();
  } catch { return null; }
}
function publicSponsors() {
  return db.sponsors.filter(s => s.active).map(s => ({
    id: s.id,
    title: s.title,
    url: s.url,
    description: s.description || '',
    icon: s.icon || '🔗'
  }));
}
function sponsorEstimate() {
  return round2(db.sponsors.reduce((sum, s) => sum + (Number(s.clicks) || 0) * (Number(s.estimate) || 0), 0));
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

  // Public config (PWA / AdSense / income mode)
  if (p === '/api/config' && req.method === 'GET') return sendJSON(res, 200, { ok: true, ...otpConfig() });

  // Public sponsor links (owner-configured affiliate/referral offers)
  if (p === '/api/sponsors' && req.method === 'GET') return sendJSON(res, 200, { ok: true, sponsors: publicSponsors() });

  // Track a sponsor click — works for visitors who are not logged in
  if (p === '/api/sponsor/click' && req.method === 'POST') {
    const s = db.sponsors.find(x => x.id === String(body.id || ''));
    if (!s || !s.active) return sendJSON(res, 404, { error: 'Sponsor link not available' });
    s.clicks = (Number(s.clicks) || 0) + 1;
    s.lastClickedAt = new Date().toISOString();
    db.stats.sponsorClicks = (Number(db.stats.sponsorClicks) || 0) + 1;
    saveDB();
    return sendJSON(res, 200, { ok: true, clicks: s.clicks });
  }

  // OTP send — real SMS via MSG91 when configured, demo code otherwise
  if (p === '/api/auth/send-otp') {
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    if (phone.length !== 10) return sendJSON(res, 400, { error: 'Enter a valid 10-digit mobile number' });

    const prev = db.otps[phone];
    if (prev && Date.now() - (prev.requestedAt || 0) < 45 * 1000) {
      return sendJSON(res, 429, { error: 'Please wait 45 seconds before requesting another OTP' });
    }

    if (SMS_LIVE) {
      try {
        const sent = await msg91Send(phone);
        if (!sent.ok) return sendJSON(res, 502, { error: 'SMS could not be sent: ' + (sent.data.message || sent.data.description || 'provider error') });
        db.otps[phone] = { provider: 'msg91', requestedAt: Date.now(), expiresAt: Date.now() + 5 * 60 * 1000 };
        saveDB();
        return sendJSON(res, 200, { ok: true, message: 'OTP sent by SMS', smsLive: true });
      } catch (e) {
        return sendJSON(res, 502, { error: 'SMS service unavailable: ' + e.message });
      }
    }

    // Demo mode (no MSG91 keys)
    const code = String(Math.floor(100000 + Math.random() * 900000));
    db.otps[phone] = { code, requestedAt: Date.now(), expiresAt: Date.now() + 5 * 60 * 1000 };
    saveDB();
    console.log(`[Demo OTP] ${phone} -> ${code}`);
    return sendJSON(res, 200, { ok: true, message: 'OTP generated (demo mode)', demoOtp: code, smsLive: false });
  }

  // OTP verify / login
  if (p === '/api/auth/verify-otp') {
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    const otp = String(body.otp || '').trim();
    const rec = db.otps[phone];
    if (!rec || rec.expiresAt < Date.now()) return sendJSON(res, 400, { error: 'OTP expired. Please request a new one' });

    if (rec.provider === 'msg91') {
      const checked = await msg91Verify(phone, otp);
      if (!checked.ok) return sendJSON(res, 400, { error: 'Invalid or expired OTP. Please try again' });
    } else if (rec.code !== otp) {
      return sendJSON(res, 400, { error: 'Wrong OTP. Please try again' });
    }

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
    if (!user) return sendJSON(res, 401, { error: 'Please log in first' });
    const myTx = db.transactions.filter(t => t.phone === user.phone).slice(0, 30);
    const myWd = db.withdrawals.filter(w => w.phone === user.phone).slice(0, 20);
    return sendJSON(res, 200, { ok: true, user, transactions: myTx, withdrawals: myWd, rates: RATES });
  }

  // Captcha generate
  if (p === '/api/captcha' && req.method === 'GET') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Please log in first' });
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
    if (!user) return sendJSON(res, 401, { error: 'Please log in first' });
    const rec = db.captchas[body.id];
    if (!rec || rec.used) return sendJSON(res, 400, { error: 'Captcha expired. Get a new one' });
    rec.used = true;
    if (String(body.answer || '').toUpperCase().trim() !== rec.answer) { saveDB(); return sendJSON(res, 400, { error: 'Wrong captcha. Try again' }); }
    user.captchas++; user.games++;
    credit(user, RATES.perGameUser, 'captcha', 'Captcha typing complete');
    db.stats.gameIncome = round2(db.stats.gameIncome + RATES.perGameOwner);
    db.stats.ownerIncome = round2(db.stats.ownerIncome + RATES.perGameOwner);
    saveDB();
    return sendJSON(res, 200, { ok: true, earned: RATES.perGameUser, balance: user.balance, message: `Correct! You earned Rs ${RATES.perGameUser}` });
  }

  // Puzzle complete
  if (p === '/api/game/puzzle-complete') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Please log in first' });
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
    if (!user) return sendJSON(res, 401, { error: 'Please log in first' });
    user.ads++; user.games++;
    credit(user, RATES.perAdUser, 'ad', 'Ad watched');
    db.stats.adIncome = round2(db.stats.adIncome + RATES.perAdOwner);
    db.stats.ownerIncome = round2(db.stats.ownerIncome + RATES.perAdOwner);
    saveDB();
    return sendJSON(res, 200, { ok: true, earned: RATES.perAdUser, balance: user.balance });
  }

  // UPI Withdrawal request
  if (p === '/api/withdraw') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Please log in first' });
    const upiId = String(body.upiId || '').trim();
    const amount = round2(parseFloat(body.amount));
    if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(upiId)) return sendJSON(res, 400, { error: 'Enter a valid UPI ID (e.g. name@okhdfcbank)' });
    if (!amount || amount < RATES.minWithdraw) return sendJSON(res, 400, { error: `Minimum withdrawal is Rs ${RATES.minWithdraw}` });
    if (amount > user.balance) return sendJSON(res, 400, { error: 'Insufficient balance' });
    user.balance = round2(user.balance - amount);
    const w = { id: crypto.randomBytes(5).toString('hex'), phone: user.phone, upiId, amount, status: 'pending', at: new Date().toISOString() };
    db.withdrawals.unshift(w);
    notify('💸 New Withdrawal Request!', `Phone: ${user.phone}\nUPI: ${upiId}\nAmount: Rs ${amount}\nApprove it in the site Admin Panel.`);
    saveDB();
    return sendJSON(res, 200, { ok: true, withdrawal: w, balance: user.balance, message: 'Withdrawal request submitted. After the owner approves it, the money is sent to your UPI ID.' });
  }

  // ---- Admin: sponsor link management ----
  if (p === '/api/admin/sponsors' && req.method === 'POST') {
    if (!isAdmin(req)) return sendJSON(res, 401, { error: 'Incorrect admin password' });
    const title = String(body.title || '').trim();
    const url = safeSponsorUrl(body.url);
    if (!title) return sendJSON(res, 400, { error: 'Please enter an offer title' });
    if (!url) return sendJSON(res, 400, { error: 'Please enter a valid http(s) referral URL' });
    const s = {
      id: crypto.randomBytes(4).toString('hex'),
      title, url,
      description: String(body.description || '').trim().slice(0, 200),
      icon: String(body.icon || '🔗').trim().slice(0, 8) || '🔗',
      estimate: Math.max(0, round2(parseFloat(body.estimate) || 0)),
      active: body.active !== false,
      clicks: 0,
      createdAt: new Date().toISOString(),
    };
    db.sponsors.unshift(s);
    saveDB();
    notify('🔗 Sponsor Link Added', `${s.title} → ${s.url}`);
    return sendJSON(res, 200, { ok: true, sponsor: s });
  }
  if (p.startsWith('/api/admin/sponsors/') && req.method === 'POST') {
    if (!isAdmin(req)) return sendJSON(res, 401, { error: 'Incorrect admin password' });
    const id = p.split('/').pop();
    const s = db.sponsors.find(x => x.id === id);
    if (!s) return sendJSON(res, 404, { error: 'Sponsor link not found' });
    if (body.delete === true) {
      db.sponsors = db.sponsors.filter(x => x.id !== id);
      saveDB();
      return sendJSON(res, 200, { ok: true, deleted: true });
    }
    if (body.title !== undefined) {
      const t = String(body.title).trim();
      if (!t) return sendJSON(res, 400, { error: 'Please enter an offer title' });
      s.title = t;
    }
    if (body.url !== undefined) {
      const u = safeSponsorUrl(body.url);
      if (!u) return sendJSON(res, 400, { error: 'Please enter a valid http(s) referral URL' });
      s.url = u;
    }
    if (body.description !== undefined) s.description = String(body.description).trim().slice(0, 200);
    if (body.icon !== undefined) s.icon = String(body.icon).trim().slice(0, 8) || '🔗';
    if (body.estimate !== undefined) s.estimate = Math.max(0, round2(parseFloat(body.estimate) || 0));
    if (body.active !== undefined) s.active = !!body.active;
    saveDB();
    return sendJSON(res, 200, { ok: true, sponsor: s });
  }

  // ---- Admin ----
  if (p === '/api/admin/telegram-status') {
    if (!isAdmin(req)) return sendJSON(res, 401, { error: 'Incorrect admin password' });
    const ok = !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
    return sendJSON(res, 200, { ok, configured: ok, message: ok ? 'Telegram is configured ✅' : 'Telegram token/chat-id not set — see DEPLOY-BN.md' });
  }
  if (p === '/api/admin/test-telegram') {
    if (!isAdmin(req)) return sendJSON(res, 401, { error: 'Incorrect admin password' });
    const t = process.env.TELEGRAM_BOT_TOKEN, c = process.env.TELEGRAM_CHAT_ID;
    if (!t || !c) return sendJSON(res, 400, { error: 'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in your environment first (see DEPLOY-BN.md), then retry' });
    try {
      const r = await fetch(`https://api.telegram.org/bot${t}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: c, text: '✅ CaptchaEarn test notification! Withdrawal requests will appear here.' }),
      });
      const d = await r.json();
      if (!d.ok) return sendJSON(res, 400, { error: 'Telegram said: ' + (d.description || 'unknown error') + ' — send your bot a message first and confirm the chat ID' });
      return sendJSON(res, 200, { ok: true, message: 'Test message sent to Telegram. Check your phone ✅' });
    } catch (e) { return sendJSON(res, 500, { error: 'Could not reach Telegram: ' + e.message }); }
  }
  if (p === '/api/admin/stats') {
    if (!isAdmin(req)) return sendJSON(res, 401, { error: 'Incorrect admin password' });
    const pending = db.withdrawals.filter(w => w.status === 'pending').length;
    return sendJSON(res, 200, {
      ok: true, rates: RATES, stats: db.stats, ...otpConfig(),
      totalUsers: Object.keys(db.users).length, totalGames: Object.values(db.users).reduce((s,u)=>s+(u.games||0),0),
      pendingWithdrawals: pending,
      sponsors: db.sponsors,
      sponsorEstimate: sponsorEstimate(),
      users: Object.values(db.users).slice(-50).reverse(),
      withdrawals: db.withdrawals.slice(0, 100),
      notifications: db.notifications.slice(0, 30),
    });
  }
  if (p.startsWith('/api/admin/withdrawals/')) {
    if (!isAdmin(req)) return sendJSON(res, 401, { error: 'Incorrect admin password' });
    const id = p.split('/').pop();
    const w = db.withdrawals.find(x => x.id === id);
    if (!w) return sendJSON(res, 404, { error: 'Request not found' });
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
