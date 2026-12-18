let token = localStorage.getItem('token') || '';
let currentPhone = localStorage.getItem('phone') || '';
let captchaId = '', captchaAnswerLocal = '';
let adReady = false;

// Owner income er jonno visit track
fetch('/api/track-visit', { method: 'POST' }).catch(() => {});

function scrollToId(id) { document.getElementById(id).scrollIntoView({ behavior: 'smooth' }); }
function msg(id, text, ok) { const el = document.getElementById(id); el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : 'err'); }
function headers() { return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }; }

async function api(path, opts = {}) {
  const r = await fetch(path, { headers: headers(), ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Kichu vul holo');
  return data;
}
function needLogin() { if (!token) { msg('captchaMsg', 'Age phone OTP diye login koro ↑', false); scrollToId('loginBox'); return true; } return false; }

// ---------- OTP Login ----------
async function sendOTP() {
  const phone = document.getElementById('phoneInput').value.trim();
  try {
    const d = await api('/api/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone }) });
    localStorage.setItem('phone', phone); currentPhone = phone;
    document.getElementById('otpStep2').classList.remove('hidden');
    document.getElementById('demoOtp').textContent = d.demoOtp ? `🧪 Demo OTP: ${d.demoOtp} (live e SMS e asbe)` : '';
    msg('loginMsg', 'OTP pathano hoyeche! SMS check koro.', true);
  } catch (e) { msg('loginMsg', e.message, false); }
}
async function verifyOTP() {
  const phone = currentPhone || document.getElementById('phoneInput').value.trim();
  const otp = document.getElementById('otpInput').value.trim();
  const name = document.getElementById('nameInput').value.trim();
  try {
    const d = await api('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone, otp, name }) });
    token = d.token; localStorage.setItem('token', token); localStorage.setItem('phone', phone);
    msg('loginMsg', '✅ Login hoye geche! Ekhon game khelo.', true);
    await refreshDashboard(); newCaptcha(); shufflePuzzle();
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
      ? d.transactions.map(t => `<div class="tx-item"><span>${t.detail}<br><small class="muted">${new Date(t.at).toLocaleString('bn-IN')}</small></span><b style="color:#2ee59d">+₹${Number(t.amount).toFixed(2)}</b></div>`).join('')
      : 'Ekhono kono earning nei. Game khele suru koro!';
    document.getElementById('withdrawList').innerHTML = d.withdrawals.length
      ? d.withdrawals.map(w => `<div class="wd-item"><span>₹${Number(w.amount).toFixed(2)} → ${w.upiId}<br><small class="muted">${new Date(w.at).toLocaleString('bn-IN')}</small></span><span class="status ${w.status}">${w.status}</span></div>`).join('')
      : 'Ekhono kono withdrawal request dao ni.';
  } catch (e) { /* token expire hole ignore */ }
  renderHeader();
}
function renderHeader() {
  const el = document.getElementById('headerAuth');
  if (token) el.innerHTML = `<b>${currentPhone ? '📱 ' + currentPhone : ''}</b> <button class="btn small" onclick="logout()">Logout</button>`;
  else el.innerHTML = `<button class="btn primary small" onclick="scrollToId('loginBox')">Login / Sign Up</button>`;
}
function logout() { token = ''; localStorage.removeItem('token'); location.reload(); }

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
  if (!ans) return msg('captchaMsg','Age captcha type koro',false);
  try {
    const d = await api('/api/captcha/verify', { method:'POST', body: JSON.stringify({ id: captchaId, answer: ans }) });
    msg('captchaMsg', '🎉 ' + d.message + ` | Balance: ₹${Number(d.balance).toFixed(2)}`, true);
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
  if (puzzleSolved && puzzleMoves>0) msg('puzzleMsg','🎉 Puzzle solve hoye geche! ₹0.5 claim koro',true);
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
  try{ const d=await api('/api/game/puzzle-complete',{method:'POST',body:'{}'}); msg('puzzleMsg',`🎉 Rs ${d.earned} peye gele! Balance Rs ${Number(d.balance).toFixed(2)}`,true); await refreshDashboard(); shufflePuzzle(); }
  catch(e){ msg('puzzleMsg',e.message,false); }
}

// ---------- Ad ----------
function watchAd(){
  if (needLogin()) return;
  const btn=document.getElementById('adBtn'), claim=document.getElementById('adClaimBtn'), wrap=document.getElementById('adProgressWrap'), bar=document.getElementById('adProgress'), timer=document.getElementById('adTimer');
  btn.disabled=true; claim.classList.add('hidden'); wrap.classList.remove('hidden'); adReady=false;
  let sec=5; bar.style.width='0%'; timer.textContent=`Ad cholche... ${sec} second`;
  const iv=setInterval(()=>{ sec--; bar.style.width=((5-sec)/5*100)+'%';
    if(sec<=0){ clearInterval(iv); adReady=true; timer.textContent='✅ Ad sesh! Ekhon ₹0.5 claim koro'; claim.classList.remove('hidden'); btn.disabled=false; btn.textContent='▶ Abar Ad Dekho'; }
    else timer.textContent=`Ad cholche... ${sec} second`;
  },1000);
}
async function claimAd(){
  if(!adReady) return;
  try{ const d=await api('/api/ad/complete',{method:'POST',body:'{}'}); msg('adMsg',`🎉 Rs ${d.earned} peye gele! Balance Rs ${Number(d.balance).toFixed(2)}`,true); document.getElementById('adClaimBtn').classList.add('hidden'); adReady=false; await refreshDashboard(); }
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
renderHeader(); shufflePuzzle();
if (token) { refreshDashboard(); newCaptcha(); } else { drawCaptchaDemo(); }
