const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

const PORT = process.env.PORT || 3000;
// Fail closed: there is no default admin password. Set a strong, unique
// ADMIN_PASSWORD in the hosting environment before using the admin panel.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
if (!ADMIN_PASSWORD || ADMIN_PASSWORD === 'admin123') {
  console.warn('WARNING: ADMIN_PASSWORD is not set to a strong unique value; admin access is disabled.');
}

// ---------- Email OTP (free + secure) ----------
// Demo mode: no provider configured -> OTP is shown on screen for local testing.
// Live mode (recommended on Render Free): BREVO_API_KEY -> HTTPS email API, no SMTP port needed.
// Fallback (local / paid hosting): SMTP_USER + SMTP_PASS.
// NOTE: Render Free blocks outbound SMTP ports 25/465/587, so Gmail SMTP cannot work there.
const BREVO_API_KEY = process.env.BREVO_API_KEY || '';
const BREVO_SENDER_EMAIL = process.env.BREVO_SENDER_EMAIL || process.env.SMTP_FROM || process.env.SMTP_USER || '';
const BREVO_SENDER_NAME = process.env.BREVO_SENDER_NAME || 'CaptchaEarn';
const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
const SMTP_FROM = process.env.SMTP_FROM || SMTP_USER;
const EMAIL_LIVE = !!(BREVO_API_KEY || (SMTP_USER && SMTP_PASS));
// Codes are stored as HMAC hashes, never as plain text.
const OTP_SECRET = process.env.OTP_SECRET || crypto.randomBytes(32).toString('hex');
const ALLOW_DEMO_OTP = process.env.ALLOW_DEMO_OTP === 'true';

// ---------- Monetisation ----------
// Real money comes from ad networks/sponsors. The rates below are ONLY an estimate model.
const ADSENSE_CLIENT_ID = process.env.ADSENSE_CLIENT_ID || '';
const ADSENSE_SLOT_ID = process.env.ADSENSE_SLOT_ID || '';
// Any publisher ad-network snippet (Adsterra, PropellerAds, etc.).
// Injected into the ad box at serve time. Owner-controlled env value.
const AD_NETWORK_CODE = process.env.AD_NETWORK_CODE || '';
const AD_WATCH_SECONDS = Math.max(15, Number(process.env.AD_WATCH_SECONDS || 30));
// Monetag Direct Link / SmartLink: clicking it opens a real advertiser page.
const AD_WATCH_LINK = process.env.AD_WATCH_LINK || '';
// Visitor's share of the owner's actual sponsor commission (percent).
const SPONSOR_SHARE_PERCENT = Math.max(0, Math.min(50, Number(process.env.SPONSOR_SHARE_PERCENT || 10)));

const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
// Vercel serverless e project folder pora jay na likhte — tai /tmp use kori.
// Local/Render e normal data/db.json thakbe.
const DB_FILE = process.env.DB_FILE || (process.env.VERCEL ? '/tmp/captcha-earn-db.json' : path.join(DATA_DIR, 'db.json'));

// ---------- Reward model (real-money safe) ----------
// A visitor never gets paid just for visiting or typing a captcha.
// Every Rs 0.05 reward is unlocked by ONE completed real ad impression.
// The owner's real income comes from Monetag/AdSense impressions and sponsor commission,
// never from these numbers. Withdrawals are capped by the real income recorded in admin.
const RATES = {
  perGameUser: 0.05,   // paid only after the visitor completes a real ad
  perAdUser: 0.05,     // one real ad impression = one reward
  minWithdraw: 10,     // 200 rewarded games/ads = Rs 10
};

// ---------- DB (simple JSON file, hosting e free te cholbe) ----------
try { fs.mkdirSync(path.dirname(DB_FILE), { recursive: true }); } catch {}
function loadDB() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch {
    return {
      users: {},        // email -> {email,name,balance,games,captchas,ads,createdAt}
      tokens: {},       // token -> email
      otps: {},         // email -> {hash,expiresAt,attempts,requestedAt}
      captchas: {},     // id -> {answer,email,used}
      adWatches: {},    // watchId -> {email,startedAt,minSeconds,claimed}
      transactions: [], // {email,type,amount,detail,at}
      withdrawals: [],  // {id,email,upiId,amount,status,at,decidedAt}
      notifications: [],// owner notifications
      sponsors: [],     // {id,title,url,description,image,icon,estimate,commission,active,clicks,lastClickedAt,createdAt}
      sponsorClaims: [],// {id,email,sponsorId,sponsorTitle,expectedCommission,sharePercent,status,at,decidedAt}
      pendingRewards: {},// email -> 1 when a game is solved but not yet unlocked by an ad
      ownerRealIncome: 0,// actual money the owner says they received from ad network/sponsors
      stats: { visits: 0, sponsorClicks: 0, sponsorPayout: 0, paidOut: 0 },
    };
  }
}
let db = loadDB();
// Migrations: sponsor system + phone -> email accounts.
if (!Array.isArray(db.sponsors)) db.sponsors = [];
if (!Array.isArray(db.sponsorClaims)) db.sponsorClaims = [];
if (!db.stats) db.stats = { visits: 0, sponsorClicks: 0, sponsorPayout: 0, paidOut: 0 };
if (typeof db.stats.sponsorClicks !== 'number') db.stats.sponsorClicks = 0;
if (typeof db.stats.sponsorPayout !== 'number') db.stats.sponsorPayout = 0;
if (typeof db.stats.paidOut !== 'number') db.stats.paidOut = 0;
if (!db.pendingRewards || typeof db.pendingRewards !== 'object') db.pendingRewards = {};
if (typeof db.ownerRealIncome !== 'number') db.ownerRealIncome = 0;

// Owner enters the money they actually received. Withdrawals cannot exceed this budget.
function payoutBudget() {
  return round2(Math.max(0, (db.ownerRealIncome || 0) - (db.stats.paidOut || 0) - (db.stats.sponsorPayout || 0)));
}

// Owner's EarnKaro link is seeded on first start (Render Free resets data on deploy).
// Deleting it in the admin panel is respected for the lifetime of that database.
if (!db.sponsorSeeded) {
  db.sponsors = [{
    id: 'flipkart-earnkaro',
    title: 'Flipkart Offers',
    url: 'https://fktr.in/cv6fN1k',
    description: 'Shop deals on Flipkart through this link and support CaptchaEarn.',
    image: '/logo.svg',
    icon: '🎁',
    estimate: 0,
    commission: 0,
    active: true,
    clicks: 0,
    createdAt: new Date().toISOString(),
  }];
  db.sponsorSeeded = true;
  try { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); } catch {}
}

function normEmail(v) { return String(v || '').trim().toLowerCase(); }
function validEmail(e) { return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(e); }
function legacyEmail(phone) { return `${phone}@legacy.local`; }

if (!db.emailMigrated) {
  const oldUsers = db.users || {};
  const users = {};
  for (const u of Object.values(oldUsers)) {
    if (!u || typeof u !== 'object') continue;
    const email = normEmail(u.email) || (/^\d{10}$/.test(String(u.phone || '')) ? legacyEmail(u.phone) : '');
    if (!email) continue;
    u.email = email;
    delete u.phone;
    users[email] = u;
  }
  db.users = users;
  for (const [token, phone] of Object.entries(db.tokens || {})) {
    const email = normEmail(phone) || legacyEmail(String(phone).replace(/\D/g, '').slice(-10));
    if (users[email]) db.tokens[token] = email; else delete db.tokens[token];
  }
  for (const c of Object.values(db.captchas || {})) {
    if (c.phone) { c.email = users[c.phone] ? users[c.phone].email : legacyEmail(c.phone); delete c.phone; }
  }
  for (const t of db.transactions || []) {
    if (t.phone) { t.email = users[t.phone] ? users[t.phone].email : legacyEmail(t.phone); delete t.phone; }
  }
  for (const w of db.withdrawals || []) {
    if (w.phone) { w.email = users[w.phone] ? users[w.phone].email : legacyEmail(w.phone); delete w.phone; }
  }
  db.otps = {};
  db.emailMigrated = true;
  try { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); } catch {}
}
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
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'application/javascript', '.json':'application/json', '.png':'image/png', '.svg':'image/svg+xml', '.ico':'image/x-icon', '.txt':'text/plain; charset=utf-8', '.xml':'application/xml; charset=utf-8' };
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
  const email = db.tokens[token];
  return email ? db.users[email] : null;
}
const adminAttempts = new Map(); // ip -> {count, lockedUntil}
function isAdmin(req) {
  if (!ADMIN_PASSWORD || ADMIN_PASSWORD === 'admin123') return false;
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const rec = adminAttempts.get(ip);
  if (rec && rec.lockedUntil > now) return false;
  const ok = hashEqual(req.headers['x-admin-password'] || '', ADMIN_PASSWORD);
  if (ok) {
    adminAttempts.delete(ip);
    return true;
  }
  const next = rec && rec.lockedUntil <= now ? { count: rec.count + 1, lockedUntil: 0 } : { count: 1, lockedUntil: 0 };
  if (next.count >= 5) {
    next.lockedUntil = now + 15 * 60 * 1000;
    next.count = 0;
  }
  adminAttempts.set(ip, next);
  return false;
}
function credit(user, amount, type, detail) {
  user.balance = round2((user.balance || 0) + amount);
  db.transactions.unshift({ email: user.email, type, amount, detail, at: new Date().toISOString() });
  db.transactions = db.transactions.slice(0, 2000);
}

// ---------- Email OTP helpers ----------
function otpHash(email, code) {
  return crypto.createHmac('sha256', OTP_SECRET).update(`${email}:${code}`).digest('hex');
}
function hashEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
const OTP_MAIL_SUBJECT = 'Your CaptchaEarn login code';
function otpMailHtml(code) {
  return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px">
    <h2 style="color:#6c5cff">CaptchaEarn login code</h2>
    <p>Your one-time password is:</p>
    <div style="font-size:32px;font-weight:800;letter-spacing:6px;padding:14px;background:#f2f0ff;border-radius:12px">${code}</div>
    <p style="color:#666">This code is valid for 5 minutes. If you did not request it, ignore this email.</p>
  </div>`;
}
function otpMailText(code) {
  return `Your login OTP is ${code}. It is valid for 5 minutes.\n\nIf you did not request this, you can ignore this email.`;
}
async function sendOtpMail(email, code) {
  // Preferred: Brevo REST API over HTTPS (works on Render Free).
  if (BREVO_API_KEY) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'api-key': BREVO_API_KEY },
        body: JSON.stringify({
          sender: { name: BREVO_SENDER_NAME, email: BREVO_SENDER_EMAIL },
          to: [{ email, name: String(email).split('@')[0] || 'User' }],
          subject: OTP_MAIL_SUBJECT,
          textContent: otpMailText(code),
          htmlContent: otpMailHtml(code),
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.message || `Brevo returned ${r.status}`);
      return;
    } finally { clearTimeout(timer); }
  }

  // Fallback: SMTP (local or paid hosting only; blocked on Render Free).
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 15000,
  });
  await transport.sendMail({
    from: SMTP_FROM,
    to: email,
    subject: OTP_MAIL_SUBJECT,
    text: otpMailText(code),
    html: otpMailHtml(code),
  });
}
function otpConfig() {
  return {
    authMode: EMAIL_LIVE ? 'email' : 'demo',
    emailOtp: EMAIL_LIVE,
    adNetwork: !!AD_NETWORK_CODE,
    adWatchLink: AD_WATCH_LINK,
    sponsorSharePercent: SPONSOR_SHARE_PERCENT,
    adsense: { enabled: !!(ADSENSE_CLIENT_ID && ADSENSE_SLOT_ID), clientId: ADSENSE_CLIENT_ID, slotId: ADSENSE_SLOT_ID },
    incomeMode: 'ad-unlocked',
    rewardPerGame: RATES.perGameUser,
    rewardPerAd: RATES.perAdUser,
    adWatchSeconds: AD_WATCH_SECONDS,
    gameRequiresAd: true,
    minWithdraw: RATES.minWithdraw,
  };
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
    image: safeSponsorUrl(s.image) || (/^\/[A-Za-z0-9_\-\.]+$/.test(String(s.image || '')) ? String(s.image) : ''),
    icon: s.icon || '🔗',
    commission: Number(s.commission) || 0,
    sharePercent: SPONSOR_SHARE_PERCENT
  }));
}
function sponsorEstimate() {
  return round2(db.sponsors.reduce((sum, s) => sum + (Number(s.clicks) || 0) * (Number(s.estimate) || 0), 0));
}

// ---------- API ----------
async function handleAPI(req, res, url) {
  const body = req.method === 'POST' ? await readBody(req) : {};
  const p = url.pathname;

  // Visit count only — a visit alone never creates money.
  if (p === '/api/track-visit' && req.method === 'POST') {
    db.stats.visits = (Number(db.stats.visits) || 0) + 1;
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

  // Visitor claims their share after buying from a sponsor link.
  if (p === '/api/sponsor/claim' && req.method === 'POST') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Please log in first' });
    const s = db.sponsors.find(x => x.id === String(body.sponsorId || ''));
    if (!s || !s.active) return sendJSON(res, 404, { error: 'Sponsor offer not available' });
    const already = db.sponsorClaims.find(c => c.email === user.email && c.sponsorId === s.id && c.status === 'pending');
    if (already) return sendJSON(res, 400, { error: 'Your purchase claim is already pending. The owner will review it.' });
    const c = {
      id: crypto.randomBytes(5).toString('hex'),
      email: user.email,
      sponsorId: s.id,
      sponsorTitle: s.title,
      expectedCommission: Math.max(0, round2(parseFloat(s.commission) || 0)),
      sharePercent: SPONSOR_SHARE_PERCENT,
      status: 'pending',
      at: new Date().toISOString(),
    };
    db.sponsorClaims.unshift(c);
    db.sponsorClaims = db.sponsorClaims.slice(0, 500);
    notify('🛒 New Sponsor Purchase Claim', `User: ${user.email}\nOffer: ${s.title}\nExpected commission: Rs ${c.expectedCommission}\nShare: ${c.sharePercent}%\nReview in the Admin Panel.`);
    saveDB();
    return sendJSON(res, 200, { ok: true, claim: c, expectedShare: round2(c.expectedCommission * c.sharePercent / 100) });
  }

  // OTP send — delivered by email when SMTP is configured, demo code otherwise
  if (p === '/api/auth/send-otp') {
    const email = normEmail(body.email);
    if (!validEmail(email)) return sendJSON(res, 400, { error: 'Enter a valid email address' });

    const prev = db.otps[email];
    if (prev && Date.now() - (prev.requestedAt || 0) < 45 * 1000) {
      return sendJSON(res, 429, { error: 'Please wait 45 seconds before requesting another code' });
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const rec = { hash: otpHash(email, code), requestedAt: Date.now(), expiresAt: Date.now() + 5 * 60 * 1000, attempts: 0 };

    if (EMAIL_LIVE) {
      try {
        await sendOtpMail(email, code);
      } catch (e) {
        return sendJSON(res, 502, { error: 'Could not send the email. Check BREVO_API_KEY / sender, or SMTP settings: ' + e.message });
      }
      db.otps[email] = rec;
      saveDB();
      return sendJSON(res, 200, { ok: true, message: 'A login code has been sent to your email', emailOtp: true });
    }

    if (!ALLOW_DEMO_OTP) {
      return sendJSON(res, 503, { error: 'Email login is not configured yet. Please try again later.' });
    }
    // Demo mode is opt-in only (ALLOW_DEMO_OTP=true) for local testing.
    // Never enable it on the live site: anyone could log in as any email.
    db.otps[email] = rec;
    saveDB();
    console.log(`[Demo OTP] ${email} -> ${code}`);
    return sendJSON(res, 200, { ok: true, message: 'Demo code generated (email is not configured)', demoOtp: code, emailOtp: false });
  }

  // OTP verify / login
  if (p === '/api/auth/verify-otp') {
    const email = normEmail(body.email);
    const otp = String(body.otp || '').trim();
    const rec = db.otps[email];
    if (!rec || rec.expiresAt < Date.now()) return sendJSON(res, 400, { error: 'Code expired. Please request a new one' });
    if ((rec.attempts || 0) >= 5) return sendJSON(res, 429, { error: 'Too many incorrect attempts. Request a new code' });

    if (!/^\d{6}$/.test(otp) || !hashEqual(rec.hash, otpHash(email, otp))) {
      rec.attempts = (rec.attempts || 0) + 1;
      saveDB();
      return sendJSON(res, 400, { error: `Incorrect code. ${5 - rec.attempts} attempt(s) left` });
    }

    delete db.otps[email];
    if (!db.users[email]) db.users[email] = { email, name: String(body.name || '').trim().slice(0, 80), balance: 0, games: 0, captchas: 0, ads: 0, createdAt: new Date().toISOString() };
    const token = crypto.randomBytes(24).toString('hex');
    db.tokens[token] = email;
    saveDB();
    return sendJSON(res, 200, { ok: true, token, user: db.users[email] });
  }

  // My profile
  if (p === '/api/me' && req.method === 'GET') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Please log in first' });
    const myTx = db.transactions.filter(t => t.email === user.email).slice(0, 30);
    const myWd = db.withdrawals.filter(w => w.email === user.email).slice(0, 20);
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
    db.captchas[id] = { answer, email: user.email, used: false, at: Date.now() };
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
    if ((Number(db.pendingRewards[user.email]) || 0) > 0) {
      return sendJSON(res, 400, { error: 'Watch a 30-second ad to unlock your previous Rs 0.05 reward before playing another game.' });
    }
    rec.used = true;
    if (String(body.answer || '').toUpperCase().trim() !== rec.answer) { saveDB(); return sendJSON(res, 400, { error: 'Wrong captcha. Try again' }); }
    user.captchas++; user.games++;
    db.pendingRewards[user.email] = 1;
    saveDB();
    return sendJSON(res, 200, {
      ok: true, needsAd: true, reward: RATES.perGameUser, pending: 1,
      message: `Correct! Watch a 30-second ad to unlock Rs ${RATES.perGameUser.toFixed(2)}.`,
    });
  }

  // Puzzle complete
  if (p === '/api/game/puzzle-complete') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Please log in first' });
    const names = { slide:'Slide puzzle', math:'Math puzzle', memory:'Memory match', word:'Word puzzle', sequence:'Number sequence', odd:'Quick pick puzzle' };
    const kind = names[body.type] ? String(body.type) : 'slide';
    if ((Number(db.pendingRewards[user.email]) || 0) > 0) {
      return sendJSON(res, 400, { error: 'Watch a 30-second ad to unlock your previous Rs 0.05 reward before playing another puzzle.' });
    }
    user.games++;
    db.pendingRewards[user.email] = 1;
    saveDB();
    return sendJSON(res, 200, {
      ok: true, needsAd: true, reward: RATES.perGameUser, pending: 1, type: kind,
      message: `Correct! Watch a 30-second ad to unlock Rs ${RATES.perGameUser.toFixed(2)}.`,
    });
  }

    // Ad watch start (server timer — do not trust client-side timer only)
  if (p === '/api/ad/start') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Please log in first' });
    if (!db.adWatches) db.adWatches = {};
    const minSeconds = AD_WATCH_SECONDS;
    const token = crypto.randomBytes(8).toString('hex');
    // keep only recent watches
    const cutoff = Date.now() - 2 * 60 * 60 * 1000;
    for (const [k, v] of Object.entries(db.adWatches)) if (!v || v.startedAt < cutoff || v.claimed) delete db.adWatches[k];
    db.adWatches[token] = { email: user.email, startedAt: Date.now(), minSeconds, claimed: false };
    saveDB();
    return sendJSON(res, 200, { ok: true, watchId: token, minSeconds });
  }

  // Ad watch complete
  if (p === '/api/ad/complete') {
    const user = getUserFromReq(req);
    if (!user) return sendJSON(res, 401, { error: 'Please log in first' });
    if (!db.adWatches) db.adWatches = {};
    const watch = db.adWatches[String(body.watchId || '')];
    if (!watch || watch.email !== user.email) return sendJSON(res, 400, { error: 'Please start the ad again.' });
    if (watch.claimed) return sendJSON(res, 400, { error: 'This ad reward was already claimed.' });
    const elapsed = (Date.now() - Number(watch.startedAt || 0)) / 1000;
    if (elapsed < Number(watch.minSeconds || 30) - 1) {
      return sendJSON(res, 400, { error: `Please keep the ad open for ${Math.ceil(watch.minSeconds - elapsed)} more second(s) before claiming.` });
    }
    watch.claimed = true;
    user.ads++;
    // One completed real ad unlocks one pending game reward. If there is no pending
    // game, the ad itself is still a real impression and earns the same small reward.
    const pending = Number(db.pendingRewards[user.email]) || 0;
    const unlockedGame = pending > 0;
    if (unlockedGame) db.pendingRewards[user.email] = Math.max(0, pending - 1);
    const reward = unlockedGame ? RATES.perGameUser : RATES.perAdUser;
    credit(user, reward, unlockedGame ? 'game' : 'ad', unlockedGame ? 'Game reward unlocked by ad' : 'Ad watched');
    saveDB();
    return sendJSON(res, 200, {
      ok: true, earned: reward, balance: user.balance, unlockedGame,
      message: unlockedGame ? 'Ad verified — Rs 0.05 unlocked!' : 'Ad verified — Rs 0.05 credited!',
    });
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
    const w = { id: crypto.randomBytes(5).toString('hex'), email: user.email, upiId, amount, status: 'pending', at: new Date().toISOString() };
    db.withdrawals.unshift(w);
    notify('💸 New Withdrawal Request!', `Email: ${user.email}\nUPI: ${upiId}\nAmount: Rs ${amount}\nApprove it in the site Admin Panel.`);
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
      description: String(body.description || '').trim().slice(0, 240),
      image: safeSponsorUrl(body.image) || (/^\/[A-Za-z0-9_\-\.]+$/.test(String(body.image || '').trim()) ? String(body.image).trim() : ''),
      icon: String(body.icon || '🔗').trim().slice(0, 8) || '🔗',
      estimate: Math.max(0, round2(parseFloat(body.estimate) || 0)),
      commission: Math.max(0, round2(parseFloat(body.commission) || 0)),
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
    if (body.description !== undefined) s.description = String(body.description).trim().slice(0, 240);
    if (body.image !== undefined) s.image = safeSponsorUrl(body.image) || (/^\/[A-Za-z0-9_\-\.]+$/.test(String(body.image || '').trim()) ? String(body.image).trim() : '');
    if (body.icon !== undefined) s.icon = String(body.icon).trim().slice(0, 8) || '🔗';
    if (body.estimate !== undefined) s.estimate = Math.max(0, round2(parseFloat(body.estimate) || 0));
    if (body.commission !== undefined) s.commission = Math.max(0, round2(parseFloat(body.commission) || 0));
    if (body.active !== undefined) s.active = !!body.active;
    saveDB();
    return sendJSON(res, 200, { ok: true, sponsor: s });
  }

  // Owner approves/rejects a visitor's sponsor purchase claim and sets actual commission.
  if (p.startsWith('/api/admin/sponsor-claims/') && req.method === 'POST') {
    if (!isAdmin(req)) return sendJSON(res, 401, { error: 'Incorrect admin password' });
    const id = p.split('/').pop();
    const c = db.sponsorClaims.find(x => x.id === id);
    if (!c) return sendJSON(res, 404, { error: 'Claim not found' });
    if (c.status !== 'pending') return sendJSON(res, 400, { error: 'This claim is already decided' });
    const status = body.status === 'approved' ? 'approved' : (body.status === 'rejected' ? 'rejected' : '');
    if (!status) return sendJSON(res, 400, { error: 'Choose approve or reject' });

    if (status === 'approved') {
      const actual = Math.max(0, round2(parseFloat(body.commission) || 0));
      const share = round2(actual * SPONSOR_SHARE_PERCENT / 100);
      const user = db.users[c.email];
      if (!user) return sendJSON(res, 404, { error: 'User account not found' });
      c.actualCommission = actual;
      c.userShare = share;
      credit(user, share, 'sponsor', `Sponsor purchase share: ${c.sponsorTitle}`);
      db.stats.sponsorPayout = round2((db.stats.sponsorPayout || 0) + share);
      notify('✅ Sponsor Share Credited', `${user.email} earned Rs ${share} (${SPONSOR_SHARE_PERCENT}% of Rs ${actual} commission) from ${c.sponsorTitle}.`);
    }
    c.status = status;
    c.decidedAt = new Date().toISOString();
    saveDB();
    return sendJSON(res, 200, { ok: true, claim: c });
  }

  // Owner records the money actually received from the ad network / sponsors.
  // This is the maximum the owner allows to be paid out to visitors.
  if (p === '/api/admin/set-income' && req.method === 'POST') {
    if (!isAdmin(req)) return sendJSON(res, 401, { error: 'Incorrect admin password' });
    const amount = Math.max(0, round2(parseFloat(body.amount) || 0));
    db.ownerRealIncome = amount;
    saveDB();
    return sendJSON(res, 200, { ok: true, ownerRealIncome: amount, payoutBudget: payoutBudget() });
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
      ownerRealIncome: db.ownerRealIncome || 0,
      payoutBudget: payoutBudget(),
      pendingGameRewards: Object.values(db.pendingRewards).reduce((s,n)=>s+(Number(n)||0),0),
      totalUsers: Object.keys(db.users).length, totalGames: Object.values(db.users).reduce((s,u)=>s+(u.games||0),0),
      pendingWithdrawals: pending,
      sponsors: db.sponsors,
      sponsorClaims: db.sponsorClaims.slice(0, 100),
      sponsorSharePercent: SPONSOR_SHARE_PERCENT,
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
    if (body.status === 'approved') {
      const budget = payoutBudget();
      if (w.amount > budget) {
        return sendJSON(res, 400, { error: `Payout budget exceeded. You have Rs ${budget.toFixed(2)} available — record the real income you received in the admin panel first.` });
      }
      w.status = 'approved'; w.decidedAt = new Date().toISOString(); db.stats.paidOut = round2((db.stats.paidOut || 0) + w.amount);
    }
    else if (body.status === 'rejected') {
      w.status = 'rejected'; w.decidedAt = new Date().toISOString();
      const u = db.users[w.email]; if (u) u.balance = round2(u.balance + w.amount); // taka fire gelo
    } else return sendJSON(res, 400, { error: 'Invalid status' });
    notify('Withdrawal ' + w.status, `${w.email} - Rs ${w.amount} UPI ${w.upiId} (${w.status})`);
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
    const notFound = path.join(PUBLIC_DIR, '404.html');
    if (fs.existsSync(notFound)) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(notFound, 'utf8'));
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
  // Inject the owner's ad-network snippet into <head> without editing source files.
  if ((url.pathname === '/' || url.pathname === '/index.html') && AD_NETWORK_CODE) {
    try {
      const html = fs.readFileSync(full, 'utf8').replace('<!--AD_NETWORK_HEAD-->', AD_NETWORK_CODE);
      return res.end(html);
    } catch {}
  }
  fs.createReadStream(full).pipe(res);
});

// Local e chalale listen koro; Vercel (api/index.js) theke import korle listen koro na, server ta export koro.
if (require.main === module) {
  server.listen(PORT, () => console.log(`✅ CaptchaEarn running: http://localhost:${PORT}  (Admin: /admin.html)`));
}
module.exports = server;
