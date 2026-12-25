// Full screen button for the pause menu, shared by the games.
// Put <button data-fs hidden>Full screen</button> in a menu, styled like its neighbours, and load this file.
// - Browsers with a full screen mode: the button switches it on and off.
// - iPhone has none for web pages, so the button shows how to add the game to the Home Screen.
// - iPad has one, but a downward swipe can end it, so it gets a second button with those steps too.
// - Already opened from the Home Screen: no buttons, it is full screen already.
{
const d=document,root=d.documentElement,btns=[...d.querySelectorAll('[data-fs]')];
const ua=navigator.userAgent,pad=/iPad/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1),apple=pad||/iPhone|iPod/.test(ua);
const req=root.requestFullscreen||root.webkitRequestFullscreen,can=!!req&&!!(d.fullscreenEnabled||d.webkitFullscreenEnabled);
const on=()=>d.fullscreenElement||d.webkitFullscreenElement;
const installed=navigator.standalone===true||(!on()&&matchMedia('(display-mode: standalone)').matches);
const safari=/Version\/[\d.]+.*Safari/.test(ua)&&!/CriOS|FxiOS|EdgiOS|OPiOS|GSA|Instagram|FBA[NV]|Line\//.test(ua);
let box=null;
function steps(){
 if(!box){
  box=d.createElement('dialog');box.id='fshelp';box.setAttribute('aria-labelledby','fsh');
  const share='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M7 10H5v11h14V10h-2"/></svg>';
  box.innerHTML='<style>#fshelp{border:0;border-radius:20px;padding:20px;width:min(360px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;box-sizing:border-box;background:#fff;color:#1b1f2a;font:500 16px/1.4 system-ui,sans-serif;text-align:left;touch-action:pan-y}@media (orientation:landscape) and (max-height:520px){#fshelp{width:min(620px,calc(100vw - 32px));padding:14px 18px;font-size:15px}#fshelp ol{gap:4px;margin-bottom:8px}#fshelp p{margin-bottom:6px}}#fshelp h2:focus{outline:0}#fshelp::backdrop{background:rgba(10,12,24,.7)}#fshelp h2{margin:0 0 6px;font:800 22px/1.15 system-ui,sans-serif;color:inherit;text-align:left;text-shadow:none}#fshelp p{margin:0 0 12px;color:inherit;font:inherit;text-align:left}#fshelp ol{margin:0 0 14px;padding-left:24px;display:grid;gap:8px}#fshelp li{margin:0;font:inherit;color:inherit}#fshelp svg{width:20px;height:20px;vertical-align:-4px;fill:none;stroke:#0a6cff;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}#fshelp button{display:block;width:100%;min-height:48px;margin:8px 0 0;border:0;border-radius:12px;background:#0a6cff;color:#fff;font:700 17px system-ui,sans-serif;cursor:pointer}#fshelp button.b{background:#e6ebf5;color:#1b1f2a}#fshelp button:focus-visible{outline:3px solid #ff8a3c;outline-offset:2px}#fshelp .n{font-size:14px;color:#50576a}</style>'
  +'<h2 id="fsh" tabindex="-1" autofocus>Play it full screen</h2><p>'+(pad?'On iPad, this keeps the game full screen even if you swipe down.':'iPhone only hides its bars for games on the Home Screen. It takes a few taps:')+'</p><ol>'
  +(safari?'':'<li>Copy the link below and open it in <b>Safari</b>.</li>')
  +'<li>Tap <b>Share</b> '+share+'. If you don\u2019t see it, tap <b>\u22ef</b> first.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>If you see <b>Open as Web App</b>, leave it on. Tap <b>Add</b>.</li><li>Open <b class="g"></b> from its new icon.</li></ol>'
  +'<p class="n">The Home Screen version may keep its own save, so progress from here might not carry over.</p>'
  +(safari?'':'<button type="button" class="b" id="fscopy">Copy the link</button>')+'<button type="button" id="fsok">Got it</button>';
  box.querySelector('.g').textContent=d.querySelector('meta[name="apple-mobile-web-app-title"]')?.content||d.title;
  d.body.append(box);
  // Keep taps and keys in here from reaching the game underneath.
  for(const e of['pointerdown','pointerup','pointermove','touchstart','touchmove','touchend','click','keydown','keyup'])box.addEventListener(e,v=>v.stopPropagation());
  box.querySelector('#fsok').onclick=()=>box.close();
  box.addEventListener('click',e=>{if(e.target===box)box.close()});
  const c=box.querySelector('#fscopy');if(c)c.onclick=async()=>{const u=location.origin+location.pathname;try{await navigator.clipboard.writeText(u);c.textContent='Copied. Now open Safari'}catch{c.textContent=u}};
 }
 if(!box.open)box.showModal();
}
async function toggle(){
 try{if(on())await(d.exitFullscreen||d.webkitExitFullscreen).call(d);else await req.call(root,{navigationUI:'hide'})}
 catch{if(apple)steps();else for(const b of btns)b.textContent='Full screen is blocked here'}
}
const label=()=>{for(const b of btns)b.textContent=on()?'Exit full screen':'Full screen'};
if(!installed&&(can||apple)){
 label();
 for(const b of btns){b.hidden=false;b.onclick=can?toggle:steps;
  if(can&&pad){const h=b.cloneNode();h.removeAttribute('data-fs');h.removeAttribute('id');h.textContent='Add to Home Screen';h.onclick=steps;b.after(h)}}
 for(const e of['fullscreenchange','webkitfullscreenchange'])d.addEventListener(e,()=>{label();dispatchEvent(new Event('resize'))});
}
}
