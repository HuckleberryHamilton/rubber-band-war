// Everything you see: characters, desk, props, camera, particles. Reads the sim, never changes it.
const COLORS={ // main, dark, sleeve, stripe, wins needed on the ladder
 pink:['#ff6f9b','#d9446f','#ffffff','#2f5fe0',0],mint:['#35cfa6','#1b9b7a','#fff5dd','#ff5a45',0],
 blue:['#4c86ff','#2a5bd0','#ffffff','#ffc933',1],orange:['#ff8a3c','#d4601a','#2b3a78','#ffffff',2],
 yellow:['#ffc52e','#dd950d','#2b3a78','#ff5a45',3],violet:['#9b6bff','#6d3fd6','#ffffff','#35cfa6',5],
 charcoal:['#4d5570','#2f3650','#ff5a45','#ffffff',6],gold:['#f2b01e','#b97a08','#7c1230','#ffe9a8',8],
 lime:['#9bd62f','#68a012','#2b3a78','#ffffff',9],frost:['#a9dcf5','#6aaed2','#ffffff','#ff6f9b',11],prism:['#ff62c8','#8a4dff','#ffffff','#ffc933',16]};
const HATS={headband:0,none:0,cap:1,party:3,crown:8,chef:9,propeller:11,viking:12,wizard:16};
const SHAPES={block:0,cat:0,star:2,cookie:4,heart:6,dino:7,strawberry:9,ghost:11,robot:14,rocket:15}; // looks only: every eraser is the same size to hit
const ROOMS={
 day:{wall:'#bfe3f5',wall2:'#f6e7c8',mat:'#2c5fd6',mat2:'#2450bd',wood:'#c98a4b',sun:'#fff2d6',si:2.7,sky:'#dff1ff',gnd:'#b98a5a',hi:1.15,fog:'#cfe6f0',win:'#ffffff',lamp:0},
 dusk:{wall:'#f59a6b',wall2:'#7a3e76',mat:'#0f8f8a',mat2:'#0b7471',wood:'#a8623a',sun:'#ffb070',si:2.8,sky:'#ffc7a3',gnd:'#7a4a55',hi:1.0,fog:'#e08f72',win:'#ffe0a0',lamp:.5},
 night:{wall:'#1d2a5c',wall2:'#111a3d',mat:'#3b2f8f',mat2:'#2d2374',wood:'#6b4530',sun:'#ffd59a',si:2.5,sky:'#6d80d6',gnd:'#3a2a3a',hi:.75,fog:'#1a2552',win:'#9fc4ff',lamp:1},
 snow:{wall:'#dfe9f5',wall2:'#b9c9e2',mat:'#b8323f',mat2:'#96232f',wood:'#a9754a',sun:'#eaf3ff',si:2.5,sky:'#eef6ff',gnd:'#a98d7a',hi:1.2,fog:'#d8e4f2',win:'#f7fbff',lamp:.35},
 arcade:{wall:'#3a1660',wall2:'#160b33',mat:'#1b1440',mat2:'#120d2e',wood:'#3d2a5c',sun:'#ff9df0',si:2.3,sky:'#7d6bff',gnd:'#4a1f5a',hi:.95,fog:'#241046',win:'#39f0e0',lamp:1}};
const view=(()=>{
 const ZS=1.5,X=x=>(x-200)/50,Z=y=>(y-PY)/50*ZS,Yh=z=>z/50+.06,V=(x,y,z)=>new THREE.Vector3(x,y,z);
 const canvas=document.getElementById('c');
 const R=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
 R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFSoftShadowMap;R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=1.08;
 const S=new THREE.Scene(),cam=new THREE.PerspectiveCamera(66,.55,.1,90);
 const hemi=new THREE.HemisphereLight('#fff','#888',1),sun=new THREE.DirectionalLight('#fff',2.5);
 sun.position.set(-7,13,3);sun.target.position.set(0,0,-6);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);sun.shadow.radius=4;sun.shadow.bias=-.0006;sun.shadow.normalBias=.03;
 Object.assign(sun.shadow.camera,{left:-9,right:9,top:11,bottom:-10,near:1,far:32});const fill=new THREE.DirectionalLight('#fff4e6',0);S.add(hemi,sun,sun.target,fill,fill.target);
 const mats={},M=(c,r=.65,m=0)=>mats[c+r+m]??=new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m});
 const mesh=(geo,mat,par,x=0,y=0,z=0,cast=true)=>{const o=new THREE.Mesh(geo,typeof mat==='string'?M(mat):mat);o.position.set(x,y,z);o.castShadow=cast;o.receiveShadow=true;par?.add(o);return o};
 const geos={};
 function soften(g){ // smooth shading across soft edges, crisp across hard ones
  g.computeVertexNormals();const p=g.attributes.position,n=g.attributes.normal,map={},key=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*2e3)).join();
  for(let i=0;i<p.count;i++)(map[key(i)]??=[]).push([n.getX(i),n.getY(i),n.getZ(i)]);
  for(let i=0;i<p.count;i++){const a=[n.getX(i),n.getY(i),n.getZ(i)],s=[0,0,0];for(const b of map[key(i)])if(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]>.55)for(let j=0;j<3;j++)s[j]+=b[j];const l=Math.hypot(...s)||1;n.setXYZ(i,s[0]/l,s[1]/l,s[2]/l)}return g}
 function rbox(w,h,d,r=.08){ // rounded box, centred
  return geos['r'+[w,h,d,r]]??=(()=>{const s=new THREE.Shape(),a=w/2-r,b=h/2-r,e=Math.min(r,d/2-.001);
   s.absarc(a,b,r*.999,0,Math.PI/2);s.absarc(-a,b,r*.999,Math.PI/2,Math.PI);s.absarc(-a,-b,r*.999,Math.PI,Math.PI*1.5);s.absarc(a,-b,r*.999,Math.PI*1.5,Math.PI*2);
   const g=new THREE.ExtrudeGeometry(s,{depth:d-2*e,bevelEnabled:true,bevelSize:0,bevelThickness:e,bevelSegments:4,curveSegments:6,bevelOffset:0});
   // pull the bevel inward by hand so edges are soft but the size stays exact
   const p=g.attributes.position;for(let i=0;i<p.count;i++){const z=p.getZ(i),over=z<0?-z/e:z>d-2*e?(z-(d-2*e))/e:0;if(over>0){const k=1-Math.sqrt(1-Math.min(1,over)**2);p.setX(i,p.getX(i)*(1-k*e*2/w));p.setY(i,p.getY(i)*(1-k*e*2/h))}}
   g.translate(0,0,-(d-2*e)/2);return soften(g)})()}
 const cyl=(a,b,h,n=20)=>geos['c'+[a,b,h,n]]??=new THREE.CylinderGeometry(a,b,h,n);
 const sph=(r,n=18)=>geos['s'+[r,n]]??=new THREE.SphereGeometry(r,n,Math.round(n*.7));
 const tex=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t};
 const up=V(0,1,0),tv=V(),tq=new THREE.Quaternion();
 function link(m,a,b,r){tv.subVectors(b,a);const l=tv.length()||.001;m.position.copy(a).addScaledVector(tv,.5);m.scale.set(r,l,r);m.quaternion.setFromUnitVectors(up,tv.divideScalar(l))}
 const unit=()=>new THREE.CylinderGeometry(1,1,1,10);

 /* ---------- desk and room ---------- */
 const desk=new THREE.Group,roomG=new THREE.Group;S.add(desk,roomG);let theme='';
 const matMat=new THREE.MeshStandardMaterial({roughness:.82}),woodMat=new THREE.MeshStandardMaterial({roughness:.5}),backMat=new THREE.MeshBasicMaterial({fog:false,toneMapped:false});
 const wood=mesh(new THREE.PlaneGeometry(60,44),woodMat,desk,0,-.08,-10,false);wood.rotation.x=-Math.PI/2;
 const matB=mesh(rbox(11.4,20.4,.12,.05),matMat,desk,0,-.065,-6.2,false);matB.rotation.x=-Math.PI/2;matB.castShadow=true;
 const top=mesh(new THREE.PlaneGeometry(11.2,20.2),new THREE.MeshStandardMaterial({roughness:.8}),desk,0,.002,-6.2,false);top.rotation.x=-Math.PI/2;
 const back=mesh(new THREE.PlaneGeometry(64,34),backMat,roomG,0,9,-31,false);back.receiveShadow=false;
 // props around the table edge
 const lampBulb=new THREE.MeshStandardMaterial({color:'#fff6da',emissive:'#ffdf9a',emissiveIntensity:0}),lampL=new THREE.SpotLight('#ffd08a',0,30,.75,.7,1.1);
 {const L=new THREE.Group;L.position.set(-7.4,0,-15);roomG.add(L);
  mesh(cyl(1.15,1.3,.35,28),M('#ff5a45',.35),L,0,.17,0);const a=mesh(cyl(.13,.13,5,10),M('#e9edf5',.3,.6),L,.35,2.6,0);a.rotation.z=-.15;const b=mesh(cyl(.12,.12,4,10),M('#e9edf5',.3,.6),L,2.2,6.1,.3);b.rotation.z=-1.05;
  mesh(sph(.24),M('#c93424',.35),L,.72,5.1,0);const h=new THREE.Group;h.position.set(4,6.9,.6);h.rotation.set(.35,0,.35);L.add(h);
  mesh(cyl(.42,1.35,1.5,28),new THREE.MeshStandardMaterial({color:'#ff5a45',roughness:.35,side:THREE.DoubleSide}),h);mesh(sph(.62),lampBulb,h,0,-.5,0,false);
  lampL.position.set(-3.4,6.4,-14.2);lampL.target.position.set(0,0,-6);S.add(lampL,lampL.target)}
 {const P=new THREE.Group;P.position.set(6.9,0,-15.4);roomG.add(P); // pencil cup
  mesh(cyl(1.25,1.1,2.5,28),M('#ffffff',.4),P,0,1.25,0);mesh(cyl(1.27,1.24,.35,28),M('#2f5fe0',.4),P,0,1.75,0);
  [['#ffc933',-.5,.12,.2],['#ff6f9b',.35,-.16,.1],['#35cfa6',-.05,.03,-.4],['#ff8a3c',.6,-.05,-.35]].forEach(([c,x,rz,z])=>{const g=new THREE.Group;g.position.set(x,2.4,z);g.rotation.z=rz;P.add(g);mesh(cyl(.17,.17,3.4,6),c,g,0,.6,0);mesh(cyl(.02,.17,.5,6),'#ffe2b5',g,0,2.55,0);mesh(cyl(.005,.06,.17,6),c,g,0,2.75,0)})}
 {const B=new THREE.Group;B.position.set(1.6,0,-18.6);roomG.add(B); // row of standing books
  let x=-2.6;[['#ff5a45',.7,4.1],['#35cfa6',.5,3.6],['#ffc933',.85,4.4],['#4c86ff',.6,3.9],['#ffffff',.45,3.4],['#9b6bff',.75,4.2],['#ff8a3c',.55,3.7]].forEach(([c,w,h])=>{mesh(rbox(w,h,2.6,.06),c,B,x+w/2,h/2,0);mesh(rbox(w*.7,.18,.05,.02),'#ffffff',B,x+w/2,h*.78,1.31,false);x+=w+.04})}
 {const G=new THREE.Group;G.position.set(-4.3,0,-18);roomG.add(G); // plant
  mesh(cyl(1,.75,1.5,24),M('#f3ede2',.6),G,0,.75,0);mesh(cyl(.92,.92,.1,24),'#5b3a29',G,0,1.48,0);
  for(let i=0;i<11;i++){const a=i*2.4,t=.35+(i%4)*.18,l=mesh(sph(.6,12),i%2?'#2fa865':'#3fc27a',G,Math.sin(a)*t*2,2.3+(i%5)*.45,Math.cos(a)*t*1.6);l.scale.set(.42,1.5,.16);l.rotation.set(Math.cos(a)*t,a,-Math.sin(a)*t)}}
 {const r=new THREE.Group;r.position.set(-5.05,.05,-6.5);desk.add(r);const t=tex(64,1024,(g,w,h)=>{g.fillStyle='#ffe08a';g.fillRect(0,0,w,h);g.fillStyle='#7a5410';for(let i=0;i<=100;i++)g.fillRect(0,i*10.2,i%10?i%5?14:22:32,2);g.font='700 20px sans-serif';for(let i=0;i<10;i++)g.fillText(i,40,i*102+18)});
  mesh(rbox(.78,12,.1,.03),M('#f0c65a',.45),r,0,.0,0).rotation.x=-Math.PI/2;const f=mesh(new THREE.PlaneGeometry(.76,11.9),new THREE.MeshStandardMaterial({map:t,roughness:.45}),r,0,.056,0,false);f.rotation.x=-Math.PI/2}
 {const p=new THREE.Group;p.position.set(5,.14,-4.6);p.rotation.set(Math.PI/2,0,.1);desk.add(p);mesh(cyl(.14,.14,5,6),'#ff5a45',p);mesh(cyl(.02,.14,.42,6),'#ffe2b5',p,0,2.7,0);mesh(cyl(.145,.145,.3,12),M('#d8dee8',.3,.7),p,0,-2.6,0);mesh(cyl(.13,.13,.3,12),'#ff9dbb',p,0,-2.88,0)}
 for(const[x,z,r]of[[4.7,-10,.4],[-4.4,1.4,1.2],[4.5,.6,2]]){const c=new THREE.TorusGeometry(.2,.028,8,20),g=new THREE.Group;g.position.set(x,.05,z);g.rotation.set(-Math.PI/2,0,r);desk.add(g);const a=mesh(c,M('#c7d0df',.25,.8),g);a.scale.set(.7,1.7,1);const b=mesh(c,M('#c7d0df',.25,.8),g,0,.05,.02);b.scale.set(.45,1.2,1)}

 function setRoom(n){
  if(theme===n)return;theme=n;const o=ROOMS[n];
  hemi.color.set(o.sky);hemi.groundColor.set(o.gnd);hemi.intensity=o.hi;sun.color.set(o.sun);sun.intensity=o.si*(o.lamp===1?.62:1);sun.position.x=n==='dusk'?8:-7;
  lampBulb.emissiveIntensity=.2+o.lamp*2.2;lampL.intensity=o.lamp*95;S.fog=new THREE.Fog(o.fog,17,46);S.background=new THREE.Color(o.fog);
  for(const m of[top.material,woodMat,backMat])m.map?.dispose();matMat.color.set(o.mat2);
  top.material.map=tex(1024,1848,(g,w,h)=>{const r=g.createRadialGradient(w/2,h*.45,80,w/2,h*.5,h*.62);r.addColorStop(0,o.mat);r.addColorStop(1,o.mat2);g.fillStyle=r;g.fillRect(0,0,w,h);
   const u=w/22.4;for(let i=0;i*u<h;i++){g.fillStyle=i%5?'#ffffff1c':'#ffffff52';g.fillRect(0,i*u,w,i%5?2:3)}for(let i=0;i*u<w;i++){g.fillStyle=i%5?'#ffffff1c':'#ffffff52';g.fillRect(i*u,0,i%5?2:3,h)}
   g.strokeStyle='#ffffffb0';g.lineWidth=7;g.strokeRect(26,26,w-52,h-52);g.strokeStyle='#ffffff55';g.lineWidth=5;g.beginPath();g.moveTo(26,h/2);g.lineTo(w-26,h/2);g.stroke();g.beginPath();g.arc(w/2,h/2,150,0,7);g.stroke();
   g.strokeStyle='#ffffff2e';g.beginPath();g.moveTo(26,h-26);g.lineTo(w-26,h-26-w*.95);g.stroke();
   for(let i=0;i<900;i++){g.fillStyle=Math.random()<.5?'#00000010':'#ffffff10';g.fillRect(Math.random()*w,Math.random()*h,Math.random()*26,1.5)}});
  woodMat.map=tex(1024,1024,(g,w,h)=>{g.fillStyle=o.wood;g.fillRect(0,0,w,h);for(let b=0;b<6;b++){g.fillStyle=b%2?'#00000012':'#ffffff10';g.fillRect(b*w/6,0,w/6,h);g.fillStyle='#0000004d';g.fillRect(b*w/6,0,3,h);for(let i=0;i<34;i++){g.strokeStyle=`rgba(60,25,5,${.04+Math.random()*.09})`;g.lineWidth=1+Math.random()*3;const x=(b+Math.random())*w/6;g.beginPath();g.moveTo(x,0);g.bezierCurveTo(x+14,h*.3,x-14,h*.6,x+6,h);g.stroke()}}});
  // drawn tiny and scaled up, which gives a soft out-of-focus room on every phone
  backMat.map=tex(64,34,(g,w,h)=>{const r=g.createLinearGradient(0,0,0,h);r.addColorStop(0,o.wall);r.addColorStop(1,o.wall2);g.fillStyle=r;g.fillRect(0,0,w,h);
   g.fillStyle='#ffffff40';g.fillRect(23,3,18,16);g.fillStyle=o.win;g.fillRect(24,4,7.5,14);g.fillRect(32.5,4,7.5,14);g.fillStyle=o.lamp===1?'#223a7a':'#a7d5ee88';g.fillRect(24,11,7.5,7);g.fillRect(32.5,11,7.5,7);
   g.fillStyle='#00000030';g.fillRect(2,8,16,1);g.fillRect(46,8,16,1);[['#ff5a45',3],['#ffc933',6],['#35cfa6',9],['#ffffff',13],['#9b6bff',48],['#ff8a3c',52],['#4c86ff',56]].forEach(([c,x])=>{g.fillStyle=c+'aa';g.fillRect(x,3,2.4,5)})});
  for(const m of[top.material,woodMat,backMat])m.needsUpdate=true}

 /* ---------- characters: two erasers with arms ---------- */
 function makeChar(){
  const g=new THREE.Group,b=new THREE.Group,main=new THREE.MeshStandardMaterial({roughness:.55}),dark=new THREE.MeshStandardMaterial({roughness:.6}),slv=new THREE.MeshStandardMaterial({roughness:.45}),str=new THREE.MeshStandardMaterial({roughness:.45}),ink=M('#17214a',.4),white=M('#ffffff',.25);
  S.add(g);g.add(b);
  mesh(rbox(.98,.52,.62,.05),slv,b,0,.36,0);mesh(rbox(.995,.1,.635,.03),str,b,0,.46,0,false);mesh(rbox(.995,.04,.635,.015),str,b,0,.2,0,false);
  const feet=[-1,1].map(s=>mesh(rbox(.32,.2,.42,.08),dark,g,s*.25,.1,.06));
  const face=new THREE.Group;face.position.z=.285;b.add(face);
  const eye=[-1,1].map(s=>{const e=new THREE.Group;e.position.set(s*.2,.95,0);face.add(e);const w=mesh(sph(.135),white,e,0,0,0,false);w.scale.z=.45;const p=mesh(sph(.075),ink,e,0,-.01,.045,false);p.scale.z=.5;mesh(sph(.024,8),white,e,.028,.03,.085,false);return{e,p}});
  const brow=[-1,1].map(s=>{const o=mesh(rbox(.24,.06,.06,.025),ink,face,s*.2,1.13,.04,false);o.rotation.z=s*.28;return o});
  const mouth=mesh(sph(.075),ink,face,0,.72,.0,false);
  const ko=[-1,1].map(s=>{const k=new THREE.Group;k.position.set(s*.2,.95,.05);for(const r of[.78,-.78])mesh(rbox(.24,.055,.05,.02),ink,k,0,0,0,false).rotation.z=r;face.add(k);k.visible=false;return k});
  const limb=[0,1].map(()=>mesh(unit(),dark,b)),hand=[0,1].map(()=>mesh(sph(.125),main,b)),band=[0,1].map(()=>mesh(unit(),new THREE.MeshStandardMaterial({roughness:.4,emissive:'#ff2a10',emissiveIntensity:0}),b));band[1].material=band[0].material;
  const hats=Object.fromEntries(Object.keys(HATS).map(k=>[k,new THREE.Group])),tails=[];
  {const h=hats.headband;mesh(rbox(.955,.13,.6,.05),M('#ff4030',.6),h,0,1.06,0);mesh(sph(.085),M('#d42a1c',.6),h,0,1.06,-.32);for(const s of[-1,1]){const p=new THREE.Group;p.position.set(0,1.05,-.34);h.add(p);const m=mesh(rbox(.11,.46,.03,.01),M('#ff4030',.6),p,0,-.22,0);p.rotation.z=s*.35;tails.push(p)}}
  {const h=hats.cap,c=mesh(sph(.44,22),M('#2f5fe0',.6),h,0,1.2,0);c.scale.set(1.08,.62,.78);const v=mesh(cyl(.4,.4,.055,24),M('#1d43ad',.6),h,0,1.2,.3);v.scale.set(1,1,.9);mesh(sph(.05),white,h,0,1.48,0)}
  {const h=hats.party;const c=mesh(new THREE.ConeGeometry(.3,.68,24),M('#35cfa6',.5),h,0,1.58,0);mesh(sph(.1),M('#ffc933',.7),h,0,1.95,0);for(const[y,r]of[[1.4,.25],[1.6,.16]]){const t=mesh(new THREE.TorusGeometry(r,.025,8,24),M('#ffffff',.5),h,0,y,0,false);t.rotation.x=Math.PI/2}}
  {const h=hats.crown,m=M('#ffcf3a',.22,.75);const c=mesh(new THREE.CylinderGeometry(.36,.33,.2,24,1,true),new THREE.MeshStandardMaterial({color:'#ffcf3a',roughness:.22,metalness:.75,side:THREE.DoubleSide}),h,0,1.36,0);for(let i=0;i<7;i++){const a=i/7*6.283;mesh(new THREE.ConeGeometry(.1,.22,10),m,h,Math.sin(a)*.34,1.55,Math.cos(a)*.34);mesh(sph(.04,8),M('#ff4b7a',.2),h,Math.sin(a)*.355,1.36,Math.cos(a)*.355,false)}}
  {const h=hats.chef,m=M('#ffffff',.7);mesh(cyl(.33,.31,.3,22),m,h,0,1.38,0);for(let i=0;i<6;i++){const a=i*1.047;mesh(sph(.19,12),m,h,Math.sin(a)*.2,1.62,Math.cos(a)*.17)}mesh(sph(.24,14),m,h,0,1.7,0)}
  {const h=hats.propeller,c=mesh(sph(.4,20),M('#ffc933',.55),h,0,1.2,0);c.scale.set(1.05,.6,.8);for(const s of[-1,1])mesh(sph(.2,14),M(s<0?'#ff5a45':'#2f5fe0',.55),h,s*.24,1.26,0).scale.set(.9,.9,1.3);mesh(cyl(.025,.025,.2,8),white,h,0,1.52,0);const p=hats.prop=new THREE.Group;p.position.y=1.62;h.add(p);for(const s of[-1,1])mesh(rbox(.36,.03,.12,.012),M('#ff5a45',.4),p,s*.2,0,0).rotation.x=s*.35}
  {const h=hats.viking,c=mesh(sph(.44,22),M('#b9c3d6',.3,.7),h,0,1.17,0);c.scale.set(1.06,.68,.76);mesh(rbox(.98,.1,.66,.04),M('#8a5a2c',.6),h,0,1.17,0);for(const s of[-1,1]){const a=mesh(new THREE.ConeGeometry(.11,.3,12),M('#fff3d6',.5),h,s*.56,1.3,0);a.rotation.z=-s*1.1;const e=mesh(new THREE.ConeGeometry(.075,.3,12),M('#fff3d6',.5),h,s*.71,1.47,0);e.rotation.z=-s*.2}}
  {const h=hats.wizard,m=M('#5a3fd0',.6);const br=mesh(cyl(.58,.58,.05,28),m,h,0,1.28,0);br.scale.z=.8;mesh(new THREE.ConeGeometry(.35,.62,22),m,h,0,1.6,0);const t=mesh(new THREE.ConeGeometry(.13,.34,16),m,h,.07,1.93,-.03);t.rotation.z=-.5;mesh(cyl(.35,.37,.08,22),M('#ffc933',.4),h,0,1.35,0,false);for(const[x,y,z]of[[.12,1.55,.27],[-.13,1.68,.2],[-.1,1.5,-.28],[.1,1.7,-.18]])mesh(new THREE.OctahedronGeometry(.05),M('#ffe066',.3),h,x,y,z,false)}
  const hatG=new THREE.Group;b.add(hatG);for(const h of Object.values(hats))if(h!==hats.prop)hatG.add(h);
  /* eraser shapes: a cut-out silhouette above the sleeve, like the novelty ones in a pencil case */
  const forms={},sil=(f)=>{const s=new THREE.Shape;f(s);const g=new THREE.ExtrudeGeometry(s,{depth:.42,bevelEnabled:true,bevelSize:.06,bevelThickness:.07,bevelSegments:4,curveSegments:16});g.translate(0,0,-.21);return soften(g)};
  const form=(k,f)=>{const g=forms[k]=new THREE.Group;b.add(g);f(g)},box=g=>mesh(rbox(.92,.8,.56,.15),main,g,0,.86,0);
  form('block',box);
  form('cat',g=>{box(g);for(const s of[-1,1]){const e=mesh(new THREE.ConeGeometry(.2,.32,4),main,g,s*.27,1.36,0);e.rotation.y=Math.PI/4;e.scale.z=.7;const i=mesh(new THREE.ConeGeometry(.11,.2,4),M('#ffd0dc',.6),g,s*.27,1.34,.09,false);i.rotation.y=Math.PI/4;i.scale.z=.5;for(const r of[-.12,.12]){const w=mesh(rbox(.24,.018,.018,.006),ink,g,s*.4,.78,.28,false);w.rotation.z=s*r}}const t=mesh(new THREE.TorusGeometry(.24,.065,10,20,3.9),main,g,.2,.72,-.4);t.rotation.y=Math.PI/2});
  form('star',g=>mesh(sil(s=>{for(let i=0;i<10;i++){const a=i*Math.PI/5,r=i%2?.38:.66;s[i?'lineTo':'moveTo'](Math.sin(a)*r,.93+Math.cos(a)*r)}}),main,g));
  form('cookie',g=>{mesh(sil(s=>s.absarc(0,.92,.5,0,Math.PI*2)),main,g);for(const z of[-.28,.28])for(const[x,y,r]of[[-.36,1.12,.06],[.05,1.33,.065],[.38,1.1,.055],[-.4,.78,.05],[.36,.74,.065],...(z<0?[[0,1,.075],[-.15,.78,.06],[.18,.88,.05]]:[])])mesh(sph(.9,10),M('#5b2f1b',.5),g,x,y,z,false).scale.set(r,r,r*.5)});
  form('heart',g=>mesh(sil(s=>{s.moveTo(0,.42);s.bezierCurveTo(-.2,.6,-.62,.78,-.58,1.1);s.bezierCurveTo(-.54,1.42,-.12,1.42,0,1.16);s.bezierCurveTo(.12,1.42,.54,1.42,.58,1.1);s.bezierCurveTo(.62,.78,.2,.6,0,.42)}),main,g));
  form('dino',g=>{box(g);[[1.32,.1],[1.24,-.16],[1.02,-.32],[.78,-.36],[.54,-.38]].forEach(([y,z],i)=>{const c=mesh(new THREE.ConeGeometry(.13,.26,4),slv,g,0,y,z);c.rotation.x=[-.1,-.6,-1.35,-1.6,-1.8][i];c.scale.x=.45});const t=mesh(new THREE.ConeGeometry(.2,.62,14),main,g,0,.3,-.52);t.rotation.x=-1.25;for(const s of[-1,1])mesh(sph(.04,8),ink,g,s*.07,.83,.285,false)});
  form('strawberry',g=>{mesh(sil(s=>{s.moveTo(0,.36);s.bezierCurveTo(-.36,.5,-.6,.86,-.5,1.12);s.bezierCurveTo(-.42,1.34,-.14,1.3,0,1.26);s.bezierCurveTo(.14,1.3,.42,1.34,.5,1.12);s.bezierCurveTo(.6,.86,.36,.5,0,.36)}),main,g);for(const z of[-.285,.285])for(const[x,y]of[[-.4,1.1],[.4,1.1],[-.42,.86],[.42,.86],[-.02,1.2],...(z<0?[[-.18,1.02],[.18,1.02],[0,.86],[-.2,.74],[.2,.74]]:[])])mesh(sph(.032,8),M('#ffe9a8',.5),g,x,y,z,false).scale.y=1.5;for(let i=0;i<6;i++){const a=i*1.047,l=mesh(sph(.2,10),M('#3fae52',.6),g,Math.sin(a)*.2,1.3,Math.cos(a)*.14);l.scale.set(.55,.22,1.1);l.rotation.y=a}mesh(cyl(.035,.045,.16,8),M('#3fae52',.6),g,0,1.4,0)});
  form('ghost',g=>{mesh(sil(s=>{s.moveTo(-.44,.5);s.lineTo(-.44,.98);s.bezierCurveTo(-.44,1.3,-.2,1.44,.02,1.44);s.quadraticCurveTo(.2,1.46,.3,1.62);s.quadraticCurveTo(.36,1.42,.3,1.32);s.bezierCurveTo(.42,1.2,.44,1.1,.44,.98);s.lineTo(.44,.5);s.closePath()}),main,g);for(const s of[-1,1])mesh(sph(.06,10),M('#ff9dbb',.6),g,s*.33,.8,.27,false).scale.z=.3});
  form('robot',g=>{mesh(rbox(.96,.8,.58,.06),main,g,0,.86,0);mesh(cyl(.02,.02,.26,8),M('#c7d0df',.3,.7),g,0,1.38,0);mesh(sph(.075,12),new THREE.MeshStandardMaterial({color:'#ff4b3a',emissive:'#ff4b3a',emissiveIntensity:.7}),g,0,1.53,0);for(const s of[-1,1]){const k=mesh(cyl(.12,.12,.1,16),M('#c7d0df',.3,.7),g,s*.52,.95,0);k.rotation.z=Math.PI/2}mesh(rbox(.56,.4,.05,.03),dark,g,0,.92,-.29,false);[['#ff5a45',-.15],['#ffc933',0],['#35cfa6',.15]].forEach(([c,x])=>mesh(sph(.045,8),new THREE.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:.5}),g,x,1,-.32,false));mesh(rbox(.36,.04,.03,.01),'#ffffff',g,0,.83,-.325,false)});
  form('rocket',g=>{mesh(sil(s=>{s.moveTo(-.4,.46);s.lineTo(-.42,.95);s.bezierCurveTo(-.42,1.3,-.2,1.56,0,1.72);s.bezierCurveTo(.2,1.56,.42,1.3,.42,.95);s.lineTo(.4,.46);s.closePath()}),main,g);mesh(rbox(.87,.09,.6,.03),str,g,0,1.27,0,false).scale.x=.86;for(const s of[-1,1]){const f=mesh(rbox(.26,.5,.12,.05),dark,g,s*.53,.62,-.04);f.rotation.z=s*.4}const w=mesh(new THREE.TorusGeometry(.15,.04,10,24),slv,g,0,.98,-.29,false);mesh(cyl(.14,.14,.03,20),M('#8fe9ff',.1),g,0,.98,-.29,false).rotation.x=Math.PI/2});
  const HATY={star:.28,cookie:.2,heart:.04,dino:.1,strawberry:.1,ghost:.2,robot:0,rocket:.34};
  const bub=mesh(sph(1.02,28),new THREE.MeshStandardMaterial({color:'#8fe9ff',transparent:true,opacity:.26,roughness:.08,emissive:'#3cc8ff',emissiveIntensity:.35,depthWrite:false}),g,0,.75,0,false);
  const stars=[0,1,2].map(()=>mesh(new THREE.OctahedronGeometry(.1),M('#ffe066',.3),g,0,1.5,0,false));
  const c={g,b,st:0,lean:0,pull:0,sq:0,
   set(cfg){const k=COLORS[cfg.col];main.color.set(k[0]);dark.color.set(k[1]);slv.color.set(k[2]);str.color.set(k[3]);for(const n in HATS)hats[n].visible=n===cfg.hat;const f=forms[cfg.shape]?cfg.shape:'block';for(const n in forms)forms[n].visible=n===f;hatG.position.y=cfg.hat==='headband'?0:HATY[f]||0;c.prism=cfg.col==='prism';c.band=cfg.band;c.col=k[0]},
   update(a,dt,t){
    if(c.prism){main.color.setHSL(t*.12%1,.82,.62);dark.color.setHSL((t*.12+.12)%1,.7,.45)}if(hats.propeller.visible)hats.prop.rotation.y=t*(4+Math.abs(c.lean)*40);
    const e=1-Math.exp(-dt*18),run=a.dash<1?Math.sign(a.to-a.from):(a.lean||0),d=a.duck>0?1:0;
    c.lean+=(run*.42-c.lean)*e;c.sq+=(d-c.sq)*(1-Math.exp(-dt*26));c.pull+=((a.aim?1:0)-c.pull)*e;
    g.position.set(X(a.x),0,Z(yOf(a)));g.rotation.y=a.side?0:Math.PI;
    const s=a.side?1:-1,stun=a.stun>0,hit=a.hurt>0?a.hurt/.55:0;
    b.rotation.z=-c.lean*s+(stun?Math.sin(t*13)*.12:0);b.rotation.x=-hit*.55+c.pull*-.06;b.rotation.y=stun?Math.sin(t*7)*.2:0;
    const idle=Math.sin(t*4.2+a.side*2)*.018;b.scale.set(1+c.sq*.24,1-c.sq*.5+idle,1+c.sq*.2);b.position.y=.05+Math.abs(c.lean)*.22;
    feet.forEach((f,i)=>{f.position.y=.1+Math.abs(Math.sin(t*20+i*1.6))*Math.abs(c.lean)*.3;f.rotation.x=Math.abs(c.lean)*.5});
    g.visible=!(a.safe>0&&!a.hurt&&Math.floor(a.safe*12)%2);
    const bad=stun||hit>0;ko.forEach(k=>k.visible=bad);eye.forEach(o=>{o.e.visible=!bad;const bl=Math.sin(t*1.7+a.side)>.995?.1:1;o.e.scale.y=bl;o.p.position.x=clamp((other(a).x-a.x)*.0004*s,-.045,.045)});
    brow.forEach((o,i)=>{o.position.y=1.13-c.pull*.03;o.rotation.z=(i?1:-1)*(.2+c.pull*.25)});mouth.scale.set(bad?1:1-c.pull*.3,bad?1.2:.35+c.pull*.55,.4);
    tails.forEach((p,i)=>{p.rotation.x=.25+Math.abs(c.lean)*1.6+Math.sin(t*5+i)*.1;p.rotation.z=(i?1:-1)*.35-c.lean*s*1.2});
    // arms and band: the hands are the fork of the slingshot
    const q=c.pull,hy=lerp(.62,1.32,q),hx=lerp(.62,.6,q),hz=lerp(.34,.42,q),heat=a.heat||0,sh=heat>.55&&!calm?Math.sin(t*75)*heat*.05:0;
    const H=[V(-hx,hy,hz),V(hx,hy,hz)];H.forEach((h,i)=>{hand[i].position.copy(h);link(limb[i],V(i?.46:-.46,.62,.02),h,.075)});
    const p=a.aim?a.aim.p:0,rel=a.reload>.12||stun;band[0].visible=band[1].visible=!rel;
    if(!rel){const mx=a.aim&&!a.side?clamp((a.x-a.aim.tx)*.0024,-.4,.4)*s:0,m=V(mx+sh,hy+(a.aim?.04-p*.08:-.13),hz-(a.aim?.22+p*1.05:-.06));H.forEach((h,i)=>link(band[i],h,m,(c.band==='thick'?.055:c.band==='zip'?.028:.04)*(1-p*.25)));
     band[0].material.color.set(a.boost?BOOSTC[a.boost]:'#ffe2b0').lerp(new THREE.Color('#ff3a20'),heat);band[0].material.emissiveIntensity=heat*.9+(a.boost?.3:0)}
    bub.visible=!!a.shield;bub.scale.setScalar(1+Math.sin(t*5)*.02);
    stars.forEach((o,i)=>{o.visible=stun;const w=t*5+i*2.1;o.position.set(Math.cos(w)*.6,1.55+Math.sin(t*6+i)*.05,Math.sin(w)*.6);o.rotation.y=t*4})}};
  return c}
 const BOOSTC={triple:'#ffc52e',smash:'#ff4b3a',shield:'#43d3ff',tape:'#ffe9a8',rapid:'#b6f03c'};
 const cMe=makeChar(),cFoe=makeChar();

 /* ---------- cover ---------- */
 const covG=new THREE.Group;S.add(covG);let cov=[];
 function buildCover(c){
  const g=new THREE.Group;g.position.set(X(c.x),0,Z(c.y));covG.add(g);const w=c.w/50,h=c.h/50;
  if(c.kind==='books')[['#ff5a45',0,.03],['#fff1d2',.05,-.06],['#23b0a6',-.04,.05]].forEach(([col,x,r],i)=>{const k=new THREE.Group,t=h/3;k.position.set(x,t*(i+.5),0);k.rotation.y=r;g.add(k);mesh(rbox(w*.96,t*.72,.96,.02),'#fffaf0',k,0,0,.02);mesh(rbox(w,t*.16,1.06,.02),col,k,0,t*.42,0);mesh(rbox(w,t*.16,1.06,.02),col,k,0,-t*.42,0);mesh(rbox(.07,t*.98,1.06,.02),col,k,-w/2+.035,0,0)});
  else if(c.kind==='mug'){const m=M('#ffffff',.22),r=.5,pts=[[0,0],[r*.86,0],[r*.96,.06],[r,.2],[r,h-.03],[r-.03,h],[r-.075,h-.03],[r-.08,.14],[0,.12]].map(p=>new THREE.Vector2(...p));mesh(new THREE.LatheGeometry(pts,32),new THREE.MeshStandardMaterial({color:'#fff',roughness:.22,side:THREE.DoubleSide}),g);mesh(cyl(r-.07,r-.07,.02,28),M('#5b2f1b',.15),g,0,h-.18,0,false);mesh(cyl(r+.006,r+.006,.2,32),M('#ff6f9b',.3),g,0,.5,0,false);const t=mesh(new THREE.TorusGeometry(.25,.075,12,24),m,g,r+.1,h*.5,0);t.scale.y=1.15}
  else if(c.kind==='tin'){mesh(rbox(w,h,.85,.1),M('#ff8a3c',.35,.25),g,0,h/2,0);mesh(rbox(w+.02,.12,.87,.04),'#ffffff',g,0,h*.55,0,false);[['#ffc933',-.42,.1],['#23b0a6',-.14,-.06],['#ff6f9b',.15,.05],['#4c86ff',.43,-.12]].forEach(([col,x,r],i)=>{const p=new THREE.Group;p.position.set(x,h,(i%2-.5)*.3);p.rotation.z=r;g.add(p);mesh(cyl(.09,.09,.5,6),col,p,0,.1,0);mesh(cyl(.01,.09,.22,6),'#ffe2b5',p,0,.46,0);mesh(cyl(.004,.035,.08,6),col,p,0,.55,0)})}
  else if(c.kind==='cube'){const k=['#ff5a45','#ffc933','#35cfa6','#4c86ff','#ffffff','#ff8a3c'],s=w/3;mesh(rbox(w,h,w,.06),M('#1b2140',.5),g,0,h/2,0);for(let f=0;f<5;f++){const p=new THREE.Group;p.position.y=h/2;if(f<4)p.rotation.y=f*Math.PI/2;else p.rotation.x=-Math.PI/2;g.add(p);for(let i=0;i<9;i++)mesh(rbox(s*.84,s*.84,.03,.012),k[(i*7+f*5+(i>>1))%6],p,(i%3-1)*s*.97,(Math.floor(i/3)-1)*s*.97,w/2,false)}g.rotation.y=.25}
  else if(c.kind==='train'){const car=(x,col,l)=>{const k=new THREE.Group;k.position.x=x;g.add(k);mesh(rbox(l,.34,.7,.07),col,k,0,.38,0);for(const a of[-1,1])for(const z of[-1,1]){const q=mesh(cyl(.15,.15,.1,16),M('#26305c',.5),k,a*l*.28,.15,z*.36);q.rotation.x=Math.PI/2;mesh(cyl(.06,.06,.12,10),'#ffc933',k,a*l*.28,.15,z*.37,false).rotation.x=Math.PI/2}return k};
   const e=car(.5,'#ff5a45',.92);mesh(cyl(.2,.2,.5,18),M('#2f5fe0',.4),e,.16,.66,0).rotation.z=Math.PI/2;mesh(rbox(.36,.46,.62,.05),'#ff5a45',e,-.24,.72,0);mesh(rbox(.44,.07,.72,.03),'#ffc933',e,-.24,.97,0);mesh(cyl(.1,.07,.24,14),'#26305c',e,.28,.92,0);const t=car(-.52,'#35cfa6',.86);for(const[x,z,r]of[[-.2,.1,.17],[.12,-.1,.19],[.24,.14,.14]])mesh(sph(r,12),['#ffc933','#ff6f9b','#ffffff'][r*100%3|0],t,x,.64,z);mesh(cyl(.03,.03,.24,8),'#26305c',g,-.02,.32,0).rotation.z=Math.PI/2}
  else if(c.kind==='duck'){const y=M('#ffd02e',.32),o=M('#ff8a2a',.4),bd=mesh(sph(.5,24),y,g,0,.38,0);bd.scale.set(1.1,.76,.95);const tl=mesh(new THREE.ConeGeometry(.2,.4,14),y,g,-.5,.62,0);tl.rotation.z=.9;mesh(sph(.31,20),y,g,.22,.88,0);const bk=mesh(sph(.14,12),o,g,.54,.84,0);bk.scale.set(1.2,.45,1.1);for(const z of[-1,1]){mesh(sph(.05,8),'#17214a',g,.4,.98,z*.18,false);const wg=mesh(sph(.24,14),y,g,-.06,.46,z*.42);wg.scale.set(1.25,.75,.4)}g.rotation.y=c.x>200?Math.PI-.5:-.5}
  else if(c.kind==='marble'){const m=mesh(sph(.36,26),new THREE.MeshStandardMaterial({color:c.roll?.s>0?'#43d3ff':'#ff7ab0',roughness:.06,metalness:.05,emissive:c.roll?.s>0?'#0b5f8a':'#8a1f52',emissiveIntensity:.35}),g,0,.36,0);const sw=mesh(new THREE.TorusGeometry(.355,.035,8,30),M('#ffffff',.1),m,0,0,0,false);sw.rotation.y=.6;g.userData.ball=m}
  else if(c.kind==='popup'){mesh(rbox(w+.1,.07,1.05,.02),'#b8323f',g,0,.035,0,false);const f=g.userData.fold=new THREE.Group;f.position.set(0,.06,0);g.add(f);const cs=[['#5ec8f0',1,.78],['#7ed36b',.94,.52],['#ffe066',.5,1]];cs.forEach(([col,ww,hh],i)=>mesh(rbox(w*ww,h*hh,.09,.03),col,f,(i===2?.12:0),h*hh/2,.2-i*.2));mesh(cyl(.17,.17,.1,20),'#ff8a3c',f,-.36,h*.86,.02).rotation.x=Math.PI/2}
  else if(c.kind==='tower'){const cs=['#ff5a45','#ffc933','#4c86ff','#35cfa6','#9b6bff'];cs.forEach((col,i)=>{const t=h/5,o=mesh(rbox(w*(i%2?.86:.98),t*.98,.86,.07),col,g,(i%2-.5)*.05,t*(i+.5),0);o.rotation.y=(i*37%10-5)*.03;mesh(rbox(w*.4,t*.5,.02,.008),'#fffaf0',o,0,0,.43,false)})}
  else{['#ffe066','#ffd23a','#ff9dbb','#8fe3c9'].forEach((col,i)=>{const t=h/4;const o=mesh(rbox(w*.94,t*.96,.94,.02),col,g,(i%2-.5)*.05,t*(i+.5),0);o.rotation.y=(i-1.5)*.07});const f=mesh(new THREE.PlaneGeometry(.5,.36,1,1),M('#fff7c9',.8),g,.22,h+.12,.1);f.rotation.set(-.7,.3,.1);f.material.side=THREE.DoubleSide}
  return{c,g,hp:c.hp,fall:0,s:{duck:1.28,train:1.34,marble:1.75}[c.kind]||1}}

 /* desk fixtures that are not cover: the fan, glue puddles, train track */
 const fan=new THREE.Group,blades=new THREE.Group;fan.position.set(-3.55,0,Z(EY)+1.5);fan.scale.setScalar(1.15);S.add(fan);
 mesh(cyl(.55,.62,.16,26),M('#ffffff',.4),fan,0,.08,0);mesh(cyl(.09,.11,1.5,12),M('#dfe6f2',.4),fan,0,.85,0);{const hd=new THREE.Group;hd.position.y=1.75;hd.rotation.y=.85;fan.add(hd);const cage=M('#ffffff',.35);for(const r of[.86,.58,.3])mesh(new THREE.TorusGeometry(r,.025,8,32),cage,hd,0,0,.17);for(let i=0;i<8;i++){const a=mesh(cyl(.014,.014,1.7,6),cage,hd,0,0,.17,false);a.rotation.z=i*Math.PI/8}mesh(cyl(.22,.26,.4,20),M('#ff6f9b',.4),hd,0,0,-.2).rotation.x=Math.PI/2;hd.add(blades);for(let i=0;i<4;i++){const p=new THREE.Group;p.rotation.z=i*Math.PI/2;blades.add(p);const q=mesh(sph(.38,14),M('#4c86ff',.35),p,0,.42,0);q.scale.set(.62,1,.1);q.rotation.y=.5}mesh(sph(.12,12),M('#ffc933',.4),hd,0,0,.06)}
 const glueM=new THREE.MeshStandardMaterial({color:'#f4f7ff',roughness:.08,transparent:true,opacity:.86});
 function fixtures(){const t=TABLES[table];fan.visible=!!t.wind;
  for(const x of t.glue||[])for(const y of[EY,PY]){const g=new THREE.Group;g.position.set(X(y===PY?x:400-x),.012,Z(y));covG.add(g);for(const[a,b,r]of[[0,0,.62],[.42,.2,.34],[-.44,-.16,.36],[.1,-.42,.3],[-.2,.42,.26]]){const m=mesh(sph(1,22),glueM,g,a,0,b,false);m.scale.set(r,.035,r)}}
  if(covers.some(c=>c.mv))for(const z of[-.36,.36])mesh(rbox(8.6,.05,.07,.02),M('#c7d0df',.3,.6),covG,0,.03,Z(MID)+z)}
 /* ---------- bands in flight, particles, markers ---------- */
 const torus=new THREE.TorusGeometry(.2,.042,9,26),thick=new THREE.TorusGeometry(.21,.07,9,26),thin=new THREE.TorusGeometry(.18,.028,8,24),flying=new Map,litter=[];
 const bCol=b=>b.k==='smash'?'#ff4b3a':b.side?cFoe.col:cMe.col,bGeo=k=>k==='thick'||k==='smash'?thick:k==='zip'?thin:torus;
 const bandMesh=b=>{const m=mesh(bGeo(b.k),new THREE.MeshStandardMaterial({color:bCol(b),roughness:.4,emissive:bCol(b),emissiveIntensity:.35}),S);return m};
 const NP=220,parts=Array.from({length:NP},()=>({l:0})),pm=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({roughness:.6}),NP),O=new THREE.Object3D,col=new THREE.Color;let pi=0;pm.frustumCulled=false;pm.castShadow=true;S.add(pm);
 for(let i=0;i<NP;i++)pm.setColorAt(i,col.set('#fff'));
 function burst(x,y,z,n,colr,sp=3,size=.09,life=.7,grav=9){for(let i=0;i<n;i++){const a=Math.random()*6.283,u=Math.random();Object.assign(parts[pi],{x,y,z,vx:Math.cos(a)*sp*u,vy:sp*(.35+Math.random()*.9),vz:Math.sin(a)*sp*u,l:life*(.6+Math.random()*.5),m:life,s:size*(.6+Math.random()*.9),g:grav,r:Math.random()*6});pm.setColorAt(pi,col.set(Array.isArray(colr)?colr[i%colr.length]:colr));pi=(pi+1)%NP}pm.instanceColor.needsUpdate=true}
 const dots=new THREE.InstancedMesh(sph(.055,10),new THREE.MeshBasicMaterial({color:'#fff',toneMapped:false}),24);dots.frustumCulled=false;S.add(dots);
 const cr=new THREE.Group;S.add(cr);for(const r of[.785,-.785])mesh(rbox(.42,.09,.09,.03),new THREE.MeshBasicMaterial({color:'#ff4b3a',toneMapped:false}),cr,0,0,0,false).rotation.z=r;
 const rings=Array.from({length:6},()=>{const m=mesh(new THREE.RingGeometry(.4,.52,36),new THREE.MeshBasicMaterial({color:'#ff3a2a',transparent:true,depthWrite:false,toneMapped:false}),S,0,.02,0,false);m.rotation.x=-Math.PI/2;m.visible=false;m.receiveShadow=false;return m});
 const bg=new THREE.Group;S.add(bg);const bIn={};
 {const b=bIn.triple=new THREE.Group;for(const x of[-.2,0,.2])mesh(new THREE.TorusGeometry(.15,.045,8,22),M('#ffc52e',.35),b,x,x?-.04:.08,0);
  const s=bIn.smash=new THREE.Group;mesh(rbox(.5,.28,.28,.05),M('#ff4b3a',.35),s,0,.12,0);mesh(cyl(.05,.05,.5,10),'#ffe2b5',s,0,-.2,0);
  const h=bIn.shield=new THREE.Group,sh=new THREE.Shape;sh.moveTo(0,.3);sh.quadraticCurveTo(.14,.25,.26,.24);sh.quadraticCurveTo(.28,-.1,0,-.32);sh.quadraticCurveTo(-.28,-.1,-.26,.24);sh.quadraticCurveTo(-.14,.25,0,.3);mesh(new THREE.ExtrudeGeometry(sh,{depth:.08,bevelSize:.02,bevelThickness:.02,bevelSegments:2}),M('#43d3ff',.25),h,0,0,-.04);
  const t=bIn.tape=new THREE.Group;mesh(new THREE.TorusGeometry(.23,.09,10,26),M('#ffe9a8',.3),t);mesh(new THREE.TorusGeometry(.15,.035,8,22),M('#c98a4b',.6),t);mesh(rbox(.3,.03,.16,.01),M('#ffe9a8',.3),t,.2,-.3,0);
  const q=bIn.rapid=new THREE.Group,z=new THREE.Shape;[[.08,.34],[-.2,-.04],[-.02,-.04],[-.08,-.34],[.2,.08],[.02,.08]].forEach(([x,y],i)=>z[i?'lineTo':'moveTo'](x,y));mesh(new THREE.ExtrudeGeometry(z,{depth:.08,bevelSize:.02,bevelThickness:.02,bevelSegments:2}),M('#b6f03c',.3),q,0,0,-.04);
  for(const k in bIn)bg.add(bIn[k])}
 const orb=mesh(new THREE.TorusGeometry(.5,.035,10,40),new THREE.MeshBasicMaterial({color:'#fff',toneMapped:false}),bg,0,0,0,false),pole=mesh(cyl(.02,.02,1,6),new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.35}),bg,0,-.55,0,false);

 /* ---------- camera ---------- */
 let shake=0,cx=0,cz=0,push=0,w=0,h=0,dpr=1,slow=0;const cp=V(0,4,6),cl=V(0,0,-6),wp=V(),wl=V();let camMode='menu',snapCam=true;
 function size(){w=innerWidth;h=innerHeight;R.setPixelRatio(dpr=Math.min(devicePixelRatio||1,slow>1?1:slow?1.5:2));R.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}
 function camera(dt,t){
  const mx=X(me.x);let fov=clamp(2*Math.atan(.355/cam.aspect)*57.3,46,72);
  if(camMode==='play'){
   push+=((me.aim?me.aim.p:0)-push)*(1-Math.exp(-dt*6));
   wp.set(mx*.84+.62,2.75-cMe.sq*.75-push*.18,3.55-push*.45);wl.set(mx*.5+(X(foe.x)-mx)*.06+.1,-.55,-6.4);fov-=push*4;
  }else if(camMode==='gear'){wp.set(mx+Math.sin(t*.5)*.8,1.75,-5.2);wl.set(mx,-.62,0);fov=cam.aspect>1?46:58}
  else if(camMode==='win'||camMode==='lose'){const a=camMode==='win'?me:foe,s=a.side?-1:1,ax=X(a.x),az=Z(yOf(a));wp.set(ax+Math.sin(t*.4)*1.1,1.6,az-4.5*s);wl.set(ax,-.3,az);fov=cam.aspect>1?46:58}
  else{wp.set(Math.sin(t*.16)*4.6,4.4,4.4+Math.cos(t*.16)*.6);wl.set(0,-2.4,-5.6)}
  const close=camMode!=='play'&&camMode!=='menu';fill.intensity+=((close?1.5:0)-fill.intensity)*Math.min(1,dt*4);fill.position.copy(cp);fill.target.position.set(cl.x,.6,cl.z);
  const k=snapCam?1:1-Math.exp(-dt*(camMode==='play'?11:3.2));snapCam=false;cp.lerp(wp,k);cl.lerp(wl,k);cam.position.copy(cp);
  if(shake>0&&!calm){cam.position.x+=rnd(-shake,shake)*.12;cam.position.y+=rnd(-shake,shake)*.1}shake=Math.max(0,shake-dt*3.2);
  cam.lookAt(cl);if(Math.abs(cam.fov-fov)>.02){cam.fov+=(fov-cam.fov)*(1-Math.exp(-dt*8));cam.updateProjectionMatrix()}}

 /* ---------- per frame ---------- */
 let ft=16,n=0;
 function render(dt,real){
  const t=performance.now()/1000;ft+=(real*1000-ft)*.04;if(++n>150&&ft>25&&slow<2){slow++;n=0;ft=16;size();if(slow>1)sun.shadow.mapSize.set(768,768),sun.shadow.map?.dispose(),sun.shadow.map=null}
  cMe.update(me,dt,t);cFoe.update(foe,dt,t);
  for(const o of cov){const c=o.c;if(c.hp<=0){o.fall=Math.min(1,o.fall+dt*4);o.g.scale.setScalar(o.s*Math.max(.001,1-o.fall));o.g.visible=o.fall<1}
   else{o.g.rotation.z=c.j>0&&!calm?Math.sin(c.j*55)*c.j*.35:0;const l=1-c.hp/c.max;o.g.rotation.x=l*.07;o.g.position.y=0;o.g.scale.setScalar(o.s);o.g.visible=true;o.fall=0;
    if(c.mv||c.roll)o.g.position.x=X(c.x);if(c.roll){o.g.userData.ball.rotation.z=-c.x/31;o.g.visible=c.x>-20&&c.x<420}
    if(c.pop!=null){const f=o.g.userData.fold,k=c.h/c.full;f.rotation.x=(1-k)*-1.45;f.scale.y=.4+k*.6}}}
  if(fan.visible){const w=windNow()/TABLES[table].wind;blades.rotation.z+=dt*(6+Math.abs(w)*20)*(w<0?1:-1);if(!calm&&Math.random()<dt*22*Math.abs(w)){const p=parts[pi];Object.assign(p,{x:w>0?-4.4:4.4,y:rnd(.5,2),z:Z(MID)+rnd(-3.4,3.4),vx:w*9,vy:0,vz:0,l:.9,m:.9,s:.05,g:0,r:0});pm.setColorAt(pi,col.set('#ffffff'));pm.instanceColor.needsUpdate=true;pi=(pi+1)%NP}}
  for(const[b,m]of flying)if(!bands.includes(b)){S.remove(m);m.material.dispose();flying.delete(b)}
  let ri=0;
  for(const b of bands){let m=flying.get(b);if(!m)flying.set(b,m=bandMesh(b));const s=b.t/b.T,q=at(b,s);
   m.position.set(X(q.x),Yh(q.z)+.12,Z(q.y));m.scale.set(1.25,.85,1);m.rotation.set(b.spin+b.t*9,b.t*14,b.spin);
   if(!calm&&Math.random()<dt*50)burst(m.position.x,m.position.y,m.position.z,1,bCol(b),.25,.05,.28,0);
   if(b.side&&mode!=='demo'&&s<1&&ri<6){const g=rings[ri++];g.visible=true;g.position.set(X(landX(b)),.02,Z(PY)-.15);g.scale.setScalar(lerp(2.1,.85,s)*(1+BANDS[b.k].w/40));g.material.opacity=.25+s*.7}}
  for(;ri<6;ri++)rings[ri].visible=false;
  for(let i=0;i<NP;i++){const p=parts[i];if(p.l>0){p.l-=dt;p.vy-=p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;if(p.y<.04){p.y=.04;p.vy*=-.35;p.vx*=.6;p.vz*=.6}O.position.set(p.x,p.y,p.z);O.rotation.set(p.r+p.l*7,p.l*5,p.r);O.scale.setScalar(Math.max(0,p.s*Math.min(1,p.l*4)))}else{O.position.set(0,-9,0);O.scale.setScalar(0)}O.updateMatrix();pm.setMatrixAt(i,O.matrix)}pm.instanceMatrix.needsUpdate=true;
  // aim preview: only the first part of the path, so range and lead stay your call
  let dn=0;cr.visible=false;
  if(me.aim&&mode!=='demo'){const b=shot(me,me.aim.tx,me.aim.p,me.boost==='smash'?'smash':me.band),stop=b.k==='smash'?0:blockedAt(b,.56);
   for(let s=.07;s<(stop||.56)&&dn<24;s+=.026){const q=at(b,s);O.position.set(X(q.x),Yh(q.z)+.12,Z(q.y));O.rotation.set(0,0,0);O.scale.setScalar(1.15-s*.4);O.updateMatrix();dots.setMatrixAt(dn++,O.matrix)}
   if(stop){const q=at(b,stop);cr.visible=true;cr.position.set(X(q.x),Yh(q.z)+.12,Z(q.y)+.62);cr.quaternion.copy(cam.quaternion)}}
  dots.count=dn;dots.instanceMatrix.needsUpdate=true;
  bg.visible=!!boost;if(boost){const s=Math.min(1,boost.age*3);bg.position.set(X(boost.x),1.05+Math.sin(t*2.6)*.07,Z(MID));bg.scale.setScalar(s*1.15);for(const k in bIn){bIn[k].visible=k===boost.kind;bIn[k].rotation.y=Math.sin(t*1.8)*.7}orb.material.color.set(BOOSTC[boost.kind])}
  camera(dt,t);R.render(S,cam)}
 return{size,render,setRoom,BOOSTC,
  chars(a,b){cMe.set(a);cFoe.set(b)},cam(m,snap){camMode=m;if(snap)snapCam=true},
  round(){covG.clear();cov=covers.map(buildCover);fixtures();for(const m of litter)S.remove(m);litter.length=0},
  shake(v){shake=Math.max(shake,v)},
  puff:(a,n,c,sp)=>burst(X(a.x),.5,Z(yOf(a)),n,c||(a.side?cFoe.col:cMe.col),sp),
  burst:(q,n,c,sp,size)=>burst(X(q.x),Yh(q.z||10),Z(q.y),n,c,sp,size),
  confetti(){for(let i=0;i<5;i++)burst(X(me.x)+rnd(-1.6,1.6),2.2,Z(PY)-rnd(0,1.6),24,['#ff6f9b','#ffc52e','#35cfa6','#4c86ff','#ffffff'],3.2,.085,2.4,4)},
  land(b,x,y){const m=bandMesh(b);m.position.set(X(x),.05,Z(y));m.rotation.set(-Math.PI/2,0,rnd(0,3));m.scale.set(1.25,.85,1);litter.push(m);if(litter.length>18)S.remove(litter.shift())},
  project(x,z,y){tv.set(X(x),z/50,Z(y)).project(cam);return{x:(tv.x+1)/2*w,y:(1-tv.y)/2*h}}}
})();
