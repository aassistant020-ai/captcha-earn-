let token = localStorage.getItem('token') || '';
let currentEmail = localStorage.getItem('email') || '';

function msg(id, text, ok) { const el = document.getElementById(id); if(!el) return; el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : 'err'); }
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

async function claimPuzzleType(type, msgId, onSuccess) {
  if (needLogin()) return;
  try {
    const d = await api('/api/game/puzzle-complete', { method:'POST', body: JSON.stringify({ type }) });
    msg(msgId, `🎉 Correct! You earned ₹${Number(d.earned).toFixed(2)}. Balance: ₹${Number(d.balance).toFixed(2)}`, true);
    if (onSuccess) onSuccess(d);
  } catch (e) { msg(msgId, e.message, false); }
}

// ---- Slide puzzle ----
let slide = [], slideMoves = 0, slideSolved = false;
function neighbors(i){ const r=Math.floor(i/3),c=i%3,out=[]; if(r>0)out.push(i-3); if(r<2)out.push(i+3); if(c>0)out.push(i-1); if(c<2)out.push(i+1); return out; }
function renderSlide() {
  const board = document.getElementById('slideBoard');
  board.innerHTML = slide.map((n,i)=> n===0 ? `<div class="tile empty"></div>` : `<button class="tile" onclick="moveSlide(${i})">${n}</button>`).join('');
  document.getElementById('slideMoves').textContent = 'Moves: ' + slideMoves;
  slideSolved = slide.join(',') === '1,2,3,4,5,6,7,8,0';
  document.getElementById('slideClaimBtn').disabled = !slideSolved;
  if (slideSolved && slideMoves > 0) msg('slideMsg', '🎉 Puzzle solved! Claim your reward.', true);
}
function shuffleSlide() {
  slide = [1,2,3,4,5,6,7,8,0]; slideMoves = 0;
  for (let s=0;s<70;s++){ const empty=slide.indexOf(0); const opts=neighbors(empty); const pick=opts[Math.floor(Math.random()*opts.length)]; [slide[empty],slide[pick]]=[slide[pick],slide[empty]]; }
  if (slide.join(',')==='1,2,3,4,5,6,7,8,0') shuffleSlide();
  renderSlide(); msg('slideMsg','',true);
}
function moveSlide(i){ const empty=slide.indexOf(0); if(!neighbors(empty).includes(i)) return; [slide[empty],slide[i]]=[slide[i],slide[empty]]; slideMoves++; renderSlide(); }
function claimSlide(){ if(!slideSolved) return; claimPuzzleType('slide','slideMsg',()=>shuffleSlide()); }

// ---- Math puzzle ----
let mathAnswer = 0;
function rand(n){ return Math.floor(Math.random()*n); }
function newMath(){
  const a = 5 + rand(50), b = 2 + rand(30), op = ['+','-','×'][rand(3)];
  if(op==='+') mathAnswer = a+b;
  if(op==='-') mathAnswer = a-b;
  if(op==='×') mathAnswer = (2+rand(12)) * (2+rand(10));
  if(op==='×') { const x=2+rand(12), y=2+rand(10); document.getElementById('mathQ').textContent = `${x} × ${y} = ?`; mathAnswer=x*y; }
  else document.getElementById('mathQ').textContent = `${a} ${op} ${b} = ?`;
  document.getElementById('mathAns').value=''; msg('mathMsg','',true);
}
function checkMath(){
  const v = Number(document.getElementById('mathAns').value);
  if (String(document.getElementById('mathAns').value).trim()==='') return msg('mathMsg','Enter your answer.',false);
  if (v !== mathAnswer) return msg('mathMsg','Wrong answer. Try again.',false);
  claimPuzzleType('math','mathMsg',()=>newMath());
}

// ---- Memory match ----
let memCards = [], memOpen = [], memMatched = 0, memLock = false;
function newMemory(){
  const icons = ['🍎','🍌','🍇','🍓','🍉','🥝'];
  memCards = [...icons,...icons].sort(()=>Math.random()-0.5).map((v,i)=>({id:i,v,open:false,done:false}));
  memOpen=[]; memMatched=0; memLock=false; renderMemory(); msg('memoryMsg','',true);
}
function renderMemory(){
  const b=document.getElementById('memoryBoard');
  b.innerHTML = memCards.map(c=>`<button class="btn" style="height:64px;font-size:${c.open||c.done?'26px':'18px'};padding:0" onclick="flipMem(${c.id})">${c.open||c.done?c.v:'?'}</button>`).join('');
  document.getElementById('memoryInfo').textContent = `Pairs: ${memMatched}/6`;
}
function flipMem(id){
  if(memLock) return;
  const c=memCards.find(x=>x.id===id); if(!c||c.open||c.done) return;
  c.open=true; memOpen.push(c); renderMemory();
  if(memOpen.length===2){
    memLock=true;
    const [a,b]=memOpen;
    if(a.v===b.v){ a.done=b.done=true; memMatched++; memOpen=[]; memLock=false; renderMemory();
      if(memMatched===6) claimPuzzleType('memory','memoryMsg',()=>newMemory());
    } else { setTimeout(()=>{ a.open=b.open=false; memOpen=[]; memLock=false; renderMemory(); }, 700); }
  }
}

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
function checkWord(){ const v=(document.getElementById('wordAns').value||'').trim().toUpperCase(); if(!v) return msg('wordMsg','Type the word.',false); if(v!==wordAnswer) return msg('wordMsg','Not correct. Try again.',false); claimPuzzleType('word','wordMsg',()=>newWord()); }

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
function checkSeq(){ const v=Number(document.getElementById('seqAns').value); if(String(document.getElementById('seqAns').value).trim()==='') return msg('seqMsg','Enter the next number.',false); if(v!==seqAnswer) return msg('seqMsg','Wrong answer. Try again.',false); claimPuzzleType('sequence','seqMsg',()=>newSeq()); }

// ---- Odd one out ----
let oddAnswer='';
function newOdd(){
  const sets=[
    {items:['Apple','Banana','Mango','Car'], odd:'Car', prompt:'Which one is not a fruit?'},
    {items:['Dog','Cat','Lion','Table'], odd:'Table', prompt:'Which one is not an animal?'},
    {items:['2','4','6','9'], odd:'9', prompt:'Which number is odd?'},
    {items:['Red','Blue','Green','Circle'], odd:'Circle', prompt:'Which one is not a color?'},
    {items:['India','Nepal','Dhaka','Bhutan'], odd:'Dhaka', prompt:'Which one is not a country?'},
  ];
  const s=sets[rand(sets.length)]; oddAnswer=s.odd; document.getElementById('oddPrompt').textContent=s.prompt;
  const opts=[...s.items].sort(()=>Math.random()-0.5);
  document.getElementById('oddOptions').innerHTML = opts.map(o=>`<button class="btn" onclick="pickOdd('${o.replace(/'/g,"\\'")}')">${esc(o)}</button>`).join('');
  msg('oddMsg','',true);
}
function pickOdd(v){ if(v!==oddAnswer) return msg('oddMsg','Wrong pick. Try again.',false); claimPuzzleType('word','oddMsg',()=>newOdd()); }

renderHeader();
shuffleSlide(); newMath(); newMemory(); newWord(); newSeq(); newOdd();