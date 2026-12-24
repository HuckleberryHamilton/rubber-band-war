// Where the duel server is. Plain script, no build step.
//
// When server.js serves this page (local play, or someone opening the tunnel
// address itself), the duel server is the page's own address.
//
// On GitHub Pages the page has no server of its own. A PC running a free
// Cloudflare quick tunnel publishes where its duel server is right now, as
// server.json on the repo's "play-link" branch (WINDOWSSERV/ops/tunnel.mjs).
// The address changes whenever the tunnel restarts, so the page reads it again
// when a connection drops. Ladder progress stays in this page's localStorage,
// on the fixed Pages address, so a new tunnel address never costs any progress.
(function(root){
 const BRANCH='play-link';
 const ok=s=>/^[A-Za-z0-9._-]+$/.test(s)&&s!=='.'&&s!=='..';

 // owner/name of the repo holding the play link: from <meta name="rbw-play-link"
 // content="owner/name">, or from a GitHub Pages address. Null anywhere else.
 function playLinkRepo(loc,meta){
  if(meta){const [owner,repo]=String(meta).trim().split('/');return owner&&repo&&ok(owner)&&ok(repo)?{owner,repo}:null}
  const m=/^([a-z0-9-]+)\.github\.io$/i.exec(loc.hostname);
  if(!m)return null;
  const first=String(loc.pathname||'').split('/').filter(Boolean)[0];
  const repo=first&&!/\.[a-z]+$/i.test(first)?first:loc.hostname.toLowerCase();
  return ok(repo)?{owner:m[1],repo}:null;
 }

 // Freshest first: GitHub's API (about a minute old, 60 reads an hour per
 // player), then the raw file (up to five minutes old, no limit).
 function playLinkSources(r){
  return['https://api.github.com/repos/'+r.owner+'/'+r.repo+'/contents/server.json?ref='+BRANCH,
   'https://raw.githubusercontent.com/'+r.owner+'/'+r.repo+'/'+BRANCH+'/server.json'];
 }

 // The duel server's address from server.json. Only a plain
 // https://<name>.trycloudflare.com address is accepted; anything else is null.
 function liveAddress(doc){
  if(!doc||typeof doc.url!=='string')return null;
  let u;try{u=new URL(doc.url)}catch{return null}
  if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
  const h=u.hostname.toLowerCase();
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com$/.test(h))return null;
  return'https://'+h;
 }

 function timeout(ms){const c=new AbortController();setTimeout(()=>c.abort(),ms);return c.signal}

 // server.json, or null when there is none (or it cannot be read).
 async function readPlayLink(r,f){
  f=f||fetch;const [api,raw]=playLinkSources(r);
  try{
   const res=await f(api,{headers:{Accept:'application/vnd.github.raw+json'},cache:'no-store',signal:timeout(4000)});
   if(res.ok)return await res.json();
   if(res.status===404)return null;
  }catch{}
  try{
   const res=await f(raw+'?t='+Math.floor(Date.now()/60000),{cache:'no-store',signal:timeout(4000)});
   return res.ok?await res.json():null;
  }catch{return null}
 }

 // What the page should do: {remote:false} = use its own address;
 // {remote:true, base} = use that server (base null = none is published).
 async function findServer(loc,meta,f){
  const repo=playLinkRepo(loc,meta);
  if(!repo)return{remote:false,base:''};
  return{remote:true,base:liveAddress(await readPlayLink(repo,f))};
 }

 root.RBWLink={playLinkRepo,playLinkSources,liveAddress,readPlayLink,findServer};
})(typeof window!=='undefined'?window:globalThis);
