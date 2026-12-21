
let token = localStorage.getItem('token') || '';
let currentEmail = localStorage.getItem('email') || '';
let resendTimer = null;
let captchaId = '', captchaAnswerLocal = '';
let adReady = false;
let adTimerRunning = false;
let appConfig = { adNetwork: false, adWatchLink: '', adsense: { enabled: false, clientId: '', slotId: '' }, incomeMode: 'ad-unlocked', rewardPerGame: 0.05, rewardPerAd: 0.05, adWatchSeconds: 30, gameRequiresAd: true, minWithdraw: 10 };
let deferredInstallPrompt = null;
let sponsorLinks = [];

// Track visit for owner analytics.
fetch('/api/track-visit', { method: 'POST' }).catch(() => {});

function scrollToId(id) { document.getElementById(id).scrollIntoView({ behavior: 'smooth' }); }
function msg(id, text, ok) { const el = document.getElementById(id); el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : 'err'); }
function headers() { return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }; }

async function api(path, opts = {}) {
  const r = await fetch(path, { headers: headers(), ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    // Render free resets the JSON DB on restart, so a stored token can become invalid.
    if (r.status === 401 && token && path !== '/api/auth/send-otp' && path !== '/api/auth/verify-otp') {
      token = '';
      localStorage.removeItem('token');
      renderHeader();
      const box = document.getElementById('loginBox');
      if (box) box.classList.remove('hidden');
      throw new Error('Your session expired (server restarted). Please log in again.');
    }
    throw new Error(data.error || 'Something went wrong');
  }
  return data;
}
function needLogin() {
  if (!token) {
    const box = document.getElementById('loginBox');
    if (box) box.classList.remove('hidden');
    msg('captchaMsg', 'Please log in with your email first ↑', false);
    scrollToId('loginBox');
    return true;
  }
  return false;
}

// ---------- App config / AdSense ----------
async function loadConfig() {
  try {
    const cfg = await api('/api/config');
    if (cfg && typeof cfg === 'object') {
      appConfig = {
        adNetwork: !!cfg.adNetwork,
        adWatchLink: String(cfg.adWatchLink || ''),
        adsense: {
          enabled: !!(cfg.adsense && cfg.adsense.enabled),
          clientId: String((cfg.adsense && cfg.adsense.clientId) || ''),
          slotId: String((cfg.adsense && cfg.adsense.slotId) || '')
        },
        incomeMode: cfg.incomeMode || 'ad-unlocked',
        rewardPerGame: Number(cfg.rewardPerGame) || 0.05,
        rewardPerAd: Number(cfg.rewardPerAd) || 0.05,
        adWatchSeconds: Math.max(15, Number(cfg.adWatchSeconds) || 30),
        gameRequiresAd: cfg.gameRequiresAd !== false,
        minWithdraw: Number(cfg.minWithdraw) || 10
      };
    }
  } catch (e) {
    // Keep defaults if config is unavailable.
  }
  renderAdBox();
}

function renderAdBox() {
  // Never clear #adBox: the server may have injected a real ad-network snippet
  // into #adNetworkSlot, and the timer/progress elements live here in the HTML.
  const demoNote = document.getElementById('adDemoNote');
  if (demoNote) demoNote.style.display = appConfig.adNetwork ? 'none' : '';

  const ads = appConfig.adsense || {};
  if (!(ads.enabled && ads.clientId && ads.slotId)) return;
  if (document.getElementById('adSenseSlot')) return;

  const slot = document.createElement('div');
  slot.id = 'adSenseSlot';
  slot.style.minHeight = '120px';
  slot.style.marginTop = '10px';
  const ins = document.createElement('ins');
  ins.className = 'adsbygoogle';
  ins.style.display = 'block';
  ins.setAttribute('data-ad-client', ads.clientId);
  ins.setAttribute('data-ad-slot', ads.slotId);
  ins.setAttribute('data-ad-format', 'auto');
  ins.setAttribute('data-full-width-responsive', 'true');
  slot.appendChild(ins);

  const inner = document.querySelector('#adBox .ad-inner');
  if (inner) inner.appendChild(slot);

  const scriptSrc = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(ads.clientId);
  if (!document.querySelector('script[data-adsense-client="' + CSS.escape(ads.clientId) + '"]')) {
    const s = document.createElement('script');
    s.async = true;
    s.src = scriptSrc;
    s.crossOrigin = 'anonymous';
    s.setAttribute('data-adsense-client', ads.clientId);
    document.head.appendChild(s);
  }
  try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* AdSense may not be ready locally */ }
}

// ---------- Sponsor links ----------
function esc(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function safeLink(u) {
  try { const x = new URL(String(u || '')); return (x.protocol === 'http:' || x.protocol === 'https:') ? x.href : null; }
  catch { return null; }
}
async function loadSponsors() {
  try {
    const d = await api('/api/sponsors');
    sponsorLinks = Array.isArray(d.sponsors) ? d.sponsors : [];
  } catch (e) { sponsorLinks = []; }
  renderSponsors();
}
function renderSponsors() {
  const box = document.getElementById('sponsorList');
  if (!box) return;
  const empty = '<p class="muted center" style="grid-column:1/-1">No sponsored offers yet. Please check back later.</p>';
  const cards = sponsorLinks.map(s => {
    const target = safeLink(s.url);
    if (!target) return '';
    const photo = safeLink(s.image) || (/^\/[A-Za-z0-9_\-\.]+$/.test(String(s.image || '')) ? String(s.image) : '');
    const img = photo
      ? `<img src="${esc(photo)}" alt="${esc(s.title)}" loading="lazy" class="sponsor-photo">`
      : `<div class="sponsor-anim"><span>${esc(s.icon || '🛍️')}</span><small>Featured offer</small></div>`;
    const pct = Number(s.sharePercent || 10);
    const expected = Number(s.commission || 0) * pct / 100;
    const shareNote = expected > 0
      ? `Buy through this link and claim ${pct}% of the owner's commission (about ₹${expected.toFixed(2)}).`
      : `Buy through this link and claim ${pct}% of the owner's commission after the owner confirms it.`;
    return `<div class="game-card">
      ${img}
      <h3>${esc(s.title)}</h3>
      <p>${esc(s.description || 'Visit the sponsor to learn more.')}</p>
      <button class="btn primary full" onclick="openSponsor('${esc(s.id)}')">Sponsored Offer ↗</button>
      <button class="btn success full" onclick="claimSponsorPurchase('${esc(s.id)}')">I Purchased — Claim ${pct}% ↗</button>
      <small class="muted">${shareNote} Owner approves after checking the affiliate commission.</small>
    </div>`;
  }).join('');
  box.innerHTML = cards || empty;
}
async function openSponsor(id) {
  let s = sponsorLinks.find(x => x.id === id);
  if (!s) {
    try { const d = await api('/api/sponsors'); s = (d.sponsors || []).find(x => x.id === id); }
    catch { return; }
  }
  const url = s && safeLink(s.url);
  if (!url) return;
  // Count the click before opening. This is only a count on our site —
  // the actual commission is paid by the sponsor, if their program allows it.
  fetch('/api/sponsor/click', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).catch(() => {});
  window.open(url, '_blank', 'noopener');
}
async function claimSponsorPurchase(id) {
  if (needLogin()) return;
  try {
    const d = await api('/api/sponsor/claim', { method: 'POST', body: JSON.stringify({ sponsorId: id }) });
    msg('sponsorMsg', `✅ Purchase claim submitted. Expected share: ₹${Number(d.expectedShare || 0).toFixed(2)} (owner approves after confirming actual commission).`, true);
  } catch (e) { msg('sponsorMsg', e.message, false); }
}

// ---------- Email OTP Login ----------
function startResendCooldown(serverSeconds) {
  const btn = document.getElementById('resendBtn');
  if (!btn) return;
  if (resendTimer) { clearInterval(resendTimer); resendTimer = null; }
  const requestedAt = Number(localStorage.getItem('otpRequestedAt') || 0);
  let left = typeof serverSeconds === 'number'
    ? serverSeconds
    : Math.max(0, 45 - Math.floor((Date.now() - requestedAt) / 1000));
  if (left <= 0) { btn.disabled = false; btn.textContent = 'Resend code'; return; }
  btn.disabled = true;
  btn.textContent = `Resend code in ${left}s`;
  resendTimer = setInterval(() => {
    left--;
    if (left <= 0) {
      clearInterval(resendTimer); resendTimer = null;
      btn.disabled = false; btn.textContent = 'Resend code';
    } else {
      btn.textContent = `Resend code in ${left}s`;
    }
  }, 1000);
}
async function sendOTP(isResend) {
  const typed = document.getElementById('emailInput').value.trim();
  const email = typed || currentEmail;
  if (!email) { msg('loginMsg', 'Please enter your email address', false); return; }
  currentEmail = email; localStorage.setItem('email', email);
  document.getElementById('otpStep2').classList.remove('hidden');
  document.getElementById('demoOtp').textContent = '';
  try {
    const d = await api('/api/auth/send-otp', { method: 'POST', body: JSON.stringify({ email }) });
    localStorage.setItem('otpRequestedAt', String(Date.now()));
    const sentTo = document.getElementById('sentTo');
    if (sentTo) sentTo.textContent = `Code sent to: ${email} — wrong address? Scroll up and edit, then resend after 45s.`;
    document.getElementById('demoOtp').textContent = d.demoOtp ? `Demo code: ${d.demoOtp} (email is not configured on this server)` : '';
    msg('loginMsg', d.emailOtp ? `✅ Code sent to ${email}. Check inbox (and spam).` : (isResend ? '✅ New demo code generated.' : '✅ Demo code generated.'), true);
    startResendCooldown();
  } catch (e) {
    if (/wait|45/i.test(e.message)) startResendCooldown(45);
    msg('loginMsg', e.message, false);
  }
}
function resendOTP() { sendOTP(true); }
async function verifyOTP() {
  const typed = document.getElementById('emailInput').value.trim();
  const email = typed || currentEmail;
  const otp = document.getElementById('otpInput').value.trim();
  const name = document.getElementById('nameInput').value.trim();
  try {
    const d = await api('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ email, otp, name }) });
    token = d.token; localStorage.setItem('token', token); localStorage.setItem('email', email);
    msg('loginMsg', '✅ You are logged in! Start playing to earn rewards.', true);
    const box = document.getElementById('loginBox');
    if (box) box.classList.add('hidden');
    await refreshDashboard(); newCaptcha(); shufflePuzzle();
    location.hash = '#games';
    setTimeout(() => scrollToId('games'), 100);
  } catch (e) { msg('loginMsg', e.message, false); }
}
async function refreshDashboard() {
  if (!token) { renderHeader(); return; }
  try {
    const d = await api('/api/me');
    const box = document.getElementById('loginBox');
    if (box) box.classList.add('hidden');
    document.getElementById('dashboard').classList.remove('hidden');
    document.getElementById('balanceText').textContent = '₹' + Number(d.user.balance).toFixed(2);
    document.getElementById('gamesText').textContent = d.user.games || 0;
    document.getElementById('withdrawText').textContent = '₹' + Number(d.user.balance).toFixed(2);
    document.getElementById('txList').innerHTML = d.transactions.length
      ? d.transactions.map(t => `<div class="tx-item"><span>${t.detail}<br><small class="muted">${new Date(t.at).toLocaleString('en-IN')}</small></span><b style="color:#2ee59d">+₹${Number(t.amount).toFixed(2)}</b></div>`).join('')
      : 'No earnings yet. Play a game to get started!';
    document.getElementById('withdrawList').innerHTML = d.withdrawals.length
      ? d.withdrawals.map(w => `<div class="wd-item"><span>₹${Number(w.amount).toFixed(2)} → ${w.upiId}<br><small class="muted">${new Date(w.at).toLocaleString('en-IN')}</small></span><span class="status ${w.status}">${w.status}</span></div>`).join('')
      : 'You have not made any withdrawal requests yet.';
  } catch (e) {
    // Token is invalid after server restart/reset or expired.
    token = '';
    localStorage.removeItem('token');
    const dash = document.getElementById('dashboard');
    if (dash) dash.classList.add('hidden');
    const box = document.getElementById('loginBox');
    if (box) box.classList.remove('hidden');
    if (!/Something went wrong/i.test(String(e.message || ''))) msg('loginMsg', e.message || 'Please log in again.', false);
  }
  renderHeader();
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

async function handleInstallClick() {
  const statusEl = document.getElementById('installStatus');
  const setStatus = (text, ok) => { if (statusEl) { statusEl.textContent = text; statusEl.className = 'msg ' + (ok ? 'ok' : 'err'); statusEl.style.minHeight = '0'; clearTimeout(statusEl._hideTimer); statusEl._hideTimer = setTimeout(() => { statusEl.textContent = ''; }, 7000); } };

  if (isStandalone()) { setStatus('The app is already installed.', true); return; }
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    try {
      const choice = await deferredInstallPrompt.userChoice;
      if (choice && choice.outcome === 'accepted') setStatus('App installed successfully.', true);
      else setStatus('Install was dismissed. You can try again anytime.', false);
    } catch (e) {
      setStatus('Install prompt is not available right now.', false);
    }
    deferredInstallPrompt = null;
    renderHeader();
    return;
  }
  if (isIos()) {
    setStatus('On iPhone/iPad: tap Share, then "Add to Home Screen" to install.', true);
    return;
  }
  setStatus('Install is not available in this browser right now. Use your browser menu to install/add to home screen if supported.', false);
}

function renderWithdrawVisibility() {
  const form = document.getElementById('withdrawForm');
  const note = document.getElementById('withdrawLoginNote');
  if (form) form.classList.toggle('hidden', !token);
  if (note) note.classList.toggle('hidden', !!token);
}
function renderHeader() {
  renderWithdrawVisibility();
  const el = document.getElementById('headerAuth');
  if (!el) return;
  const installed = isStandalone();
  const showInstall = !installed;
  const installLabel = deferredInstallPrompt ? 'Install App' : (isIos() ? 'Install App' : 'Install App');
  const authHtml = token
    ? `<b>${currentEmail ? '✉️ ' + currentEmail : ''}</b> <button class="btn small" onclick="logout()">Logout</button>`
    : `<button class="btn primary small" onclick="scrollToId('loginBox')">Log In / Sign Up</button>`;
  const installHtml = showInstall ? `<button id="installBtn" class="btn small" onclick="handleInstallClick()">${installLabel}</button>` : '';
  const statusHtml = showInstall ? `<span id="installStatus" class="muted" style="font-size:12px" role="status"></span>` : '';
  el.innerHTML = `${installHtml}${authHtml}${statusHtml}`;
}

function setupInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    renderHeader();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    const statusEl = document.getElementById('installStatus');
    if (statusEl) { statusEl.textContent = 'App installed successfully.'; statusEl.className = 'msg ok'; }
    renderHeader();
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => { /* service worker registration failed; app still works online */ });
    });
  }
}

function logout() { token = ''; currentEmail = ''; localStorage.removeItem('token'); localStorage.removeItem('email'); location.reload(); }

// ---------- Captcha ----------
async function newCaptcha() {
  if (needLogin()) { drawCaptchaDemo(); return; }
  try {
    const d = await api('/api/captcha');
    captchaId = d.id;
    captchaAnswerLocal = d.captchaText;
    drawCaptcha(d.captchaText);
  } catch (e) { msg('captchaMsg', e.message, false); }
}
function drawCaptcha(text) {
  const c = document.getElementById('captchaCanvas'), ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 260, 80); grad.addColorStop(0,'#eef2ff'); grad.addColorStop(1,'#dbeafe');
  ctx.fillStyle = grad; ctx.fillRect(0,0,260,80);
  for (let i=0;i<28;i++){ ctx.fillStyle=`rgba(108,92,255,${Math.random()*0.25})`; ctx.fillRect(Math.random()*260,Math.random()*80,3,3); }
  ctx.strokeStyle='rgba(0,0,0,.25)';
  for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(0,Math.random()*80);ctx.lineTo(260,Math.random()*80);ctx.stroke();}
  ctx.font='bold 34px Arial'; ctx.textBaseline='middle';
  text.split('').forEach((ch,i)=>{ ctx.save(); ctx.translate(28+i*36,40); ctx.rotate((Math.random()-0.5)*0.5); ctx.fillStyle=`hsl(${Math.random()*360},70%,35%)`; ctx.fillText(ch,0,0); ctx.restore(); });
}
function drawCaptchaDemo(){ drawCaptcha('A7K9P2'); captchaAnswerLocal='A7K9P2'; }
async function submitCaptcha() {
  if (needLogin()) return;
  const ans = document.getElementById('captchaInput').value.trim();
  if (!ans) return msg('captchaMsg','Please type the captcha first.',false);

  // Open the tab inside the click gesture. Navigate it to the ad only after the
  // captcha is accepted, so a wrong answer never opens an ad.
  const adWin = (appConfig.adWatchLink && safeLink(appConfig.adWatchLink)) ? window.open('about:blank', '_blank') : null;
  try {
    const d = await api('/api/captcha/verify', { method:'POST', body: JSON.stringify({ id: captchaId, answer: ans }) });
    document.getElementById('captchaInput').value='';
    msg('captchaMsg', `✅ ${d.message} Ad is starting now — keep this page open.`, true);
    await beginAd(adWin, document.getElementById('captchaSubmitBtn'), 'captchaMsg');
    newCaptcha();
  } catch(e) {
    if (adWin) { try { adWin.close(); } catch (_) {} }
    msg('captchaMsg', e.message, false);
    newCaptcha();
  }
}

// Puzzle moved to puzzle.html

// ---------- Ad: every reward needs one completed real ad impression ----------
let adWatchId = '';
let adWatchSeconds = 30;
let adSecondsLeft = 0;
let adInterval = null;

function adEls() {
  return {
    btn: document.getElementById('adBtn'),
    wrap: document.getElementById('adProgressWrap'),
    bar: document.getElementById('adProgress'),
    timer: document.getElementById('adTimer')
  };
}
function resetAdUI(text) {
  if (adInterval) { clearInterval(adInterval); adInterval = null; }
  adTimerRunning = false; adReady = false; adSecondsLeft = 0;
  const el = adEls();
  if (el.btn) { el.btn.disabled = false; el.btn.textContent = '▶ Watch Ad to Earn ₹0.05'; }
  if (el.bar) el.bar.style.width = '0%';
  if (el.timer && text) el.timer.textContent = text;
}

// Starts the server timer, shows the ad, and credits immediately when time is up.
async function beginAd(adWin, btn, msgId) {
  if (adTimerRunning) return;
  const el = adEls();
  const original = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Ad running...'; }
  if (el.wrap) el.wrap.classList.remove('hidden');
  if (el.bar) el.bar.style.width = '0%';

  let start;
  try {
    start = await api('/api/ad/start', { method: 'POST', body: '{}' });
  } catch (e) {
    if (adWin) { try { adWin.close(); } catch (_) {} }
    if (btn) { btn.disabled = false; btn.textContent = original; }
    msg(msgId, e.message, false);
    return;
  }

  adWatchId = start.watchId;
  adWatchSeconds = Number(start.minSeconds || appConfig.adWatchSeconds);
  adSecondsLeft = adWatchSeconds;

  const safe = safeLink(appConfig.adWatchLink);
  if (adWin && safe) {
    try { adWin.location.href = '/ad.html?url=' + encodeURIComponent(safe) + '&secs=' + adWatchSeconds; } catch (_) {}
  } else if (!adWin && safe) {
    msg(msgId, 'Pop-up was blocked. Allow pop-ups for this site, then try again.', false);
  }

  adTimerRunning = true;
  if (el.btn && btn !== el.btn) { el.btn.disabled = true; el.btn.textContent = '⏳ Ad running...'; }
  if (el.timer) el.timer.textContent = `Ad opened — keep this page open for ${adSecondsLeft}s.`;

  adInterval = setInterval(() => {
    if (document.hidden) {
      if (el.timer) el.timer.textContent = `Paused — come back to this tab (${adSecondsLeft}s left).`;
      return;
    }
    adSecondsLeft--;
    const done = Math.max(0, adWatchSeconds - adSecondsLeft);
    if (el.bar) el.bar.style.width = ((done / adWatchSeconds) * 100) + '%';
    if (adSecondsLeft <= 0) {
      clearInterval(adInterval); adInterval = null;
      adTimerRunning = false;
      if (el.bar) el.bar.style.width = '100%';
      if (el.timer) el.timer.textContent = '✅ Time complete — crediting ₹0.05...';
      completeAd(msgId, btn, original, adWatchId);
    } else if (el.timer) {
      el.timer.textContent = `Sponsored ad opened — keep this page open for ${adSecondsLeft}s.`;
    }
  }, 1000);
}

async function completeAd(msgId, btn, original, watchId, tries) {
  tries = Number(tries) || 0;
  try {
    const d = await api('/api/ad/complete', { method:'POST', body: JSON.stringify({ watchId }) });
    msg(msgId, `🎉 ${d.message} You earned ₹${Number(d.earned).toFixed(2)}. Balance: ₹${Number(d.balance).toFixed(2)}`, true);
    await refreshDashboard();
    resetAdUI(`✅ Done. One more ad = another ₹${(appConfig.rewardPerAd || 0.05).toFixed(2)}.`);
    if (btn) { btn.disabled = false; btn.textContent = original; }
  } catch (e) {
    // Retry fast if the server's clock is a fraction of a second behind the tab timer.
    // No extra waiting for the visitor — it verifies on the first allowed moment.
    if (tries < 8 && !/session expired/i.test(String(e.message || ''))) {
      setTimeout(() => completeAd(msgId, btn, original, watchId, tries + 1), 400);
      return;
    }
    msg(msgId, e.message, false);
    resetAdUI('Ad verification failed. Please try again.');
    if (btn) { btn.disabled = false; btn.textContent = original; }
  }
  adWatchId = '';
}

async function watchAd(){
  if (needLogin()) return;
  if (adTimerRunning) return;
  msg('adMsg','',true);
  const adWin = (appConfig.adWatchLink && safeLink(appConfig.adWatchLink)) ? window.open('about:blank', '_blank') : null;
  await beginAd(adWin, document.getElementById('adBtn'), 'adMsg');
}

// ---------- Withdraw ----------
async function requestWithdraw(){
  if (needLogin()) return;
  const upiId=document.getElementById('upiInput').value.trim();
  const amount=document.getElementById('amountInput').value;
  try{ const d=await api('/api/withdraw',{method:'POST',body:JSON.stringify({upiId,amount})}); msg('withdrawMsg','✅ '+d.message,true); await refreshDashboard(); }
  catch(e){ msg('withdrawMsg',e.message,false); }
}

// ---------- Help & Support (WhatsApp) ----------
function sendSupportMessage() {
  const name = (document.getElementById('supportName').value || '').trim();
  const phone = (document.getElementById('supportPhone').value || '').trim();
  const reason = (document.getElementById('supportReason').value || '').trim();
  const cleanPhone = phone.replace(/[^0-9+]/g, '');
  if (!name) { msg('supportMsg', 'Please enter your name.', false); return; }
  if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 8) { msg('supportMsg', 'Please enter a valid phone number.', false); return; }
  if (!reason) { msg('supportMsg', 'Please write your reason/message.', false); return; }
  const text = `Hello CaptchaEarn Support,%0A%0AName: ${encodeURIComponent(name)}%0APhone: ${encodeURIComponent(cleanPhone)}%0AReason: ${encodeURIComponent(reason)}%0A%0ASent from CaptchaEarn website.`;
  const wa = `https://wa.me/918116652563?text=${text}`;
  window.open(wa, '_blank', 'noopener');
  msg('supportMsg', '✅ WhatsApp opened. Please send the message to complete your support request.', true);
}

// Init
setupInstallPrompt();
registerServiceWorker();
renderHeader();
loadConfig();
loadSponsors();
if (token) {
  const box = document.getElementById('loginBox');
  if (box) box.classList.add('hidden');
  refreshDashboard(); newCaptcha();
} else {
  drawCaptchaDemo();
  if (currentEmail) {
    const input = document.getElementById('emailInput');
    if (input) input.value = currentEmail;
    document.getElementById('otpStep2').classList.remove('hidden');
    startResendCooldown();
  }
}
