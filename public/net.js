// Standalone online duels. The browser talks to the duel server over
// WebSocket when it can, and falls back to HTTP polling. The duel server is
// this page's own address, or on GitHub Pages the one the play link names
// (see link.js). Each player still owns
// movement and decides local hits so dodges stay instant. Round wins, shots,
// boosts, rematches, and disconnects are confirmed by the server.
const JOIN_MS=25000,POLL_MS=50;
const net={
 api:true,state:'off',base:'',remote:false,lastLook:0,room:null,code:'',host:false,foe:null,quick:false,
 m:1,lost:0,foeLost:0,shots:[],n:0,seen:new Set,last:0,tick:0,k:0,info:null,on:()=>{},
 token:'',slot:0,ws:null,http:false,pending:new Map,nonce:0,eventAck:0,seenShots:new Set,
 joinUntil:0,joinTimer:0,away:false,snapshot:null,wantRematch:false,resultWait:null,
 gear(){return{name:gear.name.slice(0,12),col:gear.col,hat:gear.hat,band:gear.band,shape:gear.shape}},
 async init(){
  if(this.starting)return;this.starting=true;
  try{await this.start()}finally{this.starting=false}
 },
 async start(){
  this.set('off');
  if(this.ws){const old=this.ws;this.ws=null;old.onclose=null;try{old.close()}catch{}}
  const code=new URLSearchParams(location.search).get('code');
  if(!this.invite&&code&&/^[a-z0-9]{4}$/i.test(code))this.invite=code.toLowerCase();
  const asleep=()=>{this.set('none',this.remote?'asleep':'');if(this.invite)queueMicrotask(()=>{if(typeof screen==='function')screen('online')})};
  const meta=document.querySelector('meta[name="rbw-play-link"]')?.getAttribute('content')||null;
  const where=await RBWLink.findServer(location,meta);
  this.remote=where.remote;this.base=where.base||'';this.lastLook=Date.now();
  if(this.remote&&!this.base){asleep();return}
  try{await this.connect()}catch{this.http=true}
  try{const hello=await this.rpc({op:'hello',gear:this.gear()});this.token=hello.token;sessionStorage.setItem('rbw-token',this.token)}catch(e){asleep();return}
  this.set('idle');
  if(this.invite){
   const invite=this.invite;this.invite='';
   queueMicrotask(()=>{if(typeof openInvite==='function')openInvite(invite)});
  }
 },
 // The duel server's address may have changed (a new tunnel). Read the play
 // link again, at most every 30 seconds. True if the address changed.
 async refreshBase(){
  if(!this.remote||Date.now()-this.lastLook<30000)return false;
  this.lastLook=Date.now();
  const meta=document.querySelector('meta[name="rbw-play-link"]')?.getAttribute('content')||null;
  const where=await RBWLink.findServer(location,meta).catch(()=>null);
  if(where?.base&&where.base!==this.base){this.base=where.base;return true}
  return false;
 },
 wsUrl(){
  if(this.base)return this.base.replace(/^http/,'ws')+'/ws';
  return(location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws';
 },
 async connect(){
  const url=this.wsUrl();
  await new Promise((resolve,reject)=>{
   let done=false;const ws=new WebSocket(url);
   const t=setTimeout(()=>{if(!done){done=true;try{ws.close()}catch{}reject(new Error('ws timeout'))}},1800);
   ws.onopen=()=>{if(done)return;done=true;clearTimeout(t);this.ws=ws;this.http=false;this.bindWs(ws);resolve()};
   ws.onerror=()=>{if(done)return;done=true;clearTimeout(t);reject(new Error('ws error'))};
  });
 },
 bindWs(ws){
  ws.onmessage=ev=>{
   let msg;try{msg=JSON.parse(ev.data)}catch{return}
   if(msg.nonce&&this.pending.has(msg.nonce)){const p=this.pending.get(msg.nonce);this.pending.delete(msg.nonce);p(msg)}
   else if(msg.room)this.applyRoom(msg.room,msg);
  };
  ws.onclose=()=>{this.ws=null;if(this.room||this.state==='search'||this.state==='hosting'||this.state==='joining')this.reconnectSoon()};
 },
 reconnectSoon(){
  if(this.reconnecting)return;this.reconnecting=true;
  let tries=0;
  const tryAgain=async()=>{
   tries++;
   if(this.remote&&tries%4===0)await this.refreshBase();
   try{await this.connect();if(this.token)await this.rpc({op:'resume',token:this.token,gear:this.gear()});this.reconnecting=false}
   catch{setTimeout(tryAgain,Math.min(5000,700*Math.ceil(tries/4)))}
  };
  setTimeout(tryAgain,250);
 },
 rpc(body){
  const payload={...body,token:body.token||this.token,gear:body.gear||this.gear()};
  if(this.ws&&this.ws.readyState===1){
   const nonce=++this.nonce;payload.nonce=nonce;
   return new Promise((resolve,reject)=>{
    const t=setTimeout(()=>{this.pending.delete(nonce);reject(new Error('timeout'))},8000);
    this.pending.set(nonce,msg=>{clearTimeout(t);if(msg.ok===false)reject(Object.assign(new Error(msg.error||'fail'),msg));else resolve(msg)});
    this.ws.send(JSON.stringify(payload));
   });
  }
  return fetch((this.base||'')+'/api/duel',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}).catch(e=>{this.refreshBase();throw e}).then(async r=>{
   const msg=await r.json().catch(()=>({ok:false,error:'Could not reach the duel server.'}));
   if(!r.ok||msg.ok===false)throw Object.assign(new Error(msg.error||'fail'),msg);
   return msg;
  });
 },
 set(s,why=''){this.state=s;this.on(s,why)},
 async hostGame(){await this.enter(true)},
 async joinGame(code){this.joinCode=String(code||'').toLowerCase();await this.enter(false,this.joinCode)},
 // A dropped socket outside a duel is not reopened by itself: reopen it before
 // starting one (on Pages this also picks up a new tunnel address).
 async ensureWs(){if(this.ws&&this.ws.readyState===1)return;if(!this.http||this.remote)try{await this.refreshBase();await this.connect()}catch{}},
 async quickMatch(){this.quick=true;this.set('search');await this.ensureWs();try{const r=await this.rpc({op:'quick'});this.takeRoom(r.room);if(r.room?.status==='waiting')this.set('search');}catch(e){this.quick=false;this.set('fail',e.message||'Could not start a quick match.')}},
 async enter(host,code){
  await this.leave(true);this.set(host?'opening':this.quick?'search':'joining');await this.ensureWs();
  this.joinUntil=performance.now()+JOIN_MS;this.host=!!host;
  try{
   const r=host?await this.rpc({op:'host'}):await this.rpc({op:'join',code:String(code||'').toLowerCase()});
   this.takeRoom(r.room);
   if(!host&&r.room?.status==='waiting')this.watchJoin();
   this.set(this.quick&&r.room?.status==='waiting'?'search':host?'hosting':r.room?.status==='playing'?'matched':'joining');
   if(r.room?.status==='playing')this.matchedFrom(r.room);
  }catch(e){
   if(!host&&!e.full&&performance.now()<this.joinUntil){this.set('joining');this.watchJoin();return}
   this.quick=false;this.set('fail',e.full?'That duel already has two players.':(e.message||'Could not open the duel. Try again.'));
  }
 },
 watchJoin(){
  clearTimeout(this.joinTimer);
  const tick=async()=>{
   if(this.state!=='joining'&&this.state!=='opening')return;
   const left=Math.max(0,Math.ceil((this.joinUntil-performance.now())/1000));
   this.on('joining',left?`Joining… ${left}s left. Keep this page open.`:'Still trying to join…');
   if(performance.now()>this.joinUntil){this.leave(true).then(()=>this.set('fail','No one answered with that code. Ask your friend to keep the duel open, then try again.'));return}
   try{
    const r=await this.rpc({op:'join',code:this.joinCode||this.code});
    this.takeRoom(r.room);
    if(r.room?.status==='playing'){this.matchedFrom(r.room);return}
   }catch(e){
    if(e.full){this.set('fail','That duel already has two players.');return}
   }
   this.joinTimer=setTimeout(tick,500);
  };
  tick();
 },
 takeRoom(room){
  if(!room)return;this.room=room;this.code=room.code;this.snapshot=room;this.slot=room.you?.slot??0;this.m=room.match||1;
  this.applyRoom(room);
 },
 matchedFrom(room){
  if(this.state==='matched'&&this.foe)return;
  const foe=room.foe||{};
  this.info={name:String(foe.name||'Rival').slice(0,12),col:foe.col||'yellow',hat:foe.hat||'none',shape:foe.shape||'block',band:foe.band&&foe.band!=='smash'?foe.band:'classic'};
  this.foe=true;this.quick=false;this.host=room.you?.slot===0;this.reset();this.set('matched');
 },
 applyRoom(room){
  if(!room)return;this.snapshot=room;this.room=room;this.code=room.code||this.code;this.m=room.match||this.m;
  if(room.status==='playing'&&this.state!=='matched'&&this.state!=='again'&&room.foe)this.matchedFrom(room);
  if(room.status==='waiting'&&this.host)this.set(this.quick?'search':'hosting');
  if(room.foeAway&&!this.away){this.away=true;if(typeof say==='function')say('Rival reconnecting…',2)}
  if(!room.foeAway&&this.away){this.away=false;if(typeof say==='function')say('Rival is back',1.2)}
  if(room.status==='closed'){this.room=null;this.foe=null;this.set('gone');return}
  for(const ev of room.events||[]){
   if(ev.seq<=this.eventAck)continue;this.eventAck=ev.seq;
   if(ev.type==='shot'&&ev.shot)this.incomingShot(ev.shot);
   if(ev.type==='boost')this.showBoost(ev.boost);
   if(ev.type==='boostTaken')this.takeBoost(ev);
   if(ev.type==='result')this.applyResult(ev,room);
   if(ev.type==='round')this.applyRound(ev,room);
   if(ev.type==='rematch'){this.m=ev.match||room.match;this.wantRematch=false;this.reset();if(typeof start==='function'&&typeof duel!=='undefined')start(duel)}
   if(ev.type==='wantRematch'&&typeof foeName==='function'){const b=document.getElementById('ragain');if(b&&!b.disabled)b.textContent=foeName()+' wants a rematch'}
   if(ev.type==='gone'){this.room=null;this.foe=null;this.set('gone')}
  }
  if(room.boost)this.showBoost(room.boost);
  else if(boost&&mode==='net'&&!room.boost){/* keep local until taken event */}
  if(Array.isArray(room.covers)&&mode==='net')this.applyCovers(room.covers);
  for(const s of room.shots||[])this.incomingShot(s);
 },
 showBoost(b){
  if(!b||mode!=='net')return;
  const x=this.slot===1?400-b.x:b.x;
  if(!boost||boost.n!==b.n){boost={x,kind:b.kind,age:0,n:b.n};fx('boostUp')}
 },
 takeBoost(ev){
  if(mode!=='net')return;
  const mine=ev.slot===this.slot;
  const who=mine?me:foe;
  if(boost&&boost.n===ev.n){
   const kind=ev.kind||boost.kind,x=boost.x;boost=null;boostT=T.boostNext;
   kind==='shield'?who.shield=1:who.boost=kind;fx('boost',{a:who,kind,x});
  }else if(mine){
   ev.kind==='shield'?me.shield=1:me.boost=ev.kind;
  }
 },
 applyCovers(hps){
  const order=this.slot===1?[2,3,0,1,4]:[0,1,2,3,4];
  covers.forEach((c,i)=>{const v=hps[order[i]];if(Number.isFinite(v)&&v<c.hp){c.hp=v|0;if(!c.hp)fx('break',{c,q:{x:c.x,y:c.y,z:20}})}});
 },
 applyResult(ev,room){
  if(mode!=='net')return;
  const mine=room.wins||[0,0];
  wins[0]=mine[0]|0;wins[1]=mine[1]|0;
  phase='over';phaseT=2.1;
  if(ev.draw)banner='Both down';
  else banner=ev.winner===this.slot?'Round won':'Round lost';
  const w=ev.draw?me:(ev.winner===this.slot?me:foe);
  fx('roundEnd',w);hud();
  this.resultWait=ev;
 },
 applyRound(ev){
  if(mode!=='net'||typeof begin!=='function')return;
  if(phase==='rest')return;
  if((ev.round||round)===round&&(phase==='ready'||phase==='play'))return;
  round=ev.round||round;this.m=ev.match||this.m;begin();
 },
 incomingShot(s){
  if(!s||this.seenShots.has(s.id)||s.from===this.slot)return;
  this.seenShots.add(s.id);
  if(s.round!==round||s.match!==this.m||phase!=='play')return;
  const x0=clamp(400-(+s.x0||0),42,358),b=shot(foe,clamp(400-(+s.tx||0),-100,500),clamp(+s.p||0,0,1),typeof s.k==='string'&&Object.hasOwn(BANDS,s.k)?s.k:'classic');
  b.x0=x0;bands.push(b);foe.boost=null;fx('fire',{a:foe,p:b.p});
 },
 reset(){this.lost=this.foeLost=0;this.shots=[];this.seenShots=new Set;this.last=performance.now();this.resultWait=null},
 async leave(keep){
  clearTimeout(this.joinTimer);this.away=false;
  try{if(this.token)await this.rpc({op:'leave'})}catch{}
  this.room=null;this.foe=null;this.snapshot=null;if(!keep)this.quick=false;
  if(!keep)this.set('idle');
 },
 seed(){return hash(this.code+'/'+this.m+'/'+round)},
 async rematch(){this.wantRematch=true;try{await this.rpc({op:'rematch'});this.set('again')}catch(e){this.set('fail',e.message)}},
 foeState(){return this.snapshot?.foeState||null},
 sendShot(b){
  this.n++;
  this.rpc({op:'shot',shot:{round,x0:Math.round(b.x0),tx:Math.round(b.tx),p:+b.p.toFixed(2),k:b.k}}).catch(()=>{
   this.outbox=(this.outbox||[]);this.outbox.push(b);
  });
 },
 claimBoost(n){this.rpc({op:'boost',n}).catch(()=>{})},
 reportKO(){this.rpc({op:'ko',round}).catch(()=>{})},
 requestNext(){this.rpc({op:'next'}).catch(()=>{})},
 pack(){return{m:this.m,r:round,h:me?.hits||0,x:Math.round(me?.x??200),d:me?.duck>0?1:0,a:me?.aim?+me.aim.p.toFixed(2):-1,s:me?.stun>0?1:0,b:me?.shield?1:0,boost:me?.boost||null,c:covers.map(c=>c.hp)}},
 push(now){
  if(!this.token||!this.room||this.state==='idle'||this.state==='off')return;
  const t=performance.now();if(!now&&t-this.tick<POLL_MS)return;this.tick=t;
  this.rpc({op:'state',state:this.pack(),eventAck:this.eventAck}).then(r=>this.applyRoom(r.room)).catch(()=>{});
  if(this.outbox?.length){const b=this.outbox.shift();this.sendShot(b)}
 },
 poll(){
  if(this.state==='joining'||this.state==='hosting'||this.state==='search'||this.state==='again'||(mode==='net'&&this.room))this.push(true);
  if(this.state==='joining'&&this.snapshot?.status==='playing')this.matchedFrom(this.snapshot);
 },
 async resume(){if(!this.token)return;try{const r=await this.rpc({op:'resume'});this.applyRoom(r.room)}catch{this.reconnectSoon()}},
 pull(dt){
  const s=this.foeState();if(!s||s.m!==this.m)return;
  if(s.r!==round)return;
  const tx=clamp(400-(+s.x||0),42,358),dx=tx-foe.x;
  foe.x+=dx*Math.min(1,dt*18);foe.vx=dx*18;foe.lean=clamp(dx/40,-1,1);
  if(s.d&&foe.duck<=0)foe.duck=.12;else if(s.d)foe.duck=Math.max(foe.duck,.12);
  const a=+s.a;foe.aim=a>=0?{tx:200,p:clamp(a,0,1)}:null;foe.heat=foe.aim?Math.min(1,foe.heat+dt*foe.aim.p**2/T.snapT):0;
  if(s.s&&foe.stun<=0){foe.stun=T.stun;fx('snap',foe)}else if(!s.s)foe.stun=0;
  if(foe.shield&&!s.b)fx('shield',foe);foe.shield=s.b?1:0;
  const h=clamp(s.h|0,0,T.hits);if(h>foe.hits&&phase==='play'){foe.hits=h;foe.hurt=.55;foe.safe=T.safe;fx('hurt',foe);if(foe.hits>=T.hits)endRound(me)}
 }
};
