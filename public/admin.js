let adminPass = localStorage.getItem('adminPass') || '';
function logoutAdmin(){ localStorage.removeItem('adminPass'); location.reload(); }
async function loginAdmin(){
  adminPass = document.getElementById('adminPass').value;
  try{
    const r = await fetch('/api/admin/stats', { headers:{ 'x-admin-password': adminPass }});
    const d = await r.json();
    if(!r.ok) throw new Error(d.error||'Vul password');
    localStorage.setItem('adminPass', adminPass);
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
  notifList.innerHTML = d.notifications.length ? d.notifications.map(n=>`<div class="notif"><b>${n.title}</b><br>${n.msg}<br><small class="muted">${new Date(n.at).toLocaleString('bn-IN')}</small></div>`).join('') : 'Kono notification nei.';
  wdList.innerHTML = d.withdrawals.length ? d.withdrawals.map(w=>`
    <div class="wd-item"><span><b>₹${Number(w.amount).toFixed(2)}</b> → ${w.upiId}<br><small class="muted">📱 ${w.phone} • ${new Date(w.at).toLocaleString('bn-IN')} • ID: ${w.id}</small></span>
    <span><span class="status ${w.status}">${w.status}</span>
    ${w.status==='pending'?`<button class="btn small" style="background:#16c784;color:#04150c" onclick="decide('${w.id}','approved')">✅ Approve (Paid)</button> <button class="btn small" style="background:#ff6b6b" onclick="decide('${w.id}','rejected')">❌ Reject</button>`:''}
    </span></div>`).join('') : '<p class="muted">Ekhono kono withdrawal request nei.</p>';
  userList.innerHTML = d.users.length ? d.users.map(u=>`<div class="tx-item"><span>📱 ${u.phone} ${u.name?('• '+u.name):''}<br><small class="muted">Games: ${u.games||0} • Captcha: ${u.captchas||0} • Ads: ${u.ads||0}</small></span><b>${fmt(u.balance)}</b></div>`).join('') : '<p class="muted">Ekhono kono user nei.</p>';
  checkTelegramStatus();
}
async function testTelegram(){
  const el=document.getElementById('tgMsg'); el.textContent='Pathacchi...'; el.className='msg';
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
  alert(status==='approved'?'✅ Approved! Ekhon user er UPI te taka pathiye dio.':'Rejected — user er balance fire geche.');
  loginAdmin();
}
if(adminPass){ document.getElementById('adminPass').value=adminPass; loginAdmin(); }
