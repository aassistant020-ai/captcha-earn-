let token = localStorage.getItem('token') || '';
let currentEmail = localStorage.getItem('email') || '';
let offers = [];

function esc(s){ return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function msg(id, text, ok) { const el = document.getElementById(id); if(!el) return; el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : 'err'); }
function headers() { return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }; }
function safeLink(u){ try { const x=new URL(String(u||'')); return (x.protocol==='http:'||x.protocol==='https:')?x.href:null; } catch { return null; } }

async function api(path, opts = {}) {
  const r = await fetch(path, { headers: headers(), ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && token && path !== '/api/auth/send-otp' && path !== '/api/auth/verify-otp') {
      token = ''; localStorage.removeItem('token'); renderHeader();
      throw new Error('Session expired. Please log in from the home page.');
    }
    throw new Error(data.error || 'Something went wrong');
  }
  return data;
}
function needLogin() {
  if (!token) { msg('offerMsg', 'Please log in from the home page first, then claim your purchase.', false); return true; }
  return false;
}
function renderHeader() {
  const el = document.getElementById('headerAuth');
  if (!el) return;
  el.innerHTML = token
    ? `<b>${currentEmail ? '✉️ ' + esc(currentEmail) : ''}</b> <a class="btn small" href="index.html">Home</a>`
    : `<a class="btn primary small" href="index.html#loginBox">Log In / Sign Up</a>`;
}

function storeBrand(title='') {
  const t = String(title).toLowerCase();
  if (t.includes('amazon')) return { name:'Amazon', color:'#ff9900', emoji:'📦' };
  if (t.includes('myntra')) return { name:'Myntra', color:'#ff3f6c', emoji:'👗' };
  if (t.includes('flipkart')) return { name:'Flipkart', color:'#2874f0', emoji:'🛒' };
  if (t.includes('meesho')) return { name:'Meesho', color:'#9f2089', emoji:'🛍️' };
  return { name: title || 'Store', color:'#6c5cff', emoji:'🛍️' };
}

function renderOffers() {
  const box = document.getElementById('offerList');
  if (!offers.length) { box.innerHTML = '<p class="muted center" style="grid-column:1/-1">No offers yet. Please check back later.</p>'; return; }
  box.innerHTML = offers.map(s => {
    const target = safeLink(s.url);
    if (!target) return '';
    const photo = safeLink(s.image) || (/^\/[A-Za-z0-9_\-\.]+$/.test(String(s.image||'')) ? String(s.image) : '');
    const brand = storeBrand(s.title);
    const pct = Number(s.sharePercent || 10);
    const expected = Number(s.commission || 0) * pct / 100;
    const shareLine = expected > 0 ? `Claim ${pct}% share (about ₹${expected.toFixed(2)}) after purchase confirmation.` : `Claim ${pct}% share after owner confirms the actual commission.`;
    const visual = photo
      ? `<img src="${esc(photo)}" alt="${esc(s.title)}" loading="lazy" class="sponsor-photo">`
      : `<div class="sponsor-anim" style="background:linear-gradient(120deg,${brand.color},#00b8d9,#ffb020,${brand.color});background-size:300% 100%"><span>${esc(s.icon||brand.emoji)}</span><small>${esc(brand.name)} Offers</small></div>`;
    return `<div class="game-card">
      ${visual}
      <h3>${esc(s.title)}</h3>
      <p>${esc(s.description || 'Open this store offer and buy through our link.')}</p>
      <div class="earn-tag">${esc(brand.name)} • ${pct}% Share</div>
      <button class="btn primary full" onclick="openOffer('${esc(s.id)}')">Open ${esc(brand.name)} Offer ↗</button>
      <button class="btn success full" onclick="claimOffer('${esc(s.id)}')">I Purchased — Claim ${pct}%</button>
      <small class="muted">${shareLine}</small>
    </div>`;
  }).join('');
}

async function loadOffers() {
  try {
    const d = await api('/api/sponsors');
    offers = Array.isArray(d.sponsors) ? d.sponsors : [];
  } catch (e) { offers = []; msg('pageMsg', e.message, false); }
  renderOffers();
}

async function openOffer(id) {
  const s = offers.find(x => x.id === id);
  const url = s && safeLink(s.url);
  if (!url) return;
  fetch('/api/sponsor/click', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id }) }).catch(()=>{});
  window.open(url, '_blank', 'noopener');
}

async function claimOffer(id) {
  if (needLogin()) return;
  try {
    const d = await api('/api/sponsor/claim', { method:'POST', body: JSON.stringify({ sponsorId: id }) });
    msg('offerMsg', `✅ Claim submitted. Expected share: ₹${Number(d.expectedShare||0).toFixed(2)}. Owner will verify and credit it.`, true);
  } catch (e) { msg('offerMsg', e.message, false); }
}

renderHeader();
loadOffers();
