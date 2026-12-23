import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import './style.css';

await RAPIER.init();

const $ = id => document.getElementById(id);
const storage={
 get(key,fallback='0'){try{return localStorage.getItem(key)??fallback}catch{return fallback}},
 set(key,value){try{localStorage.setItem(key,String(value))}catch{}}
};
const canvas = $('world');
const scene = new THREE.Scene();
const physicsWorld = new RAPIER.World({ x: 0, y: -24, z: 0 });
scene.background = new THREE.Color(0x91aec5);
scene.fog = new THREE.FogExp2(0xb8cbd8, .0048);
const camera = new THREE.PerspectiveCamera( sixtyFive(), innerWidth / innerHeight, .1, 220 );
function sixtyFive(){ return 64; }
camera.position.set(0,5.6,11.8);
camera.lookAt(0,1.25,-9);
const renderer = new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
const renderPixelRatio=()=>Math.min(devicePixelRatio||1,innerWidth<760?1.1:1.5);
renderer.setPixelRatio(renderPixelRatio());
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMappingExposure = 1.18;
renderer.info.autoReset = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

scene.add(new THREE.HemisphereLight(0xdcecff,0x29313a,1.65));
const sun = new THREE.DirectionalLight(0xffd5a0,3.0);
sun.position.set(-12,22,10);
sun.castShadow = true;
sun.shadow.mapSize.set(innerWidth<760?1024:2048,innerWidth<760?1024:2048);
sun.shadow.camera.far=100;
sun.shadow.bias = -0.00018;
sun.shadow.normalBias = 0.035;
sun.shadow.radius = 3;
sun.shadow.camera.left=-22; sun.shadow.camera.right=22; sun.shadow.camera.top=25; sun.shadow.camera.bottom=-25;
scene.add(sun);
const fill = new THREE.DirectionalLight(0x7aa9dc,.8); fill.position.set(10,8,-15); scene.add(fill);

const mat=(color,roughness=.8,metalness=0,extra={})=>new THREE.MeshStandardMaterial({color,roughness,metalness,...extra});
const mats={
 concrete:mat(0x62676b,.94), building:mat(0x42464d,.82), glass:mat(0x182b3a,.22,.62), metal:mat(0x252b31,.45,.72), palm:mat(0x27664c,.78), lamp:mat(0xffd5a0,.25,.1,{emissive:0xffad59,emissiveIntensity:1.5}),
 grass:mat(0xe4edf2,.98), road:mat(0x353b40,.98), roadEdge:mat(0xe2a66c,.45,.12,{emissive:0x6b351b,emissiveIntensity:.18}),
 line:mat(0xe8e0ca,.72), bark:mat(0x554238), leaf:mat(0x234a48,.9), leaf2:mat(0x426c68,.9), snow:mat(0xf1f7fa,.98), sleeper:mat(0x514b45,.92), rail:mat(0x9baab3,.24,.82),
 rock:mat(0x788c91), blue:mat(0x263b50,.42,.12), dark:mat(0x15202a,.65), skin:mat(0xe8b58f),
 visor:mat(0x102a3c,.18,.65), cyan:mat(0x4deaff,.25,.3,{emissive:0x087b91,emissiveIntensity:.35}),
 red:mat(0xef554b,.42), orange:mat(0xffb52f,.45), purple:mat(0x9264df,.4),
 gold:mat(0xffd34f,.2,.8,{emissive:0x815000,emissiveIntensity:.35})
};

// Procedural high-frequency surface maps: no external downloads, optimized for mobile.
function makeSurfaceTexture(base, variation, repeatX, repeatY, size=256){
 const c=document.createElement('canvas');c.width=c.height=size;const ctx=c.getContext('2d');
 ctx.fillStyle=base;ctx.fillRect(0,0,size,size);
 for(let i=0;i<18000;i++){const v=Math.floor(Math.random()*variation),a=.025+Math.random()*.16;ctx.fillStyle=`rgba(${v},${v},${v},${a})`;const x=Math.random()*size,y=Math.random()*size,r=Math.random()*2.2+.35;ctx.fillRect(x,y,r,r)}
 const tex=new THREE.CanvasTexture(c);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(repeatX,repeatY);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());return tex;
}
const snowTexture=makeSurfaceTexture('#dce7ed',255,34,58);
const gravelTexture=makeSurfaceTexture('#343b40',210,4,70);
const snowMat=new THREE.MeshStandardMaterial({color:0xffffff,map:snowTexture,roughness:.98,bumpMap:snowTexture,bumpScale:.008});
const gravelMat=new THREE.MeshStandardMaterial({color:0xffffff,map:gravelTexture,roughness:1,bumpMap:gravelTexture,bumpScale:.012});
// Load bundled 1K CC0 PBR maps. Procedural materials remain as an offline-safe fallback.
const textureLoader=new THREE.TextureLoader();
function loadPBR(id,material,repeatX=1,repeatY=1){
 const root=import.meta.env.BASE_URL+"textures/"+id+"_1K-JPG_";
 const load=(suffix,color=false)=>new Promise(resolve=>textureLoader.load(root+suffix+".jpg",tex=>{tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(repeatX,repeatY);tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());if(color)tex.colorSpace=THREE.SRGBColorSpace;resolve(tex)},undefined,()=>resolve(null)));
 Promise.all([load("Color",true),load("NormalGL"),load("Roughness")]).then(([color,normal,rough])=>{
  if(color)material.map=color;if(normal){material.normalMap=normal;material.normalScale.set(.72,.72)}if(rough)material.roughnessMap=rough;
  material.bumpMap=null;material.needsUpdate=true;
 });
}
// Keep the procedural cold snow surface: Ground111 is a brown earth/sand texture, not snow.
// Real CC0 image-based PBR maps. Repeats are tuned per physical surface to avoid oversized or stretched texels.
loadPBR("Rock056",mats.rock,2.4,2.4);
loadPBR("Metal064",mats.metal,2,2);
loadPBR("Concrete049",mats.concrete,2,2);
loadPBR("Wood099",mats.bark,2,3);
const cabinWoodMat=mat(0xffffff,.86);
loadPBR("Wood099",cabinWoodMat,1,1);
const foliageSnowMat=mat(0xf1f7fa,.98);
loadPBR("Snow015",foliageSnowMat,1.2,1.2);
const cabinSnowMat=mat(0xf1f7fa,.98);
loadPBR("Snow015",cabinSnowMat,1.6,1.6);
loadPBR("Bricks113A",mats.building,2,2);
loadPBR("Snow015",snowMat,34,58);
loadPBR("Rock056",gravelMat,8,90);
loadPBR("Wood099",mats.sleeper,1.4,18);
loadPBR("Metal064",mats.rail,1,55);

// Winter railway materials are procedural and require no remote texture at runtime.
const physicsFloor = physicsWorld.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,-.18,-85));
physicsWorld.createCollider(RAPIER.ColliderDesc.cuboid(115,.18,220),physicsFloor);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(230,440),snowMat);
ground.rotation.x=-Math.PI/2; ground.position.set(0,0,-85); ground.receiveShadow=true; scene.add(ground);
// Each railway has one raised ballast bed. No full-width road or coplanar surface underneath the tracks.
for(const center of [-3,0,3]){
 const bed=new THREE.Mesh(new THREE.BoxGeometry(2.55,.24,440),gravelMat);
 bed.position.set(center,-.035,-85); bed.receiveShadow=true; bed.castShadow=true; scene.add(bed);
}
const dashes=[];
// Three continuous railway tracks with instanced sleepers.
const sleeperMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(2.75,.16,.34),mats.sleeper,420);
const sleeperDummy=new THREE.Object3D();let sleeperIndex=0;
for(let lane=0;lane<3;lane++)for(let z=-278;z<100;z+=2.7){sleeperDummy.position.set(lanes_placeholder(lane),.13,z);sleeperDummy.rotation.y=0;sleeperDummy.updateMatrix();sleeperMesh.setMatrixAt(sleeperIndex++,sleeperDummy.matrix)}
sleeperMesh.count=sleeperIndex;sleeperMesh.instanceMatrix.needsUpdate=true;scene.add(sleeperMesh);
for(const center of [-3,0,3]){
 for(const dx of [-.86,.86]){const rail=new THREE.Mesh(new THREE.BoxGeometry(.14,.18,440),mats.rail);rail.position.set(center+dx,.19,-85);rail.castShadow=true;rail.receiveShadow=true;scene.add(rail)}
}
function lanes_placeholder(i){return [-3,0,3][i]}
const scenery=[];
function addTree(x,z,scale=1){
 const g=new THREE.Group();
 const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.13*scale,.22*scale,1.7*scale,7),mats.bark); trunk.position.y=.85*scale; trunk.castShadow=true; g.add(trunk);
 for(let i=0;i<4;i++){const radius=(1.32-i*.19)*scale,height=(1.9-i*.08)*scale,y=(1.38+i*.58)*scale;const crown=new THREE.Mesh(new THREE.ConeGeometry(radius,height,9),i%2?mats.leaf2:mats.leaf);crown.position.y=y;crown.castShadow=true;crown.receiveShadow=true;g.add(crown);const cap=new THREE.Mesh(new THREE.ConeGeometry(radius*.83,height*.72,9),foliageSnowMat);cap.position.y=y+.16*scale;cap.castShadow=true;g.add(cap)}
 g.position.set(x,0,z);scene.add(g);scenery.push(g);
}
function addSnowMound(x,z,s){const mound=new THREE.Mesh(new THREE.SphereGeometry(1,10,7),foliageSnowMat);mound.scale.set(s*1.7,s*.52,s*1.2);mound.position.set(x,s*.2,z);mound.castShadow=true;mound.receiveShadow=true;scene.add(mound);scenery.push(mound)}
function addRock(x,z,s){
 const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(s,0),mats.rock);rock.position.set(x,s*.55,z);rock.scale.set(1,.75,1.25);rock.rotation.set(Math.random(),Math.random(),Math.random());rock.castShadow=true;scene.add(rock);scenery.push(rock);
}
for(let z=-280;z<105;z+=10){
 for(const side of [-1,1]){const x=side*(7+Math.random()*10);addTree(x,z+Math.random()*5,.8+Math.random()*.65);if(Math.random()<.5)addRock(side*(5.2+Math.random()*2),z+5,.35+Math.random()*.55);if(Math.random()<.68)addSnowMound(side*(5.5+Math.random()*2),z+7,.6+Math.random()*.9)}
}
function makeMountainGeometry(radius,height,seed){
 const segments=40,rings=16,positions=[],indices=[],colors=[],uvs=[];
 for(let ring=0;ring<=rings;ring++){
  const t=ring/rings,profile=Math.pow(Math.cos(t*Math.PI*.5),.82)*(1-.12*t);
  for(let seg=0;seg<=segments;seg++){
   const a=seg/segments*Math.PI*2;
   const noise=1+.12*Math.sin(a*5+seed)+.075*Math.sin(a*11+seed*2)+.035*Math.sin(a*19);
   const r=radius*profile*noise;
   const y=height*t*(.96+.035*Math.sin(a*4+seed));
   positions.push(Math.cos(a)*r,y,Math.sin(a)*r);
   uvs.push(seg/segments*3.2,t*2.4);
   const snowline=THREE.MathUtils.smoothstep(t,.61,.88);
   const shade=.78+.16*Math.sin(a*7+seed)*Math.sin(t*18);
   colors.push(shade*(1-snowline)+.88*snowline,shade*(1-snowline)+.94*snowline,shade*(1-snowline)+1*snowline);
  }
 }
 for(let r=0;r<rings;r++)for(let s=0;s<segments;s++){const a=r*(segments+1)+s,b=a+segments+1;indices.push(a,b,a+1,b,b+1,a+1)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));g.setIndex(indices);g.computeVertexNormals();return g;
}
const mountainMat=mats.rock.clone();mountainMat.color.set(0xd7e0e4);mountainMat.vertexColors=true;mountainMat.roughness=.96;
// Load maps on this clone too: the original rock material is textured asynchronously.
loadPBR("Rock056",mountainMat,2.1,2.1);
// Distant, separated mountain ridge: controlled spacing prevents mountains intersecting each other.
const ridge=[[-76,-154],[-48,-204],[-18,-158],[18,-207],[48,-158],[76,-207],[-76,-250],[-18,-260],[48,-258]];
for(let i=0;i<ridge.length;i++){
 const [x,z]=ridge[i],radius=10.5+(i%3)*1.25,height=25+(i%4)*4;
 const mountain=new THREE.Mesh(makeMountainGeometry(radius,height,i*1.7),mountainMat);
 mountain.position.set(x,-.2,z);mountain.rotation.y=(i%2)*.24;mountain.receiveShadow=true;mountain.castShadow=true;scene.add(mountain);
 scenery.push(mountain);
}


// Snowbound alpine cabins: textured timber walls, metal roofs, masonry chimneys and lit windows.
function applyPhysicalBoxUV(geometry,w,h,d,tileSize=1.8){
 const position=geometry.attributes.position,normal=geometry.attributes.normal,uv=geometry.attributes.uv;
 for(let i=0;i<position.count;i++){
  const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
  const nx=Math.abs(normal.getX(i)),ny=Math.abs(normal.getY(i));
  let u,v;
  if(nx>0.5){u=(z+d/2)/tileSize;v=(y+h/2)/tileSize}
  else if(ny>0.5){u=(x+w/2)/tileSize;v=(z+d/2)/tileSize}
  else{u=(x+w/2)/tileSize;v=(y+h/2)/tileSize}
  uv.setXY(i,u,v);
 }
 uv.needsUpdate=true;
}
function addAlpineCabin(side,z,scale=1){
 const g=new THREE.Group(),w=6.2*scale,d=5.4*scale,h=3.5*scale;
 const wallGeo=new THREE.BoxGeometry(w,h,d);applyPhysicalBoxUV(wallGeo,w,h,d,1.8*scale);
 const walls=new THREE.Mesh(wallGeo,cabinWoodMat);walls.position.y=h/2;walls.castShadow=true;walls.receiveShadow=true;g.add(walls);
 const foundation=new THREE.Mesh(new THREE.BoxGeometry(w+.35,.42*scale,d+.35),mats.concrete);foundation.position.y=.2*scale;foundation.castShadow=true;g.add(foundation);
 const roofMat=mats.metal,roofSnow=cabinSnowMat;
 for(const sign of [-1,1]){
  const panel=new THREE.Mesh(new THREE.BoxGeometry(w*.62,.18*scale,d*1.22),roofMat);panel.position.set(sign*w*.25,h+.88*scale,0);panel.rotation.z=sign*.55;panel.castShadow=true;panel.receiveShadow=true;g.add(panel);
  const snowCap=new THREE.Mesh(new THREE.BoxGeometry(w*.6,.08*scale,d*1.18),roofSnow);snowCap.position.set(sign*w*.25,h+.99*scale,.02);snowCap.rotation.z=sign*.55;g.add(snowCap);
 }
 const chimney=new THREE.Mesh(new THREE.BoxGeometry(.7*scale,2.1*scale,.75*scale),mats.building);chimney.position.set(w*.27,h+1.25*scale,-d*.22);chimney.castShadow=true;g.add(chimney);
 const doorGeo=new THREE.BoxGeometry(.9*scale,2.05*scale,.12);applyPhysicalBoxUV(doorGeo,.9*scale,2.05*scale,.12,1.8*scale);
 const door=new THREE.Mesh(doorGeo,cabinWoodMat);door.position.set(-w*.24,1.22*scale,d/2+.07);g.add(door);
 const frameMat=mat(0x302a25,.62),windowMat=new THREE.MeshStandardMaterial({color:0xffd49a,emissive:0xffa64c,emissiveIntensity:.85,roughness:.2});
 for(const x of [-w*.28,w*.28]){
  const frame=new THREE.Mesh(new THREE.BoxGeometry(1.05*scale,1.12*scale,.16),frameMat);frame.position.set(x,2.1*scale,d/2+.09);g.add(frame);
  const glass=new THREE.Mesh(new THREE.PlaneGeometry(.82*scale,.9*scale),windowMat);glass.position.set(x,2.1*scale,d/2+.18);g.add(glass);
  const cross=new THREE.Mesh(new THREE.BoxGeometry(.055*scale,1.0*scale,.05),frameMat);cross.position.set(x,2.1*scale,d/2+.2);g.add(cross);
 }
 g.position.set(side*(22+Math.random()*10),0,z);g.rotation.y=side*.04;scene.add(g);scenery.push(g);
}
for(let z=-238;z<-28;z+=48)for(const side of [-1,1])if(Math.random()<.78)addAlpineCabin(side,z,.82+Math.random()*.32);

const urbanMat=[mat(0x55575a,.88),mat(0x343b43,.82),mat(0x77716b,.9),mat(0x3c4b55,.7)];
const sidewalkMat=mat(0x777a79,.92),curbMat=mat(0xb4a99a,.85);
for(const side of [-1,1]){
 const sidewalk=new THREE.Mesh(new THREE.BoxGeometry(2.5,.18,440),sidewalkMat);
 sidewalk.position.set(side*5.7,.02,-85);sidewalk.receiveShadow=true;scene.add(sidewalk);
 const curb=new THREE.Mesh(new THREE.BoxGeometry(.16,.28,440),curbMat);
 curb.position.set(side*4.55,.12,-85);scene.add(curb);
}
function addCityBlock(side,z){
 const g=new THREE.Group(),w=7+Math.random()*5,d=9+Math.random()*8,h=13+Math.random()*27,x=side*(13+Math.random()*9);
 const body=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),urbanMat[Math.floor(Math.random()*urbanMat.length)]);
 body.position.y=h/2-.05;body.castShadow=true;body.receiveShadow=true;g.add(body);
 const geo=new THREE.PlaneGeometry(.72,.95),wm=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.28,metalness:.18,emissive:0xffb36b,emissiveIntensity:.45});
 const windows=new THREE.InstancedMesh(geo,wm,36),dummy=new THREE.Object3D();let n=0;
 for(let f=1;f<Math.min(9,Math.floor(h/2.5));f++)for(let c=0;c<4;c++){
  if(Math.random()<.16)continue;
  dummy.position.set(-w*.36+c*w*.24,f*2.35-h/2,d/2+.012);dummy.updateMatrix();windows.setMatrixAt(n++,dummy.matrix);
 }
 windows.count=n;windows.instanceMatrix.needsUpdate=true;g.add(windows);
 const roof=new THREE.Mesh(new THREE.BoxGeometry(w*.72,.45,d*.72),mats.metal);roof.position.y=h+.12;g.add(roof);
 g.position.set(x,0,z);scene.add(g);scenery.push(g);
}
// Open snowy forest replaces dense city blocks for the winter railway route.
function addPalm(x,z,s=1){
 const g=new THREE.Group(),trunk=new THREE.Mesh(new THREE.CylinderGeometry(.13*s,.22*s,4.2*s,8),mats.bark);
 trunk.position.y=2.1*s;trunk.castShadow=true;g.add(trunk);
 for(let i=0;i<8;i++){const a=i*Math.PI/4,leaf=new THREE.Mesh(new THREE.ConeGeometry(.19*s,3.1*s,5),mats.palm);
 leaf.position.set(Math.cos(a)*1.12*s,4.05*s+Math.sin(i*1.7)*.22*s,Math.sin(a)*1.12*s);
 leaf.rotation.z=-Math.cos(a)*.95;leaf.rotation.x=Math.sin(a)*.95;g.add(leaf)}
 g.position.set(x,0,z);scene.add(g);scenery.push(g);
}
// No palms in the winter route.
function addStreetLamp(side,z){
 const g=new THREE.Group(),pole=new THREE.Mesh(new THREE.CylinderGeometry(.055,.085,5.5,8),mats.metal);
 pole.position.y=2.75;g.add(pole);
 const arm=new THREE.Mesh(new THREE.BoxGeometry(.08,.08,1.3),mats.metal);arm.position.set(-side*.48,5.35,0);g.add(arm);
 const head=new THREE.Mesh(new THREE.BoxGeometry(.42,.16,.55),mats.lamp);head.position.set(-side*.95,5.25,0);g.add(head);
 g.position.set(side*5.1,0,z);scene.add(g);scenery.push(g);
}
for(let z=-250;z<100;z+=34)for(const side of [-1,1])addStreetLamp(side,z);
function addRailSignal(side,z){
 const g=new THREE.Group();const pole=new THREE.Mesh(new THREE.CylinderGeometry(.07,.1,3.8,8),mats.metal);pole.position.y=1.9;pole.castShadow=true;g.add(pole);
 const housing=new THREE.Mesh(new THREE.BoxGeometry(.52,1.05,.34),mat(0x202a31,.55,.35));housing.position.y=3.35;g.add(housing);
 for(let i=0;i<3;i++){const lamp=new THREE.Mesh(new THREE.CircleGeometry(.13,16),mat(0xffffff,.2,.1,{emissive:i===0?0xff3939:i===1?0xffbd3d:0x45ff8b,emissiveIntensity:.75}));lamp.position.set(0,3.68-i*.32,-.18);g.add(lamp)}
 g.position.set(side*5.25,0,z);scene.add(g);scenery.push(g);
}
for(let z=-210;z<100;z+=84)for(const side of [-1,1])addRailSignal(side,z);

const runner=new THREE.Group();scene.add(runner);
const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.34,.55,5,9),mats.blue);torso.position.y=1.2;torso.castShadow=true;runner.add(torso);
const chest=new THREE.Mesh(new THREE.BoxGeometry(.48,.16,.12),mats.cyan);chest.position.set(0,1.42,-.31);runner.add(chest);
const head=new THREE.Mesh(new THREE.SphereGeometry(.265,18,14),mats.skin);head.position.y=1.94;head.castShadow=true;runner.add(head);
const hair=new THREE.Mesh(new THREE.SphereGeometry(.28,16,10,0,Math.PI*2,0,Math.PI*.58),mat(0xd8ad48));hair.position.set(0,2.02,.025);runner.add(hair);
const face=new THREE.Mesh(new THREE.SphereGeometry(.205,16,12),mat(0xe5b38f,.84));face.scale.set(1,.82,.72);face.position.set(0,1.91,-.205);runner.add(face);
const eyeMat=mat(0x18202a,.35),eyeWhite=mat(0xf4eee4,.38);
for(const x of [-.082,.082]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.028,8,6),eyeWhite);eye.position.set(x,1.96,-.365);runner.add(eye);const pupil=new THREE.Mesh(new THREE.SphereGeometry(.014,8,6),eyeMat);pupil.position.set(x,1.96,-.389);runner.add(pupil)}
const visor=new THREE.Mesh(new THREE.BoxGeometry(.43,.12,.1),mats.visor);visor.position.set(0,2.025,-.235);runner.add(visor);
const jacketFront=new THREE.Mesh(new THREE.BoxGeometry(.42,.52,.025),mat(0x3e6680,.72));jacketFront.position.set(0,1.23,-.33);runner.add(jacketFront);
const zip=new THREE.Mesh(new THREE.BoxGeometry(.018,.47,.018),mat(0xb9cbd1,.3,.55));zip.position.set(0,1.23,-.35);runner.add(zip);
const backpack=new THREE.Mesh(new THREE.BoxGeometry(.47,.55,.23),mats.dark);backpack.position.set(0,1.28,.3);runner.add(backpack);
const legs=[],arms=[];
for(const x of [-.2,.2]){
 const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.12,.43,4,8),mats.dark);leg.position.set(x,.48,0);leg.castShadow=true;runner.add(leg);legs.push(leg);
 const boot=new THREE.Mesh(new THREE.BoxGeometry(.24,.15,.38),mat(0x101b26));boot.position.set(x,.15,-.08);runner.add(boot);
 const arm=new THREE.Mesh(new THREE.CapsuleGeometry(.09,.38,4,8),mats.blue);arm.position.set(x*2,1.28,0);arm.castShadow=true;runner.add(arm);arms.push(arm);
}
runner.position.set(0,0,2.15);
const physicsBody=physicsWorld.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,.73,2.15).lockRotations().setLinearDamping(.05));
physicsWorld.createCollider(RAPIER.ColliderDesc.capsule(.45,.28).setFriction(.8),physicsBody);
const runnerShadow=new THREE.Mesh(new THREE.CircleGeometry(.7,24),new THREE.MeshBasicMaterial({color:0x001018,transparent:true,opacity:.25}));runnerShadow.rotation.x=-Math.PI/2;runnerShadow.position.set(0,.015,2.15);scene.add(runnerShadow);

const lanes=[-3,0,3],obstacles=[],coins=[],particles=[],powerups=[];
let running=false,dist=0,speed=14,elapsed=0,spawnTimer=.9,playerY=0,targetLane=1,coinCount=0,swipe=null,shake=0,slideTimer=0,magnetTimer=0,shieldCharges=0,powerupTimer=9;
const clock=new THREE.Clock();
// Localized snowfall particles keep the scene alive without a heavy post-processing pass.
const snowCount=innerWidth<760?240:420;
const snowPositions=new Float32Array(snowCount*3);
for(let i=0;i<snowCount;i++){snowPositions[i*3]=(Math.random()-.5)*34;snowPositions[i*3+1]=Math.random()*15;snowPositions[i*3+2]=-Math.random()*85+12}
const snowGeometry=new THREE.BufferGeometry();snowGeometry.setAttribute('position',new THREE.BufferAttribute(snowPositions,3));
const snowParticles=new THREE.Points(snowGeometry,new THREE.PointsMaterial({color:0xf5fbff,size:.075,transparent:true,opacity:.72,depthWrite:false,sizeAttenuation:true}));scene.add(snowParticles);
function spawnObstacle(z){
 const lane=Math.floor(Math.random()*3),r=Math.random();let mesh,type;
 if(r<.26){mesh=new THREE.Mesh(new THREE.BoxGeometry(1.25,.9,.95),mats.red);mesh.position.y=.46;type='block';}
 else if(r<.56){mesh=new THREE.Group();const panel=new THREE.Mesh(new THREE.BoxGeometry(1.35,1.65,.35),mats.orange);panel.position.y=.85;mesh.add(panel);const postMat=mat(0x303a44);postMat.userData.dynamicOwned=true;for(const x of [-.72,.72]){const post=new THREE.Mesh(new THREE.BoxGeometry(.12,1.9,.45),postMat);post.position.set(x,.95,0);mesh.add(post)}type='barrier';}
 else if(r<.72){mesh=new THREE.Group();const beam=new THREE.Mesh(new THREE.BoxGeometry(1.75,.28,.42),mats.orange);beam.position.y=1.13;mesh.add(beam);for(const x of [-.78,.78]){const post=new THREE.Mesh(new THREE.BoxGeometry(.13,1.15,.42),mats.metal);post.position.set(x,.56,0);mesh.add(post)}const warning=new THREE.Mesh(new THREE.BoxGeometry(1.35,.055,.44),mats.red);warning.position.set(0,1.13,-.01);mesh.add(warning);type='slide';}
 else if(r<.87){mesh=new THREE.Group();const drum=new THREE.Mesh(new THREE.CylinderGeometry(.48,.48,.95,12),mats.purple);drum.rotation.z=Math.PI/2;drum.position.y=.48;mesh.add(drum);const stripe=new THREE.Mesh(new THREE.TorusGeometry(.42,.055,7,18),mats.orange);stripe.position.y=.48;stripe.rotation.y=Math.PI/2;mesh.add(stripe);type='barrel';}
 else {mesh=new THREE.Group();const trainMat=mat(0x25445c,.45,.45);trainMat.userData.dynamicOwned=true;const body=new THREE.Mesh(new THREE.BoxGeometry(2.35,3.15,15),trainMat);body.position.y=1.58;mesh.add(body);const stripe=new THREE.Mesh(new THREE.BoxGeometry(2.38,.22,15.02),mats.orange);stripe.position.y=1.15;mesh.add(stripe);for(let z0=-6;z0<=6;z0+=3){const window=new THREE.Mesh(new THREE.BoxGeometry(2.36,.62,.08),mats.glass);window.position.set(0,2.25,z0);mesh.add(window)}type='train';}
 mesh.position.x=lanes[lane];mesh.position.z=z;mesh.traverse(o=>{if(o.isMesh)o.castShadow=true});scene.add(mesh);obstacles.push({mesh,lane,type});
}
function spawnCoin(z,laneOverride=null){
 const lane=laneOverride===null?Math.floor(Math.random()*3):laneOverride,group=new THREE.Group();
 const ring=new THREE.Mesh(new THREE.TorusGeometry(.31,.095,9,20),mats.gold);group.add(ring);
 const coinCoreMat=mat(0xffe78a,.25,.35);coinCoreMat.userData.dynamicOwned=true;const core=new THREE.Mesh(new THREE.CircleGeometry(.22,20),coinCoreMat);core.position.z=-.015;group.add(core);
 group.position.set(lanes[lane],1.3,z);scene.add(group);coins.push({mesh:group,lane});
}
function spawnCoinTrail(z,lane){for(let i=0;i<6;i++)spawnCoin(z-i*3.1,lane)}
function spawnPowerup(z){
 const lane=Math.floor(Math.random()*3),g=new THREE.Group();
 const ring=new THREE.Mesh(new THREE.TorusGeometry(.38,.09,9,24),mats.cyan);g.add(ring);
 const powerCoreMat=mat(0x9dffdc,.25,.35,{emissive:0x168c75,emissiveIntensity:.7});powerCoreMat.userData.dynamicOwned=true;const core=new THREE.Mesh(new THREE.OctahedronGeometry(.27,1),powerCoreMat);g.add(core);
 g.position.set(lanes[lane],1.45,z);scene.add(g);powerups.push({mesh:g,type:Math.random()<.58?'magnet':'shield',lane});
}
function burst(x,y,z,color=0x55eaff,count=10){
 for(let i=0;i<count;i++){const particleMat=new THREE.MeshBasicMaterial({color,transparent:true});particleMat.userData.dynamicOwned=true;const m=new THREE.Mesh(new THREE.SphereGeometry(.045+Math.random()*.045,6,6),particleMat);m.position.set(x,y,z);scene.add(m);particles.push({mesh:m,v:new THREE.Vector3((Math.random()-.5)*5,Math.random()*5,(Math.random()-.5)*5),life:.55+Math.random()*.35});}
}
function disposeDynamicObject(object){scene.remove(object);object.traverse(node=>{if(node.geometry)node.geometry.dispose();if(node.material){const list=Array.isArray(node.material)?node.material:[node.material];for(const material of list)if(material.userData?.dynamicOwned)material.dispose();}});}
function clearRunObjects(){for(const o of obstacles)disposeDynamicObject(o.mesh);for(const c of coins)disposeDynamicObject(c.mesh);for(const p of particles)disposeDynamicObject(p.mesh);for(const p of powerups)disposeDynamicObject(p.mesh);obstacles.length=0;coins.length=0;particles.length=0;powerups.length=0;}
function reset(){
 clearRunObjects();dist=0;speed=14;elapsed=0;spawnTimer=.85;playerY=0;magnetTimer=0;shieldCharges=0;powerupTimer=9;physicsBody.setTranslation({x:0,y:.73,z:2.15},true);physicsBody.setLinvel({x:0,y:0,z:0},true);physicsBody.wakeUp();targetLane=1;coinCount=0;shake=0;
 runner.position.set(0,0,2.15);runner.rotation.set(0,0,0);runner.scale.set(1,1,1);runnerShadow.position.x=0;slideTimer=0;
 $('distance').textContent='0 м';$('coins').textContent='0';$('progress').style.width='0%';
 for(let i=0;i<5;i++){spawnObstacle(-25-i*19);if(i%2===0)spawnCoinTrail(-34-i*24,Math.floor(Math.random()*3))}
 running=true;$('overlay').classList.add('hidden');$('touch-hint').style.opacity='.8';
}
function jump(){if(running&&playerY<=.035&&physicsBody.linvel().y<.25){physicsBody.setLinvel({x:0,y:10.5,z:0},true);burst(runner.position.x,.12,2.1,0x4deaff,5)}}
function changeLane(dir){if(running)targetLane=THREE.MathUtils.clamp(targetLane+dir,0,2);}
function slide(){if(running&&playerY<.12)slideTimer=.9;}
function finish(){
 if(!running)return;running=false;shake=.35;
 const score=Math.floor(dist),best=Math.max(score,Number(storage.get('or3d_best','0')));
 storage.set('or3d_best',best);$('best').textContent=best+' м';$('menu-best').textContent=best+' м';
 $('intro').innerHTML='Забег окончен! <b>'+score+' м</b><br>Собрано монет: <b>'+coinCount+'</b>';
 $('play').innerHTML='ЕЩЁ РАЗ <span>↻</span>';$('overlay').classList.remove('hidden');$('touch-hint').style.opacity='0';
 $('flash').classList.add('hit');setTimeout(()=>$('flash').classList.remove('hit'),160);
}
function pointerDown(e){if(!running)return;swipe={x:e.clientX,y:e.clientY,time:performance.now()};try{canvas.setPointerCapture(e.pointerId)}catch{}}
function pointerUp(e){
 if(!swipe)return;const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;
 if(Math.abs(dx)>Math.abs(dy)&&Math.abs(dx)>25)changeLane(dx>0?1:-1);else if(dy < -22)jump();else if(dy > 22)slide();else jump();swipe=null;
}
canvas.addEventListener('pointerdown',pointerDown);
canvas.addEventListener('pointerup',pointerUp);
canvas.addEventListener('pointercancel',()=>swipe=null);
$('play').addEventListener('pointerdown',e=>{e.preventDefault();reset()});
addEventListener('keydown',e=>{if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();if(e.code==='Space'||e.code==='ArrowUp')jump();if(e.code==='ArrowLeft'||e.code==='KeyA')changeLane(-1);if(e.code==='ArrowRight'||e.code==='KeyD')changeLane(1);if(e.code==='ArrowDown'||e.code==='KeyS')slide();if(!running&&e.code==='Enter')reset()});
$('best').textContent=storage.get('or3d_best','0')+' м';$('menu-best').textContent=$('best').textContent;

function animate(){
 requestAnimationFrame(animate);
 const dt=Math.min(clock.getDelta(),.033),t=clock.elapsedTime;
 if(running){
  elapsed+=dt;speed=Math.min(14+elapsed*.25,30);dist+=speed*dt*.8;
  $('distance').textContent=Math.floor(dist)+' м';$('progress').style.width=(dist%500)/5+'%';
  physicsBody.setTranslation({x:runner.position.x,y:physicsBody.translation().y,z:2.15},true);physicsWorld.timestep=dt;physicsWorld.step();playerY=Math.max(0,physicsBody.translation().y-.73);slideTimer=Math.max(0,slideTimer-dt);
  runner.position.y=playerY;runner.scale.y=THREE.MathUtils.damp(runner.scale.y,slideTimer>0?.52:1,18,dt);runner.position.x=THREE.MathUtils.damp(runner.position.x,lanes[targetLane],13,dt);
  runner.rotation.z=THREE.MathUtils.damp(runner.rotation.z,(lanes[targetLane]-runner.position.x)*-.075,10,dt);
  runner.rotation.x=Math.sin(elapsed*13)*.025;
  runnerShadow.position.x=runner.position.x;runnerShadow.scale.setScalar(1-playerY*.16);runnerShadow.material.opacity=.25-playerY*.07;
  if(playerY<.03){legs[0].rotation.x=Math.sin(elapsed*13)*.58;legs[1].rotation.x=-legs[0].rotation.x;arms[0].rotation.x=-legs[0].rotation.x*.7;arms[1].rotation.x=-legs[1].rotation.x*.7}
  spawnTimer-=dt;powerupTimer-=dt;if(spawnTimer<=0){spawnObstacle(-100);if(Math.random()<.82)spawnCoinTrail(-112,Math.floor(Math.random()*3));spawnTimer=Math.max(.72,1.42-elapsed*.006)}if(powerupTimer<=0){if(Math.random()<.72)spawnPowerup(-92);powerupTimer=14+Math.random()*9}
  for(let i=obstacles.length-1;i>=0;i--){
   const o=obstacles[i];o.mesh.position.z+=speed*dt;if(o.type==='barrel')o.mesh.rotation.z+=dt*2;
   if(o.mesh.position.z>8){disposeDynamicObject(o.mesh);obstacles.splice(i,1);continue}
   const same=Math.abs(o.mesh.position.x-runner.position.x)<(o.type==='train'?1.55:.88),near=Math.abs(o.mesh.position.z-runner.position.z)<(o.type==='train'?8.1:.78);
   const safe=o.type==='slide'?slideTimer>0:o.type==='barrier'?playerY>1.82:o.type==='block'?playerY>1.05:o.type==='barrel'?playerY>1.12:o.type==='train'?false:playerY>1.42;
   if(same&&near&&!safe){if(shieldCharges>0){shieldCharges--;o.mesh.position.z=9;burst(runner.position.x,1,2.1,0x55eaff,22);$('power-status').textContent='ЩИТ: '+shieldCharges}else{burst(runner.position.x,1,2.1,0xff5264,18);finish();break}}
  }
  if(magnetTimer>0){for(const c of coins){const dx=runner.position.x-c.mesh.position.x,dz=runner.position.z-c.mesh.position.z;if(Math.abs(dz)<18){c.mesh.position.x+=dx*Math.min(1,dt*4);c.mesh.position.z+=dz*Math.min(1,dt*1.5)}}}
  for(let i=coins.length-1;i>=0;i--){
   const c=coins[i];c.mesh.position.z+=speed*dt;c.mesh.rotation.y+=dt*3.5;c.mesh.position.y=1.3+Math.sin(t*5+i)*.08;
   if(c.mesh.position.z>8){disposeDynamicObject(c.mesh);coins.splice(i,1);continue}
   if(Math.abs(c.mesh.position.x-runner.position.x)<.85&&Math.abs(c.mesh.position.z-runner.position.z)<1){burst(c.mesh.position.x,1.3,c.mesh.position.z,0xffd34f,8);disposeDynamicObject(c.mesh);coins.splice(i,1);coinCount++;$('coins').textContent=coinCount;const total=Number(storage.get('or3d_coins','0'))+1;storage.set('or3d_coins',total)}
  }
  for(const d of dashes)d.position.z+=speed*dt;if(dashes.length&&dashes[0].position.z>12)for(const d of dashes)d.position.z-=288;
  for(const s of scenery){s.position.z+=speed*dt;if(s.position.z>18)s.position.z-=390}
  sleeperMesh.position.z+=speed*dt;if(sleeperMesh.position.z>12)sleeperMesh.position.z-=380;
  const sp=snowGeometry.attributes.position;for(let i=0;i<sp.count;i++){let x=sp.getX(i),y=sp.getY(i),z=sp.getZ(i);y-=dt*(1.8+(i%7)*.12);z+=speed*dt*.18;x+=Math.sin(t*1.2+i)*dt*.12;if(y<0){y=14+Math.random()*2;z=-80+Math.random()*92}if(z>13)z=-82;sp.setXYZ(i,x,y,z)}sp.needsUpdate=true;
 }
 if(running){
  for(let i=powerups.length-1;i>=0;i--){
   const p=powerups[i];p.mesh.position.z+=speed*dt;p.mesh.rotation.y+=dt*2.8;p.mesh.position.y=1.45+Math.sin(t*4+i)*.12;
   if(p.mesh.position.z>8){disposeDynamicObject(p.mesh);powerups.splice(i,1);continue}
   if(Math.abs(p.mesh.position.x-runner.position.x)<.9&&Math.abs(p.mesh.position.z-runner.position.z)<1.15){
    if(p.type==='magnet'){magnetTimer=10;burst(p.mesh.position.x,1.4,p.mesh.position.z,0x55eaff,16);$('power-status').textContent='МАГНИТ 10с'}
    else{shieldCharges=Math.min(2,shieldCharges+1);burst(p.mesh.position.x,1.4,p.mesh.position.z,0x9dffdc,16);$('power-status').textContent='ЩИТ: '+shieldCharges}
    disposeDynamicObject(p.mesh);powerups.splice(i,1);
   }
  }
  magnetTimer=Math.max(0,magnetTimer-dt);if(magnetTimer<=0&&$('power-status').textContent.startsWith('МАГНИТ'))$('power-status').textContent=shieldCharges?'ЩИТ: '+shieldCharges:'';
 }
 for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;p.mesh.position.addScaledVector(p.v,dt);p.v.y-=9*dt;p.mesh.material.opacity=Math.max(0,p.life);if(p.life<=0){disposeDynamicObject(p.mesh);particles.splice(i,1)}}
 snowParticles.position.x=runner.position.x*.18;
 const followX=runner.position.x*.48;
 if(shake>0){shake=Math.max(0,shake-dt);camera.position.x=THREE.MathUtils.damp(camera.position.x,followX,7,dt)+(Math.random()-.5)*shake*1.1;}
 else camera.position.x=THREE.MathUtils.damp(camera.position.x,followX,5.5,dt);
 camera.position.y=THREE.MathUtils.damp(camera.position.y,4.35+playerY*.10,3.2,dt)+Math.sin(t*1.3)*.025;
 camera.position.z=THREE.MathUtils.damp(camera.position.z,10.4,3,dt);
 camera.lookAt(THREE.MathUtils.damp(camera.position.x,runner.position.x*.22,3,dt),1.12+playerY*.12,-8.4);
 renderer.render(scene,camera);
}
animate();
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(renderPixelRatio())});
