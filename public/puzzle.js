let token = localStorage.getItem('token') || '';
let currentEmail = localStorage.getItem('email') || '';

function msg(id, text, ok) { const el = document.getElementById(id); if (!el) return; el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : 'err'); }
function headers() { return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }; }
async function api(path, opts = {}) {
  const r = await fetch(path, { headers: headers(), ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && token && path !== '/api/auth/send-otp' && path !== '/api/auth/verify-otp') {
      token = ''; localStorage.removeItem('token');
      renderHeader();
      throw new Error('Session expired. Please log in from the home page.');
    }
    throw new Error(data.error || 'Something went wrong');
  }
  return data;
}
function needLogin() {
  if (!token) { msg('pageMsg', 'Please log in from the home page first, then come back to solve puzzles.', false); return true; }
  return false;
}
function renderHeader() {
  const el = document.getElementById('headerAuth');
  if (!el) return;
  el.innerHTML = token
    ? `<b>${currentEmail ? '✉️ ' + esc(currentEmail) : ''}</b> <a class="btn small" href="index.html">Home</a>`
    : `<a class="btn primary small" href="index.html#loginBox">Log In / Sign Up</a>`;
}
function esc(s){ return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

// ---- Same button: solve -> "Submit Answer (Ad)" -> ad -> ₹0.05 ----
let puzzleConfig = { adWatchLink: '', adWatchSeconds: 30, rewardPerAd: 0.05 };
let pendingUnlock = false;
let pendingSuccess = null;
let puzzleAdRunning = false;

async function loadPuzzleData() {
  try {
    const cfg = await api('/api/config');
    puzzleConfig = {
      adWatchLink: String(cfg.adWatchLink || ''),
      adWatchSeconds: Math.max(15, Number(cfg.adWatchSeconds) || 30),
      rewardPerAd: Number(cfg.rewardPerAd) || 0.05,
    };
  } catch (e) { /* keep defaults */ }
  if (token) {
    try {
      const d = await api('/api/me');
      const bal = document.getElementById('puzzleBalance');
      if (bal) bal.textContent = '₹' + Number(d.user.balance).toFixed(2);
    } catch (e) { /* login handled on next action */ }
  }
}

function safeLink(u){ try { const x=new URL(String(u||'')); return (x.protocol==='http:'||x.protocol==='https:')?x.href:null; } catch { return null; } }

function markAdReady(btn, msgId) {
  pendingUnlock = true;
  if (btn) {
    if (!btn.dataset.original) btn.dataset.original = btn.textContent;
    btn.textContent = 'Submit Answer (Ad)';
    btn.disabled = false;
    btn.classList.add('success');
  }
  msg(msgId, '✅ Correct! Press the same button again — ad starts and ₹0.05 is added.', true);
}
function resetAdButtons() {
  document.querySelectorAll('button[data-original]').forEach(b => {
    b.textContent = b.dataset.original;
    b.classList.remove('success');
    delete b.dataset.original;
  });
}

async function beginPuzzleAd(btn, msgId) {
  if (puzzleAdRunning || !btn) return;
  if (needLogin()) return;
  puzzleAdRunning = true;
  btn.disabled = true; btn.textContent = '⏳ Ad running...';
  msg(msgId, '', true);

  const adWin = (puzzleConfig.adWatchLink && safeLink(puzzleConfig.adWatchLink)) ? window.open('about:blank', '_blank') : null;
  let start;
  try {
    start = await api('/api/ad/start', { method: 'POST', body: '{}' });
  } catch (e) {
    puzzleAdRunning = false; btn.disabled = false; btn.textContent = 'Submit Answer (Ad)';
    if (adWin) { try { adWin.close(); } catch (_) {} }
    msg(msgId, e.message, false); return;
  }

  const safe = safeLink(puzzleConfig.adWatchLink);
  if (adWin && safe) {
    try { adWin.location.href = '/ad.html?url=' + encodeURIComponent(safe) + '&secs=' + (start.minSeconds || puzzleConfig.adWatchSeconds); } catch (_) {}
  } else if (!adWin && safe) {
    msg(msgId, 'Pop-up was blocked. Allow pop-ups for this site and press again.', false);
  }

  let left = Number(start.minSeconds || puzzleConfig.adWatchSeconds);
  const iv = setInterval(() => {
    if (document.hidden) return;
    left--;
    if (left <= 0) {
      clearInterval(iv);
      msg(msgId, '✅ Time complete — adding ₹0.05...', true);
      finishPuzzleAd(start.watchId, btn, msgId);
    }
  }, 1000);
}

async function finishPuzzleAd(watchId, btn, msgId, tries) {
  tries = Number(tries) || 0;
  try {
    const d = await api('/api/ad/complete', { method: 'POST', body: JSON.stringify({ watchId }) });
    msg(msgId, `🎉 ${d.message} Balance: ₹${Number(d.balance).toFixed(2)}`, true);
    const bal = document.getElementById('puzzleBalance');
    if (bal) bal.textContent = '₹' + Number(d.balance).toFixed(2);
    pendingUnlock = false;
    resetAdButtons();
    if (pendingSuccess) { const fn = pendingSuccess; pendingSuccess = null; fn(); }
  } catch (e) {
    // Instant retry if the server clock is a fraction behind the tab timer.
    if (tries < 8 && !/session expired/i.test(String(e.message || ''))) {
      setTimeout(() => finishPuzzleAd(watchId, btn, msgId, tries + 1), 400);
      return;
    }
    msg(msgId, e.message, false);
    btn.disabled = false; btn.textContent = 'Submit Answer (Ad)';
  }
  puzzleAdRunning = false;
}

async function claimPuzzleType(type, msgId, onSuccess, btn) {
  if (needLogin()) return;
  if (pendingUnlock) { msg(msgId, 'Press the “Submit Answer (Ad)” button first to finish the ad.', false); return; }
  try {
    const d = await api('/api/game/puzzle-complete', { method: 'POST', body: JSON.stringify({ type }) });
    pendingSuccess = onSuccess;
    markAdReady(btn, msgId);
  } catch (e) { msg(msgId, e.message, false); }
}
function puzzleAction(type, msgId, onSuccess, btn) {
  if (btn && btn.dataset.original) return beginPuzzleAd(btn, msgId);
  claimPuzzleType(type, msgId, onSuccess, btn);
}

// ---- Slide puzzle ----
let slide = [], slideMoves = 0, slideSolved = false;
function neighbors(i){ const r=Math.floor(i/3),c=i%3,out=[]; if(r>0)out.push(i-3); if(r<2)out.push(i+3); if(c>0)out.push(i-1); if(c<2)out.push(i+1); return out; }
function renderSlide() {
  const board = document.getElementById('slideBoard');
  board.innerHTML = slide.map((n,i)=> n===0 ? `<div class="tile empty"></div>` : `<button class="tile" onclick="moveSlide(${i})">${n}</button>`).join('');
  document.getElementById('slideMoves').textContent = 'Moves: ' + slideMoves;
  slideSolved = slide.join(',') === '1,2,3,4,5,6,7,8,0';
  const btn = document.getElementById('slideClaimBtn');
  btn.disabled = !slideSolved && !btn.dataset.original;
  if (slideSolved && slideMoves > 0 && !btn.dataset.original) msg('slideMsg', '✅ Solved! Press the button again to watch the ad.', true);
}
function shuffleSlide() {
  slide = [1,2,3,4,5,6,7,8,0]; slideMoves = 0;
  for (let s=0;s<70;s++){ const empty=slide.indexOf(0); const opts=neighbors(empty); const pick=opts[Math.floor(Math.random()*opts.length)]; [slide[empty],slide[pick]]=[slide[pick],slide[empty]]; }
  if (slide.join(',')==='1,2,3,4,5,6,7,8,0') shuffleSlide();
  renderSlide(); msg('slideMsg','',true);
}
function moveSlide(i){ const empty=slide.indexOf(0); if(!neighbors(empty).includes(i)) return; [slide[empty],slide[i]]=[slide[i],slide[empty]]; slideMoves++; renderSlide(); }
function claimSlide(){ if(!slideSolved) return; puzzleAction('slide','slideMsg',()=>shuffleSlide(),document.getElementById('slideClaimBtn')); }

// ---- Math puzzle ----
let mathAnswer = 0;
function rand(n){ return Math.floor(Math.random()*n); }
function newMath(){
  const a = 5 + rand(50), b = 2 + rand(30), op = ['+','-','×'][rand(3)];
  if(op==='×') { const x=2+rand(12), y=2+rand(10); document.getElementById('mathQ').textContent = `${x} × ${y} = ?`; mathAnswer=x*y; }
  else { mathAnswer = op==='+' ? a+b : a-b; document.getElementById('mathQ').textContent = `${a} ${op} ${b} = ?`; }
  document.getElementById('mathAns').value=''; msg('mathMsg','',true);
}
function checkMath(){
  const v = Number(document.getElementById('mathAns').value);
  if (String(document.getElementById('mathAns').value).trim()==='') return msg('mathMsg','Enter your answer.',false);
  if (v !== mathAnswer) return msg('mathMsg','Wrong answer. Try again.',false);
  puzzleAction('math','mathMsg',()=>newMath(),document.getElementById('mathSubmitBtn'));
}

// ---- Memory match ----
let memCards = [], memOpen = [], memMatched = 0, memLock = false;
function newMemory(){
  const icons = ['🍎','🍌','🍇','🍓','🍉','🥝'];
  memCards = [...icons,...icons].sort(()=>Math.random()-0.5).map((v,i)=>({id:i,v,open:false,done:false}));
  memOpen=[]; memMatched=0; memLock=false; renderMemory(); msg('memoryMsg','',true);
  const btn=document.getElementById('memorySubmitBtn'); if(btn) btn.disabled=true;
}
function renderMemory(){
  const b=document.getElementById('memoryBoard');
  b.innerHTML = memCards.map(c=>`<button class="btn" style="height:64px;font-size:${c.open||c.done?'26px':'18px'};padding:0" onclick="flipMem(${c.id})">${c.open||c.done?c.v:'?'}</button>`).join('');
  document.getElementById('memoryInfo').textContent = `Pairs: ${memMatched}/6`;
  const btn=document.getElementById('memorySubmitBtn');
  if(btn && !btn.dataset.original) btn.disabled = memMatched < 6;
  if(memMatched===6 && !btn.dataset.original) msg('memoryMsg','✅ All pairs found! Press the button to watch the ad.',true);
}
function flipMem(id){
  if(memLock) return;
  const c=memCards.find(x=>x.id===id); if(!c||c.open||c.done) return;
  c.open=true; memOpen.push(c); renderMemory();
  if(memOpen.length===2){
    memLock=true;
    const [a,b]=memOpen;
    if(a.v===b.v){ a.done=b.done=true; memMatched++; memOpen=[]; memLock=false; renderMemory(); }
    else { setTimeout(()=>{ a.open=b.open=false; memOpen=[]; memLock=false; renderMemory(); }, 700); }
  }
}
function claimMemory(){ if(memMatched<6) return; puzzleAction('memory','memoryMsg',()=>newMemory(),document.getElementById('memorySubmitBtn')); }

// ---- Word puzzle ----
let wordAnswer = '';
const WORDS = [
  {w:'MONEY',h:'What you earn'},
  {w:'PUZZLE',h:'A game you solve'},
  {w:'REWARD',h:'Something you get for effort'},
  {w:'CAPTCHA',h:'A typing challenge'},
  {w:'WALLET',h:'Where balance is shown'},
  {w:'OFFER',h:'A sponsor deal'},
  {w:'BONUS',h:'Extra reward'},
  {w:'CLICK',h:'What you do on a button'},
];
function shuffleWord(w){ const a=w.split(''); for(let i=a.length-1;i>0;i--){const j=rand(i+1); [a[i],a[j]]=[a[j],a[i]];} const s=a.join(''); return s===w?shuffleWord(w):s; }
function newWord(){ const item=WORDS[rand(WORDS.length)]; wordAnswer=item.w; document.getElementById('wordQ').textContent=shuffleWord(item.w); document.getElementById('wordHint').textContent='Hint: '+item.h; document.getElementById('wordAns').value=''; msg('wordMsg','',true); }
function checkWord(){ const v=(document.getElementById('wordAns').value||'').trim().toUpperCase(); if(!v) return msg('wordMsg','Type the word.',false); if(v!==wordAnswer) return msg('wordMsg','Not correct. Try again.',false); puzzleAction('word','wordMsg',()=>newWord(),document.getElementById('wordSubmitBtn')); }

// ---- Sequence ----
let seqAnswer=0;
function newSeq(){
  const t=rand(4), start=1+rand(9);
  let seq=[], ans=0;
  if(t===0){ const step=2+rand(5); for(let i=0;i<4;i++) seq.push(start+i*step); ans=start+4*step; }
  else if(t===1){ let v=start; for(let i=0;i<4;i++){ seq.push(v); v*=2; } ans=v; }
  else if(t===2){ let v=2+rand(4); for(let i=0;i<4;i++){ seq.push(v*v); v++; } ans=v*v; }
  else { const a=1+rand(5),b=a+(1+rand(4)); seq=[a,b,a+b,b+(a+b)]; ans=(a+b)+(b+(a+b)); }
  seqAnswer=ans; document.getElementById('seqQ').textContent = seq.join(', ') + ', ?';
  document.getElementById('seqAns').value=''; msg('seqMsg','',true);
}
function checkSeq(){ const v=Number(document.getElementById('seqAns').value); if(String(document.getElementById('seqAns').value).trim()==='') return msg('seqMsg','Enter the next number.',false); if(v!==seqAnswer) return msg('seqMsg','Wrong answer. Try again.',false); puzzleAction('sequence','seqMsg',()=>newSeq(),document.getElementById('seqSubmitBtn')); }

// ---- Odd one out ----
let oddAnswer='', oddChosen=false;
function newOdd(){
  const sets=[
    {items:['Apple','Banana','Mango','Car'], odd:'Car', prompt:'Which one is not a fruit?'},
    {items:['Dog','Cat','Lion','Table'], odd:'Table', prompt:'Which one is not an animal?'},
    {items:['2','4','6','9'], odd:'9', prompt:'Which number is odd?'},
    {items:['Red','Blue','Green','Circle'], odd:'Circle', prompt:'Which one is not a color?'},
    {items:['India','Nepal','Dhaka','Bhutan'], odd:'Dhaka', prompt:'Which one is not a country?'},
  ];
  const s=sets[rand(sets.length)]; oddAnswer=s.odd; oddChosen=false; document.getElementById('oddPrompt').textContent=s.prompt;
  const opts=[...s.items].sort(()=>Math.random()-0.5);
  document.getElementById('oddOptions').innerHTML = opts.map(o=>`<button class="btn" onclick="pickOdd('${o.replace(/'/g,"\\'")}')">${esc(o)}</button>`).join('');
  const btn=document.getElementById('oddSubmitBtn'); if(btn) btn.disabled=true;
  msg('oddMsg','',true);
}
function pickOdd(v){ if(v!==oddAnswer) return msg('oddMsg','Wrong pick. Try again.',false); oddChosen=true; const btn=document.getElementById('oddSubmitBtn'); if(btn && !btn.dataset.original) btn.disabled=false; msg('oddMsg','✅ Correct pick! Press the button to watch the ad.',true); }
function claimOdd(){ if(!oddChosen) return; puzzleAction('odd','oddMsg',()=>newOdd(),document.getElementById('oddSubmitBtn')); }

renderHeader();
loadPuzzleData();
shuffleSlide(); newMath(); newMemory(); newWord(); newSeq(); newOdd();
