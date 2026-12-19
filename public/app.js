
let token = localStorage.getItem('token') || '';
let currentEmail = localStorage.getItem('email') || '';
let resendTimer = null;
let captchaId = '', captchaAnswerLocal = '';
let adReady = false;
let adTimerRunning = false;
let appConfig = { adsense: { enabled: false, clientId: '', slotId: '' }, incomeMode: 'estimated' };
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
  if (!r.ok) throw new Error(data.error || 'Something went wrong');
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
        adsense: {
          enabled: !!(cfg.adsense && cfg.adsense.enabled),
          clientId: String((cfg.adsense && cfg.adsense.clientId) || ''),
          slotId: String((cfg.adsense && cfg.adsense.slotId) || '')
        },
        incomeMode: cfg.incomeMode || 'estimated'
      };
    }
  } catch (e) {
    // Keep defaults if config is unavailable.
  }
  renderAdBox();
}

function renderAdBox() {
  const box = document.getElementById('adBox');
  if (!box) return;
  const ads = appConfig.adsense || {};
  const enabled = ads.enabled && ads.clientId && ads.slotId;

  box.innerHTML = '';

  if (enabled) {
    const note = document.createElement('div');
    note.className = 'ad-inner';
    note.innerHTML = '<b>Sponsored Ad</b><p>AdSense is connected. Watch the ad for 5 seconds, then claim your reward.</p><small>Advertisement</small>';
    box.appendChild(note);

    const adWrap = document.createElement('div');
    adWrap.style.minHeight = '120px';
    adWrap.style.marginTop = '10px';
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.setAttribute('data-ad-client', ads.clientId);
    ins.setAttribute('data-ad-slot', ads.slotId);
    ins.setAttribute('data-ad-format', 'auto');
    ins.setAttribute('data-full-width-responsive', 'true');
    adWrap.appendChild(ins);
    box.appendChild(adWrap);

    const scriptSrc = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(ads.clientId);
    if (!document.querySelector('script[data-adsense-client="' + CSS.escape(ads.clientId) + '"]')) {
      const s = document.createElement('script');
      s.async = true;
      s.src = scriptSrc;
      s.crossOrigin = 'anonymous';
      s.setAttribute('data-adsense-client', ads.clientId);
      document.head.appendChild(s);
    }
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* AdSense may not be ready in local/demo environments */ }
  } else {
    const inner = document.createElement('div');
    inner.className = 'ad-inner';
    inner.innerHTML = '<b>✨ Demo Ad</b><p>This is a demo ad placeholder. AdSense is not connected yet, so no real ad is being shown. Connect AdSense in your server configuration to display real ads.</p><small>Demo advertisement</small>';
    box.appendChild(inner);
  }

  const progressWrap = document.createElement('div');
  progressWrap.id = 'adProgressWrap';
  progressWrap.className = 'hidden';
  progressWrap.innerHTML = '<div id="adProgress"></div>';
  box.appendChild(progressWrap);

  const timer = document.createElement('div');
  timer.id = 'adTimer';
  timer.className = 'muted';
  timer.textContent = 'Click the button below to start the ad.';
  box.appendChild(timer);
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
    if (!safeLink(s.url)) return '';
    return `<div class="game-card">
      <div class="game-icon">${esc(s.icon || '🔗')}</div>
      <h3>${esc(s.title)}</h3>
      <p>${esc(s.description || 'Visit the sponsor to learn more.')}</p>
      <button class="btn primary full" onclick="openSponsor('${esc(s.id)}')">Visit Offer ↗</button>
      <small class="muted">Sponsored • Opens in a new tab</small>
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
  } catch (e) { /* ignore expired token / transient errors */ }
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
  const setStatus = (text, ok) => { if (statusEl) { statusEl.textContent = text; statusEl.className = 'msg ' + (ok ? 'ok' : ''); statusEl.style.minHeight = '0'; } };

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

function renderHeader() {
  const el = document.getElementById('headerAuth');
  if (!el) return;
  const installed = isStandalone();
  const showInstall = !installed;
  const installLabel = deferredInstallPrompt ? 'Install App' : (isIos() ? 'Install App' : 'Install App');
  const authHtml = token
    ? `<b>${currentEmail ? '✉️ ' + currentEmail : ''}</b> <button class="btn small" onclick="logout()">Logout</button>`
    : `<button class="btn primary small" onclick="scrollToId('loginBox')">Log In / Sign Up</button>`;
  const installHtml = showInstall ? `<button id="installBtn" class="btn small" onclick="handleInstallClick()">${installLabel}</button>` : '';
  const statusHtml = showInstall ? `<span id="installStatus" class="muted" style="font-size:12px"></span>` : '';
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
  try {
    const d = await api('/api/captcha/verify', { method:'POST', body: JSON.stringify({ id: captchaId, answer: ans }) });
    msg('captchaMsg', `🎉 ${d.message} | Balance: ₹${Number(d.balance).toFixed(2)}`, true);
    document.getElementById('captchaInput').value='';
    await refreshDashboard(); newCaptcha();
  } catch(e){ msg('captchaMsg', e.message, false); newCaptcha(); }
}

// ---------- Puzzle (3x3 sliding) ----------
let puzzle = [], puzzleMoves = 0, puzzleSolved = false;
function renderPuzzle() {
  const board = document.getElementById('puzzleBoard');
  board.innerHTML = puzzle.map((n,i)=> n===0
    ? `<div class="tile empty"></div>`
    : `<button class="tile" onclick="moveTile(${i})">${n}</button>`).join('');
  document.getElementById('puzzleMoves').textContent = 'Moves: ' + puzzleMoves;
  puzzleSolved = puzzle.join(',') === '1,2,3,4,5,6,7,8,0';
  document.getElementById('puzzleClaimBtn').disabled = !puzzleSolved;
  if (puzzleSolved && puzzleMoves>0) msg('puzzleMsg','🎉 Puzzle solved! Claim your ₹0.5 reward.',true);
}
function shufflePuzzle() {
  puzzle = [1,2,3,4,5,6,7,8,0]; puzzleMoves = 0;
  for (let s=0;s<60;s++){ const empty=puzzle.indexOf(0); const opts=neighbors(empty); const pick=opts[Math.floor(Math.random()*opts.length)]; [puzzle[empty],puzzle[pick]]=[puzzle[pick],puzzle[empty]]; }
  if (puzzle.join(',')==='1,2,3,4,5,6,7,8,0') shufflePuzzle();
  renderPuzzle();
}
function neighbors(i){ const r=Math.floor(i/3),c=i%3,out=[]; if(r>0)out.push(i-3); if(r<2)out.push(i+3); if(c>0)out.push(i-1); if(c<2)out.push(i+1); return out; }
function moveTile(i){
  const empty=puzzle.indexOf(0);
  if(!neighbors(empty).includes(i)) return;
  [puzzle[empty],puzzle[i]]=[puzzle[i],puzzle[empty]]; puzzleMoves++; renderPuzzle();
}
async function claimPuzzle(){
  if (needLogin()) return;
  if(!puzzleSolved) return;
  try{ const d=await api('/api/game/puzzle-complete',{method:'POST',body:'{}'}); msg('puzzleMsg',`🎉 You earned ₹${Number(d.earned).toFixed(2)}! Balance: ₹${Number(d.balance).toFixed(2)}`,true); await refreshDashboard(); shufflePuzzle(); }
  catch(e){ msg('puzzleMsg',e.message,false); }
}

// ---------- Ad ----------
function watchAd(){
  if (needLogin()) return;
  if (adTimerRunning) return;
  const btn=document.getElementById('adBtn'), claim=document.getElementById('adClaimBtn'), wrap=document.getElementById('adProgressWrap'), bar=document.getElementById('adProgress'), timer=document.getElementById('adTimer');
  btn.disabled=true; claim.classList.add('hidden'); wrap.classList.remove('hidden'); adReady=false; adTimerRunning=true;
  let sec=5; bar.style.width='0%'; timer.textContent=`Ad is playing... ${sec} seconds remaining`;
  const iv=setInterval(()=>{ sec--; bar.style.width=((5-sec)/5*100)+'%';
    if(sec<=0){ clearInterval(iv); adReady=true; adTimerRunning=false; timer.textContent='✅ Ad finished! You can now claim ₹0.5.'; claim.classList.remove('hidden'); btn.disabled=false; btn.textContent='▶ Watch Ad Again'; }
    else timer.textContent=`Ad is playing... ${sec} seconds remaining`;
  },1000);
}
async function claimAd(){
  if(!adReady) return;
  try{ const d=await api('/api/ad/complete',{method:'POST',body:'{}'}); msg('adMsg',`🎉 You earned ₹${Number(d.earned).toFixed(2)}! Balance: ₹${Number(d.balance).toFixed(2)}`,true); document.getElementById('adClaimBtn').classList.add('hidden'); adReady=false; await refreshDashboard(); }
  catch(e){ msg('adMsg',e.message,false); }
}

// ---------- Withdraw ----------
async function requestWithdraw(){
  if (needLogin()) return;
  const upiId=document.getElementById('upiInput').value.trim();
  const amount=document.getElementById('amountInput').value;
  try{ const d=await api('/api/withdraw',{method:'POST',body:JSON.stringify({upiId,amount})}); msg('withdrawMsg','✅ '+d.message,true); await refreshDashboard(); }
  catch(e){ msg('withdrawMsg',e.message,false); }
}

// Init
setupInstallPrompt();
registerServiceWorker();
renderHeader();
shufflePuzzle();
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
