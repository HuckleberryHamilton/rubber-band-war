// Screens, thumb control, sound, and the loop that ties the sim to the view.
const $=i=>document.getElementById(i);
const TOP=LADDER.length,rival=()=>LADDER[Math.min(beaten,TOP-1)];
const pad=$('pad'),g2=pad.getContext('2d');
let paused=false,speed=1,duel={kind:'demo'},touch=null,did={},W=0,H=0,u=1;
let taught=store.get('taught',0),beaten=clamp(store.get('ladder',0)|0,0,TOP),level=store.get('lv','Easy');if(!LV[level])level='Easy';
if(gear.name==='')gear.name='Player'+Math.floor(rnd(100,999));
for(const[k,o]of[['col',COLORS],['hat',HATS],['band',BANDS],['shape',SHAPES]]){const need=k==='col'?o[gear[k]]?.[4]:k==='hat'||k==='shape'?o[gear[k]]:o[gear[k]]?.need;if(!(need<=beaten))gear[k]={col:'pink',hat:'headband',band:'classic',shape:'block'}[k]}

/* ---------- Sound ---------- */
let ac,noise,sound=store.get('snd',true);
function wake(){if(!sound)return;try{ac??=new(window.AudioContext||webkitAudioContext)();ac.resume();if(!noise){noise=ac.createBuffer(1,ac.sampleRate*.4,ac.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1}}catch{}}
const quiet=()=>!sound||!ac||mode==='demo';
function tone(f0,f1,d,v=.16,type='triangle',wait=0){if(quiet())return;const o=ac.createOscillator(),a=ac.createGain(),t=ac.currentTime+wait;o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+d);a.gain.setValueAtTime(v,t);a.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(a).connect(ac.destination);o.start(t);o.stop(t+d)}
function hiss(f,d,v=.15,q=1){if(quiet())return;const s=ac.createBufferSource(),b=ac.createBiquadFilter(),a=ac.createGain(),t=ac.currentTime;s.buffer=noise;b.type='bandpass';b.Q.value=q;b.frequency.setValueAtTime(f,t);b.frequency.exponentialRampToValueAtTime(f*.4,t+d);a.gain.setValueAtTime(v,t);a.gain.exponentialRampToValueAtTime(.001,t+d);s.connect(b).connect(a).connect(ac.destination);s.start(t);s.stop(t+d)}
const tune=(n,d=.11)=>n.forEach((f,i)=>tone(f,f,.22,.13,'triangle',i*d));
const buzz=n=>{if(mode!=='demo')try{navigator.vibrate?.(n)}catch{}};

/* ---------- What happens when the sim says something happened ---------- */
const FX={
 round(){view.round()},
 go(){tone(660,880,.18,.12);say('Fire!',.6)},
 dodge(a){view.puff(a,5,'#ffffff',1.6);if(!a.side){hiss(1400,.13,.12);learn('dodge')}},
 duck(a){if(!a.side){hiss(700,.12,.12);learn('duck')}},
 fire({a,p}){tone(170+p*280,85,.24,.2);hiss(2200,.1,.08);if(!a.side)learn('fire')},
 block({c,q}){tone(150,65,.11,.24);hiss(500,.08,.12);view.burst(q,8,['#ffffff','#ffe2b5'],2)},
 break({c}){tone(110,40,.3,.26);hiss(900,.35,.25);view.burst({x:c.x,y:c.y,z:25},34,{books:['#ff5a45','#fff1d2','#23b0a6'],mug:['#ffffff','#ff6f9b','#5b2f1b'],tin:['#ff8a3c','#ffc933','#4c86ff'],notes:['#ffe066','#ff9dbb','#8fe3c9'],cube:['#ff5a45','#ffc933','#4c86ff'],train:['#ff5a45','#35cfa6','#ffc933'],duck:['#ffd02e','#ff8a2a'],marble:['#43d3ff','#ff7ab0','#ffffff'],popup:['#5ec8f0','#7ed36b','#ffe066'],tower:['#ff5a45','#4c86ff','#9b6bff']}[c.kind],3.6,.15);view.shake(.35)},
 hurt(a){tone(720,150,.18,.2,'square');hiss(1200,.16,.22);view.puff(a,26,null,4);view.shake(a.side?.3:.8);if(!a.side){buzz(60);flash('#ff2a1a')}else if(mode!=='demo')say(a.hits>=T.hits?'':'Hit!',.5);
  if(a.hits>=T.hits&&mode==='bot'&&!calm)slowT=.75;hud()},
 shield(a){tone(500,1200,.2,.16,'sine');view.puff(a,20,'#8fe9ff',4);if(!a.side)say('Blocked',.6);hud()},
 snap(a){tone(1200,120,.13,.24,'sawtooth');view.puff(a,16,'#ff4b3a',3.4);if(!a.side){say('Snap!',.7);buzz([30,40,30])}},
 quack({q}){tone(620,300,.09,.2,'sawtooth');tone(560,260,.12,.18,'sawtooth',.1);view.burst(q,6,['#ffd02e'],2)},
 glue(a){hiss(300,.2,.2,3);view.puff(a,10,'#f4f7ff',1.8);if(!a.side)say('Stuck!',.6)},
 boostUp(){tone(520,1040,.25,.09,'sine')},
 boost({a,kind,x}){tune([523,784,1046],.07);view.burst({x,y:MID,z:50},26,[view.BOOSTC[kind],'#ffffff'],3.4,.1);if(!a.side)say({triple:'Triple shot!',smash:'Smash shot!',shield:'Shield up!',tape:'Cover fixed!',rapid:'Rapid fire!'}[kind],.9);else if(mode!=='demo')say(foeName()+' got it',.7);hud()},
 touch({v}){view.puff(v,5,'#ffffff',1.5)},
 land({b,q}){view.land(b,q.x,q.y)},
 roundEnd(w){hud();w.side?tune([392,330,262],.15):tune([392,523,659,784]);if(!w.side)view.confetti();if(touch)touch.kind='wait'},
 next(){
  if(mode==='demo'){newRound();phase='play';return}
  if(Math.max(...wins)>=T.rounds)return finish();
  if(mode==='net')return;
  round=wins[0]+wins[1]+1;begin()}
};
fx=(n,d)=>FX[n]?.(d);
let slowT=0;
const foeName=()=>duel.name||'Bot';

/* ---------- Matches ---------- */
function begin(){newRound(mode==='net'?net.seed():undefined);if(touch)touch.kind='wait';phase='ready';phaseT=1.5;banner='Round '+round;view.cam('play');hud()}
function start(d){
 duel=d;mode=d.kind==='net'?'net':'bot';table=mode==='net'?'classic':TABLES[d.table]?d.table:'classic';botL=d.ai||LV.Medium;wins=[0,0];round=1;paused=false;clock=0;touch=null;speed=1;slowT=0;holdFire=!taught&&mode==='bot';
 newRound();me.band=gear.band;foe.band=d.band||'classic';view.setRoom(d.room||'day');view.chars(gear,d);view.cam('play',true);
 $('n0').textContent=gear.name;$('n1').textContent=d.name;screen('');begin()}
const pickRoom=()=>Object.keys(ROOMS)[Math.floor(rnd(0,Object.keys(ROOMS).length))];
function pickBotCol(){const cs=Object.keys(COLORS).filter(c=>c!==gear.col);return cs[Math.floor(Math.random()*cs.length)]||(gear.col==='pink'?'mint':'pink')}
const any=l=>l[Math.floor(Math.random()*l.length)];let desk=store.get('desk','surprise');
function quick(l){level=l;store.set('lv',l);start({kind:'quick',name:l+' bot',col:pickBotCol(),hat:['none','cap','headband'][Math.floor(Math.random()*3)],shape:any(Object.keys(SHAPES)),band:'classic',room:pickRoom(),table:TABLES[desk]?desk:any(Object.keys(TABLES)),ai:LV[l]})}
const ladder=i=>start({kind:'ladder',i,...LADDER[i]});
function finish(){
 const draw=wins[0]===wins[1],won=wins[0]>wins[1],score=`${wins[0]} rounds to ${wins[1]}`;let msg=won?`You beat ${foeName()}, ${score}.`:draw?'You both went down in the last round.':`${foeName()} won, ${wins[1]} rounds to ${wins[0]}.`,next=null,news='';
 if(duel.kind==='ladder'){if(won&&duel.i===beaten){beaten++;store.set('ladder',beaten);news=unlockedAt(beaten)}
  if(won&&duel.i<TOP-1)next=()=>ladder(duel.i+1);if(won&&duel.i===7)msg='You took the crown. But something is rattling in the top drawer.';if(won&&duel.i===TOP-1)msg='Every eraser on the desk, beaten. The whole ladder is yours.'}
 else if(duel.kind==='quick'){const r=store.get('rec',{});r[level]??=[0,0];r[level][won?0:1]++;store.set('rec',r)}
 else if(duel.kind==='net'&&!draw){const r=store.get('net',[0,0]);r[won?0:1]++;store.set('net',r)}
 won?tune([523,659,784,1046,1318]):tune([330,294,247,196],.17);
 phase='rest';banner='';for(const a of[me,foe])a.shield=a.duck=a.stun=a.safe=0;view.cam(won?'win':'lose');if(won)view.confetti();
 $('rt').textContent=draw?'Draw':won?(duel.kind==='ladder'&&duel.i===7?'New Gum King':duel.kind==='ladder'&&duel.i===TOP-1?'Desk legend':'You win'):foeName()+' wins';$('rm').textContent=msg;$('ru').textContent=news;$('ru').hidden=!news;
 $('rnext').hidden=!next;$('rnext').onclick=next;$('rnext').textContent=duel.kind==='ladder'&&duel.i===7?'Open the top drawer':'Next rival';$('ragain').textContent=duel.kind==='net'?'Rematch':'Play again';$('ragain').disabled=false;$('ragain').className=next?'soft':'go';screen('result')}
$('ragain').onclick=()=>{wake();if(duel.kind==='net'){net.rematch();$('ragain').textContent='Waiting for '+foeName();$('ragain').disabled=true}else duel.kind==='quick'?quick(level):start(duel)};
function unlockedAt(n){const a=[];for(const[k,v]of Object.entries(COLORS))if(v[4]===n)a.push(k+' color');for(const[k,v]of Object.entries(HATS))if(v===n)a.push(k);for(const[k,v]of Object.entries(SHAPES))if(v===n)a.push(k+' eraser');for(const b of Object.values(BANDS))if(b.need===n)a.push(b.name+' band');return a.length?'Unlocked: '+a.join(', '):''}
function toMenu(s='home'){if(net.room)net.leave();duel={kind:'demo'};mode='demo';phase='play';banner='';paused=false;touch=null;me.band='classic';table=rival().table||'classic';newRound();view.chars(gear,rival());view.setRoom(rival().room);screen(s)}

/* ---------- Screens ---------- */
const SCREENS=['home','ladder','quick','online','gear','result','pause'];
function screen(s){
 for(const k of SCREENS)$('s-'+k).hidden=k!==s;$('sheet').hidden=!s;$('hud').hidden=!(mode!=='demo'&&(!s||s==='pause'));
 if(s&&s!=='result'&&s!=='pause')view.cam(s==='gear'?'gear':'menu');if(s==='gear'){cancel(me);me.x=me.from=me.to=200}
 DRAW[s]?.();$('sheet').scrollTop=0}
const btn=(h,cls,on,dis)=>{const b=document.createElement('button');b.className=cls;if(typeof h==='string')b.textContent=h;else b.append(...h);b.onclick=()=>{wake();on()};b.disabled=!!dis;return b};
const el=(t,txt,cls)=>{const e=document.createElement(t);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e};
const swatch=c=>{const s=el('i',null,'sw');s.style.background=`linear-gradient(${COLORS[c][0]} 55%,${COLORS[c][2]} 55% 72%,${COLORS[c][3]} 72% 84%,${COLORS[c][2]} 84%)`;return s};
const DRAW={
 home(){const n=rival();$('hl').textContent=beaten>=TOP?'Ladder complete. Replay any rival':`Ladder: next up, ${n.name}`;$('hplay').textContent=beaten>=TOP?'Defend the crown':'Fight '+n.name},
 ladder(){$('lad').replaceChildren(...LADDER.flatMap((r,i)=>{const t=el('span',null,'tx');t.append(el('b',r.name),el('small',i>beaten?`Beat ${LADDER[i-1].name} first`:r.say));if(r.table&&i<=beaten)t.append(el('small',TABLES[r.table].name,'dk'));const b=btn([swatch(r.col),t,el('em',i<beaten?'Beaten':i===beaten?'Fight':'Locked')],'row'+(i===beaten?' now':''),()=>ladder(i),i>beaten);return i===8?[el('h3','The top drawer'),b]:[b]}));requestAnimationFrame(()=>$('lad').querySelector('.now')?.scrollIntoView({block:'center'}))},
 quick(){const r=store.get('rec',{});$('tb').replaceChildren(...[['surprise','Surprise me'],...Object.entries(TABLES).map(([k,v])=>[k,v.name])].map(([k,n])=>{const b=btn(n,'opt',()=>{desk=k;store.set('desk',k);DRAW.quick()});b.setAttribute('aria-pressed',desk===k);return b}));$('tt').textContent=TABLES[desk]?.tip||(desk==='surprise'?'A different desk every match.':'Books, mugs, tins and notes.');$('lvs').replaceChildren(...Object.keys(LV).map(k=>{const t=el('span',null,'tx');t.append(el('b',k),el('small',{Practice:'The bot dodges but never fires',Easy:'Slow reactions, wild aim',Medium:'A fair fight',Hard:'Fast hands, steady aim'}[k]));return btn([t,el('em',r[k]?`${r[k][0]} won, ${r[k][1]} lost`:'Play')],'row',()=>quick(k))}))},
 gear(){
  $('nm').value=gear.name;const save=()=>{store.set('gear',gear);view.chars(gear,rival());DRAW.gear()};
  const opts=(box,list,key,make)=>$(box).replaceChildren(...list.map(([k,need])=>{const lock=need>beaten,b=btn(make(k),'opt',()=>{gear[key]=k;save()},lock);b.setAttribute('aria-pressed',gear[key]===k);b.setAttribute('aria-label',k+(lock?`, unlocks after ${need} ladder wins`:''));return b}));
  opts('gc',Object.entries(COLORS).map(([k,v])=>[k,v[4]]),'col',k=>[swatch(k)]);
  const cap=k=>k[0].toUpperCase()+k.slice(1),named=(l,n)=>k=>[el('span',n||cap(k)),...(l[k]>beaten?[el('small',l[k]+' wins')]:[])];
  opts('gs',Object.entries(SHAPES),'shape',k=>named(SHAPES)(k));
  opts('gh',Object.entries(HATS),'hat',k=>named(HATS,k==='none'?'No hat':'')(k));
  opts('gb',Object.entries(BANDS).filter(b=>b[0]!=='smash').map(([k,v])=>[k,v.need]),'band',k=>{const t=el('span',null,'tx');t.append(el('b',BANDS[k].name),el('small',BANDS[k].need>beaten?`Beat ${LADDER[BANDS[k].need-1].name}`:BANDS[k].note));return[t]})},
 online(){netUI(net.state,netWhy)},
 pause(){$('pq').textContent=mode==='net'?'Leave duel':'Quit to menu';$('pt').textContent=mode==='net'?'Still live':'Paused';$('pm').textContent=mode==='net'?'Online duels keep going while this is open.':'The duel is waiting for you.'}
};
$('nm').oninput=()=>{gear.name=$('nm').value.trim().slice(0,12)||'Player';store.set('gear',gear)};
for(const b of document.querySelectorAll('[data-go]'))b.onclick=()=>{wake();if(b.dataset.go!=='online'&&net.room)net.leave();screen(b.dataset.go)};
$('hplay').onclick=()=>{wake();ladder(Math.min(beaten,TOP-1))};$('rmenu').onclick=()=>toMenu(duel.kind==='ladder'?'ladder':duel.kind==='net'?'online':'home');
$('pgo').onclick=()=>pause(false);$('pq').onclick=()=>toMenu(duel.kind==='net'?'online':'home');$('bpause').onclick=()=>pause(true);
function pause(v){if(phase==='rest'||mode==='demo')return;paused=v&&mode!=='net';if(v){touch=null;cancel(me)}screen(v?'pause':'')}
function mute(){$('bsnd').setAttribute('aria-pressed',sound);$('wave').style.display=sound?'':'none';$('mute').style.display=sound?'none':''}
$('bsnd').onclick=()=>{sound=!sound;store.set('snd',sound);wake();mute()};

/* ---------- Online screen ---------- */
let netWhy='';
function inviteUrl(code){const u=new URL(location.href);u.search='';u.hash='';if(code)u.searchParams.set('code',String(code).toUpperCase());return u.href}
async function shareInvite(code){
 const url=inviteUrl(code),title='Rubber band war',text=code?`Duel me in Rubber band war. Code ${String(code).toUpperCase()}`:'Play Rubber band war with me.';
 try{if(navigator.share){await navigator.share({title,text,url});return true}}catch(e){if(e&&e.name==='AbortError')return false}
 try{await navigator.clipboard.writeText(url)}catch{const i=document.createElement('input');i.value=url;document.body.append(i);i.select();document.execCommand('copy');i.remove()}
 return true}
function flashShare(okId,btn){if(!okId)return;const el=$(okId);if(!el)return;el.hidden=false;if(btn)btn.textContent='Copied';setTimeout(()=>{el.hidden=true;if(btn)btn.textContent=btn.id==='hshare'?'Share':'Share invite link'},1800)}
function openInvite(code){screen('online');$('code').value=String(code).toUpperCase();net.joinGame(code)}
function netUI(s,why){
 const box=$('nb'),r=store.get('net',[0,0]);$('nr').textContent=r[0]+r[1]?`Online record: ${r[0]} won, ${r[1]} lost`:'';
 const stop=()=>btn('Cancel','soft',()=>net.leave());$('codeform').hidden=!(s==='idle'||s==='fail'||s==='gone');
 const T1={off:'Connecting…',none:why==='asleep'?'Online duels are asleep right now: the duel server is off. The ladder and bots still work.':'Online duels could not reach the game server. The ladder and bots still work.',search:'Looking for an opponent. Anyone on Quick match can pair with you.',opening:'Opening a duel…',joining:why||'Joining…',hosting:'Tell your friend this code, or send the invite link:',matched:'Opponent found!',fail:why,gone:'Your opponent left.'}[s]??'Quick match pairs you with anyone here now. Or start a private duel and share the code or invite link.';
 $('nt').textContent=T1;$('ncode').hidden=s!=='hosting';$('ncode').textContent=net.code.toUpperCase();$('nshare').hidden=s!=='hosting';
 box.replaceChildren(...(s==='none'?[btn('Look again','go',()=>net.init())]:['idle','fail','gone'].includes(s)?[btn('Quick match','go',()=>net.quickMatch()),btn('Create private duel','soft',()=>net.hostGame(false))]:['search','opening','joining','hosting'].includes(s)?[stop()]:[]))}
net.on=(s,why='')=>{
 if(s==='lobby')return;netWhy=why;
 if(s==='matched'){round=1;start({kind:'net',room:Object.keys(ROOMS)[hash(net.code)%3],...net.info});return}
 if(s==='gone'&&mode==='net'){toMenu('online');net.state='gone';netUI('gone');return}
 if(!$('s-online').hidden)netUI(s,why)};
$('codeform').onsubmit=e=>{e.preventDefault();wake();const c=$('code').value.trim().toLowerCase();if(/^[a-z0-9]{4}$/.test(c))net.joinGame(c);else netUI('fail','Codes have 4 letters or numbers.')};
$('hshare').onclick=async()=>{wake();if(await shareInvite())flashShare(null,$('hshare'))};
$('nsharebtn').onclick=async()=>{wake();if(await shareInvite(net.code))flashShare('nshareok',$('nsharebtn'))};
setInterval(()=>{net.poll();
 if(mode==='net'&&net.room)net.push(true)},250);

/* ---------- One thumb: flick or pull ---------- */
const local=e=>({x:e.clientX/u,y:e.clientY/u}),live=()=>mode!=='demo'&&phase!=='rest'&&!paused&&$('sheet').hidden;
const anchor=(q,id,kind='new')=>({id,x0:q.x,y0:q.y,x:q.x,y:q.y,t0:performance.now(),kind});
pad.addEventListener('pointerdown',e=>{if(!live()||touch)return;e.preventDefault();try{pad.setPointerCapture(e.pointerId)}catch{}touch=anchor(local(e),e.pointerId)});
pad.addEventListener('pointermove',e=>{
 if(!touch||e.pointerId!==touch.id)return;const q=local(e);touch.x=q.x;touch.y=q.y;
 const dx=q.x-touch.x0,dy=q.y-touch.y0,age=performance.now()-touch.t0;
 // A sideways flick fires at once, before the finger lifts. A pull always starts downward.
 if(touch.kind==='new'&&age<T.flickMs&&Math.abs(dx)>T.sidePx&&Math.abs(dx)>1.25*Math.abs(dy)){dodge(me,Math.sign(dx));touch.kind='spent';touch.t0=performance.now()}});
function up(e){
 if(!touch||e.pointerId!==touch.id)return;const k=touch,dx=k.x-k.x0,dy=k.y-k.y0,age=performance.now()-k.t0;touch=null;
 if(e.type==='pointercancel'||!live())return cancel(me);
 if(k.kind==='pull'){if(me.aim)fire(me)}
 else if(k.kind==='new'&&age<T.flickMs+40&&Math.hypot(dx,dy)>T.flickPx){if(Math.abs(dx)>Math.abs(dy))dodge(me,Math.sign(dx));else if(dy>0)duck(me)}}
pad.addEventListener('pointerup',up);pad.addEventListener('pointercancel',up);document.addEventListener('contextmenu',e=>e.preventDefault());
function thumb(){
 if(!touch||mode==='demo')return;const k=touch,age=performance.now()-k.t0;
 if(k.kind==='spent'&&age>170)touch=anchor(k,k.id);
 else if(k.kind==='wait'){if(phase==='play')touch=anchor(k,k.id)}
 else if(k.kind==='new'&&age>T.flickMs)k.kind='pull';
 if(touch.kind==='pull'){
  if(me.stun>0){touch.kind='stunned';return}
  const dx=k.x-k.x0,dy=k.y-k.y0,d=Math.hypot(dx,dy);
  if(d<T.pullMin||dy<0)cancel(me);else aim(me,me.x-dx*T.aimGain,clamp((d-T.pullMin)/(T.pullMax-T.pullMin),0,1))}
 else if(touch.kind==='stunned'&&me.stun<=0)touch=anchor(k,k.id)}
function learn(k){if(mode==='demo')return;did[k]=1;if(did.dodge&&did.fire&&did.duck){holdFire=false;if(!taught){taught=1;store.set('taught',1);say('Now duel!',1)}}}
let keyCharge=null;
const fireKey=k=>k===' '||k==='Enter'||k==='ArrowUp';
addEventListener('keydown',e=>{if(e.target.tagName==='INPUT')return;if(e.key==='Escape'&&mode!=='demo'&&phase!=='rest')return pause($('sheet').hidden);if(!live())return;
 if(e.key==='ArrowLeft'){if(keyCharge)keyCharge.tx=clamp(keyCharge.tx-28,-40,440);else if(!e.repeat)dodge(me,-1)}
 else if(e.key==='ArrowRight'){if(keyCharge)keyCharge.tx=clamp(keyCharge.tx+28,-40,440);else if(!e.repeat)dodge(me,1)}
 else if(e.key==='ArrowDown'){if(!e.repeat)duck(me)}
 else if(fireKey(e.key)){if(!keyCharge)keyCharge={t0:performance.now(),tx:foe.x}}
 else return;e.preventDefault()});
addEventListener('keyup',e=>{if(!keyCharge||!fireKey(e.key))return;if(me.aim)fire(me);else cancel(me);keyCharge=null});
function keyThumb(){if(!keyCharge||!live()||phase!=='play')return;if(me.stun>0){cancel(me);return}const p=clamp((performance.now()-keyCharge.t0)/700,.18,1);aim(me,keyCharge.tx,p)}

/* ---------- HUD and thumb pad ---------- */
let sayT=0;
function say(s,d){if(mode==='demo'||!s)return;$('say').textContent=s;$('say').className='';void $('say').offsetWidth;$('say').className='pop';sayT=d}
function flash(c){const f=$('flash');f.style.background=`radial-gradient(#0000 45%,${c}99)`;f.className='';void f.offsetWidth;f.className='on'}
const pips=(n,h,s,w)=>{let o='';for(let i=0;i<T.hits;i++)o+=`<i class="${i<T.hits-h?'on':''}"></i>`;for(let i=0;i<T.rounds;i++)o+=`<svg viewBox="0 0 20 20" class="${i<w?'on':''}"><path d="M10 1l2.7 5.8 6.3.8-4.6 4.3 1.2 6.3L10 15.1l-5.6 3.1 1.2-6.3L1 7.6l6.3-.8z"/></svg>`;$('p'+n).innerHTML=o};
function hud(){if(mode==='demo')return;pips(0,me.hits,0,wins[0]);pips(1,foe.hits,1,wins[1]);$('hud').style.setProperty('--a',COLORS[gear.col][0]);$('hud').style.setProperty('--b',COLORS[duel.col]?.[0]||'#fc3')}
function drawPad(){
 const d=pad.width/innerWidth;g2.setTransform(1,0,0,1,0,0);g2.clearRect(0,0,pad.width,pad.height);if(!live()&&!(mode==='net'&&phase!=='rest'))return;if(!$('sheet').hidden)return;
 g2.setTransform(d*u,0,0,d*u,0,0);const g=g2,k=touch&&phase==='play'?touch:null,bx=k?k.x0:W/2,by=k?k.y0:H-84;
 let dx=k?k.x-k.x0:0,dy=k?k.y-k.y0:0;const l=Math.hypot(dx,dy)||1,m=Math.min(l,T.pullMax);dx=dx/l*m;dy=dy/l*m;
 const line=(c,w)=>{g.strokeStyle=c;g.lineWidth=w;g.lineCap=g.lineJoin='round';g.stroke()},heat=me.heat;
 g.globalAlpha=k?1:.8;
 g.beginPath();g.arc(bx,by,58,0,7);g.fillStyle='#0a154055';g.fill();
 if(k&&me.aim){const a=Math.atan2(dy,dx);g.beginPath();g.arc(bx,by,T.pullMax+16,a-.7,a+.7);line('#ffffff66',7);g.beginPath();g.arc(bx,by,T.pullMax+16,a-.7*me.aim.p,a+.7*me.aim.p);line('#fff',7);if(heat>.02){g.beginPath();g.arc(bx,by,T.pullMax+16,a-.7*heat,a+.7*heat);line('#ff3a20',7)}}
 const j=heat>.55&&!calm?Math.sin(clock*75)*heat*3:0,c=me.stun>0?'#8a90a8':`rgb(255,${Math.round(lerp(236,58,heat))},${Math.round(lerp(200,32,heat))})`;
 for(const s of[-1,1]){g.beginPath();g.moveTo(bx+s*44,by-4);g.lineTo(bx+s*44,by+12);line('#ffffff',11)}
 g.beginPath();g.moveTo(bx-44,by-4);g.lineTo(bx+dx+j,by+dy+(k?0:5));g.lineTo(bx+44,by-4);line(c,7);
 const q=g.createRadialGradient(bx+dx-6,by+dy-8,2,bx+dx,by+dy,23);q.addColorStop(0,'#fff');q.addColorStop(.35,me.stun>0?'#b8bdd0':COLORS[gear.col][0]);q.addColorStop(1,me.stun>0?'#8a90a8':COLORS[gear.col][1]);
 g.beginPath();g.arc(bx+dx+j,by+dy,22,0,7);g.fillStyle=q;g.fill();g.globalAlpha=1}
function hint(){
 let s='';if(phase==='ready'&&round===1&&mode==='bot'&&$('sheet').hidden)s=TABLES[table].tip;else if(live()&&phase==='play'){if(me.stun>0)s='Band snapped! Hang on';else if(!taught&&!touch&&!keyCharge)s=!did.dodge?'Flick left or right to dodge':!did.fire?'Pull down, hold, then let go to fire':'Quick flick down to duck';else if(boost&&boost.age<3.5&&boost.n===0&&duel.kind!=='net'&&!touch)s='Shoot the floating boost to grab it';else if(!touch&&!keyCharge&&taught)s='Arrows dodge and duck. Hold Space to fire'}
 if($('hint').textContent!==s){$('hint').textContent=s;$('hint').hidden=!s}
 const wd=mode!=='demo'&&$('sheet').hidden&&TABLES[table].wind;if($('wind').hidden!==!wd)$('wind').hidden=!wd;if(wd){const w=windNow()/wd;$('wa').style.transform=`scaleX(${w<0?-1:1}) scale(${.55+Math.abs(w)*.6})`;$('wa').style.opacity=.35+Math.abs(w)*.65}
 const b=phase==='ready'||phase==='over'?banner:'';if($('ban').textContent!==b){$('ban').textContent=b;$('ban').hidden=!b}
 const bo=me.boost?{triple:'Triple shot ready',smash:'Smash shot ready'}[me.boost]:me.rapid>0?'Rapid fire':me.shield?'Shield up':'';if($('boo').textContent!==bo){$('boo').textContent=bo;$('boo').hidden=!bo;$('boo').style.background=view.BOOSTC[me.boost||(me.rapid>0?'rapid':'shield')]}}

/* ---------- Loop ---------- */
function size(){view.size();const d=Math.min(devicePixelRatio||1,2);pad.width=innerWidth*d;pad.height=innerHeight*d;u=clamp(Math.min(innerWidth/390,innerHeight/680),.8,1.35);W=innerWidth/u;H=innerHeight/u}
addEventListener('resize',size);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='bot'&&!paused&&phase!=='rest')pause(true);if(!document.hidden&&mode==='net')net.resume()});
addEventListener('pageshow',()=>{if(mode==='net')net.resume()});
let last=performance.now(),acc=0;
function advance(real){
 slowT=Math.max(0,slowT-real);speed=slowT>0?.3:1;if(!paused)acc+=real*speed;
 let steps=0;while(acc>=DT&&steps<90){thumb();keyThumb();if(phase!=='rest'&&!(mode==='demo'&&!$('s-gear').hidden))step(DT);acc-=DT;steps++}
 if(steps>=90)acc=0;
 if(mode==='net')net.push();sayT-=real;if(sayT<0&&$('say').textContent)$('say').textContent=''}
function frame(n){let real=(n-last)/1000;last=n;if(!(real>0))real=0;if(real>.5)real=.5;advance(real);view.render(paused?0:real*speed,real);drawPad();hint();requestAnimationFrame(frame)}
size();newRound();toMenu();mute();$('load').remove();requestAnimationFrame(frame);net.init();
if(new URLSearchParams(location.search).has('test'))window.RBW={
 get mode(){return mode},get phase(){return phase},get round(){return round},get wins(){return wins.slice()},
 get me(){return me},get foe(){return foe},get boost(){return boost},get covers(){return covers.map(c=>c.hp)},
 get bands(){return bands.length},get table(){return table},ladder,get duel(){return duel},get gear(){return gear},get clock(){return clock},
 get taught(){return taught},dodge,duck,aim,fire,start,quick,finish,pause,toMenu,screen,
 get net(){return net},
 recordPractice(won){const r=store.get('rec',{});r.Practice??=[0,0];r.Practice[won?0:1]++;store.set('rec',r);return r.Practice},
 setHits(who,n){(who==='foe'?foe:me).hits=n},
 koSelf(){me.hits=T.hits;if(mode==='net')net.reportKO();endRound(foe)},
 forceWin(){wins=[2,0];finish()},
 forceLoss(){wins=[0,2];finish()}
};
