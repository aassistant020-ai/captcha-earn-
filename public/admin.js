
let adminPass = localStorage.getItem('adminPass') || '';
let adminConfig = { adsense: { enabled: false, clientId: '', slotId: '' }, incomeMode: 'estimated' };

function logoutAdmin(){ localStorage.removeItem('adminPass'); location.reload(); }

async function loadAdminConfig(){
  try{
    const r = await fetch('/api/config');
    const d = await r.json();
    if(r.ok && d && typeof d === 'object'){
      adminConfig = {
        adsense: {
          enabled: !!(d.adsense && d.adsense.enabled),
          clientId: String((d.adsense && d.adsense.clientId) || ''),
          slotId: String((d.adsense && d.adsense.slotId) || '')
        },
        incomeMode: d.incomeMode || 'estimated'
      };
    }
  }catch(e){ /* keep defaults */ }
  renderAdsenseStatus();
}

function renderAdsenseStatus(){
  const el = document.getElementById('adsenseStatusLine');
  if(!el) return;
  const enabled = adminConfig.adsense && adminConfig.adsense.enabled;
  if(enabled){
    el.textContent = 'AdSense connected. Real payouts depend on your actual AdSense/sponsor revenue; dashboard totals below are still estimated model values.';
    el.style.color = '#2ee59d';
  } else {
    el.textContent = 'AdSense not connected. Showing demo/estimated model earnings only; connect AdSense to earn real ad revenue.';
    el.style.color = '#ffb020';
  }
}

async function loginAdmin(){
  adminPass = document.getElementById('adminPass').value;
  try{
    const r = await fetch('/api/admin/stats', { headers:{ 'x-admin-password': adminPass }});
    const d = await r.json();
    if(!r.ok) throw new Error(d.error||'Incorrect password');
    localStorage.setItem('adminPass', adminPass);
    await loadAdminConfig();
    renderAdmin(d);
  }catch(e){ document.getElementById('adminMsg').textContent=e.message; document.getElementById('adminMsg').className='msg err'; }
}
function fmt(n){ return '₹' + Number(n||0).toFixed(2); }
function renderAdmin(d){
  document.getElementById('adminLogin').classList.add('hidden');
  document.getElementById('adminPanel').classList.remove('hidden');
  const s=d.stats;
  stVisits.textContent=s.visits; stGames.textContent=d.totalGames; stUsers.textContent=d.totalUsers; stPending.textContent=d.pendingWithdrawals;
  stVisitIncome.textContent=fmt(s.visitIncome); stGameIncome.textContent=fmt(s.gameIncome); stAdIncome.textContent=fmt(s.adIncome);
  stTotal.textContent=fmt(s.ownerIncome); stPaid.textContent=fmt(s.paidOut);
  notifList.innerHTML = d.notifications.length ? d.notifications.map(n=>`<div class="notif"><b>${n.title}</b><br>${n.msg}<br><small class="muted">${new Date(n.at).toLocaleString('en-IN')}</small></div>`).join('') : 'No notifications yet.';
  wdList.innerHTML = d.withdrawals.length ? d.withdrawals.map(w=>`
    <div class="wd-item"><span><b>₹${Number(w.amount).toFixed(2)}</b> → ${w.upiId}<br><small class="muted">✉️ ${w.email || w.phone || 'unknown'} • ${new Date(w.at).toLocaleString('en-IN')} • ID: ${w.id}</small></span>
    <span><span class="status ${w.status}">${w.status}</span>
    ${w.status==='pending'?`<button class="btn small" style="background:#16c784;color:#04150c" onclick="decide('${w.id}','approved')">✅ Approve (Mark Paid)</button> <button class="btn small" style="background:#ff6b6b" onclick="decide('${w.id}','rejected')">❌ Reject</button>`:''}
    </span></div>`).join('') : '<p class="muted">No withdrawal requests yet.</p>';
  userList.innerHTML = d.users.length ? d.users.map(u=>`<div class="tx-item"><span>✉️ ${u.email || u.phone || 'unknown'} ${u.name?('• '+u.name):''}<br><small class="muted">Games: ${u.games||0} • Captchas: ${u.captchas||0} • Ads: ${u.ads||0}</small></span><b>${fmt(u.balance)}</b></div>`).join('') : '<p class="muted">No users yet.</p>';
  stSponsorClicks.textContent = (d.stats && d.stats.sponsorClicks) || 0;
  stSponsorIncome.textContent = fmt(d.sponsorEstimate || 0);
  stSponsorPayout.textContent = fmt((d.stats && d.stats.sponsorPayout) || 0);
  renderSponsorAdmin(d.sponsors || []);
  renderPurchaseClaims(d.sponsorClaims || [], d.sponsorSharePercent || 10);
  checkTelegramStatus();
}
async function testTelegram(){
  const el=document.getElementById('tgMsg'); el.textContent='Sending...'; el.className='msg';
  try{
    const r=await fetch('/api/admin/test-telegram',{method:'POST',headers:{'x-admin-password':adminPass}});
    const d=await r.json();
    el.textContent=d.message||d.error; el.className='msg '+(r.ok?'ok':'err');
  }catch(e){ el.textContent=e.message; el.className='msg err'; }
  checkTelegramStatus();
}
async function checkTelegramStatus(){
  try{
    const r=await fetch('/api/admin/telegram-status',{headers:{'x-admin-password':adminPass}});
    const d=await r.json();
    document.getElementById('tgStatus').textContent = d.message;
  }catch(e){}
}
async function decide(id,status){
  const r=await fetch('/api/admin/withdrawals/'+id,{method:'POST',headers:{'Content-Type':'application/json','x-admin-password':adminPass},body:JSON.stringify({status})});
  const d=await r.json(); if(!r.ok) return alert(d.error||'Error');
  alert(status==='approved'?'✅ Approved! Now send the money to the user\'s UPI ID.':'Rejected — the user\'s balance has been restored.');
  loginAdmin();
}
// ---------- Sponsor link management ----------
let editingSponsorId = '';
let adminSponsors = [];
function escA(s){ return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function setSpMsg(text, ok){
  const el=document.getElementById('spMsg');
  if(el){ el.textContent=text; el.className='msg '+(ok?'ok':'err'); }
}
function clearSponsorForm(){
  editingSponsorId='';
  ['spTitle','spUrl','spDesc','spImage','spIcon','spEstimate','spCommission'].forEach(id=>{ const el=document.getElementById(id); if(el) el.value=''; });
  document.getElementById('spActive').checked=true;
  document.getElementById('spSaveBtn').textContent='＋ Add Sponsor Link';
  document.getElementById('spCancelBtn').classList.add('hidden');
}
function sponsorPayload(){
  return {
    title: document.getElementById('spTitle').value.trim(),
    url: document.getElementById('spUrl').value.trim(),
    description: document.getElementById('spDesc').value.trim(),
    image: document.getElementById('spImage').value.trim(),
    icon: document.getElementById('spIcon').value.trim() || '🔗',
    estimate: document.getElementById('spEstimate').value,
    commission: document.getElementById('spCommission').value,
    active: document.getElementById('spActive').checked
  };
}
async function saveSponsor(){
  const p=sponsorPayload();
  if(!p.title || !p.url){ setSpMsg('Please enter an offer title and a full referral URL.', false); return; }
  const path=editingSponsorId ? '/api/admin/sponsors/'+editingSponsorId : '/api/admin/sponsors';
  try{
    const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','x-admin-password':adminPass},body:JSON.stringify(p)});
    const d=await r.json();
    if(!r.ok) throw new Error(d.error||'Could not save sponsor link');
    setSpMsg(editingSponsorId?'Sponsor link updated ✅':'Sponsor link added ✅', true);
    clearSponsorForm();
    await loginAdmin();
  }catch(e){ setSpMsg(e.message,false); }
}
function editSponsor(id){
  const s=adminSponsors.find(x=>x.id===id); if(!s) return;
  editingSponsorId=id;
  document.getElementById('spTitle').value=s.title||'';
  document.getElementById('spUrl').value=s.url||'';
  document.getElementById('spDesc').value=s.description||'';
  document.getElementById('spImage').value=s.image||'';
  document.getElementById('spIcon').value=s.icon||'';
  document.getElementById('spEstimate').value=s.estimate||'';
  document.getElementById('spCommission').value=s.commission||'';
  document.getElementById('spActive').checked=!!s.active;
  document.getElementById('spSaveBtn').textContent='💾 Update Sponsor Link';
  document.getElementById('spCancelBtn').classList.remove('hidden');
  document.getElementById('spTitle').scrollIntoView({behavior:'smooth',block:'center'});
}
function cancelSponsorEdit(){ clearSponsorForm(); setSpMsg('Edit cancelled.', true); }
async function toggleSponsor(id){
  const s=adminSponsors.find(x=>x.id===id); if(!s) return;
  const r=await fetch('/api/admin/sponsors/'+id,{method:'POST',headers:{'Content-Type':'application/json','x-admin-password':adminPass},body:JSON.stringify({active:!s.active})});
  if(!r.ok){ const d=await r.json(); setSpMsg(d.error||'Could not update link',false); return; }
  await loginAdmin();
}
async function deleteSponsor(id){
  if(!confirm('Delete this sponsor link?')) return;
  const r=await fetch('/api/admin/sponsors/'+id,{method:'POST',headers:{'Content-Type':'application/json','x-admin-password':adminPass},body:JSON.stringify({delete:true})});
  if(!r.ok){ const d=await r.json(); setSpMsg(d.error||'Could not delete link',false); return; }
  setSpMsg('Sponsor link deleted.', true);
  await loginAdmin();
}
function renderSponsorAdmin(list){
  adminSponsors=Array.isArray(list)?list:[];
  const box=document.getElementById('sponsorAdminList'); if(!box) return;
  if(!adminSponsors.length){ box.innerHTML='No sponsor links yet. Add your first referral link above.'; return; }
  box.innerHTML=adminSponsors.map(s=>`
    <div class="tx-item" style="flex-wrap:wrap;align-items:flex-start">
      <span style="flex:1;min-width:220px">
        <b>${escA(s.icon||'🔗')} ${escA(s.title)}</b> <span class="status ${s.active?'approved':'pending'}">${s.active?'Active':'Hidden'}</span><br>
        <small class="muted">${escA(s.url)}</small><br>
        <small class="muted">${escA(s.description||'')} • ${s.image?'🖼️ photo set':''} • Est. ₹${Number(s.estimate||0).toFixed(2)}/click • ${s.clicks||0} clicks${s.lastClickedAt?' • last '+new Date(s.lastClickedAt).toLocaleString('en-IN'):''}</small>
      </span>
      <span style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn small" onclick="toggleSponsor('${escA(s.id)}')">${s.active?'Hide':'Show'}</button>
        <button class="btn small" onclick="editSponsor('${escA(s.id)}')">Edit</button>
        <button class="btn small" style="background:#ff6b6b" onclick="deleteSponsor('${escA(s.id)}')">Delete</button>
      </span>
    </div>`).join('');
}

function renderPurchaseClaims(list, pct){
  const box=document.getElementById('purchaseClaimList'); if(!box) return;
  const pending=list.filter(c=>c.status==='pending');
  if(!pending.length){ box.innerHTML='No pending purchase claims.'; return; }
  box.innerHTML=pending.map(c=>`
    <div class="tx-item" style="flex-wrap:wrap;gap:8px;align-items:center">
      <span style="flex:1;min-width:240px"><b>${escA(c.sponsorTitle||'Sponsor offer')}</b><br>
        <small class="muted">👤 ${escA(c.email)} • expected commission ₹${Number(c.expectedCommission||0).toFixed(2)} • visitor gets ${pct}% • ${new Date(c.at).toLocaleString('en-IN')}</small>
      </span>
      <span style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <input id="claimComm_${escA(c.id)}" type="number" min="0" step="0.01" placeholder="Actual ₹ commission" style="width:150px;margin:0">
        <button class="btn small" style="background:#16c784;color:#04150c" onclick="decideClaim('${escA(c.id)}','approved')">✅ Approve & Credit ${pct}%</button>
        <button class="btn small" style="background:#ff6b6b" onclick="decideClaim('${escA(c.id)}','rejected')">❌ Reject</button>
      </span>
    </div>`).join('');
}
async function decideClaim(id,status){
  const input=document.getElementById('claimComm_'+id);
  const commission=status==='approved' ? Number((input&&input.value)||0) : 0;
  if(status==='approved' && (!commission || commission<=0)){ alert('Enter the actual commission amount first.'); return; }
  try{
    const r=await fetch('/api/admin/sponsor-claims/'+id,{method:'POST',headers:{'Content-Type':'application/json','x-admin-password':adminPass},body:JSON.stringify({status,commission})});
    const d=await r.json(); if(!r.ok) throw new Error(d.error||'Error');
    alert(status==='approved' ? `✅ Approved — visitor credited ₹${Number((d.claim&&d.claim.userShare)||0).toFixed(2)}.` : '❌ Claim rejected.');
    loginAdmin();
  }catch(e){ alert(e.message); }
}

if(adminPass){ document.getElementById('adminPass').value=adminPass; loginAdmin(); } else { loadAdminConfig(); }
