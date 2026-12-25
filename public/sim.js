// Rules of the duel. No drawing and no sound in here: it reports what happened through fx(name, data).
const lerp=(a,b,t)=>a+(b-a)*t,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),rnd=(a,b)=>a+Math.random()*(b-a);
const T={ // tuning: every number that sets the feel
 flickMs:210,flickPx:20,sidePx:24,pullMin:26,pullMax:112,aimGain:2.5,
 dash:94,dashT:.19,dashCd:.3,duckT:.6,reload:.42,stun:1.5,snapT:1.25,safe:1.1,
 slow:1.2,fast:.56,high:150,low:24,hitW:25,stand:54,crouch:26,hits:3,rounds:2,boostFirst:5,boostNext:8
};
const PY=550,EY=130,MID=(PY+EY)/2,DT=1/120;
const BANDS={ // tm flight time, w hit width, dmg against cover, heat how fast it overheats
 classic:{name:'Classic',tm:1,w:0,dmg:1,heat:1,need:0,note:'Balanced'},
 thick:{name:'Thick',tm:1.16,w:7,dmg:2,heat:.8,need:2,note:'Slower and wider, wrecks cover'},
 zip:{name:'Zip',tm:.84,w:-5,dmg:1,heat:1.4,need:4,note:'Fast and thin, snaps sooner'},
 curl:{name:'Curl',tm:1.04,w:-2,dmg:1,heat:1.05,need:10,bend:62,note:'Bends around cover'},
 gum:{name:'Gum',tm:1.1,w:2,dmg:1,heat:1.1,need:13,note:'A hit glues their feet for a second'},
 smash:{name:'Smash',tm:.95,w:9,dmg:99,heat:1}
};
const KIND={books:{w:86,h:56,hp:4},mug:{w:62,h:60,hp:4},tin:{w:70,h:48,hp:3},notes:{w:74,h:44,hp:3},
 // the middle of the desk is where bands fly highest, so anything there has to be 65 or taller to stop a flat shot
 cube:{w:68,h:68,hp:5},train:{w:122,h:72,hp:7},duck:{w:70,h:76,hp:5,bounce:true},popup:{w:74,h:82,hp:3},marble:{w:56,h:66,hp:3},tower:{w:54,h:116,hp:5}};
const CLASSIC=['books','mug','tin','notes']; // online duels only use these, in this order: both phones build the desk from the same seed
const BOOSTS=['triple','smash','shield'],SOLO_BOOSTS=[...BOOSTS,'tape','rapid']; // the duel server only knows the first three
/* ---- desks. Every layout looks the same from both ends. add(kind,x,row,extra); k is a shuffled list of plain cover, f is -1 or 1 ---- */
const sides=(add,k,f)=>{add(k[0],200-94*f,0);add(k[1],200+100*f,0);add(k[0],200+94*f,2);add(k[1],200-100*f,2)};
const pair=(add,kind,x)=>{add(kind,x,0);add(kind,400-x,2)};
const TABLES={
 classic:{name:'Classic desk',tip:'',build(add,k,f){sides(add,k,f);add(k[2],200,1)}},
 train:{name:'Toy train',tip:'The train blocks shots. Time yours to miss it.',build(add,k,f){sides(add,k,f);add('train',200,1,{mv:{a:110,s:1.05}})}},
 pond:{name:'Duck pond',tip:'Rubber ducks bounce bands back at whoever fired.',build(add,k,f){pair(add,k[0],200-104*f);add('duck',146,1);add('duck',254,1)}},
 windy:{name:'Fan on',tip:'The fan pushes bands sideways. Slow lobs drift most.',wind:58,build(add,k,f){pair(add,k[0],200-96*f);pair(add,k[1],200+100*f);add('cube',200,1)}},
 popup:{name:'Pop-up book',tip:'Cover pops up and folds flat. Fire when it drops.',build(add,k,f){pair(add,k[0],200-100*f);for(const i of[0,1,2])add('popup',108+92*i,1,{pop:[0,1.9,0][i]})}},
 marbles:{name:'Marble run',tip:'Marbles roll both ways across the middle.',build(add,k,f){pair(add,k[0],200-98*f);for(let i=0;i<2;i++){add('marble',0,1,{y:MID-36,roll:{s:88*f,p:i*240}});add('marble',400,1,{y:MID+36,roll:{s:-88*f,p:i*240}})}}},
 skyline:{name:'Block towers',tip:'Too tall for a flat shot. Lob it over or go around.',build(add,k,f){add('tower',128,1);add('tower',272,1);add('notes',200,1);pair(add,k[0],200-60*f)}},
 glue:{name:'Glue spill',tip:'Stand in glue and your next dodge is slow to come back.',glue:[118,282],build(add,k,f){pair(add,k[0],200-94*f);pair(add,k[1],200+100*f)}},
 drawer:{name:'Bottom drawer',tip:'Train, ducks and fan, all at once. Good luck.',wind:40,build(add,k,f){pair(add,'duck',200-102*f);pair(add,k[0],200+98*f);add('train',200,1,{mv:{a:110,s:1.35}})}}};
const LV={
 Practice:{react:.6,dodge:.25,err:60,think:[1,2],hold:[1,1.4],passive:true},
 Easy:{react:.5,dodge:.3,err:48,think:[1,1.9],hold:[.8,1.2]},
 Medium:{react:.32,dodge:.55,err:28,think:[.55,1.2],hold:[.55,.95]},
 Hard:{react:.2,dodge:.78,err:14,think:[.25,.75],hold:[.42,.7]}};
const mix=(k,o={})=>{const a=k<.5?LV.Easy:LV.Medium,b=k<.5?LV.Medium:LV.Hard,t=k<.5?k*2:k*2-1,m=(x,y)=>Array.isArray(x)?x.map((v,i)=>lerp(v,y[i],t)):lerp(x,y,t);
 return{react:m(a.react,b.react),dodge:m(a.dodge,b.dodge),err:m(a.err,b.err),think:m(a.think,b.think),hold:m(a.hold,b.hold),...o}};
const LADDER=[
 {name:'Nib',col:'yellow',hat:'none',band:'classic',room:'day',ai:mix(0),say:'Slow to react. A good first win.'},
 {name:'Smudge',col:'charcoal',hat:'headband',band:'classic',room:'day',ai:mix(.15,{lob:.9}),say:'Loves high lobs. Watch the ground ring.'},
 {name:'Staples',col:'orange',hat:'cap',band:'thick',room:'dusk',ai:mix(.28),say:'Thick bands that chew through cover.'},
 {name:'Inky',col:'blue',hat:'headband',band:'classic',room:'night',ai:mix(.42,{move:.7}),say:'Never stands still.'},
 {name:'Zipper',col:'mint',hat:'cap',band:'zip',room:'dusk',ai:mix(.55,{flat:.9}),say:'Fast, flat shots. Get ready to duck.'},
 {name:'Clip',col:'violet',hat:'party',band:'classic',room:'day',ai:mix(.68,{boost:.85}),say:'Always goes for the boosts.'},
 {name:'Mallet',col:'orange',hat:'headband',band:'thick',room:'night',ai:mix(.8),say:'Your cover will not last.'},
 {name:'Gum King',col:'gold',hat:'crown',band:'classic',room:'night',ai:mix(1,{react:.17,dodge:.84,err:10,boost:.5}),say:'Nobody has the crown but him. For now.'},
 // The top drawer: new desks, new tricks
 {name:'Crumbs',col:'orange',hat:'chef',shape:'cookie',band:'classic',room:'snow',table:'train',ai:mix(.6),say:'Times every shot to the toy train.'},
 {name:'Puddles',col:'yellow',hat:'none',shape:'heart',band:'classic',room:'day',table:'pond',ai:mix(.66,{move:.6}),say:'Hit a duck and your band comes back.'},
 {name:'Gusty',col:'frost',hat:'propeller',shape:'ghost',band:'zip',room:'dusk',table:'windy',ai:mix(.72),say:'Turned the fan on. Bands drift.'},
 {name:'Rex',col:'lime',hat:'viking',shape:'dino',band:'thick',room:'arcade',table:'popup',ai:mix(.78),say:'Stomps cover flat, then pops up.'},
 {name:'Berry',col:'pink',hat:'party',shape:'strawberry',band:'curl',room:'snow',table:'marbles',ai:mix(.84),say:'Curls shots around everything.'},
 {name:'Bolt',col:'charcoal',hat:'cap',shape:'robot',band:'zip',room:'arcade',table:'skyline',ai:mix(.9,{lob:.6}),say:'Hides behind towers. Fast hands.'},
 {name:'Goo',col:'mint',hat:'none',shape:'star',band:'gum',room:'dusk',table:'glue',ai:mix(.96),say:'One hit and your feet stick.'},
 {name:'Prof. Stub',col:'prism',hat:'wizard',shape:'rocket',band:'curl',room:'arcade',table:'drawer',ai:mix(1,{react:.16,dodge:.86,err:9,boost:.6}),say:'Worn down to a nub by a thousand wins.'}];

let fx=()=>{};
let me,foe,bands=[],covers=[],boost=null,rng=Math.random;
let table='classic',mode='demo',phase='play',phaseT=0,banner='',wins=[0,0],round=1,clock=0,roundT=0,boostT=0,boostN=0,holdFire=false,botL=LV.Medium;
const mulberry=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0};
const actor=(side,band)=>({side,band,x:200,from:200,to:200,dash:1,cd:0,duck:0,reload:0,stun:0,heat:0,safe:0,hurt:0,hits:0,aim:null,vx:0,boost:null,shield:0,rapid:0,shots:0,ai:{t:rnd(.6,1.2),st:'idle',move:0}});
const rowY=r=>[EY+66,MID,PY-70][r];
function newRound(seed=Math.random()*1e9){
 rng=mulberry(seed);
 me=actor(0,me?.band||'classic');foe=actor(1,foe?.band||'classic');bands=[];covers=[];boost=null;boostT=T.boostFirst;boostN=0;roundT=0;
 // Same layout when the desk is turned around, so both online players get a fair table. Slots 0-2 and 1-3 are opposite pairs.
 const net1=mode==='net',k=net1||table==='classic'?[...CLASSIC]:[...CLASSIC,'cube'];if(net1)table='classic';for(let i=k.length-1;i;i--){const j=Math.floor(rng()*(i+1));[k[i],k[j]]=[k[j],k[i]]}
 const f=rng()<.5?-1:1,add=(kind,x,row,o={})=>covers.push({kind,x,x0:x,row,y:rowY(row),...KIND[kind],full:KIND[kind].h,max:KIND[kind].hp,j:0,id:covers.length,...o});
 TABLES[table].build(add,k,f);moveCovers();
 fx('round')}
// Moving cover: where it is depends only on the clock.
function moveCovers(){for(const c of covers){
 if(c.mv)c.x=c.x0+Math.sin(clock*c.mv.s)*c.mv.a;
 if(c.roll){const t=(clock*c.roll.s+(c.roll.s<0?-1:1)*c.roll.p)%480;c.x=(t<0?t+480:t)-40}
 if(c.pop!=null){const t=(clock+c.pop)%3.8;c.h=c.full*clamp(t<2.1?t/.22:1-(t-2.1)/.22,0,1)}}}
const windNow=()=>TABLES[table].wind?Math.sin(clock*.75)*TABLES[table].wind:0;
const inGlue=a=>!!TABLES[table].glue?.some(x=>Math.abs(a.x-x)<36);
const yOf=a=>a.side?EY:PY,other=a=>a.side?me:foe;
const free=a=>phase==='play'&&a.stun<=0;
/* ---- the commands: thumb, keyboard and bot all use these ---- */
function dodge(a,d){
 if(!free(a)||a.aim||a.cd>0||a.duck>0)return false;
 const to=clamp(a.x+d*T.dash,42,358);if(Math.abs(to-a.x)<8)return false;
 const stuck=inGlue(a);a.from=a.x;a.to=to;a.dash=0;a.cd=T.dashCd+(stuck?.6:0);fx('dodge',a);if(stuck)fx('glue',a);return true}
function duck(a){if(!free(a)||a.aim||a.dash<1||a.duck>0)return false;a.duck=T.duckT;fx('duck',a);return true}
function aim(a,tx,p){if(!free(a)||a.reload>0||a.duck>0||a.dash<1)return false;if(!a.aim)a.heat=0;a.aim={tx:clamp(tx,-40,440),p};return true}
function cancel(a){a.aim=null;a.heat=0}
function fire(a){
 if(!a.aim||!free(a))return cancel(a);
 const{tx,p}=a.aim,k=a.boost==='smash'?'smash':a.band,n=a.boost==='triple'?[-52,0,52]:[0];a.boost=null;
 for(const o of n){const b=shot(a,tx+o,p,k);bands.push(b);if(mode==='net')net.sendShot(b)}
 cancel(a);a.reload=a.rapid>0?.1:T.reload;fx('fire',{a,p})}
function reportLocalKO(){if(mode==='net')net.reportKO()}
/* ---- flight: position depends only on time since release ---- */
// bend: a curl band swings out and comes back. dr: how far the fan carries it by the time it arrives.
const shot=(a,tx,p,k=a.band)=>{const time=lerp(T.slow,T.fast,p)*BANDS[k].tm;return{side:a.side,x0:a.x,y0:yOf(a),tx,ty:yOf(other(a)),p,k,t:0,T:time,bend:(BANDS[k].bend||0)*(tx>=a.x?1:-1),dr:windNow()*time,spin:rnd(0,6),done:false}};
const landX=b=>b.tx+(b.dr||0);
const at=(b,s)=>({x:lerp(b.x0,b.tx,s)+(b.bend?b.bend*Math.sin(Math.PI*Math.min(1,s)):0)+(b.dr||0)*s*s,y:lerp(b.y0,b.ty,s),z:30+(lerp(6,33,b.p)-30)*s+4*lerp(T.high,T.low,b.p)*s*(1-s)});
const cross=(y,a,b)=>(a-y)*(b-y)<=0&&a!==b;
const hitsCover=(q0,q1)=>covers.find(c=>c.hp>0&&cross(c.y,q0.y,q1.y)&&Math.abs(q1.x-c.x)<c.w/2+4&&q1.z<c.h);
function blockedAt(b,upto=1){let q=at(b,0);for(let i=1;i<=50*upto;i++){const n=at(b,i/50);if(hitsCover(q,n))return i/50;q=n}return 0}

// A rubber duck sends the band back to where it was fired from.
function bounceBack(b,c){const d=b.side?-1:1;return{...b,side:b.side?0:1,x0:c.x,y0:c.y+d*5,tx:b.x0,ty:b.y0,p:.7,k:'classic',t:0,T:.62,bend:0,dr:0,see:undefined,will:undefined,done:false,bounced:true}}
function hurt(a){
 if(a.shield){a.shield=0;a.safe=.5;fx('shield',a);return}
 a.hits++;a.safe=T.safe;a.hurt=.55;cancel(a);fx('hurt',a);
 if(a.hits>=T.hits){if(mode==='net'&&!a.side)reportLocalKO();endRound(other(a))}}
function endRound(w){
 if(phase!=='play')return;
 phase='over';phaseT=mode==='demo'?1.6:2.1;
 if(mode==='demo')return;
 if(mode==='net'){banner='';return}
 wins[w.side]++;banner=w.side?'Round lost':'Round won';fx('roundEnd',w)}
function stepActor(a,dt){
 for(const k of['cd','duck','reload','stun','safe','hurt','rapid'])a[k]=Math.max(0,a[k]-dt);
 const px=a.x;
 if(a.dash<1){a.dash=Math.min(1,a.dash+dt/T.dashT);a.x=lerp(a.from,a.to,1-(1-a.dash)**2)}
 a.vx=(a.x-px)/dt;
 if(a.aim&&!(a.side&&mode==='net')){a.heat+=dt*a.aim.p**2/T.snapT*BANDS[a.band].heat;
  if(a.heat>=1){cancel(a);a.stun=T.stun;fx('snap',a)}}}
function bot(a,L,dt){
 const s=a.ai,f=other(a);if(!free(a)){s.st='idle';s.t=.3;return}
 for(const b of bands){
  if(b.side===a.side||b.done)continue;
  if(b.see===undefined){b.see=b.t+L.react*rnd(.8,1.25);b.will=Math.random()<L.dodge}
  if(b.will&&b.t>=b.see&&Math.abs(landX(b)-a.x)<T.hitW+12){
   b.will=false;if(a.aim)cancel(a);s.st='idle';s.t=rnd(.2,.5);
   if(!(b.p>.8&&Math.random()<.5&&duck(a))){let d=a.x>=landX(b)?1:-1;if(a.x+d*60<42||a.x+d*60>358)d=-d;dodge(a,d)}}}
 s.t-=dt;
 if(s.st==='idle'){
  if(s.t>0)return;
  if(s.move<2&&Math.random()<(L.move??.42)){s.move++;dodge(a,a.x<110?1:a.x>290?-1:Math.random()<.5?1:-1);s.t=rnd(.3,.6);return}
  if(L.passive||holdFire){s.move=0;s.t=.6;return}
  s.move=0;const flat=[.97,.85],lob=[.55,.4,.28],r=Math.random();
  const ps=(r<(L.lob||0)?[...lob,...flat]:r<(L.flat||0)?[...flat,...lob]:[...flat,...lob].sort(()=>Math.random()-.5));
  s.grab=boost&&Math.random()<(L.boost??.3)&&!blockedAt(shot(a,2*boost.x-a.x,.92),.5);
  s.p=s.grab?.92:ps.find(p=>!blockedAt(shot(a,f.x,p)))??.3;
  s.st='pull';s.len=s.t=rnd(...L.hold);s.err=rnd(-1,1)*L.err;
 }else{
  const k=clamp(1-s.t/s.len,0,1),p=lerp(.15,s.p,Math.min(1,k*1.5)),tx=(s.grab&&boost?2*boost.x-a.x:f.x+s.err+f.vx*.12)-windNow()*.65;
  if(!aim(a,tx,p)){if(!a.aim&&s.t<-.6)s.st='idle';return}
  if(s.t<=0){fire(a);s.st='idle';s.t=rnd(...L.think)}}}
const pickBoost=()=>{const l=table==='classic'?BOOSTS:SOLO_BOOSTS;return l[Math.floor(rng()*l.length)]};
function giveBoost(o,kind){
 if(kind==='shield')o.shield=1;else if(kind==='rapid')o.rapid=5;
 else if(kind==='tape'){for(const c of covers)if(c.row===(o.side?0:2)&&!c.mv){c.hp=c.max;c.j=.3}}
 else o.boost=kind}
function stepBoost(dt){
 if(phase!=='play'||mode==='demo')return;roundT+=dt;
 if(mode==='net'){if(boost)boost.age+=dt;return}
 if(!boost&&(boostT-=dt)<=0){boost={x:rng()<.5?96:304,kind:pickBoost(),age:0,n:boostN++};fx('boostUp')}
 if(boost)boost.age+=dt}
function step(dt){
 clock+=dt;
 if(phase==='ready'&&(phaseT-=dt)<=0){phase='play';banner='';fx('go')}
 if(phase==='over'&&(phaseT-=dt)<=0){phaseT=99;if(mode==='net'&&Math.max(...wins)<T.rounds)net.requestNext();return fx('next')}
 if(mode==='demo')bot(me,LV.Medium,dt);
 if(mode==='net')net.pull(dt);else bot(foe,mode==='demo'?LV.Medium:botL,dt);
 moveCovers();stepActor(me,dt);stepActor(foe,dt);stepBoost(dt);
 for(const b of bands){
  const K=BANDS[b.k],q0=at(b,b.t/b.T);b.t+=dt;const q=at(b,b.t/b.T),v=b.side?me:foe,c=hitsCover(q0,q);
  if(boost&&cross(MID,q0.y,q.y)&&Math.abs(q.x-boost.x)<32&&Math.abs(q.z-50)<32){
   if(mode==='net'){if(!b.side)net.claimBoost(boost.n)}
   else{const o=b.side?foe:me;giveBoost(o,boost.kind);fx('boost',{a:o,kind:boost.kind,x:boost.x});boost=null;boostT=T.boostNext}}
  if(c){c.hp=Math.max(0,c.hp-K.dmg);c.j=.3;fx(c.hp?'block':'break',{c,q,b});if(c.bounce&&b.k!=='smash'&&!b.bounced){b.done=true;bands.push(bounceBack(b,c));fx('quack',{q});continue}if(b.k!=='smash'){b.done=true;continue}}
  if(phase==='play'&&cross(b.ty,q0.y,q.y)&&Math.abs(q.x-v.x)<T.hitW+K.w&&q.z<(v.duck>0?T.crouch:T.stand)&&v.safe<=0){
   b.done=true;
   if(mode==='net'&&v.side)fx('touch',{v,q});   // online, the player being shot at decides whether it hit
   else{const n=v.hits;hurt(v);if(b.k==='gum'&&v.hits>n){v.cd=1.1;fx('glue',v)}}continue}
  if(q.z<=0||b.t/b.T>1.5){b.done=true;if(q.z<=0)fx('land',{b,q})}
 }
 bands=bands.filter(b=>!b.done);for(const c of covers)c.j=Math.max(0,c.j-dt)}
