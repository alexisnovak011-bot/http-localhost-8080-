import * as THREE from 'three';
import './style.css';

const $ = id => document.getElementById(id);
const canvas = $('world');
const store = {
  get(k, fallback='0') { try { return localStorage.getItem(k) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, String(v)); } catch {} }
};

const scene = new THREE.Scene();
// Define device profile before creating the sky canvas, which reads it immediately.
const mobile = () => innerWidth < 760;
// Layered procedural atmosphere: a high-resolution equirectangular sky with
// soft cloud banks, a warm sun halo and a cooler horizon for real depth.
function createAtmosphericSky() {
  const canvas = document.createElement('canvas');
  canvas.width = mobile() ? 1024 : 2048; canvas.height = mobile() ? 512 : 1024;
  const ctx = canvas.getContext('2d');
  // Keep the full horizon gradient on both desktop (2048x1024) and mobile
  // (1024x512). Fixed desktop coordinates previously cropped the lower sky
  // on phones and removed the warm horizon transition.
  const scale = canvas.width / 2048;
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, '#244c70');
  sky.addColorStop(.28, '#5685a4');
  sky.addColorStop(.62, '#a9c5d0');
  sky.addColorStop(1, '#e1d9c8');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const sunX = 1510 * scale, sunY = 355 * scale, sunRadius = 470 * scale;
  const glow = ctx.createRadialGradient(sunX, sunY, 12 * scale, sunX, sunY, sunRadius);
  glow.addColorStop(0, 'rgba(255,239,205,.95)');
  glow.addColorStop(.12, 'rgba(255,222,174,.48)');
  glow.addColorStop(.42, 'rgba(255,220,185,.13)');
  glow.addColorStop(1, 'rgba(255,220,185,0)');
  ctx.fillStyle = glow; ctx.fillRect(900 * scale, 0, 1100 * scale, 900 * scale);
  let seed = 87231;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  // Broad, translucent cloud layers keep the sky calm rather than noisy.
  for (let layer = 0; layer < 3; layer++) {
    const yBase = (230 + layer * 145) * scale;
    for (let i = 0; i < 95; i++) {
      const x = (rand() * 2300 - 120) * scale;
      const y = yBase + (rand() - .5) * (90 + layer * 35) * scale;
      const rx = (55 + rand() * 150) * scale, ry = (9 + rand() * 25) * scale;
      const cloud = ctx.createRadialGradient(x, y, 2, x, y, rx);
      const alpha = .045 + rand() * .075;
      cloud.addColorStop(0, `rgba(255,255,255,${alpha})`);
      cloud.addColorStop(.55, `rgba(239,244,242,${alpha * .55})`);
      cloud.addColorStop(1, 'rgba(239,244,242,0)');
      ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx);
      ctx.fillStyle = cloud; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}
scene.background = createAtmosphericSky();
scene.fog = new THREE.Fog(0xc3d0d0, 78, 285);
const camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, .1, 300);
camera.position.set(0, 5.0, 11.6);
camera.lookAt(0, 1.25, -11.5);

// Keep a conservative profile for genuinely weak phones; do not classify every modern
// high-DPI phone as low-end solely because its display has a dense pixel grid.
const lowPowerDevice = () => mobile() && (
  (navigator.hardwareConcurrency || 4) <= 4 ||
  (navigator.deviceMemory || 4) <= 3
);
const renderer = new THREE.WebGLRenderer({
  canvas,
  // Avoid costly multisampling on phones; the reduced render scale is smoother.
  antialias: !mobile() && !lowPowerDevice(),
  powerPreference: 'high-performance'
});
let adaptiveScale=1;
const basePixelRatio=()=>Math.min(devicePixelRatio||1,lowPowerDevice()?0.76:mobile()?1.02:1.65);
const pixelRatio=()=>basePixelRatio()*adaptiveScale;
renderer.setPixelRatio(pixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
// Real-time shadow maps are a major GPU cost on mobile. Keep them on desktop.
renderer.shadowMap.enabled = !mobile();
renderer.shadowMap.autoUpdate = !mobile();
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Bake the procedural sky into an image-based lighting environment for natural
// reflections on metal, glass, train paint and the PBR materials.
// PMREM reflection baking is expensive at startup on mobile GPUs; desktop keeps it.
if (!mobile()) {
  const environmentBake = new THREE.PMREMGenerator(renderer);
  environmentBake.compileEquirectangularShader();
  const skyEnvironmentTarget = environmentBake.fromEquirectangular(scene.background);
  scene.environment = skyEnvironmentTarget.texture;
  scene.environmentIntensity = .58;
  environmentBake.dispose();
}

scene.add(new THREE.HemisphereLight(0xe8f4ff, 0x454239, 1.55));
const sun = new THREE.DirectionalLight(0xffe4c4, 3.1);
sun.position.set(-16, 27, 13);
sun.castShadow = !mobile();
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -17; sun.shadow.camera.right = 17;
sun.shadow.camera.top = 24; sun.shadow.camera.bottom = -13;
sun.shadow.camera.near = .5; sun.shadow.camera.far = 95;
sun.shadow.bias = -.00012;
sun.shadow.normalBias = .025;
sun.shadow.radius = 3;
scene.add(sun);
const fill = new THREE.DirectionalLight(0x91c9e8, .82);
fill.position.set(12, 10, -24); scene.add(fill);
const rim = new THREE.DirectionalLight(0xffd9ad, .42);
rim.position.set(2, 8, 18); scene.add(rim);

const material = (color, roughness=.8, metalness=0, extra={}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const mats = {
  asphalt: material(0xffffff, .96), platform: material(0xffffff, .94),
  brick: material(0xffffff, .9), concrete: material(0xffffff, .95),
  tunnelCeiling: material(0xc4cbc8,.88),
  steel: material(0xffffff, .42, .78), train: material(0xffffff, .34, .58),
  wood: material(0xffffff, .9), tactile: material(0xffffff, .9),
  rail: material(0xb9c7ce, .26, .88), rubber: material(0x151d24, .9),
  glass: material(0x173b50, .18, .58, { emissive: 0x0b2637, emissiveIntensity: .28 }),
  yellow: material(0xffc33c, .45, .08), white: material(0xf4f5ef, .5),
  red: material(0xf04f48, .42), blue: material(0x168bc1, .42),
  green: material(0x23b879, .48), black: material(0x101820, .7),
  lamp: material(0xffe7a9,.22,.05,{emissive:0xffc76a,emissiveIntensity:2.2}),
  gold: material(0xffd34e, .22, .72, { emissive: 0x9b5b08, emissiveIntensity: .45 }),
  neon: material(0x45e8ff, .2, .15, { emissive: 0x087d9a, emissiveIntensity: 1.1 }),
  ballast: material(0x77736a,.98), gravel: material(0x77736a,.98),
  grass: material(0x527447,.98), rock: material(0x77766f,.96), woodAlt: material(0x62452f,.9),
  paving: material(0xaaa79d,.88), facadeStone: material(0x9b9890,.9),
  rust: material(0x72503b,.78,.62), oxidized: material(0x46545a,.72,.68),
  paintedMetal: material(0x416b5a,.48,.52),
  distantGround: material(0xffffff,.98), forestFloor: material(0xffffff,.98),
  dirt: material(0xffffff,.98), soil: material(0xffffff,.98),
  asphaltAlt: material(0xffffff,.96), roadAlt: material(0xffffff,.96), brickAltA: material(0xffffff,.9), brickAltB: material(0xffffff,.9),
  concreteAltA: material(0xffffff,.95), concreteAltB: material(0xffffff,.95),
  corrugated: material(0xffffff,.48,.62), facadeAltA: material(0xffffff,.9), facadeAltB: material(0xffffff,.9),
  grassAltA: material(0xffffff,.98), grassAltB: material(0xffffff,.98),
  groundAltA: material(0xffffff,.98), groundAltB: material(0xffffff,.98),
  groundAltC: material(0xffffff,.98), groundAltD: material(0xffffff,.98),
  groundAltE: material(0xffffff,.98), groundAltF: material(0xffffff,.98),
  metalAlt: material(0xffffff,.55,.68), walkway: material(0xffffff,.55,.65),
  plasterAltA: material(0xffffff,.9), plasterAltB: material(0xffffff,.9),
  rustAlt: material(0xffffff,.78,.62), woodAltA: material(0xffffff,.9), woodAltB: material(0xffffff,.9),
  facadeA: material(0x9b8774,.88), facadeB: material(0x647987,.86), facadeC: material(0xb3a38c,.9),
  trim: material(0x343d43,.62,.22), foliage: material(0x426b4c,.92),
  foliageLight: material(0x91b85a,.88), foliageDeep: material(0x285b36,.94), bark: material(0x49301f,.98), brickDark: material(0x594a43,.92),
  windowWarm: material(0x9ac9d4,.2,.18,{emissive:0xffc56a,emissiveIntensity:.42})
};

const loader = new THREE.TextureLoader();
const textureRoot = import.meta.env.BASE_URL + 'textures/';
// Consistent high-quality filtering for downloaded PBR maps and generated fallback maps.
// Anisotropic filtering is expensive on entry-level mobile GPUs; keep mipmaps
// enabled there to avoid shimmer, but reserve high anisotropy for stronger devices.
const textureAnisotropy = Math.min(
  renderer.capabilities.getMaxAnisotropy(),
  lowPowerDevice() ? 1 : mobile() ? 4 : 8
);
function configureTexture(tex, color=false, rx=1, ry=1) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = textureAnisotropy;
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
const pbrTextureCache = new Map();
const assignedPbrTargets = new WeakSet();
function pbr(id, target, rx=1, ry=1, bump=.55, preserveTint=false) {
  // A material must own exactly one texture set. Reusing a target for several
  // asynchronous loads caused unrelated surfaces to overwrite one another.
  if (assignedPbrTargets.has(target)) {
    console.error('[Obstacle Rush] Duplicate PBR material assignment blocked:', id, target);
    return;
  }
  assignedPbrTargets.add(target);
  const root = textureRoot + id + '_1K-JPG_';
  const load = (name, srgb=false) => {
    const url = root + name + '.jpg';
    if (!pbrTextureCache.has(url)) {
      pbrTextureCache.set(url, new Promise(resolve => loader.load(
        url, tex => resolve(tex), undefined, () => resolve(null)
      )));
    }
    // UVs carry world-scale tiling; texture repeat stays at 1 to avoid
    // multiplying the repeat twice and creating tiny, noisy texture patches.
    return pbrTextureCache.get(url).then(base =>
      base ? configureTexture(base.clone(), srgb, 1, 1) : null
    );
  };
  Promise.all([load('Color', true), load('NormalGL'), load('Roughness')]).then(([color, normal, rough]) => {
    if (!color || !normal || !rough) {
      console.warn('[Obstacle Rush] Incomplete PBR set; procedural material retained:', id,
        { color: !!color, normal: !!normal, roughness: !!rough });
      for (const tex of [color, normal, rough]) tex?.dispose();
      return;
    }
    // Release the procedural fallback maps after the real PBR set arrives.
    // These maps are unique to this material; the shared downloaded source
    // textures remain cached and are never disposed here.
    for (const previous of [target.map, target.normalMap, target.roughnessMap]) {
      if (previous && previous !== color && previous !== normal && previous !== rough) previous.dispose();
    }
    target.map = color;
    target.normalMap = normal;
    target.normalScale.set(bump, bump);
    target.roughnessMap = rough;
    // Most world materials use neutral white albedo, while character
    // clothing deliberately keeps its selected skin colour as a tint.
    if (!preserveTint) target.color.set(0xffffff);
    target.needsUpdate = true;
  });
}
// High-resolution procedural PBR fallback: remains available even when remote
// CC0 texture downloads are temporarily unavailable.
function fallbackSurface(base, seed, mode='surface') {
  const size=mobile() ? 192 : 320, c=document.createElement('canvas');c.width=size;c.height=size;
  const g=c.getContext('2d',{willReadFrequently:true});g.fillStyle=base;g.fillRect(0,0,size,size);
  let s=(seed*2654435761)>>>0;
  const rnd=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};
  if(mode==='brick') {
    const bw=128,bh=64;
    for(let y=0;y<size;y+=bh) for(let x=0;x<size;x+=bw) {
      const ox=(y/bh%2)*bw*.5, px=x+ox;
      g.fillStyle='rgba(0,0,0,.34)';g.fillRect(px+2,y+3,bw-5,bh-6);
      g.fillStyle='rgba(255,255,255,.13)';g.fillRect(px+4,y+4,bw-10,3);
      g.fillStyle='rgba(255,255,255,.045)';g.fillRect(px+4,y+8,bw-10,bh-15);
      for(let k=0;k<18;k++){g.fillStyle=rnd()>.5?'rgba(20,12,9,.10)':'rgba(255,220,190,.07)';g.fillRect(px+5+rnd()*(bw-12),y+7+rnd()*(bh-15),2+rnd()*9,2+rnd()*5)}
    }
  } else if(mode==='metal') {
    for(let y=0;y<size;y+=5){g.fillStyle=y%10?'rgba(255,255,255,.045)':'rgba(0,0,0,.13)';g.fillRect(0,y,size,1.5)}
    for(let x=24;x<size;x+=128){g.fillStyle='rgba(0,0,0,.2)';g.beginPath();g.arc(x,24,5,0,Math.PI*2);g.fill();g.fillStyle='rgba(255,255,255,.28)';g.beginPath();g.arc(x-1,22,2,0,Math.PI*2);g.fill()}
  } else if(mode==='wood') {
    for(let i=0;i<110;i++){g.strokeStyle=i%3?'rgba(35,20,10,.17)':'rgba(255,220,160,.17)';g.lineWidth=1+rnd()*4;g.beginPath();const y=rnd()*size;g.moveTo(0,y);g.bezierCurveTo(140,y-10,350,y+10,size,y+(rnd()-.5)*16);g.stroke()}
    for(let i=0;i<24;i++){g.strokeStyle='rgba(25,15,8,.22)';g.lineWidth=1+rnd()*2;g.beginPath();g.ellipse(rnd()*size,rnd()*size,5+rnd()*20,2+rnd()*7,0,0,Math.PI*2);g.stroke()}
  } else if(mode==='bark') {
    for(let i=0;i<170;i++){const x=rnd()*size,w=1+rnd()*7;g.strokeStyle=rnd()>.5?'rgba(35,20,12,.32)':'rgba(235,190,135,.19)';g.lineWidth=w;g.beginPath();g.moveTo(x,0);g.bezierCurveTo(x+(rnd()-.5)*18,160,x+(rnd()-.5)*22,340,x+(rnd()-.5)*14,size);g.stroke()}
    for(let i=0;i<75;i++){g.fillStyle='rgba(25,18,12,.16)';g.fillRect(rnd()*size,rnd()*size,2+rnd()*5,8+rnd()*30)}
  } else {
    for(let i=0;i<(mobile()?1800:4200);i++){const a=.025+rnd()*.13;g.fillStyle=rnd()>.5?'rgba(255,255,255,'+a+')':'rgba(0,0,0,'+a+')';const z=.5+rnd()*2.5;g.fillRect(rnd()*size,rnd()*size,z,z)}
    if(mode==='concrete') for(let i=0;i<180;i++){g.strokeStyle=rnd()>.5?'rgba(20,25,28,.12)':'rgba(255,255,255,.12)';g.lineWidth=.5+rnd()*1.5;g.beginPath();let x=rnd()*size,y=rnd()*size;g.moveTo(x,y);g.lineTo(x+(rnd()-.5)*35,y+(rnd()-.5)*35);g.stroke()}
  }
  const pixels=g.getImageData(0,0,size,size), data=pixels.data;
  const height=new Float32Array(size*size);
  for(let i=0;i<height.length;i++){const p=i*4;height[i]=(data[p]*.299+data[p+1]*.587+data[p+2]*.114)/255}
  const normalCanvas=document.createElement('canvas');normalCanvas.width=size;normalCanvas.height=size;
  const ng=normalCanvas.getContext('2d'), normal=ng.createImageData(size,size);
  const roughCanvas=document.createElement('canvas');roughCanvas.width=size;roughCanvas.height=size;
  const rg=roughCanvas.getContext('2d'), rough=rg.createImageData(size,size);
  const strength=mode==='metal'?.9:mode==='brick'?2.8:mode==='wood'?2.2:1.8;
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const i=y*size+x, p=i*4;
    const l=height[y*size+Math.max(0,x-1)], r=height[y*size+Math.min(size-1,x+1)];
    const u=height[Math.max(0,y-1)*size+x], d=height[Math.min(size-1,y+1)*size+x];
    const nx=(l-r)*strength, ny=(u-d)*strength, nz=1;
    const inv=1/Math.hypot(nx,ny,nz);
    normal.data[p]=Math.round((nx*inv*.5+.5)*255);
    normal.data[p+1]=Math.round((ny*inv*.5+.5)*255);
    normal.data[p+2]=Math.round((nz*inv*.5+.5)*255);normal.data[p+3]=255;
    const grain=(data[p]+data[p+1]+data[p+2])/3;
    const rv=mode==='metal'?Math.min(235,145+grain*.25):mode==='brick'?218:mode==='wood'?225:238;
    rough.data[p]=rough.data[p+1]=rough.data[p+2]=rv;rough.data[p+3]=255;
  }
  ng.putImageData(normal,0,0);rg.putImageData(rough,0,0);
  return {
    map:configureTexture(new THREE.CanvasTexture(c),true),
    normal:configureTexture(new THREE.CanvasTexture(normalCanvas)),
    roughness:configureTexture(new THREE.CanvasTexture(roughCanvas))
  };
}
function applyFallback(target,color,seed,mode,rx,ry) {
  const maps=fallbackSurface(color,seed,mode);
  // Fallback maps use the same world-space UV density as downloaded PBR maps.
  for(const tex of [maps.map,maps.normal,maps.roughness]) tex.repeat.set(1,1);
  target.map=maps.map;target.normalMap=maps.normal;target.normalScale.set(.72,.72);
  target.roughnessMap=maps.roughness;target.needsUpdate=true;
}
[
  [mats.asphalt,'#454b50',1,'surface',7,18],[mats.platform,'#777b7b',2,'surface',4,14],
  [mats.brick,'#774b3d',3,'brick',3,3],[mats.concrete,'#777b7d',4,'concrete',3,5],
  [mats.steel,'#65737b',5,'metal',2,2],[mats.train,'#1c718e',6,'metal',2,3],
  [mats.wood,'#79502e',7,'wood',2,5],[mats.tactile,'#d1a947',8,'surface',2,5]
].forEach(([m,c,s,mode,x,y])=>applyFallback(m,c,s,mode,x,y));
applyFallback(mats.ballast,'#625f59',31,'surface',9,16);
applyFallback(mats.facadeA,'#9b8774',32,'surface',3,4);
applyFallback(mats.facadeB,'#647987',33,'surface',3,4);
applyFallback(mats.facadeC,'#b3a38c',34,'surface',3,4);
applyFallback(mats.brickDark,'#594a43',35,'brick',4,4);
applyFallback(mats.bark,'#60432f',36,'bark',1,1);
applyFallback(mats.rail,'#9aa7ad',37,'metal',1,18);
applyFallback(mats.trim,'#343d43',38,'metal',2,3);
applyFallback(mats.rubber,'#151d24',39,'surface',2,2);
applyFallback(mats.gravel,'#625f59',40,'surface',10,18);
applyFallback(mats.grass,'#526f3c',46,'surface',3,12);
applyFallback(mats.rock,'#77766f',47,'concrete',2,2);
applyFallback(mats.woodAlt,'#60452f',48,'wood',2,4);
applyFallback(mats.paving,'#aaa79d',41,'concrete',4,16);
applyFallback(mats.facadeStone,'#96938b',42,'concrete',3,4);
applyFallback(mats.rust,'#72503b',43,'metal',2,3);
applyFallback(mats.oxidized,'#46545a',44,'metal',2,3);
applyFallback(mats.paintedMetal,'#416b5a',45,'metal',2,3);
applyFallback(mats.distantGround,'#536b43',49,'surface',8,8);
applyFallback(mats.forestFloor,'#5b5140',50,'surface',7,7);
applyFallback(mats.dirt,'#78654d',51,'concrete',8,8);
applyFallback(mats.soil,'#6d6252',52,'surface',8,8);

// One semantic material per downloaded texture set. No target is shared by
// unrelated surfaces: asphalt stays asphalt, facades stay masonry/plaster,
// and glass/emissive gameplay colours remain clean, untinted materials.
if(mobile()) {
  pbr('Asphalt001', mats.asphalt, 1, 1, .32);
  pbr('Concrete049', mats.platform, 1, 1, .38);
  pbr('Metal064', mats.train, 1, 1, .32);
  pbr('Grass001', mats.grass, 1, 1, .48);
} else {
  pbr('Asphalt001', mats.asphalt, 1, 1, .32);
  pbr('Concrete049', mats.platform, 1, 1, .38);
  pbr('Bricks113A', mats.brick, 1, 1, .46);
  pbr('Concrete031', mats.concrete, 1, 1, .38);
  pbr('MetalPlates001', mats.steel, 1, 1, .42);
  pbr('Metal064', mats.train, 1, 1, .32);
  pbr('Wood099', mats.wood, 1, 1, .42);
  pbr('Wood051', mats.woodAlt, 1, 1, .5);
  pbr('Bark014', mats.bark, 1, 1, .62);
  pbr('Grass001', mats.grass, 1, 1, .48);
  pbr('Rock064', mats.rock, 1, 1, .58);
  pbr('TactilePaving004', mats.tactile, 1, 1, .32);
  pbr('Ground107', mats.gravel, 1, 1, .62);
  pbr('Tiles142', mats.paving, 1, 1, .48);
  pbr('Concrete047A', mats.facadeStone, 1, 1, .42);
  pbr('Metal024', mats.rust, 1, 1, .54);
  pbr('Metal063', mats.oxidized, 1, 1, .48);
  pbr('PaintedMetal006', mats.paintedMetal, 1, 1, .38);
}

// Keep secondary surfaces on their procedural PBR fallbacks. Loading every
// optional 1K texture set at startup exhausted mobile GPU memory.


const lanes = [-2.7, 0, 2.7];
const worldSpeedStart = 17;
let speed = worldSpeedStart, running = false, paused = false, distance = 0, coins = 0, best = Number(store.get('or3d_best', '0'));
let totalCoins = Number(store.get('or3d_coins', '0'));
let comboStreak=0,comboTimer=0,comboMultiplier=1,nearMisses=0,bestCombo=0;
let lifetimeStats=(()=>{try{return {runs:0,coins:0,distance:0,jumps:0,slides:0,powers:0,...JSON.parse(store.get('or3d_lifetime','{}'))}}catch{return {runs:0,coins:0,distance:0,jumps:0,slides:0,powers:0}}})();
let achievementClaims=(()=>{try{return new Set(JSON.parse(store.get('or3d_achievement_claims','[]')))}catch{return new Set()}})();
let contractClaims=(()=>{try{return new Set(JSON.parse(store.get('or3d_contract_claims','[]')))}catch{return new Set()}})();
function trackStat(key,amount=1){lifetimeStats[key]=(lifetimeStats[key]||0)+amount;}
function registerCombo(){
  comboStreak++;bestCombo=Math.max(bestCombo,comboStreak);
  comboTimer=2.35;
  comboMultiplier=Math.min(4,1+Math.floor(comboStreak/5));
  const hud=$('combo-hud');
  if(hud){hud.classList.add('active');$('combo-value').textContent='×'+comboMultiplier;$('combo-streak').textContent=comboStreak+' ПОДРЯД';$('combo-fill').style.width='100%';}
}
function resetCombo(){
  comboStreak=0;comboMultiplier=1;comboTimer=0;
  const hud=$('combo-hud');if($('combo-fill'))$('combo-fill').style.width='0%';if(hud){hud.classList.remove('active');$('combo-value').textContent='×1';$('combo-streak').textContent='СЕРИЯ ЗАВЕРШЕНА';}
}
let vibrationEnabled = store.get('or3d_vibration', '1') === '1';
let selectedSkin = Number(store.get('or3d_skin', '0'));
let xp = Number(store.get('or3d_xp','0'));
let ownedSkins = (()=>{try{return new Set(JSON.parse(store.get('or3d_owned','[0]')))}catch{return new Set([0])}})(); ownedSkins.add(0);
const upgradeLevels = (()=>{try{const v=JSON.parse(store.get('or3d_upgrades','{}'));return {coin:Math.max(0,Math.min(3,Number(v.coin)||0)),magnet:Math.max(0,Math.min(5,Number(v.magnet)||0)),double:Math.max(0,Math.min(5,Number(v.double)||0)),shield:Math.max(0,Math.min(2,Number(v.shield)||0))}}catch{return {coin:0,magnet:0,double:0,shield:0}}})();
const upgradeCatalog=[
 {id:'coin',name:'Монетный бонус',desc:'Дополнительные монеты за каждый подобранный жетон.',max:3,baseCost:350,effect:l=>'+'+l+' монеты к каждому жетону'},
 {id:'magnet',name:'Супермагнит',desc:'Увеличивает время притяжения монет.',max:5,baseCost:280,effect:l=>'+'+(l*3)+' сек. к магниту'},
 {id:'double',name:'Удвоитель дохода',desc:'Продлевает действие бонуса двойных монет.',max:5,baseCost:320,effect:l=>'+'+(l*2)+' сек. к ×2'},
 {id:'shield',name:'Усиленный щит',desc:'Позволяет выдержать больше столкновений за один забег.',max:2,baseCost:520,effect:l=>'+'+l+' заряд к ёмкости щита'}
];
const upgradeCost=u=>Math.round(u.baseCost*Math.pow(1.72,upgradeLevels[u.id]));
const saveUpgrades=()=>store.set('or3d_upgrades',JSON.stringify(upgradeLevels));
function refreshWallet(){const el=$('wallet');if(el)el.textContent=totalCoins.toLocaleString('ru-RU');}

const skinCatalog=[
{name:'Уличный бегун',cost:0,hoodie:0x13a9b5,pants:0x18283c,cap:0xf34e46,shoe:0xf1eee2,perk:'Стандартный баланс'},
{name:'Неоновый спринтер',cost:250,hoodie:0x8c55e8,pants:0x20203c,cap:0x32d8ef,shoe:0xf4f0ff,perk:'+5% опыта'},
{name:'Золотой чемпион',cost:500,hoodie:0xf2b92f,pants:0x392b19,cap:0xffe36a,shoe:0xffffff,perk:'+1 монета за жетон'},
{name:'Уличный ниндзя',cost:850,hoodie:0x293443,pants:0x111820,cap:0x45e6a8,shoe:0xd9fff2,perk:'Щит при старте'},
{name:'Огненный гонщик',cost:1200,hoodie:0xe64b32,pants:0x34202a,cap:0xffb13b,shoe:0xffffff,perk:'+8% очков дистанции'},
{name:'Ледяной пилот',cost:1800,hoodie:0x78cce9,pants:0x243b59,cap:0xe7fbff,shoe:0xffffff,perk:'Магнит дольше на 3 сек.'},
{name:'Турбо-гонщик',cost:2600,hoodie:0x24c8a2,pants:0x173b38,cap:0xffe34d,shoe:0xffffff,perk:'+12% опыта'},
{name:'Кибер-ниндзя',cost:3400,hoodie:0x744cff,pants:0x17152d,cap:0x42f5ff,shoe:0xe9f7ff,perk:'Двойные монеты дольше на 3 сек.'},
{name:'Пустынный рейдер',cost:4200,hoodie:0xc77b3b,pants:0x493322,cap:0xead0a1,shoe:0xffffff,perk:'+1 монета за жетон'},
{name:'Полярный страж',cost:5600,hoodie:0x9bd9e8,pants:0x263e57,cap:0xffffff,shoe:0xc9faff,perk:'Два заряда щита при старте'}
];
const level=()=>Math.floor(xp/500)+1;
const today=()=>{const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()};
let daily=(()=>{try{const d=JSON.parse(store.get('or3d_daily','{}'));return d.date===today()?{runs:0,jumps:0,slides:0,nearMisses:0,claimed:[],...d}:{date:today(),coins:0,distance:0,powers:0,runs:0,jumps:0,slides:0,nearMisses:0,claimed:[]}}catch{return {date:today(),coins:0,distance:0,powers:0,runs:0,jumps:0,slides:0,nearMisses:0,claimed:[]}}})();
const saveDaily=()=>store.set('or3d_daily',JSON.stringify(daily));
let loginReward=(()=>{try{return JSON.parse(store.get('or3d_login_reward','{}'))}catch{return {lastClaim:'',streak:0}}})();
const yesterday=()=>{const d=new Date();d.setDate(d.getDate()-1);return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()};
const loginRewardValue=()=>Math.min(200,50+Math.max(0,loginReward.streak-1)*25);
const loginReady=()=>loginReward.lastClaim!==today();
const achievementCatalog=[{id:'first_run',name:'Первый шаг',desc:'Заверши первый забег.',stat:'runs',goal:1,reward:120},{id:'runner_10',name:'Постоянный бегун',desc:'Заверши 10 забегов.',stat:'runs',goal:10,reward:350},{id:'coin_500',name:'Золотая жила',desc:'Собери 500 монет за всё время.',stat:'coins',goal:500,reward:300},{id:'coin_5000',name:'Монетный магнат',desc:'Собери 5 000 монет за всё время.',stat:'coins',goal:5000,reward:1000},{id:'distance_5000',name:'Городской марафонец',desc:'Пробеги суммарно 5 000 метров.',stat:'distance',goal:5000,reward:450},{id:'distance_25000',name:'Легенда рельсов',desc:'Пробеги суммарно 25 000 метров.',stat:'distance',goal:25000,reward:1400},{id:'acrobat',name:'Акробат',desc:'Выполни 100 прыжков.',stat:'jumps',goal:100,reward:300},{id:'slide_master',name:'Мастер подката',desc:'Выполни 100 подкатов.',stat:'slides',goal:100,reward:300},{id:'power_user',name:'Энергетик',desc:'Подбери 50 бонусов.',stat:'powers',goal:50,reward:400}];
const contractCatalog=[{id:'collector',name:'Охота за жетонами',stat:'coins',stages:[{goal:50,reward:120},{goal:200,reward:300},{goal:600,reward:750}]},{id:'marathon',name:'Дорога без конца',stat:'distance',stages:[{goal:1000,reward:150},{goal:5000,reward:450},{goal:15000,reward:1100}]},{id:'stunt',name:'Школа трюков',stat:'jumps',stages:[{goal:20,reward:100},{goal:75,reward:280},{goal:200,reward:700}]}];
function showAchievements(){const c=$('info-content');$('info-eyebrow').textContent='ДОЛГОСРОЧНЫЙ ПРОГРЕСС';$('info-title').textContent='ДОСТИЖЕНИЯ';c.innerHTML='<div class="progress-summary">ПОЛУЧЕНО '+achievementClaims.size+'/'+achievementCatalog.length+' НАГРАД</div>'+achievementCatalog.map(a=>{const value=Math.min(Math.floor(lifetimeStats[a.stat]||0),a.goal),done=value>=a.goal,claimed=achievementClaims.has(a.id);return '<div class="info-row"><b>'+a.name+'</b><span>'+a.desc+'</span><span class="info-value">'+value.toLocaleString('ru-RU')+' / '+a.goal.toLocaleString('ru-RU')+' · '+a.reward+' МОНЕТ</span><div class="mini-progress"><i style="width:'+Math.min(100,value/a.goal*100)+'%"></i></div><button class="secondary-btn" data-achievement="'+a.id+'" '+(!done||claimed?'disabled':'')+'>'+(claimed?'ПОЛУЧЕНО':done?'ЗАБРАТЬ НАГРАДУ':'В ПРОЦЕССЕ')+'</button></div>'}).join('');$('info-overlay').classList.remove('hidden')}
function claimLoginReward(){
 if(!loginReady())return;
 loginReward.streak=loginReward.lastClaim===yesterday()?Math.min(7,(loginReward.streak||0)+1):1;
 loginReward.lastClaim=today();const reward=loginRewardValue();
 totalCoins+=reward;xp+=reward;
 store.set('or3d_login_reward',JSON.stringify(loginReward));store.set('or3d_coins',totalCoins);store.set('or3d_xp',xp);
 refreshWallet();showInfo('missions');
}
let doubleTime=0,scoreTime=0,hoverTime=0,slowTime=0,dailySaveTick=0;
let lane = 1, laneTarget = 1, jumpY = 0, jumpV = 0, slideTime = 0;
let hitReact=0,hitDirection=1,animBlend=0,runPhase=0;
let elapsed = 0, spawnTimer = 1.1, powerTimer = 10, magnetTime = 0, shield = 0;
let lastShownDistance=-1,lastProgressTick=-1;
let swipe = null, shake = 0;
const clock = new THREE.Clock();
const segments = [], obstacles = [], pickups = [], particles = [];
// Shared GPU resources are never disposed when a temporary object is recycled.
const sharedGeometries = new WeakSet();
const sharedMaterials = new WeakSet();
const geometryCache = new Map();
function cachedGeometry(key,create){let geometry=geometryCache.get(key);if(!geometry){geometry=create();geometryCache.set(key,geometry);sharedGeometries.add(geometry)}return geometry;}
const particleGeometry = new THREE.IcosahedronGeometry(.055,0);
sharedGeometries.add(particleGeometry);
const particleMaterials = new Map();
const coinGeometry = new THREE.TorusGeometry(.34,.105,9,20);
sharedGeometries.add(coinGeometry);
const segmentLength = 48, segmentCount = mobile() ? 7 : 10;

function box(parent, w, h, d, mat, x, y, z, cast=true) {
  const geometry = cachedGeometry('box:'+w+','+h+','+d,()=>new THREE.BoxGeometry(w,h,d));
  // Cached geometries are shared by many meshes: scale their UVs exactly
  // once. Re-multiplying shared UVs on every box creation caused runaway
  // texture coordinates and repeated GPU buffer uploads during world builds.
  if (!geometry.userData.worldUvScaled) {
    const uv = geometry.attributes.uv;
    const faceScale = [[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]];
    for (let face=0; face<6; face++) {
      const [su,sv] = faceScale[face];
      for (let vertex=face*4; vertex<face*4+4; vertex++) {
        uv.setXY(vertex, uv.getX(vertex)*su, uv.getY(vertex)*sv);
      }
    }
    uv.needsUpdate = true;
    geometry.userData.worldUvScaled = true;
  }
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x,y,z);
  mesh.castShadow = cast; mesh.receiveShadow = true;
  parent.add(mesh); return mesh;
}
function plane(parent, w, h, mat, x, y, z, horizontal=false) {
  const geometry = cachedGeometry('plane:'+w+','+h,()=>new THREE.PlaneGeometry(w,h));
  // As with box geometries, the cached plane's world-scale UVs must only
  // be written once, not multiplied again for every recycled segment.
  if (!geometry.userData.worldUvScaled) {
    const uv = geometry.attributes.uv;
    for (let i=0; i<uv.count; i++) uv.setXY(i, uv.getX(i)*w, uv.getY(i)*h);
    uv.needsUpdate = true;
    geometry.userData.worldUvScaled = true;
  }
  const mesh = new THREE.Mesh(geometry, mat);
  if (horizontal) mesh.rotation.x = -Math.PI/2;
  mesh.position.set(x,y,z); mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
function makeGraffitiTexture(seed) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const palettes = [['#ff5a4f','#ffd34d','#31d4d0'],['#7d62ff','#ff6fbd','#f5d84b'],['#1cc58d','#f3a43b','#f4e9d8']];
  const p = palettes[seed % palettes.length];
  g.fillStyle = '#18232d'; g.fillRect(0,0,512,256);
  for (let i=0;i<34;i++) {
    g.save(); g.translate(Math.random()*512,Math.random()*256); g.rotate((Math.random()-.5)*.8);
    g.font = '900 '+(28+Math.random()*70)+'px Impact, sans-serif';
    g.fillStyle = p[i%3]; g.globalAlpha = .68+Math.random()*.3;
    g.fillText(['RUSH','RUN','CITY','FAST','GO!'][i%5],0,0); g.restore();
  }
  for(let i=0;i<90;i++){g.fillStyle=p[i%3];g.globalAlpha=.5;g.fillRect(Math.random()*512,Math.random()*256,2+Math.random()*8,2+Math.random()*22)}
  const tex = new THREE.CanvasTexture(c); return configureTexture(tex,true);
}
const graffitiMats = [0,1,2].map(i => new THREE.MeshStandardMaterial({
  map: makeGraffitiTexture(i), roughness: .8, side: THREE.DoubleSide
}));

function addTrack(g, center) {
  // Layered ballast with individually varied stones for a more convincing rail bed.
  box(g,2.95,.24,48,mats.gravel,center,-.12,0,false);
  const stoneGeo=cachedGeometry('track-stone',()=>new THREE.DodecahedronGeometry(.075,0));
  const stoneCount=mobile()?190:420;
  const stones=new THREE.InstancedMesh(stoneGeo,mats.concrete,stoneCount);
  const d=new THREE.Object3D(), stoneColor=new THREE.Color();
  let seed=Math.round((center+4)*997)+31;
  const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
  for(let i=0;i<stoneCount;i++){
    d.position.set(center+(rnd()-.5)*2.65,-.005+rnd()*.075,-23+rnd()*46);
    d.rotation.set(rnd()*3,rnd()*3,rnd()*3);
    const s=.42+rnd()*1.18;d.scale.set(s,s*(.42+rnd()*.3),s);d.updateMatrix();
    stones.setMatrixAt(i,d.matrix);
    stoneColor.setHSL(.095+rnd()*.035,.035+rnd()*.055,.32+rnd()*.24);
    stones.setColorAt(i,stoneColor);
  }
  stones.instanceMatrix.needsUpdate=true;
  if(stones.instanceColor)stones.instanceColor.needsUpdate=true;
  g.add(stones);

  // Timber sleepers with dark grain and metal fastening plates.
  const tieGeo=new THREE.BoxGeometry(2.7,.16,.42);
  const ties=new THREE.InstancedMesh(tieGeo,mats.wood,22);
  for(let i=0;i<22;i++){
    d.position.set(center,.09,-23+i*2.18);
    d.rotation.set(0,0,(rnd()-.5)*.012);
    d.scale.set(1,1,.92+rnd()*.16);d.updateMatrix();ties.setMatrixAt(i,d.matrix);
  }
  ties.instanceMatrix.needsUpdate=true;g.add(ties);

  // Subtle longitudinal timber grain and worn end bands on each sleeper.
  const grainGeo=cachedGeometry('sleeper-grain-strip',()=>new THREE.BoxGeometry(1.95,.012,.018));
  const grain=new THREE.InstancedMesh(grainGeo,mats.oxidized,66);
  let gi=0;
  for(let i=0;i<22;i++) for(const lineX of [-.62,0,.62]) {
    d.position.set(center+lineX,.174,-23+i*2.18+(lineX===0?.025:-.025));
    d.rotation.set(0,0,(rnd()-.5)*.006);d.scale.set(.78+rnd()*.24,1,1);d.updateMatrix();grain.setMatrixAt(gi++,d.matrix);
  }
  grain.instanceMatrix.needsUpdate=true;grain.castShadow=false;grain.receiveShadow=false;g.add(grain);
  const tiePlateGeo=cachedGeometry('sleeper-rail-seat',()=>new THREE.BoxGeometry(.42,.035,.48));
  const tiePlates=new THREE.InstancedMesh(tiePlateGeo,mats.oxidized,44);
  let tpi=0;
  for(let i=0;i<22;i++) for(const railOffset of [-.86,.86]) {
    d.position.set(center+railOffset,.19,-23+i*2.18);
    d.rotation.set(0,0,0);d.scale.set(1,1,1);d.updateMatrix();tiePlates.setMatrixAt(tpi++,d.matrix);
  }
  tiePlates.instanceMatrix.needsUpdate=true;tiePlates.castShadow=false;g.add(tiePlates);

  // Four visible rail clips per sleeper: small details catch highlights close to camera.
  const clipGeo=new THREE.BoxGeometry(.19,.075,.27);
  const clips=new THREE.InstancedMesh(clipGeo,mats.oxidized,88);
  let ci=0;
  for(let i=0;i<22;i++) for(const railOffset of [-.86,.86]) for(const side of [-1,1]) {
    d.position.set(center+railOffset+side*.19,.205,-23+i*2.18);
    d.rotation.set(0,0,0);d.scale.set(1,1,1);d.updateMatrix();clips.setMatrixAt(ci++,d.matrix);
  }
  clips.instanceMatrix.needsUpdate=true;clips.castShadow=false;g.add(clips);

  for(const dx of [-.86,.86]) {
    // Steel rail web and polished crown remain separate for a readable metallic profile.
    box(g,.16,.22,48,mats.rail,center+dx,.23,0,false);
    box(g,.27,.055,48,mats.steel,center+dx,.35,0,false);
  }
  // Rail fishplates bridge the modular rail sections; paired bolts catch close-up highlights.
  const jointGeo=cachedGeometry('rail-fishplate',()=>new THREE.BoxGeometry(.055,.34,.68));
  const boltGeo=cachedGeometry('rail-joint-bolt',()=>new THREE.CylinderGeometry(.055,.055,.045,8));
  const jointPlates=new THREE.InstancedMesh(jointGeo,mats.oxidized,12);
  const jointBolts=new THREE.InstancedMesh(boltGeo,mats.steel,24);
  let jp=0,jb=0;
  for(const railOffset of [-.86,.86]) for(const jointZ of [-12,0,12]) for(const side of [-1,1]) {
    d.position.set(center+railOffset+side*.115,.235,jointZ);
    d.rotation.set(0,0,0);d.scale.set(1,1,1);d.updateMatrix();jointPlates.setMatrixAt(jp++,d.matrix);
    for(const boltY of [.14,.32]) {
      d.position.set(center+railOffset+side*.15,boltY,jointZ-.2);
      d.rotation.set(Math.PI/2,0,0);d.scale.set(1,1,1);d.updateMatrix();jointBolts.setMatrixAt(jb++,d.matrix);
      d.position.set(center+railOffset+side*.15,boltY,jointZ+.2);
      d.updateMatrix();jointBolts.setMatrixAt(jb++,d.matrix);
    }
  }
  jointPlates.instanceMatrix.needsUpdate=true;jointBolts.instanceMatrix.needsUpdate=true;
  jointPlates.castShadow=false;jointBolts.castShadow=false;g.add(jointPlates,jointBolts);
  // Low cable troughs run just outside each rail, with removable service covers.
  for(const side of [-1,1]) {
    const troughX=center+side*1.27;
    box(g,.22,.2,48,mats.oxidized,troughX,.105,0,false);
    box(g,.27,.055,48,mats.steel,troughX,.235,0,false);
    const coverGeo=cachedGeometry('track-cable-cover',()=>new THREE.BoxGeometry(.23,.035,.72));
    const covers=new THREE.InstancedMesh(coverGeo,mats.concrete,22);
    for(let k=0;k<22;k++) {
      d.position.set(troughX,.272,-23+k*2.18);
      d.rotation.set(0,0,0);d.scale.set(1,1,1);d.updateMatrix();covers.setMatrixAt(k,d.matrix);
    }
    covers.instanceMatrix.needsUpdate=true;covers.castShadow=false;covers.receiveShadow=false;g.add(covers);
    // Small paired cover hinges and recessed locking bolts make the service trough readable up close.
    const hingeGeo=cachedGeometry('cable-cover-hinge',()=>new THREE.BoxGeometry(.045,.065,.13));
    const hinges=new THREE.InstancedMesh(hingeGeo,mats.steel,44);
    const lockGeo=cachedGeometry('cable-cover-lock',()=>new THREE.CylinderGeometry(.026,.026,.025,8));
    const locks=new THREE.InstancedMesh(lockGeo,mats.oxidized,44);
    let hi=0,li=0;
    for(let k=0;k<22;k++) {
      const coverZ=-23+k*2.18;
      for(const edge of [-1,1]) {
        d.position.set(troughX+edge*.085,.292,coverZ-.22);
        d.rotation.set(0,0,0);d.scale.set(1,1,1);d.updateMatrix();hinges.setMatrixAt(hi++,d.matrix);
        d.position.set(troughX+edge*.085,.296,coverZ+.22);
        d.rotation.set(Math.PI/2,0,0);d.scale.set(1,1,1);d.updateMatrix();locks.setMatrixAt(li++,d.matrix);
      }
    }
    hinges.instanceMatrix.needsUpdate=true;locks.instanceMatrix.needsUpdate=true;
    hinges.castShadow=false;locks.castShadow=false;g.add(hinges,locks);
  }
  // Drainage channels outside the cable troughs, with repeated steel grates.
  for(const side of [-1,1]) {
    const drainX=center+side*1.62;
    box(g,.16,.13,48,mats.concreteAltA,drainX,.065,0,false);
    box(g,.2,.035,48,mats.black,drainX,.145,0,false);
    const grateGeo=cachedGeometry('track-drain-grate',()=>new THREE.BoxGeometry(.24,.045,.16));
    const grates=new THREE.InstancedMesh(grateGeo,mats.steel,30);
    for(let n=0;n<30;n++) {
      d.position.set(drainX,.18,-23.2+n*1.6);
      d.rotation.set(0,0,0);d.scale.set(1,1,1);d.updateMatrix();grates.setMatrixAt(n,d.matrix);
    }
    grates.instanceMatrix.needsUpdate=true;grates.castShadow=false;grates.receiveShadow=false;g.add(grates);
    const drainRibGeo=cachedGeometry('track-drain-rib',()=>new THREE.BoxGeometry(.035,.055,.12));
    const ribs=new THREE.InstancedMesh(drainRibGeo,mats.oxidized,60);
    for(let n=0;n<30;n++) for(const across of [-.075,.075]) {
      d.position.set(drainX+across,.205,-23.2+n*1.6);
      d.rotation.set(0,0,0);d.scale.set(1,1,1);d.updateMatrix();ribs.setMatrixAt(n*2+(across>0?1:0),d.matrix);
    }
    ribs.instanceMatrix.needsUpdate=true;ribs.castShadow=false;g.add(ribs);
    // Alternating reflective markers identify the drainage edge in low light.
    const markerGeo=cachedGeometry('drain-edge-reflector',()=>new THREE.BoxGeometry(.045,.16,.34));
    const reflectors=new THREE.InstancedMesh(markerGeo,mats.yellow,15);
    for(let n=0;n<15;n++) {
      d.position.set(drainX+side*.135,.245,-22.4+n*3.2);
      d.rotation.set(0,0,0);d.scale.set(1,1,1);d.updateMatrix();reflectors.setMatrixAt(n,d.matrix);
    }
    reflectors.instanceMatrix.needsUpdate=true;reflectors.castShadow=false;reflectors.receiveShadow=false;g.add(reflectors);
    const boltGeo=cachedGeometry('drain-grate-bolt',()=>new THREE.CylinderGeometry(.025,.025,.025,8));
    const grateBolts=new THREE.InstancedMesh(boltGeo,mats.steel,60);
    for(let n=0;n<30;n++) for(const across of [-.085,.085]) {
      d.position.set(drainX+across,.207,-23.2+n*1.6);
      d.rotation.set(Math.PI/2,0,0);d.scale.set(1,1,1);d.updateMatrix();grateBolts.setMatrixAt(n*2+(across>0?1:0),d.matrix);
    }
    grateBolts.instanceMatrix.needsUpdate=true;grateBolts.castShadow=false;g.add(grateBolts);
  }
  // Low segmented concrete shoulders protect the track bed and frame the drainage runs.
  for(const side of [-1,1]) {
    const shoulderX=center+side*1.94;
    box(g,.16,.18,48,mats.concreteAltA,shoulderX,.09,0,false);
    const seamGeo=cachedGeometry('track-shoulder-seam',()=>new THREE.BoxGeometry(.17,.19,.035));
    const seams=new THREE.InstancedMesh(seamGeo,mats.black,20);
    const studGeo=cachedGeometry('track-shoulder-stud',()=>new THREE.BoxGeometry(.07,.035,.12));
    const studs=new THREE.InstancedMesh(studGeo,mats.yellow,20);
    for(let n=0;n<20;n++) {
      const z=-22.8+n*2.4;
      d.position.set(shoulderX,.09,z);
      d.rotation.set(0,0,0);d.scale.set(1,1,1);d.updateMatrix();seams.setMatrixAt(n,d.matrix);
      d.position.set(shoulderX+side*.085,.195,z+1.12);
      d.updateMatrix();studs.setMatrixAt(n,d.matrix);
    }
    seams.instanceMatrix.needsUpdate=true;studs.instanceMatrix.needsUpdate=true;
    seams.castShadow=false;studs.castShadow=false;g.add(seams,studs);
  }
  // Compact trackside relay cabinets and amber maintenance markers at segment ends.
  for(const z of [-20.5,20.5]) {
    for(const side of [-1,1]) {
      const cabinetX=center+side*1.18;
      box(g,.48,.62,.48,mats.blue,cabinetX,.43,z,false);
      box(g,.52,.075,.52,mats.steel,cabinetX,.78,z,false);
      box(g,.055,.34,.035,mats.yellow,cabinetX+side*.25,.45,z+.255,false);
      const marker=new THREE.Mesh(new THREE.SphereGeometry(.075,7,5),mats.lamp);
      marker.position.set(cabinetX,.86,z);g.add(marker);
      // Front access door, paired hinges, latch and high-visibility electrical warning plate.
      const face=z>0?1:-1;
      box(g,.31,.43,.025,mats.blue,cabinetX,.44,z+face*.252,false);
      for(const hy of [.28,.59]) box(g,.045,.075,.035,mats.steel,cabinetX-.17,hy,z+face*.274,false);
      box(g,.035,.13,.035,mats.steel,cabinetX+.105,.44,z+face*.278,false);
      box(g,.2,.11,.025,mats.yellow,cabinetX,.69,z+face*.274,false);
      box(g,.055,.055,.03,mats.black,cabinetX,.69,z+face*.292,false);
    }
  }
}
function addStreetFurniture(g, side, z) {
  const x = side * 5.35;
  const column = box(g,.55,5.6,.65,mats.concrete,x,2.8,z);
  column.castShadow = true;
  box(g,1.05,.18,1.1,mats.steel,x,5.55,z);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(.8,.08,.28),mats.lamp);
  lamp.position.set(x,5.4,z); g.add(lamp);
  box(g,.12,1.6,.12,mats.steel,side*4.55,1.1,z+4);
}
function addTunnel(g, seed) {
  // Bright, elevated station tunnel: keep the roof out of the camera's
  // immediate view and avoid the near-black ceiling that hid the sky.
  const wallX = 7.35;
  for(const side of [-1,1]) {
    box(g,.5,9.0,48,mats.facadeStone,side*wallX,4.35,0,false);
    for(let z=-18;z<=18;z+=12) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(7.05,.14,8,36,Math.PI),mats.steel);
      rib.position.set(0,1.95,z);
      g.add(rib);
    }
    for(let z=-18;z<=18;z+=12) {
      const poster = new THREE.Mesh(new THREE.PlaneGeometry(2.5,1.5),graffitiMats[((seed+z+60)%3+3)%3]);
      poster.position.set(side*7.07,2.9,z);
      poster.rotation.y=side<0?Math.PI/2:-Math.PI/2;
      g.add(poster);
    }
  }
  // Light concrete roof, raised above the play camera; warm ceiling panels
  // make the tunnel read as a real illuminated station rather than a black slab.
  box(g,14.7,.34,48,mats.tunnelCeiling,0,9.35,0,false);
  for(let z=-18;z<=18;z+=9) {
    box(g,2.5,.07,3.2,mats.white,0,9.14,z,false);
    box(g,1.95,.035,2.55,mats.lamp,0,9.08,z,false);
  }
  for(let x=-5;x<=5;x+=2.5) {
    box(g,.055,.045,48,mats.steel,x,9.12,0,false);
  }
}
function addStation(g, seed) {
  for(const side of [-1,1]) {
    box(g,2.1,.38,48,mats.paving,side*5.45,.15,0,false);
    box(g,2.1,.12,48,mats.tactile,side*4.45,.4,0,false);
    // Fine platform-edge warning dashes: visible rhythm without a heavy solid stripe.
    for(let z=-22;z<=22;z+=2.4) {
      box(g,.16,.025,.92,mats.yellow,side*4.52,.47,z,false);
    }
    for(let z=-18;z<=18;z+=12) addStreetFurniture(g,side,z);
    box(g,.18,1.25,8,mats.steel,side*6.25,1.3,0);
    const ad = new THREE.Mesh(new THREE.PlaneGeometry(2.3,1.25),graffitiMats[seed%3]);
    ad.position.set(side*6.13,3.15,-7); ad.rotation.y=side<0?Math.PI/2:-Math.PI/2; g.add(ad);

    // Three durable station benches with timber slats and metal end frames.
    for(const z of [-12,0,12]) {
      box(g,1.32,.12,2.05,mats.woodAlt,side*5.55,.72,z,false);
      box(g,1.32,.1,2.05,mats.woodAlt,side*5.55,1.12,z-.28,false);
      box(g,1.32,.1,2.05,mats.woodAlt,side*5.55,1.12,z+.28,false);
      for(const dx of [-.53,.53]) {
        box(g,.075,.62,.075,mats.steel,side*5.55+dx,.39,z-.78,false);
        box(g,.075,.62,.075,mats.steel,side*5.55+dx,.39,z+.78,false);
        box(g,.075,.55,.075,mats.steel,side*5.55+dx,.91,z,false);
      }
    }
    // Platform waste bins and a compact timetable case.
    for(const z of [-20,20]) {
      box(g,.62,.88,.62,mats.blue,side*5.85,.62,z,false);
      box(g,.68,.09,.68,mats.steel,side*5.85,1.08,z,false);
      box(g,.32,.035,.045,mats.yellow,side*5.85,1.13,z,false);
    }
    box(g,.12,1.75,1.25,mats.steel,side*6.32,2.05,14,false);
    box(g,.045,1.35,1.05,mats.glass,side*6.245,2.12,14,false);
    box(g,.035,.12,.92,mats.yellow,side*6.21,2.76,14,false);
    // A small overhead route board is kept outside the running lanes.
    box(g,1.5,.72,.12,mats.blue,side*6.25,4.55,-1,false);
    box(g,1.28,.48,.035,mats.white,side*6.25,4.55,-.925,false);
    for(let k=0;k<3;k++) {
      box(g,.62,.045,.045,k===0?mats.red:mats.steel,side*6.25,4.68-k*.13,-.895,false);
    }

    // Illuminated departure board with a compact timetable layout.
    const boardCanvas=document.createElement('canvas');
    boardCanvas.width=512;boardCanvas.height=256;
    const boardCtx=boardCanvas.getContext('2d');
    boardCtx.fillStyle='#071b2a';boardCtx.fillRect(0,0,512,256);
    boardCtx.fillStyle='#13c6d5';boardCtx.fillRect(0,0,512,13);
    boardCtx.fillStyle='#f6d46b';boardCtx.font='bold 30px sans-serif';
    boardCtx.fillText('DEPARTURES  /  ОТПРАВЛЕНИЕ',22,52);
    boardCtx.fillStyle='#eaf5f6';boardCtx.font='bold 25px monospace';
    boardCtx.fillText('08:42   EXPRESS       03',22,105);
    boardCtx.fillText('08:47   CITY LINE     05',22,151);
    boardCtx.fillText('08:53   REGIONAL      02',22,197);
    boardCtx.fillStyle='#8cc6d1';boardCtx.font='18px sans-serif';
    boardCtx.fillText('PLATFORM INFORMATION',22,235);
    const boardTexture=new THREE.CanvasTexture(boardCanvas);
    boardTexture.colorSpace=THREE.SRGBColorSpace;
    const boardMat=new THREE.MeshBasicMaterial({map:boardTexture,side:THREE.DoubleSide});
    box(g,1.92,1.04,.16,mats.black,side*6.12,3.55,5.4,false);
    const display=new THREE.Mesh(new THREE.PlaneGeometry(1.78,.88),boardMat);
    display.position.set(side*6.12,3.55,5.49);
    display.rotation.y=side<0?Math.PI/2:-Math.PI/2;
    g.add(display);

    // Platform vending machine: illuminated product window, selection keys and lower hatch.
    const vmX=side*6.05,vmZ=-14.2;
    box(g,.82,1.92,.68,mats.blue,vmX,1.02,vmZ,false);
    box(g,.65,.92,.055,mats.glass,vmX,1.36,vmZ+.365,false);
    for(let row=0;row<3;row++) for(let col=0;col<3;col++) {
      box(g,.13,.16,.025,(row+col)%3===0?mats.yellow:mats.white,
        vmX-.2+col*.2,1.62-row*.27,vmZ+.405,false);
    }
    box(g,.24,.055,.025,mats.lamp,vmX+.2,.88,vmZ+.405,false);
    box(g,.48,.34,.06,mats.black,vmX,.38,vmZ+.37,false);
    box(g,.12,.09,.025,mats.yellow,vmX-.22,.92,vmZ+.405,false);
  }
  // Modular platform canopies: shallow steel roofs, translucent panels and gutters.
  for(const side of [-1,1]) {
    box(g,3.05,.18,25.5,mats.steel,side*5.45,5.72,0,false);
    box(g,2.82,.07,25.1,mats.glass,side*5.45,5.84,0,false);
    box(g,3.18,.09,25.7,mats.oxidized,side*5.45,5.58,0,false);
    // Warm linear LED strips run beneath the canopy, outside the play lanes.
    box(g,.055,.035,23.8,mats.lamp,side*4.25,5.48,0,false);
    // Drainage gutters and downpipes at both canopy ends.
    for(const z of [-12.65,12.65]) {
      box(g,3.15,.12,.16,mats.oxidized,side*5.45,5.55,z,false);
      box(g,.09,4.95,.09,mats.steel,side*6.82,2.95,z,false);
      box(g,.2,.12,.2,mats.steel,side*6.82,.48,z,false);
    }
    // Slim columns and cross-bracing support the canopy without narrowing lanes.
    for(const z of [-10,-3.3,3.3,10]) {
      box(g,.16,5.35,.16,mats.steel,side*6.78,2.88,z,false);
      box(g,.38,.12,.38,mats.steel,side*6.78,5.52,z,false);
      box(g,.07,.07,1.45,mats.yellow,side*6.68,5.18,z,false);
    }
    // Repeated roof ribs give the canopy a believable modular construction.
    for(let z=-11.5;z<=11.5;z+=2.3) {
      box(g,3.12,.055,.075,mats.oxidized,side*5.45,5.91,z,false);
    }
  }
  box(g,1.8,.22,48,mats.concrete,-7.2,.22,0,false);
  box(g,1.8,.22,48,mats.concrete,7.2,.22,0,false);
}
// Higher-detail foliage: tapered trunk, visible branch structure and varied leaf clusters.
function addLushTree(parent,x,z,scale=1,seed=1) {
  let state=(seed*1664525+1013904223)>>>0;
  const rnd=()=>{state=(state*1664525+1013904223)>>>0;return state/4294967296};
  const tree=new THREE.Group();
  // Cache geometry and materials across every tree: avoids hundreds of
  // duplicate GPU resources and cuts each tree down to a small fixed draw-call count.
  if(!addLushTree.leafGeo) {
    const geo=new THREE.BufferGeometry(), positions=[],indices=[];
    const rows=4,cols=2;
    for(let r=0;r<=rows;r++) {
      const t=r/rows, half=Math.pow(Math.sin(Math.PI*t),.82)*.43;
      for(let k=0;k<=cols;k++) {
        const across=k/cols*2-1;
        // A deeper central rib gives the leaf cards a softly cupped, less flat silhouette.
        positions.push(across*half,t,.08*Math.sin(Math.PI*t)*(1-Math.abs(across)));
      }
    }
    for(let r=0;r<rows;r++) for(let k=0;k<cols;k++) {
      const a=r*(cols+1)+k,b=a+1,d=(r+1)*(cols+1)+k,e=d+1;
      indices.push(a,d,b,b,d,e);
    }
    geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
    geo.setIndex(indices);geo.computeVertexNormals();
    addLushTree.leafGeo=geo;
    sharedGeometries.add(geo);
    addLushTree.leafMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.92,metalness:0,side:THREE.DoubleSide});
    addLushTree.branchGeo=new THREE.CylinderGeometry(.012,.065,1,8,2);
    sharedGeometries.add(addLushTree.branchGeo);
  }
  const trunkGeo=cachedGeometry('tree-trunk:'+scale,()=>new THREE.CylinderGeometry(.115*scale,.29*scale,3.8*scale,12,3));
  const trunk=new THREE.Mesh(trunkGeo,mats.bark);
  trunk.position.y=1.9*scale;trunk.castShadow=true;trunk.receiveShadow=true;tree.add(trunk);

  // Branches are batched into one instanced draw call instead of 39 separate meshes.
  const branchCount=39;
  const branches=new THREE.InstancedMesh(addLushTree.branchGeo,mats.bark,branchCount);
  const dummy=new THREE.Object3D();
  const up=new THREE.Vector3(0,1,0);
  let bi=0;
  const placeBranch=(p0,p1,radius=1)=>{
    const v=p1.clone().sub(p0);
    dummy.position.copy(p0).add(p1).multiplyScalar(.5);
    dummy.quaternion.setFromUnitVectors(up,v.clone().normalize());
    dummy.scale.set(radius,v.length(),radius);
    dummy.updateMatrix();branches.setMatrixAt(bi++,dummy.matrix);
  };
  for(let b=0;b<13;b++) {
    const a=b/13*Math.PI*2+rnd()*.22;
    const sy=(1.9+(b%4)*.43+rnd()*.15)*scale;
    const p0=new THREE.Vector3(Math.cos(a)*.06*scale,sy,Math.sin(a)*.06*scale);
    const p1=new THREE.Vector3(Math.cos(a)*(.55+rnd()*.3)*scale,(sy+.5)*scale,Math.sin(a)*(.55+rnd()*.3)*scale);
    placeBranch(p0,p1);
    for(let t=0;t<2;t++) {
      const aa=a+(t===0?-.5:.5);
      const twigStart=p0.clone().lerp(p1,.68);
      const twigEnd=twigStart.clone().add(new THREE.Vector3(Math.cos(aa)*.30*scale,.24*scale,Math.sin(aa)*.30*scale));
      placeBranch(twigStart,twigEnd,.55);
    }
  }
  branches.count=bi;branches.instanceMatrix.needsUpdate=true;
  branches.castShadow=false;branches.receiveShadow=false;tree.add(branches);

  // Dense lower canopy: foliage is deliberately distributed through the
  // underside and around branch junctions, not only on the top shell.
  const leafCount=840;
  const lowerLeafCount=500;
  const leaves=new THREE.InstancedMesh(addLushTree.leafGeo,addLushTree.leafMat,leafCount);
  leaves.computeBoundingSphere();
  leaves.frustumCulled=true;
  const color=new THREE.Color();
  for(let i=0;i<leafCount;i++) {
    let px,py,pz,nx,ny,nz;
    if(i<lowerLeafCount) {
      const a=rnd()*Math.PI*2;
      const radius=.24+rnd()*.94;
      px=Math.cos(a)*radius*scale;
      pz=Math.sin(a)*radius*.88*scale;
      py=(2.55+rnd()*1.75)*scale;
      nx=Math.cos(a); ny=.18+rnd()*.62; nz=Math.sin(a);
    } else {
      const u=rnd()*Math.PI*2, v=Math.acos(2*rnd()-1);
      const shell=.58+rnd()*.48;
      nx=Math.sin(v)*Math.cos(u);ny=Math.cos(v);nz=Math.sin(v)*Math.sin(u);
      px=nx*1.12*scale*shell;
      py=Math.max(3.35*scale,4.15*scale+ny*1.18*scale*shell);
      pz=nz*.98*scale*shell;
    }
    dummy.position.set(px,py,pz);
    const direction=new THREE.Vector3(nx*.86+(rnd()-.5)*.34,.2+rnd()*.62,nz*.86+(rnd()-.5)*.34).normalize();
    dummy.quaternion.setFromUnitVectors(up,direction);
    const length=(i<lowerLeafCount?.30+rnd()*.25:.25+rnd()*.23)*scale;
    dummy.scale.set(length*(.76+rnd()*.38),length,.95+rnd()*.5);
    dummy.rotateY(rnd()*Math.PI*2);
    dummy.updateMatrix();leaves.setMatrixAt(i,dummy.matrix);
    color.setHSL(.275+rnd()*.045,.42+rnd()*.2,.25+rnd()*.29+(ny>0?.045:0));
    leaves.setColorAt(i,color);
  }
  leaves.instanceMatrix.needsUpdate=true;
  if(leaves.instanceColor) leaves.instanceColor.needsUpdate=true;
  // Foliage does not cast hundreds of tiny shadow maps; the trunk supplies
  // the readable tree shadow at a fraction of the GPU cost.
  leaves.castShadow=false;leaves.receiveShadow=false;tree.add(leaves);
  tree.position.set(x,0,z);parent.add(tree);return tree;
}
function addCity(g, seed) {
  const facade=[mats.facadeA,mats.facadeB,mats.facadeC,mats.facadeStone,mats.brickDark,mats.brickAltA,mats.brickAltB,mats.facadeAltA,mats.facadeAltB,mats.plasterAltA,mats.plasterAltB,mats.concreteAltA,mats.concreteAltB];
  const windowGeo=cachedGeometry('city-window',()=>new THREE.BoxGeometry(.78,1.08,.055));
  const litGeo=cachedGeometry('city-lit-window',()=>new THREE.BoxGeometry(.52,.72,.07));
  for(const side of [-1,1]) {
    // Layered city blocks with varied heights, setbacks, cornices and window grids.
    for(let b=0;b<4;b++) {
      const z=-20+b*13.2, x=side*(10.3+(b%2)*1.3);
      const w=5.8+(b%3)*.65, h=10+(b*7+seed%5)%12;
      const base=box(g,w,h,11.8,facade[(b+seed)%facade.length],x,h/2,z,false);
      base.receiveShadow=true;
      box(g,w+.18,.28,12.0,mats.trim,x,h-.12,z,false);
      box(g,w+.42,.18,12.2,mats.facadeC,x,h+.08,z,false);
      // Recessed-looking window grid and occasional warm interior lights.
      const windows=new THREE.InstancedMesh(windowGeo,mats.glass,48);
      const lights=new THREE.InstancedMesh(litGeo,mats.windowWarm,24);
      // Raised metal frames, deep sills and lintels give every opening real depth.
      const verticalFrame=new THREE.InstancedMesh(cachedGeometry('city-window-vframe',()=>new THREE.BoxGeometry(.075,1.18,.16)),mats.trim,96);
      const horizontalFrame=new THREE.InstancedMesh(cachedGeometry('city-window-hframe',()=>new THREE.BoxGeometry(.91,.075,.16)),mats.steel,96);
      const sills=new THREE.InstancedMesh(cachedGeometry('city-window-sill',()=>new THREE.BoxGeometry(1.02,.11,.24)),mats.concrete,48);
      const airCons=new THREE.InstancedMesh(cachedGeometry('city-ac-unit',()=>new THREE.BoxGeometry(.58,.28,.34)),mats.steel,18);
      const d=new THREE.Object3D();let n=0,ln=0,vn=0,hn=0,sn=0,an=0;
      for(let floor=1.7;floor<h-1;floor+=2.35) {
        for(let col=-1;col<=1;col++) {
          const wx=x+col*1.65, wy=floor, wz=z+6.01;
          d.position.set(wx,wy,wz);d.scale.set(1,1,1);d.updateMatrix();windows.setMatrixAt(n++,d.matrix);
          for(const dx of [-.43,.43]) {
            d.position.set(wx+dx,wy,wz+.035);d.scale.set(1,1,1);d.updateMatrix();verticalFrame.setMatrixAt(vn++,d.matrix);
          }
          for(const dy of [-.57,.57]) {
            d.position.set(wx,wy+dy,wz+.035);d.scale.set(1,1,1);d.updateMatrix();horizontalFrame.setMatrixAt(hn++,d.matrix);
          }
          d.position.set(wx,wy-.66,wz+.055);d.scale.set(1,1,1);d.updateMatrix();sills.setMatrixAt(sn++,d.matrix);
          if(((floor*3+col+b+seed)%5)===0) {
            d.position.set(wx,wy,wz+.045);d.scale.set(.72,.72,1);d.updateMatrix();lights.setMatrixAt(ln++,d.matrix);
          }
          if(col===0 && Math.round(floor*10)%2===0 && an<18) {
            d.position.set(wx,wy-.82,wz+.12);d.scale.set(1,1,1);d.updateMatrix();airCons.setMatrixAt(an++,d.matrix);
          }
        }
      }
      for(const [mesh,count] of [[windows,n],[lights,ln],[verticalFrame,vn],[horizontalFrame,hn],[sills,sn],[airCons,an]]) {
        mesh.count=count;mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=true;mesh.receiveShadow=true;g.add(mesh);
      }
      // Recessed street entrance: framed glass door, transom, handle and a slim weather canopy.
      const entryX=x+w*.34;
      const entryY=1.28;
      box(g,1.22,2.58,.16,mats.trim,entryX,entryY,z+6.105,false);
      box(g,1.02,2.38,.075,mats.glass,entryX,entryY,z+6.205,false);
      box(g,.055,2.28,.045,mats.steel,entryX-.31,entryY,z+6.25,false);
      box(g,.055,2.28,.045,mats.steel,entryX+.31,entryY,z+6.25,false);
      box(g,.035,.42,.045,mats.steel,entryX+.37,entryY,z+6.285,false);
      box(g,1.38,.12,.72,mats.steel,entryX,2.68,z+6.42,false);
      box(g,1.42,.07,.76,mats.trim,entryX,2.75,z+6.42,false);
      for(const lampX of [-.48,.48]) {
        const entryLamp=new THREE.Mesh(new THREE.SphereGeometry(.055,7,5),mats.lamp);
        entryLamp.position.set(entryX+lampX,2.83,z+6.48);g.add(entryLamp);
      }
      box(g,1.18,.34,.09,mats.blue,entryX,3.05,z+6.115,false);
      box(g,.82,.035,.025,mats.yellow,entryX,3.05,z+6.17,false);
      // Ground-floor planters and compact wall lanterns soften the hard street frontage.
      for(const planterSide of [-1,1]) {
        const planterX=x+planterSide*w*.31;
        box(g,1.42,.48,.78,mats.concrete,planterX,.39,z+6.32,false);
        box(g,1.34,.075,.7,mats.trim,planterX,.67,z+6.32,false);
        for(let shrub=0;shrub<5;shrub++) {
          const shrubMesh=new THREE.Mesh(
            new THREE.SphereGeometry(.19+(shrub%2)*.035,7,5),
            shrub%2?mats.leaves:mats.leavesAlt
          );
          shrubMesh.position.set(planterX-.48+shrub*.24,.88,z+6.32+((shrub%2)*.12-.06));
          shrubMesh.scale.set(1,.72,1);shrubMesh.castShadow=false;g.add(shrubMesh);
        }
        const lantern=new THREE.Mesh(new THREE.BoxGeometry(.22,.38,.13),mats.lamp);
        lantern.position.set(planterX,2.25,z+6.18);g.add(lantern);
        box(g,.34,.055,.2,mats.steel,planterX,2.48,z+6.19,false);
      }
      // Continuous stone string-courses and roof coping break up the flat wall planes.
      for(let floor=4.05;floor<h-1;floor+=4.7) {
        box(g,w+.12,.13,.22,mats.concrete,x,floor,z+5.98,false);
      }
      box(g,w+.5,.22,12.25,mats.trim,x,h+.19,z,false);
      // Each block gets a distinct architectural rhythm: pilasters, balconies,
      // roof parapets or compact rooftop plant, rather than one repeated template.
      const style=((seed+b*3)%4+4)%4;
      for(const col of [-1,1]) {
        const finX=x+col*(w*.42);
        box(g,style===1?.2:.12,h-.8,.16,style===2?mats.facadeStone:mats.trim,finX,h/2,z+6.12,false);
        if(style===0 || style===2) {
          const step=style===0?4.7:7.05;
          for(let floor=3.0;floor<h-1;floor+=step) {
            const balconyX=x+col*(style===0?1.55:1.75);
            box(g,style===0?1.35:1.55,.10,style===0?.65:.82,mats.steel,balconyX,floor,z+6.35,false);
            box(g,style===0?1.35:1.55,.48,.065,mats.trim,balconyX,floor+.25,z+6.72,false);
            if(style===2) {
              box(g,.07,.62,.08,mats.steel,balconyX-.68,floor+.3,z+6.72,false);
              box(g,.07,.62,.08,mats.steel,balconyX+.68,floor+.3,z+6.72,false);
            }
          }
        }
      }
      if(style===1 || style===3) {
        // Recessed-looking vertical bays and alternating parapet heights.
        for(let bay=-1;bay<=1;bay+=2) {
          box(g,.16,h*.72,.12,mats.facadeStone,x+bay*w*.24,h*.56,z+6.16,false);
        }
        box(g,w*.34,.34,.7,mats.concrete,x-w*.28,h+.43,z-3.7,false);
        box(g,w*.24,.52,.62,mats.steel,x+w*.25,h+.52,z+2.8,false);
      }
      if(style===2) {
        // A small rooftop water tank and vent distinguish the industrial-era block.
        const tank=new THREE.Mesh(new THREE.CylinderGeometry(.42,.42,.9,12),mats.oxidized);
        tank.position.set(x-w*.27,h+.72,z-2.8);g.add(tank);
        box(g,.42,.18,.42,mats.steel,x+w*.28,h+.48,z-2.6,false);
      }
      // Rooftop plant: paired HVAC cabinets, service grilles and exhaust stacks.
      // These silhouettes add depth to the skyline without touching the train corridor.
      for(const unitSide of [-1,1]) {
        const ux=x+unitSide*1.55, uz=z-1.1;
        box(g,1.05,.62,1.65,mats.facadeStone,ux,h+.55,uz,false);
        box(g,1.12,.09,1.72,mats.steel,ux,h+.89,uz,false);
        for(let fin=-2;fin<=2;fin++) {
          box(g,.045,.36,.95,mats.oxidized,ux+fin*.17,h+.56,uz+.03,false);
        }
        const fan=new THREE.Mesh(new THREE.CylinderGeometry(.25,.25,.07,12),mats.steel);
        fan.position.set(ux,h+.96,uz);g.add(fan);
        const cap=new THREE.Mesh(new THREE.CylinderGeometry(.11,.16,.62,10),mats.oxidized);
        cap.position.set(ux+unitSide*.42,h+1.18,uz+1.05);g.add(cap);
      }
      // A restrained rooftop antenna and warning beacon vary the roofline.
      box(g,.055,1.45,.055,mats.steel,x-w*.34,h+.92,z-4.1,false);
      box(g,.42,.07,.07,mats.yellow,x-w*.34,h+1.45,z-4.1,false);
      const beacon=new THREE.Mesh(new THREE.SphereGeometry(.11,8,6),mats.lamp);
      beacon.position.set(x-w*.34,h+1.7,z-4.1);g.add(beacon);

      // Low-profile rooftop solar arrays: dark glass panels with fine metal dividers.
      for(const row of [-1,1]) {
        const panelZ=z+row*2.35;
        box(g,2.35,.075,1.55,mats.blue,x,h+.38,panelZ,false);
        box(g,2.43,.055,.07,mats.steel,x,h+.44,panelZ- .79,false);
        box(g,2.43,.055,.07,mats.steel,x,h+.44,panelZ+ .79,false);
        for(const dx of [-.78,0,.78]) {
          box(g,.045,.035,1.48,mats.steel,x+dx,h+.43,panelZ,false);
        }
        box(g,.07,.24,.07,mats.oxidized,x-1.02,h+.18,panelZ-.62,false);
        box(g,.07,.24,.07,mats.oxidized,x+1.02,h+.18,panelZ+.62,false);
      }
      // Exterior maintenance ladder and compact fire-escape landings add human-scale facade detail.
      const ladderX=x+w*.39;
      const ladderZ=z+6.19;
      box(g,.075,Math.min(h-2,12),.075,mats.oxidized,ladderX-.34,Math.min(h-2,12)/2+1,ladderZ,false);
      box(g,.075,Math.min(h-2,12),.075,mats.oxidized,ladderX+.34,Math.min(h-2,12)/2+1,ladderZ,false);
      for(let rungY=2.1;rungY<Math.min(h-1,13);rungY+=.72) {
        box(g,.72,.055,.075,mats.steel,ladderX,rungY,ladderZ+.035,false);
      }
      for(let landingY=5.1;landingY<h-1;landingY+=7.05) {
        box(g,1.35,.11,.82,mats.steel,ladderX,landingY,ladderZ+.36,false);
        box(g,1.35,.07,.07,mats.trim,ladderX,landingY+.55,ladderZ+.72,false);
        for(const railX of [-.64,.64]) {
          box(g,.07,.58,.07,mats.steel,ladderX+railX,landingY+.3,ladderZ+.72,false);
        }
      }
      // Rainwater downpipe follows the building corner with offset inspection collars.
      const pipeX=x+w*.49;
      box(g,.09,h-.65,.09,mats.oxidized,pipeX,(h-.65)/2+.35,z+6.22,false);
      for(let collarY=2.2;collarY<h-1;collarY+=4.7) {
        box(g,.19,.075,.15,mats.steel,pipeX,collarY,z+6.22,false);
      }
    }
    // Street-level trees, planters and warm street lamps.
    for(let z=-17;z<=17;z+=17) {
      // Keep city trees in a dedicated foreground planting strip, away from building footprints.
      const x=side*4.95;
      const treeSeed=(seed*65537+Math.round(z*701)+side*3571)>>>0;
      addLushTree(g,x,z,.86,treeSeed);
      box(g,1.38,.34,1.38,mats.trim,x,.18,z,false);
      box(g,.12,4.8,.12,mats.trim,side*5.7,2.4,z+3,false);
      box(g,.8,.09,.28,mats.lamp,side*5.7,4.72,z+3,false);
    }
    for(let z=-16;z<=16;z+=16) {
      const billboard=new THREE.Mesh(new THREE.PlaneGeometry(3.8,1.7),graffitiMats[(seed+1)%3]);
      billboard.position.set(side*7.8,5.1,z);billboard.rotation.y=side<0?Math.PI/2:-Math.PI/2;g.add(billboard);
    }
  }
}
function addIndustrial(g, seed) {
  for(const side of [-1,1]) {
    const x=side*10.2;
    box(g,7.2,8.5,35,mats.concreteAltA,x,4.2,0,false);
    box(g,7.35,.35,35,mats.corrugated,x,8.55,0,false);
    for(let z=-14;z<=14;z+=9) {
      box(g,.18,2.1,.18,mats.yellow,x-side*3.2,1.1,z);
      box(g,.18,2.1,.18,mats.yellow,x+side*3.2,1.1,z);
      box(g,6.1,.16,.18,mats.steel,x,2.05,z);
    }
    for(let z=-13;z<=13;z+=13) {
      const tank= new THREE.Mesh(new THREE.CylinderGeometry(1.05,1.05,3.8,16,2),mats.rust);
      tank.position.set(x+side*2.1,10.45,z);g.add(tank);
      box(g,2.25,.18,2.25,mats.yellow,x+side*2.1,12.4,z);
    }
    box(g,.55,13,.55,mats.metalAlt,x-side*4.1,6.5,-17);
    box(g,.8,.25,.8,mats.black,x-side*4.1,13.1,-17);
    for(let z=-17;z<=17;z+=8) {
      box(g,1.1,.9,.25,mats.blue,x-side*3.55,4.7,z);
      box(g,.18,1.15,.18,mats.yellow,x+side*3.55,4.7,z);
    }
    // Exposed service pipework, support brackets and isolation valves on the factory wall.
    for(const pipeY of [3.05,5.55]) {
      const pipe=new THREE.Mesh(new THREE.CylinderGeometry(.105,.105,6.45,10),mats.oxidized);
      pipe.rotation.z=Math.PI/2;pipe.position.set(x,pipeY,17.72);g.add(pipe);
      for(const bracketX of [-2.7,-1.35,0,1.35,2.7]) {
        box(g,.12,.42,.16,mats.steel,x+bracketX,pipeY,17.56,false);
        box(g,.34,.075,.22,mats.yellow,x+bracketX,pipeY-.25,17.56,false);
      }
    }
    for(const pipeX of [-2.75,2.75]) {
      const riser=new THREE.Mesh(new THREE.CylinderGeometry(.13,.13,6.1,10),mats.steel);
      riser.position.set(x+pipeX,4.3,17.72);g.add(riser);
      for(const valveY of [3.45,5.95]) {
        const valve=new THREE.Mesh(new THREE.TorusGeometry(.23,.045,7,12),mats.yellow);
        valve.position.set(x+pipeX, valveY,17.54);g.add(valve);
        box(g,.08,.42,.08,mats.red,x+pipeX,valveY,17.5,false);
      }
    }
    // A narrow service ladder reaches the upper pipe run.
    for(const railX of [-.32,.32]) {
      box(g,.07,3.8,.07,mats.steel,x+railX,6.15,17.78,false);
    }
    for(let rungY=4.35;rungY<=7.85;rungY+=.48) {
      box(g,.72,.055,.07,mats.yellow,x,rungY,17.78,false);
    }
  }
  for(const side of [-1,1]) for(let z=-16;z<=16;z+=16) {
    box(g,1.4,1.2,1.5,mats.woodAltA,side*6.8,.65,z);
    box(g,1.48,.12,1.58,mats.walkway,side*6.8,1.3,z);
  }
}
function addNightQuarter(g, seed) {
  addCity(g,seed);
  for(const side of [-1,1]) {
    for(let z=-18;z<=18;z+=9) {
      const sign=box(g,.12,1.35,2.8,mats.neon,side*7.75,4.1,z,false);
      sign.rotation.z=.05;
    }
  }
}
function addDepot(g, seed) {
  addStation(g,seed);
  for(const side of [-1,1]) {
    box(g,.35,6.8,42,mats.steel,side*7.8,3.4,0,false);
    box(g,3.2,.3,42,mats.red,side*8.9,6.85,0,false);
    for(let z=-18;z<=18;z+=9) {
      box(g,2.5,.18,.22,mats.yellow,side*7.1,5.8,z);
      box(g,.16,2.8,.16,mats.steel,side*8.9,5.2,z);
    }
  }
  for(let z=-16;z<=16;z+=16) {
    box(g,1.5,1.1,1.4,mats.woodAltB,-6.8,.65,z);
    box(g,1.5,1.1,1.4,mats.woodAltA,6.8,.65,z);
  }
}
function addElevated(g, seed) {
  addCity(g,seed);
  for(const side of [-1,1]) {
    for(let z=-18;z<=18;z+=12) {
      box(g,.7,5.4,.8,mats.concrete,side*5.5,-2.5,z,false);
      box(g,2.5,.38,1.0,mats.steel,side*5.5,.35,z,false);
    }
  }
  box(g,15,.3,1.2,mats.steel,0,6.5,-18,false);
  for(let x=-6;x<=6;x+=3) {
    box(g,.12,1.5,.12,mats.yellow,x,5.6,-18,false);
    box(g,.12,1.5,.12,mats.yellow,x,5.6,18,false);
  }
}
// Continuous distant world backdrop: layered rolling terrain, tree lines and
// a varied skyline. It is built per recycled segment, so the horizon never ends
// in an empty void and scenery scrolls with the playable world.
function addDistantBackdrop(g, seed) {
  let state=(seed*747796405+2891336453)>>>0;
  const rnd=()=>{state=(state*1664525+1013904223)>>>0;return state/4294967296};
  if(!addDistantBackdrop.hillMats) addDistantBackdrop.hillMats=[
    new THREE.MeshStandardMaterial({color:0x617b70,roughness:1,flatShading:true}),
    new THREE.MeshStandardMaterial({color:0x718477,roughness:1,flatShading:true})
  ];
  if(!addDistantBackdrop.buildingMats) addDistantBackdrop.buildingMats=[
    new THREE.MeshStandardMaterial({color:0x75858a,roughness:.94}),
    new THREE.MeshStandardMaterial({color:0x8c9189,roughness:.96}),
    new THREE.MeshStandardMaterial({color:0x596d72,roughness:.92})
  ];
  if(!addDistantBackdrop.treeMat) addDistantBackdrop.treeMat=
    new THREE.MeshStandardMaterial({color:0x435f50,roughness:1,flatShading:true});
  for(const side of [-1,1]) {
    // Continuous textured terrain now fills the entire side horizon instead of
    // leaving a flat void between the tracks and the distant hills.
    const ground=plane(g,63,48,mats.distantGround,side*40.5,-.37,0,true);
    ground.receiveShadow=false;
    // Irregular overlapping forest-floor and exposed-soil clearings add natural variation.
    const patchGeo=new THREE.CircleGeometry(1,18);
    const patchDefs=[
      [side*27.5,-.345,-13,8.5,5.2,mats.forestFloor],
      [side*34.0,-.343,8,11.5,6.8,mats.dirt],
      [side*48.0,-.344,-5,13.0,7.5,mats.forestFloor],
      [side*57.0,-.342,16,9.0,5.8,mats.soil]
    ];
    for(const [px,py,pz,sx,sz,mat] of patchDefs) {
      const patch=new THREE.Mesh(patchGeo,mat);
      patch.rotation.x=-Math.PI/2;
      patch.position.set(px,py,pz);
      patch.scale.set(sx,sz,1);
      patch.receiveShadow=false;patch.castShadow=false;g.add(patch);
    }
    const positions=[],indices=[],uvs=[],colors=[],nx=28,nz=22;
    const hillColor=new THREE.Color();
    for(let iz=0;iz<=nz;iz++) for(let ix=0;ix<=nx;ix++) {
      const u=ix/nx,v=iz/nz;
      const x=side*(27+u*48),z=-24+v*48;
      const ridge=3.0+Math.sin(u*5.4+seed*.7)*2.65+Math.sin(v*8.2+seed)*1.25+
        Math.sin((u+v)*13+seed*.3)*.72+Math.sin((u*2-v)*21+seed)*.24;
      const height=Math.max(0,ridge)*Math.sin(u*Math.PI*.86);
      positions.push(x,-.35+height,z);
      uvs.push(u*7,v*7);
      const altitude=THREE.MathUtils.clamp(height/7,0,1);
      hillColor.setHSL(.29-altitude*.12,.22-altitude*.07,.30+altitude*.19);
      colors.push(hillColor.r,hillColor.g,hillColor.b);
    }
    for(let iz=0;iz<nz;iz++) for(let ix=0;ix<nx;ix++) {
      const a=iz*(nx+1)+ix,b=a+1,c=a+nx+1,d=c+1;
      if(side>0) indices.push(a,c,b,b,c,d); else indices.push(a,b,c,b,d,c);
    }
    const hillGeo=new THREE.BufferGeometry();
    hillGeo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    hillGeo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    hillGeo.setIndex(indices);
    hillGeo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    hillGeo.computeVertexNormals();
    if(!addDistantBackdrop.hillMaterial) addDistantBackdrop.hillMaterial=
      new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.98,metalness:0});
    const hill=new THREE.Mesh(hillGeo,addDistantBackdrop.hillMaterial);
    hill.receiveShadow=false;hill.castShadow=false;g.add(hill);

    // Distant mountain silhouettes rise behind the nearer foothills and fade into fog.
    const farPositions=[],farColors=[],farIndices=[],fxn=26,fzn=18;
    for(let iz=0;iz<=fzn;iz++) for(let ix=0;ix<=fxn;ix++) {
      const u=ix/fxn,v=iz/fzn;
      const x=side*(68+u*37),z=-24+v*48;
      // Multi-scale ridges create broken alpine profiles instead of smooth
      // triangular waves. The higher-frequency layers remain subtle at range.
      const broad=Math.sin(u*Math.PI*2.7+seed*.31)*.68+
        Math.sin(u*8.1+v*3.4+seed)*.32;
      const ridge=Math.pow(Math.max(0,broad),1.18);
      const crags=Math.sin(u*23.5+v*7.2+seed*1.7)*.62+
        Math.sin(u*47-v*13+seed*.73)*.24;
      const height=Math.max(4.8,5.2+ridge*(11.5+Math.sin(v*5+seed)*2.4)+crags);
      farPositions.push(x,height-.5,z);
      const snowTint=THREE.MathUtils.clamp((height-14.2)/5.5,0,.38);
      const rockShade=.94+Math.sin(u*31+v*17+seed)*.045;
      hillColor.setRGB((.25+snowTint)*rockShade,(.34+snowTint)*rockShade,(.32+snowTint*1.1)*rockShade);
      farColors.push(hillColor.r,hillColor.g,hillColor.b);
    }
    for(let iz=0;iz<fzn;iz++) for(let ix=0;ix<fxn;ix++) {
      const a=iz*(fxn+1)+ix,b=a+1,c=a+fxn+1,d=c+1;
      if(side>0) farIndices.push(a,c,b,b,c,d); else farIndices.push(a,b,c,b,d,c);
    }
    const farGeo=new THREE.BufferGeometry();
    farGeo.setAttribute('position',new THREE.Float32BufferAttribute(farPositions,3));
    farGeo.setAttribute('color',new THREE.Float32BufferAttribute(farColors,3));
    farGeo.setIndex(farIndices);farGeo.computeVertexNormals();
    const farMountains=new THREE.Mesh(farGeo,addDistantBackdrop.hillMaterial);
    farMountains.castShadow=false;farMountains.receiveShadow=false;g.add(farMountains);

    // Distant city blocks now have visible facade grids, lit windows and rooftop equipment.
    // Instancing keeps the extra architectural detail inexpensive on mobile GPUs.
    const buildingGeo=new THREE.BoxGeometry(1,1,1);
    const windowGeo=new THREE.BoxGeometry(.34,.48,.055);
    const litGeo=new THREE.BoxGeometry(.23,.34,.065);
    const windowMat=addDistantBackdrop.windowMat||(addDistantBackdrop.windowMat=
      new THREE.MeshStandardMaterial({color:0x29414a,roughness:.32,metalness:.28}));
    const litMat=addDistantBackdrop.litMat||(addDistantBackdrop.litMat=
      new THREE.MeshStandardMaterial({color:0xffd69a,emissive:0xffa94d,emissiveIntensity:.72,roughness:.38}));
    const windows=new THREE.InstancedMesh(windowGeo,windowMat,210);
    const litWindows=new THREE.InstancedMesh(litGeo,litMat,56);
    const rooftopGeo=new THREE.BoxGeometry(1,1,1);
    const rooftops=new THREE.InstancedMesh(rooftopGeo,addDistantBackdrop.buildingMats[2],18);
    const d=new THREE.Object3D();let wi=0,li=0,ri=0;
    for(let layer=0;layer<3;layer++) {
      const count=layer===0?13:layer===1?9:5;
      const mesh=new THREE.InstancedMesh(buildingGeo,addDistantBackdrop.buildingMats[layer],count);
      for(let i=0;i<count;i++) {
        const h=layer===2?13+rnd()*19:layer===1?7+rnd()*12:4+rnd()*8;
        const x=side*(layer===0?14+rnd()*12:layer===1?25+rnd()*13:38+rnd()*13);
        const z=-24+rnd()*48;
        const w=(layer===2?3.5:4.5)+rnd()*4,depth=4+rnd()*7;
        d.position.set(x,h*.5-.25,z);d.scale.set(w,h,depth);
        d.rotation.y=(rnd()-.5)*.12;d.updateMatrix();mesh.setMatrixAt(i,d.matrix);
        // Two to four restrained window rows on the camera-facing elevation.
        const cols=Math.max(2,Math.floor(w/.82)),rows=Math.min(7,Math.max(2,Math.floor(h/2.5)));
        for(let row=0;row<rows;row++) for(let col=0;col<cols;col++) {
          if(wi>=210)break;
          const wx=x+(col-(cols-1)/2)*.78,wy=.7+row*1.72;
          d.position.set(wx,wy,z+depth*.5+.035);d.scale.set(1,1,1);d.rotation.set(0,0,0);
          d.updateMatrix();windows.setMatrixAt(wi++,d.matrix);
          if(rnd()<.22&&li<56) {
            d.position.set(wx,wy,z+depth*.5+.07);d.scale.set(1,1,1);d.updateMatrix();
            litWindows.setMatrixAt(li++,d.matrix);
          }
        }
        // Small roof plant rooms and ventilation housings add a broken skyline.
        if(ri<18&&rnd()<.72) {
          d.position.set(x+(rnd()-.5)*w*.45,h+.22,z+(rnd()-.5)*depth*.4);
          d.scale.set(.7+rnd()*1.1,.45+rnd()*.65,.8+rnd()*.9);
          d.updateMatrix();rooftops.setMatrixAt(ri++,d.matrix);
        }
      }
      mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=false;mesh.receiveShadow=false;g.add(mesh);
    }
    windows.count=wi;litWindows.count=li;rooftops.count=ri;
    for(const detail of [windows,litWindows,rooftops]) {
      detail.instanceMatrix.needsUpdate=true;detail.castShadow=false;detail.receiveShadow=false;g.add(detail);
    }

    // Distant conifer silhouettes break the skyline and connect the city to parks.
    const treeGeo=new THREE.ConeGeometry(1,1,7,1);
    const treeLine=new THREE.InstancedMesh(treeGeo,addDistantBackdrop.treeMat,15);
    const treeDummy=new THREE.Object3D();
    for(let i=0;i<15;i++) {
      const x=side*(20+rnd()*27),z=-24+rnd()*48,h=3.5+rnd()*5.5;
      treeDummy.position.set(x,h*.48-.2,z);
      treeDummy.scale.set(.9+rnd()*.7,h,.9+rnd()*.7);
      treeDummy.rotation.y=rnd()*Math.PI;treeDummy.updateMatrix();
      treeLine.setMatrixAt(i,treeDummy.matrix);
    }
    treeLine.instanceMatrix.needsUpdate=true;treeLine.castShadow=false;treeLine.receiveShadow=false;g.add(treeLine);

    // Layered broadleaf tree belt: trunks, clustered crowns and low shrubs add
    // depth between the near buildings and the distant conifer silhouettes.
    const trunkGeo=cachedGeometry('backdrop-broadleaf-trunk',()=>new THREE.CylinderGeometry(.13,.22,1,7));
    const crownGeo=cachedGeometry('backdrop-broadleaf-crown',()=>new THREE.IcosahedronGeometry(1,1));
    const shrubGeo=cachedGeometry('backdrop-low-shrub',()=>new THREE.IcosahedronGeometry(1,1));
    const trunkMat=addDistantBackdrop.trunkMat||(addDistantBackdrop.trunkMat=
      new THREE.MeshStandardMaterial({color:0x594638,roughness:1}));
    const crownMat=addDistantBackdrop.crownMat||(addDistantBackdrop.crownMat=
      new THREE.MeshStandardMaterial({color:0x55765a,roughness:1,flatShading:true}));
    const shrubMat=addDistantBackdrop.shrubMat||(addDistantBackdrop.shrubMat=
      new THREE.MeshStandardMaterial({color:0x48664c,roughness:1,flatShading:true}));
    const trunks=new THREE.InstancedMesh(trunkGeo,trunkMat,18);
    const crowns=new THREE.InstancedMesh(crownGeo,crownMat,54);
    const shrubs=new THREE.InstancedMesh(shrubGeo,shrubMat,48);
    const foliageDummy=new THREE.Object3D();
    const foliageColor=new THREE.Color();
    let crownIndex=0;
    for(let t=0;t<18;t++) {
      const tx=side*(17+rnd()*27),tz=-23+rnd()*46;
      const th=2.7+rnd()*2.2;
      foliageDummy.position.set(tx,th*.48-.2,tz);
      foliageDummy.scale.set(.72,th,.72);foliageDummy.rotation.set(0,rnd()*Math.PI,0);
      foliageDummy.updateMatrix();trunks.setMatrixAt(t,foliageDummy.matrix);
      const hue=.27+rnd()*.055,light=.27+rnd()*.12;
      for(let c=0;c<3;c++) {
        const angle=c*Math.PI*2/3+rnd()*.45;
        foliageDummy.position.set(tx+Math.cos(angle)*.72,th*.68+(c===1?.45:0),tz+Math.sin(angle)*.72);
        const size=.95+rnd()*.48;
        foliageDummy.scale.set(size,size*(.82+rnd()*.28),size);
        foliageDummy.rotation.set(rnd()*.25,rnd()*Math.PI,rnd()*.2);
        foliageDummy.updateMatrix();crowns.setMatrixAt(crownIndex,foliageDummy.matrix);
        foliageColor.setHSL(hue,.28,light);crowns.setColorAt(crownIndex,foliageColor);
        crownIndex++;
      }
    }
    for(let b=0;b<48;b++) {
      const bx=side*(15+rnd()*31),bz=-23+rnd()*46;
      const size=.32+rnd()*.62;
      foliageDummy.position.set(bx,.12+size*.36,bz);
      foliageDummy.scale.set(size*1.35,size*.72,size);
      foliageDummy.rotation.set(0,rnd()*Math.PI,0);foliageDummy.updateMatrix();
      shrubs.setMatrixAt(b,foliageDummy.matrix);
      foliageColor.setHSL(.25+rnd()*.07,.3,.22+rnd()*.13);
      shrubs.setColorAt(b,foliageColor);
    }
    trunks.instanceMatrix.needsUpdate=true;
    crowns.instanceMatrix.needsUpdate=true;shrubs.instanceMatrix.needsUpdate=true;
    if(crowns.instanceColor)crowns.instanceColor.needsUpdate=true;
    if(shrubs.instanceColor)shrubs.instanceColor.needsUpdate=true;
    for(const foliage of [trunks,crowns,shrubs]) {
      foliage.castShadow=false;foliage.receiveShadow=false;g.add(foliage);
    }
  }
}
function clearGroup(g) {
  g.traverse(o => {
    if(o.isMesh && o.geometry && !sharedGeometries.has(o.geometry)) o.geometry.dispose();
  });
  while(g.children.length) g.remove(g.children[0]);
}
function addTracksideLighting(g,seed) {
  // Repeated modular streetlights frame the route and add a readable sense of scale.
  // All repeated parts are instanced to keep the mobile draw-call count low.
  if(!addTracksideLighting.poleGeo) {
    addTracksideLighting.poleGeo=new THREE.CylinderGeometry(.075,.12,5.5,7);
    addTracksideLighting.armGeo=new THREE.BoxGeometry(1.25,.09,.11);
    addTracksideLighting.lampGeo=new THREE.SphereGeometry(.19,8,6);
    addTracksideLighting.housingGeo=new THREE.BoxGeometry(.62,.16,.34);
    addTracksideLighting.panelGeo=new THREE.BoxGeometry(.46,.035,.23);
    addTracksideLighting.rimGeo=new THREE.BoxGeometry(.72,.035,.42);
    for(const key of ['poleGeo','armGeo','lampGeo','housingGeo','panelGeo','rimGeo'])
      sharedGeometries.add(addTracksideLighting[key]);
    addTracksideLighting.panelMat=new THREE.MeshStandardMaterial({
      color:0xffe6ad,emissive:0xffbd67,emissiveIntensity:1.35,
      roughness:.38,metalness:.08
    });
  }
  const lightZ=mobile()?[-12,12]:[-18,-6,6,18];
  const lightCount=lightZ.length*2;
  const poles=new THREE.InstancedMesh(addTracksideLighting.poleGeo,mats.steel,lightCount);
  const arms=new THREE.InstancedMesh(addTracksideLighting.armGeo,mats.steel,lightCount);
  const lamps=new THREE.InstancedMesh(addTracksideLighting.lampGeo,mats.lamp,lightCount);
  const housings=new THREE.InstancedMesh(addTracksideLighting.housingGeo,mats.oxidized,lightCount);
  const rims=new THREE.InstancedMesh(addTracksideLighting.rimGeo,mats.steel,lightCount);
  const panels=new THREE.InstancedMesh(addTracksideLighting.panelGeo,addTracksideLighting.panelMat,lightCount);
  const d=new THREE.Object3D();let n=0;
  for(const side of [-1,1]) for(const z of lightZ) {
    const x=side*9.8;
    d.position.set(x,2.72,z);d.rotation.set(0,0,side*.025);d.scale.set(1,1,1);d.updateMatrix();poles.setMatrixAt(n,d.matrix);
    d.position.set(x-side*.68,5.38,z);d.rotation.set(0,0,side*.08);d.scale.set(1,1,1);d.updateMatrix();arms.setMatrixAt(n,d.matrix);
    d.position.set(x-side*1.32,5.28,z);d.rotation.set(0,0,0);d.scale.set(1,1,1);d.updateMatrix();lamps.setMatrixAt(n,d.matrix);
    d.position.set(x-side*1.32,5.18,z);d.rotation.set(0,0,side*.08);d.scale.set(1,1,1);d.updateMatrix();housings.setMatrixAt(n,d.matrix);
    d.position.set(x-side*1.32,5.085,z);d.rotation.set(0,0,side*.08);d.scale.set(1,1,1);d.updateMatrix();rims.setMatrixAt(n,d.matrix);
    d.position.set(x-side*1.32,5.055,z);d.rotation.set(0,0,side*.08);d.scale.set(1,1,1);d.updateMatrix();panels.setMatrixAt(n,d.matrix);
    n++;
  }
  for(const m of [poles,arms,lamps,housings,rims,panels]) {
    m.instanceMatrix.needsUpdate=true;m.castShadow=false;m.receiveShadow=false;g.add(m);
  }
}
function buildSegment(g, seed) {
  clearGroup(g);
  plane(g,18,48,mats.asphalt,0,-.22,0,true);
  addTracksideLighting(g,seed);
  for(const center of lanes) addTrack(g,center);
  addDistantBackdrop(g,seed);
  const kind = seed % 8;
  if(kind===0) addStation(g,seed);
  else if(kind===1) addTunnel(g,seed);
  else if(kind===2) addCity(g,seed);
  else if(kind===3) {
    addStation(g,seed+1);
    for(const side of [-1,1]) {
      // Textured park verges break up the concrete and give the tree line a natural base.
      plane(g,4.6,48,mats.grass,side*7.75,-.175,0,true);
      for(let z=-18;z<=18;z+=12) {
        const treeSeed=(seed*92821+z*101+side*7919)>>>0;
        const treeOffset=((treeSeed%1000)/1000-.5)*1.15;
        addLushTree(g,side*(9.6+treeOffset),z,.92,treeSeed);
      }
      // Low irregular rock clusters add detail without extra shadow passes.
      const rockGeo=new THREE.DodecahedronGeometry(.42,1);
      const rocks=new THREE.InstancedMesh(rockGeo,mats.rock,9);
      const rockDummy=new THREE.Object3D();
      let rockSeed=(seed*7919+side*313+97)>>>0;
      const rockRand=()=>{rockSeed=(rockSeed*1664525+1013904223)>>>0;return rockSeed/4294967296;};
      for(let r=0;r<9;r++) {
        rockDummy.position.set(side*(6.15+rockRand()*2.2),-.02+rockRand()*.08,-21+rockRand()*42);
        rockDummy.rotation.set(rockRand()*.5,rockRand()*Math.PI*2,rockRand()*.5);
        const sc=.45+rockRand()*.9;rockDummy.scale.set(sc,.42+rockRand()*.5,sc*.8);
        rockDummy.updateMatrix();rocks.setMatrixAt(r,rockDummy.matrix);
      }
      rocks.instanceMatrix.needsUpdate=true;rocks.castShadow=false;rocks.receiveShadow=true;g.add(rocks);
    }
  } else if(kind===4) addIndustrial(g,seed);
  else if(kind===5) addNightQuarter(g,seed);
  else if(kind===6) addDepot(g,seed);
  else addElevated(g,seed);
  // Keep the forward sightline clear: no low overhead lane boards across the running path.
}
for(let i=0;i<segmentCount;i++) {
  const g=new THREE.Group(); scene.add(g);
  g.position.z=24-i*segmentLength;
  buildSegment(g,i+Math.floor(Math.random()*4));
  segments.push(g);
}

function addRunner() {
  const root = new THREE.Group();
  const hoodie = material(0x13a9b5,.78), pants = material(0x18283c,.82), skin = material(0xe6b18c,.72);
  const cap = material(0xf34e46,.62), shoe = material(0xf1eee2,.68);
  // Preserve the character palette when asynchronous PBR maps finish loading.
  pbr('Fabric001', hoodie, 2, 2, .2, true);
  pbr('Fabric001', pants, 2, 2, .18, true);
  pbr('Fabric001', cap, 2, 2, .16, true);
  pbr('Plastic006', shoe, 2, 2, .12, true);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.34,.62,5,9),hoodie);
  torso.position.y=1.25; torso.castShadow=true; root.add(torso);
  const chest = box(root,.38,.16,.08,mats.yellow,0,1.38,-.3);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.27,18,14),skin);
  head.position.y=2.05; head.castShadow=true; root.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(.28,14,10,0,Math.PI*2,0,Math.PI*.56),material(0x38251f));
  hair.position.set(0,2.14,.02); root.add(hair);
  const hat = new THREE.Mesh(new THREE.SphereGeometry(.29,16,8,0,Math.PI*2,0,Math.PI*.28),cap);
  hat.position.set(0,2.24,-.015); root.add(hat);
  box(root,.42,.09,.3,cap,0,2.16,-.25);
  const backpack=box(root,.48,.56,.25,mats.black,0,1.32,.32);
  const legs=[],arms=[];
  for(const x of [-.19,.19]) {
    const hip=new THREE.Group();hip.position.set(x,.78,0);root.add(hip);
    const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.125,.48,5,10),pants);
    leg.position.y=-.24;leg.castShadow=true;hip.add(leg);legs.push(hip);
    const knee=new THREE.Mesh(new THREE.SphereGeometry(.125,12,10),pants);
    knee.position.set(0,-.43,-.015);hip.add(knee);
    const foot=new THREE.Group();foot.position.set(0,-.61,-.08);hip.add(foot);
    box(foot,.27,.17,.43,shoe,0,0,-.06);
    box(foot,.275,.055,.27,mats.black,0,-.065,-.1);
    const shoulder=new THREE.Group();shoulder.position.set(x*2,1.53,0);root.add(shoulder);
    const upper=new THREE.Mesh(new THREE.CapsuleGeometry(.105,.38,5,9),hoodie);
    upper.position.y=-.22;upper.castShadow=true;shoulder.add(upper);
    box(shoulder,.19,.12,.19,mats.black,0,-.43,-.015);
    const glove=new THREE.Mesh(new THREE.SphereGeometry(.105,12,10),skin);
    glove.position.set(0,-.53,-.015);shoulder.add(glove);arms.push(shoulder);
  }
  // Layered street-runner jacket panels, seams and utility details.
  box(root,.49,.22,.08,mats.blue,0,1.18,-.31);
  box(root,.055,.52,.06,mats.yellow,-.19,1.32,-.34);
  box(root,.055,.52,.06,mats.yellow,.19,1.32,-.34);
  box(root,.38,.07,.07,mats.black,0,1.03,-.31);
  box(root,.16,.25,.04,mats.black,-.23,1.22,-.31);
  box(root,.16,.25,.04,mats.black,.23,1.22,-.31);
  root.position.set(0,0,2.5); scene.add(root);
  return {root,legs,arms,hoodie,pants,cap,shoe,torso,head,backpack};
}
const player=addRunner();
const shadow = new THREE.Mesh(new THREE.CircleGeometry(.72,24),new THREE.MeshBasicMaterial({color:0x06121b,transparent:true,opacity:.27}));
shadow.rotation.x=-Math.PI/2; shadow.position.set(0,.015,2.5); scene.add(shadow);

// Photo-inspired passenger-car side skin. The existing train geometry, wheels and movement stay intact.
const trainSkinTexture = loader.load(textureRoot + 'train-passenger-side.svg');
trainSkinTexture.colorSpace = THREE.SRGBColorSpace;
trainSkinTexture.anisotropy = textureAnisotropy;
trainSkinTexture.generateMipmaps = true;
trainSkinTexture.minFilter = THREE.LinearMipmapLinearFilter;
trainSkinTexture.magFilter = THREE.LinearFilter;
const trainSkinSideMaterial = new THREE.MeshStandardMaterial({
  map: trainSkinTexture, color: 0xffffff, roughness: .42, metalness: .48
});

function addTrain(laneIndex,z,variant=Math.floor(Math.random()*3),moving=false) {
  const group=new THREE.Group(), x=lanes[laneIndex], wheels=[];
  const livery=[mats.train,mats.red,mats.green][variant%3];
  const trim=[mats.blue,mats.yellow,mats.white][variant%3];
  const body=box(group,2.35,3.25,14,livery,0,1.9,0);
  // BoxGeometry material slots: +X/-X are the long side elevations, +Y roof,
  // -Y underside, +Z/-Z end faces. The photo-style skin is only applied to sides.
  body.material = [
    trainSkinSideMaterial, trainSkinSideMaterial,
    mats.steel, mats.under, livery, livery
  ];
  box(group,2.42,.16,14,mats.steel,0,3.55,0);
  box(group,2.39,.22,14,trim,0,.42,0);
  // Keep the illustrated passenger livery clean: variant details belong on
  // the roof and end faces, never as floating strips over the side artwork.
  if(variant===1) {
    for(let zz=-5.4;zz<=5.4;zz+=1.8) {
      box(group,2.38,.13,.11,mats.rust,0,3.68,zz);
      box(group,2.4,.09,.08,mats.steel,0,3.78,zz);
    }
  } else if(variant===2) {
    box(group,1.7,.1,12.8,mats.blue,0,3.7,0,false);
    for(let zz=-5.1;zz<=5.1;zz+=2.55)
      box(group,.12,.07,.7,mats.neon,0,3.79,zz,false);
  }
  // Bogies, suspension, axle housings and machined wheel hubs.
  const wheelGeo=new THREE.CylinderGeometry(.27,.27,.16,18);
  const hubGeo=new THREE.CylinderGeometry(.115,.115,.19,16);
  const axleGeo=new THREE.CylinderGeometry(.075,.075,2.05,12);
  for(const zz of [-4.7,4.7]) {
    const axle=new THREE.Mesh(axleGeo,mats.oxidized);
    axle.rotation.z=Math.PI/2;axle.position.set(0,.43,zz);group.add(axle);
    for(const side of [-1,1]) {
      const wheel=new THREE.Mesh(wheelGeo,mats.rubber);
      wheel.rotation.z=Math.PI/2;wheel.position.set(side*1.08,.43,zz);wheel.castShadow=true;group.add(wheel);wheels.push(wheel);
      const hub=new THREE.Mesh(hubGeo,mats.steel);
      hub.rotation.z=Math.PI/2;hub.position.set(side*1.19,.43,zz);group.add(hub);
    }
    box(group,1.45,.22,.85,mats.black,0,.62,zz);
    for(const side of [-1,1]) {
      box(group,.12,.34,.72,mats.oxidized,side*.77,.68,zz-.48);
      box(group,.12,.34,.72,mats.oxidized,side*.77,.68,zz+.48);
    }
  }
  // Brake discs and subtle wheel-face rings add readable mechanical depth.
  const brakeGeo=new THREE.TorusGeometry(.165,.025,7,18);
  const brakeMat=mats.oxidized;
  for(const zz of [-4.7,4.7]) for(const side of [-1,1]) {
    const disc=new THREE.Mesh(brakeGeo,brakeMat);
    disc.rotation.y=Math.PI/2;
    disc.position.set(side*1.165,.43,zz);
    group.add(disc);
  }
  // End couplers and buffers make the carriage ends feel like connected rail stock.
  for(const end of [-1,1]) {
    const coupler=new THREE.Mesh(new THREE.CylinderGeometry(.105,.14,.48,12),mats.oxidized);
    coupler.rotation.x=Math.PI/2;
    coupler.position.set(0,.66,end*7.18);
    group.add(coupler);
    box(group,.72,.16,.12,mats.black,0,.68,end*7.08,false);
    for(const side of [-1,1]) {
      const buffer=new THREE.Mesh(new THREE.CylinderGeometry(.14,.14,.12,14),mats.steel);
      buffer.rotation.x=Math.PI/2;
      buffer.position.set(side*.78,.72,end*7.08);
      group.add(buffer);
    }
  }
  // Amber side markers are small and sit below the printed window/door artwork.
  const markerMat=material(0xffb45c,.3,.05,{emissive:0xff7a25,emissiveIntensity:1.15});
  for(const side of [-1,1]) for(const zz of [-6.15,6.15]) {
    const marker=new THREE.Mesh(new THREE.BoxGeometry(.035,.09,.22),markerMat);
    marker.position.set(side*1.19,.78,zz);
    group.add(marker);
  }
  // Underframe equipment: battery cabinets, air reservoirs and brake piping.
  // Kept below the passenger artwork so the side livery remains unobstructed.
  for(const zz of [-2.05,0,2.05]) {
    const cabinet=box(group,.78,.28,1.12,mats.under,0,.2,zz,false);
    cabinet.castShadow=true;
    box(group,.82,.035,1.16,mats.steel,0,.355,zz,false);
    for(const side of [-1,1]) {
      box(group,.045,.19,.82,mats.oxidized,side*.405,.2,zz,false);
      box(group,.055,.07,.22,mats.yellow,side*.43,.21,zz-.32,false);
    }
  }
  const pipeGeo=new THREE.CylinderGeometry(.035,.035,9.1,8);
  for(const side of [-1,1]) {
    const pipe=new THREE.Mesh(pipeGeo,mats.oxidized);
    pipe.rotation.x=Math.PI/2;
    pipe.position.set(side*.91,.19,0);
    group.add(pipe);
    for(const zz of [-3.6,-2.8,2.8,3.6]) {
      const clamp=box(group,.12,.1,.12,mats.steel,side*.91,.19,zz,false);
    }
  }
  // Compact access steps and handrails beside each bogie.
  for(const side of [-1,1]) for(const zz of [-5.45,5.45]) {
    box(group,.32,.075,.48,mats.steel,side*1.12,.19,zz,false);
    box(group,.035,.28,.035,mats.yellow,side*1.23,.32,zz-.18,false);
    box(group,.035,.28,.035,mats.yellow,side*1.23,.32,zz+.18,false);
    box(group,.035,.035,.39,mats.yellow,side*1.23,.46,zz,false);
  }
  // Low-profile rooftop HVAC housings with repeated cooling fins.
  for(const zz of [-2.65,2.65]) {
    box(group,1.12,.2,1.55,mats.oxidized,0,3.69,zz,false);
    box(group,.96,.08,1.34,mats.steel,0,3.82,zz,false);
    for(let k=-2;k<=2;k++)
      box(group,.82,.035,.055,mats.black,0,3.87,zz+k*.22,false);
  }
  for(const zz of [-5.7,-4.9,-4.1,-3.3,-2.5,2.5,3.3,4.1,4.9,5.7]) {
    box(group,.72,.045,.12,mats.steel,0,3.66,zz,false);
  }
  box(group,1.65,.14,.12,trim,0,3.72,-6.5,false);
  for(const xx of [-.72,.72]) {
    const lamp=new THREE.Mesh(new THREE.CircleGeometry(.14,14),mats.lamp);
    lamp.position.set(xx,1.1,7.02);group.add(lamp);
  }
  // Detailed driver cab, destination strip and layered headlights.
  box(group,1.78,.52,.09,mats.black,0,2.55,7.045);
  const windshield=box(group,1.48,.34,.035,mats.glass,0,2.58,7.105);
  windshield.castShadow=false;
  box(group,.9,.13,.04,mats.yellow,0,3.12,7.08,false);
  for(const xx of [-.78,.78]) {
    const lamp=new THREE.Mesh(new THREE.CircleGeometry(.105,16),mats.lamp);
    lamp.position.set(xx,1.35,7.105);group.add(lamp);
    const lower=new THREE.Mesh(new THREE.CircleGeometry(.07,12),mats.yellow);
    lower.position.set(xx,.95,7.11);group.add(lower);
  }
  const decal=new THREE.Mesh(new THREE.PlaneGeometry(1.45,.42),graffitiMats[Math.floor(Math.random()*3)]);
  decal.position.set(0,1.83,7.105);group.add(decal);
  for(const zz of [-1.25,1.25]) {
    box(group,.045,1.65,.035,mats.black,-1.205,1.95,zz,false);
    box(group,.045,1.65,.035,mats.black,1.205,1.95,zz,false);
  }
  // A second cab face is fitted to the approaching end so oncoming trains
  // read correctly from a distance, rather than presenting a blank carriage wall.
  box(group,1.78,.52,.09,mats.black,0,2.55,-7.045,false);
  const approachGlass=box(group,1.48,.34,.035,mats.glass,0,2.58,-7.105,false);
  approachGlass.castShadow=false;
  box(group,.9,.13,.04,trim,0,3.12,-7.08,false);
  for(const xx of [-.78,.78]) {
    const lamp=new THREE.Mesh(new THREE.CircleGeometry(.12,16),mats.lamp);
    lamp.position.set(xx,1.35,-7.105);lamp.rotation.y=Math.PI;group.add(lamp);
    const lower=new THREE.Mesh(new THREE.CircleGeometry(.07,12),mats.yellow);
    lower.position.set(xx,.95,-7.11);lower.rotation.y=Math.PI;group.add(lower);
  }
  const routeSign=new THREE.Mesh(new THREE.PlaneGeometry(1.35,.3),graffitiMats[(variant+1)%3]);
  routeSign.position.set(0,1.83,-7.105);routeSign.rotation.y=Math.PI;group.add(routeSign);
  // Roof fan banks and protective grilles give the HVAC modules a functional silhouette.
  const fanGeo=new THREE.CylinderGeometry(.19,.19,.045,12);
  const fanMat=material(0x263640,.72,.28);
  const fanHubMat=material(0xaab8bc,.34,.58);
  for(const zz of [-3.05,-2.25,2.25,3.05]) {
    const fan=new THREE.Mesh(fanGeo,fanMat);
    fan.position.set(0,3.91,zz);group.add(fan);
    const hub=new THREE.Mesh(new THREE.SphereGeometry(.055,8,6),fanHubMat);
    hub.position.set(0,3.945,zz);group.add(hub);
    for(let spoke=0;spoke<4;spoke++) {
      const blade=box(group,.28,.025,.055,mats.steel,0,3.95,zz,false);
      blade.rotation.y=spoke*Math.PI/4;
    }
  }
  // Emergency access panels and recessed grab handles sit below the passenger artwork.
  for(const side of [-1,1]) for(const zz of [-5.7,5.7]) {
    box(group,.035,.42,.55,mats.oxidized,side*1.19,.62,zz,false);
    box(group,.045,.055,.18,mats.yellow,side*1.215,.63,zz,false);
    box(group,.035,.22,.035,mats.steel,side*1.22,.67,zz-.16,false);
    box(group,.035,.22,.035,mats.steel,side*1.22,.67,zz+.16,false);
  }
  // A subtle roof beacon and side marker lights make fast opposing traffic readable.
  const beacons=[];
  if(moving) {
    const beaconMat=material(0xff3d35,.28,.05,{emissive:0xff2118,emissiveIntensity:1.6});
    for(const side of [-1,1]) {
      const marker=new THREE.Mesh(new THREE.CircleGeometry(.075,10),mats.neon);
      marker.position.set(side*1.235,2.0,-6.25);marker.rotation.y=side*Math.PI/2;group.add(marker);
    }
    for(const zz of [-5.7,5.7]) {
      const beacon=new THREE.Mesh(new THREE.SphereGeometry(.105,10,8),beaconMat);
      beacon.position.set(0,3.98,zz);group.add(beacon);beacons.push(beacon);
    }
    box(group,1.35,.055,.12,mats.yellow,0,3.83,-5.7,false);
  }
  group.position.set(x,0,z);scene.add(group);
  obstacles.push({mesh:group,type:'train',variant,lane:laneIndex,z,moving,wheels,beacons,roll:0,
    speedFactor:moving?1.42+Math.random()*.22:1});
}
function addObstacle(type,laneIndex,z) {
  if(type==='train') return addTrain(laneIndex,z,Math.floor(Math.random()*3),Math.random()<.46);
  const group=new THREE.Group(),x=lanes[laneIndex];
  if(type==='barrier') {
    box(group,1.8,.95,.32,mats.yellow,0,.5,0);
    for(let i=-1;i<=1;i++) {const stripe=box(group,.32,.96,.35,mats.black,i*.55,.5,-.02);stripe.rotation.z=-.42}
    box(group,2.2,.14,.48,mats.red,0,1.04,0);
    for(const side of [-1,1]) box(group,.18,.28,.2,mats.steel,side*.85,.14,0);
  } else if(type==='slide') {
    // Low gantry with a clearly visible opening for the slide-under manoeuvre.
    box(group,2.35,.2,.34,mats.yellow,0,1.08,0);
    box(group,.2,1.55,.28,mats.steel,-1.04,.76,0);
    box(group,.2,1.55,.28,mats.steel,1.04,.76,0);
    box(group,2.42,.09,.38,mats.red,0,1.22,.02);
    for(let i=-2;i<=2;i++) {
      const stripe=box(group,.22,.2,.025,mats.black,i*.45,1.08,-.19);
      stripe.rotation.z=-.25;
    }
    box(group,.42,.12,.42,mats.black,0,.2,0);
  } else if(type==='crate') {
    box(group,1.45,1.35,1.15,mats.woodAlt,0,.72,0);
    for(let i=-1;i<=1;i++) box(group,.08,1.4,1.2,mats.yellow,i*.52,.72,.01);
    box(group,1.5,.12,1.2,mats.steel,0,1.42,0);
  } else if(type==='pothole') {
    const pit=new THREE.Mesh(new THREE.PlaneGeometry(1.9,2.2),mats.black);
    pit.rotation.x=-Math.PI/2;pit.position.y=.035;group.add(pit);
    for(const side of [-1,1]) {
      box(group,.12,.12,2.3,mats.yellow,side*.98,.08,0);
      for(let j=-1;j<=1;j++)box(group,.16,.13,.08,mats.black,side*.98,.15,j*.72);
    }
    box(group,1.75,.08,.12,mats.red,0,.09,-1.08);
    box(group,1.75,.08,.12,mats.red,0,.09,1.08);
  } else if(type==='spikes') {
    for(let j=-2;j<=2;j++) {
      const tooth=new THREE.Mesh(new THREE.ConeGeometry(.25,.72,5),mats.steel);
      tooth.position.set(j*.31,.37,0);tooth.castShadow=true;group.add(tooth);
      box(group,.34,.12,.65,mats.red,j*.31,.08,0);
    }
    box(group,1.8,.12,.72,mats.black,0,.02,0);
  } else if(type==='signal') {
    // Suspended maintenance signal: crouch beneath the striped crossbar.
    box(group,.16,1.65,.2,mats.steel,-.98,.82,0);
    box(group,.16,1.65,.2,mats.steel,.98,.82,0);
    box(group,2.25,.18,.3,mats.red,0,1.58,0);
    box(group,1.95,.13,.32,mats.yellow,0,1.43,.02);
    for(let j=-2;j<=2;j++) {
      const lamp=new THREE.Mesh(new THREE.CircleGeometry(.075,10),j%2?mats.red:mats.lamp);
      lamp.position.set(j*.38,1.58,.17);group.add(lamp);
    }
  } else if(type==='cart') {
    // Small rail maintenance trolley; jump over its low chassis.
    box(group,1.55,.62,2.25,mats.rust,0,.57,0);
    box(group,1.62,.12,2.32,mats.yellow,0,.92,0);
    for(const zz of [-.78,.78]) for(const side of [-1,1]) {
      const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.22,.22,.12,12),mats.rubber);
      wheel.rotation.z=Math.PI/2;wheel.position.set(side*.78,.24,zz);group.add(wheel);
    }
    box(group,.12,.85,.12,mats.steel,0,1.12,-.55);
    box(group,.85,.1,.12,mats.red,0,1.55,-.55);
  } else {
    const bin=box(group,1.1,1.25,1.05,mats.blue,0,.67,0);
    box(group,1.18,.16,1.12,mats.black,0,1.35,0);
    box(group,.55,.08,.08,mats.yellow,0,.45,.56);
  }
  group.position.set(x,0,z);scene.add(group);
  obstacles.push({mesh:group,type,lane:laneIndex,z});
}
function spawnCoinLine(z,laneIndex,count=8,arc=false) {
  for(let i=0;i<count;i++) {
    const coin=new THREE.Mesh(coinGeometry,mats.gold);
    coin.position.set(lanes[laneIndex],1.45+(arc?Math.sin(i/(count-1)*Math.PI)*1.1:0),z-i*2.15);
    coin.rotation.y=Math.PI/2; coin.castShadow=true;scene.add(coin);
    pickups.push({mesh:coin,type:'coin',baseY:coin.position.y,phase:i});
  }
}
function spawnPower(z) {
  const r=Math.random(),type=r<.23?'magnet':r<.43?'shield':r<.62?'double':r<.76?'turbo':r<.89?'hover':'slow';
  const color=type==='magnet'?mats.neon:type==='shield'||type==='hover'?mats.green:type==='double'||type==='turbo'?mats.gold:mats.blue;
  const group=new THREE.Group();
  group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(.48,1),color));
  const ring=new THREE.Mesh(new THREE.TorusGeometry(.65,.07,8,24),color);
  ring.rotation.x=Math.PI/2;group.add(ring);
  const orbit=new THREE.Mesh(new THREE.TorusGeometry(.42,.035,6,18),mats.white);
  orbit.rotation.y=Math.PI/2;group.add(orbit);
  group.position.set(lanes[Math.floor(Math.random()*3)],1.65,z);scene.add(group);
  pickups.push({mesh:group,type});
}
function burst(x,y,z,color,count=10) {
  // Bound transient effects so repeated collisions and coin trails cannot
  // create an unbounded number of meshes on long mobile sessions.
  const maxParticles = lowPowerDevice() ? 28 : mobile() ? 48 : 180;
  while (particles.length + count > maxParticles && particles.length) {
    const oldest = particles.shift();
    removeMesh(oldest.mesh);
  }
  count = Math.min(count, maxParticles);
  let particleMaterial=particleMaterials.get(color);
  if(!particleMaterial){particleMaterial=new THREE.MeshBasicMaterial({color,transparent:true});particleMaterials.set(color,particleMaterial);sharedMaterials.add(particleMaterial)}
  for(let i=0;i<count;i++) {
    const mesh=new THREE.Mesh(particleGeometry,particleMaterial);
    mesh.position.set(x,y,z);scene.add(mesh);
    particles.push({mesh,v:new THREE.Vector3((Math.random()-.5)*5,Math.random()*4,(Math.random()-.5)*3),life:.55+Math.random()*.4});
  }
}
function removeMesh(mesh) {
  scene.remove(mesh);
  mesh.traverse(o=>{if(o.isMesh){if(o.geometry&&!sharedGeometries.has(o.geometry))o.geometry.dispose();if(Array.isArray(o.material)){for(const m of o.material)if(!sharedMaterials.has(m)&&!Object.values(mats).includes(m)&&!graffitiMats.includes(m))m.dispose()}else if(o.material&&!sharedMaterials.has(o.material)&&!Object.values(mats).includes(o.material)&&!graffitiMats.includes(o.material))o.material.dispose()}});
}
function changeLane(dir) { if(!running)return; laneTarget=THREE.MathUtils.clamp(laneTarget+dir,0,2); }
function jump() { if(running && jumpY<.04 && slideTime<=0){jumpV=10.4;daily.jumps=(daily.jumps||0)+1;trackStat('jumps',1);} }
function slide() { if(running && jumpY<.5){slideTime=.78;daily.slides=(daily.slides||0)+1;trackStat('slides',1);} }
function pauseRun() {
  if (!running || paused) return;
  paused = true; running = false;
  $('pause-overlay').classList.remove('hidden');
  $('touch-hint').style.opacity = '0';
  $('touch-controls').style.display = 'none';$('pause-button').style.display='none';
}
function resumeRun() {
  if (!paused) return;
  paused = false; running = true;
  $('pause-overlay').classList.add('hidden');
  $('touch-hint').style.opacity = '1';
  $('touch-controls').style.display = 'block';$('pause-button').style.display='block';
  clock.getDelta();
}
function missionList(){
 return [
  {id:'coins',name:'Монетный дождь',desc:'Собери 30 монет сегодня.',value:Math.min(daily.coins,30)+' / 30',done:daily.coins>=30,reward:100},
  {id:'distance',name:'Длинная дистанция',desc:'Пробеги 1 500 метров сегодня.',value:Math.min(Math.floor(daily.distance),1500)+' / 1 500 м',done:daily.distance>=1500,reward:150},
  {id:'powers',name:'Энергия маршрута',desc:'Подбери 3 бонуса сегодня.',value:Math.min(daily.powers,3)+' / 3',done:daily.powers>=3,reward:120},
  {id:'jumps',name:'Прыжковая серия',desc:'Выполни 10 прыжков сегодня.',value:Math.min(daily.jumps||0,10)+' / 10',done:(daily.jumps||0)>=10,reward:90},
  {id:'slides',name:'На низком старте',desc:'Сделай 8 подкатов сегодня.',value:Math.min(daily.slides||0,8)+' / 8',done:(daily.slides||0)>=8,reward:90},
  {id:'near',name:'На волосок от поезда',desc:'Увернись от 5 встречных поездов в последний момент.',value:Math.min(daily.nearMisses||0,5)+' / 5',done:(daily.nearMisses||0)>=5,reward:140}
 ].map(m=>({...m,claimed:(daily.claimed||[]).includes(m.id)}));
}
function showInfo(kind) {
 if(kind==='achievements'){showAchievements();return}
 const content=$('info-content');
 $('info-eyebrow').textContent=kind==='missions'?'ЕЖЕДНЕВНЫЕ ЦЕЛИ':kind==='garage'?'МАГАЗИН ОБРАЗОВ':'ПАРАМЕТРЫ ИГРЫ';
 $('info-title').textContent=kind==='missions'?'ЗАДАНИЯ':kind==='garage'?'ГАРАЖ':'НАСТРОЙКИ';
 if(kind==='missions'){
  content.innerHTML='<div class="progress-summary">УРОВЕНЬ '+level()+' · '+xp+' XP · '+totalCoins.toLocaleString('ru-RU')+' МОНЕТ</div><div class="info-row login-reward"><b>ЕЖЕДНЕВНЫЙ ПОДАРОК · СЕРИЯ '+(loginReward.streak||0)+' ДН.</b><span>'+(loginReady()?'Забери награду за вход сегодня. Серия до 7 дней увеличивает выплату.':'Сегодня подарок уже получен. Возвращайся завтра!')+'</span><span class="info-value">'+(loginReady()?loginRewardValue()+' МОНЕТ':'ПОЛУЧЕНО СЕГОДНЯ')+'</span><button class="secondary-btn" data-daily-reward '+(loginReady()?'':'disabled')+'>'+(loginReady()?'ЗАБРАТЬ ПОДАРОК':'ВОЗВРАЩАЙСЯ ЗАВТРА')+'</button></div><h3 class="shop-section-title">ЕЖЕДНЕВНЫЕ МИССИИ</h3>'+missionList().map(m=>'<div class="info-row"><b>'+m.name+'</b><span>'+m.desc+'</span><span class="info-value">'+m.value+' · НАГРАДА '+m.reward+'</span><button class="secondary-btn" data-claim="'+m.id+'" '+(!m.done||m.claimed?'disabled':'')+'>'+(m.claimed?'ПОЛУЧЕНО':m.done?'ЗАБРАТЬ НАГРАДУ':'В ПРОЦЕССЕ')+'</button></div>').join('');
  content.innerHTML += '<h3 class="shop-section-title">МНОГОЭТАПНЫЕ КОНТРАКТЫ</h3>'+contractCatalog.map(c=>{const stage=c.stages.findIndex((v,i)=>!contractClaims.has(c.id+':'+(i+1)));const current=stage<0?null:c.stages[stage];const progress=Math.min(Math.floor(lifetimeStats[c.stat]||0),current?.goal||0);return '<div class="info-row"><b>'+c.name+' · ЭТАП '+(stage<0?'3/3':(stage+1)+'/3')+'</b><span>'+(stage<0?'Все этапы завершены!':progress.toLocaleString('ru-RU')+' / '+current.goal.toLocaleString('ru-RU'))+'</span><span class="info-value">'+(current?current.reward+' МОНЕТ':'КОНТРАКТ ЗАКРЫТ')+'</span><div class="mini-progress"><i style="width:'+(current?Math.min(100,progress/current.goal*100):100)+'%"></i></div><button class="secondary-btn" data-contract="'+c.id+'" '+(!current||progress<current.goal?'disabled':'')+'>'+(stage<0?'ВЫПОЛНЕНО':progress>=current.goal?'ЗАБРАТЬ ЭТАП':'В ПРОЦЕССЕ')+'</button></div>'}).join('')+'<button class="secondary-btn" id="achievements-open">ВСЕ ДОСТИЖЕНИЯ</button>';
 }else if(kind==='garage'){
  content.innerHTML='<div class="progress-summary">БАЛАНС: '+totalCoins.toLocaleString('ru-RU')+' МОНЕТ · ОТКРЫТО '+ownedSkins.size+'/'+skinCatalog.length+'</div><h3 class="shop-section-title">ОБРАЗЫ БЕГУНА</h3>'+skinCatalog.map((s,i)=>'<div class="info-row"><b>'+s.name+'</b><span>'+s.perk+'</span><span class="info-value">'+(s.cost?s.cost+' МОНЕТ':'БЕСПЛАТНО')+'</span><button class="secondary-btn skin-action" data-skin="'+i+'">'+(selectedSkin===i?'ВЫБРАНО':ownedSkins.has(i)?'ВЫБРАТЬ':totalCoins>=s.cost?'КУПИТЬ':'НУЖНО ЕЩЁ '+(s.cost-totalCoins))+'</button></div>').join('')+'<h3 class="shop-section-title">УЛУЧШЕНИЯ НАВСЕГДА</h3>'+upgradeCatalog.map(u=>{const lv=upgradeLevels[u.id],cost=upgradeCost(u);return '<div class="info-row"><b>'+u.name+' · УРОВЕНЬ '+lv+'/'+u.max+'</b><span>'+u.desc+'</span><span class="info-value">'+u.effect(lv)+(lv<u.max?' · СЛЕДУЮЩИЙ: '+u.effect(lv+1):' · МАКСИМУМ')+'</span><button class="secondary-btn" data-upgrade="'+u.id+'" '+(lv>=u.max||totalCoins<cost?'disabled':'')+'>'+(lv>=u.max?'МАКСИМУМ':totalCoins>=cost?'УЛУЧШИТЬ · '+cost+' МОНЕТ':'НУЖНО ЕЩЁ '+(cost-totalCoins))+'</button></div>'}).join('');
 }else{
  content.innerHTML='<div class="info-row"><b>Вибрация</b><span>Отклик при сборе монет и столкновениях.</span><span class="info-value">'+(vibrationEnabled?'ВКЛ':'ВЫКЛ')+'</span><button class="secondary-btn" id="vibration-toggle">ПЕРЕКЛЮЧИТЬ</button></div><div class="info-row"><b>Управление</b><span>Свайпы или экранные кнопки: влево, вправо, прыжок и подкат.</span><span class="info-value">СЕНСОРНОЕ</span></div>';
 }
 $('info-overlay').classList.remove('hidden');
}
function applySkin(id) {
 const skin=skinCatalog[id]||skinCatalog[0];
 player.hoodie.color.setHex(skin.hoodie);player.pants.color.setHex(skin.pants);
 player.cap.color.setHex(skin.cap);player.shoe.color.setHex(skin.shoe);
 selectedSkin=id;store.set('or3d_skin',id);
}
function startRun() {
  for(const a of [...obstacles,...pickups])removeMesh(a.mesh);
  obstacles.length=0;pickups.length=0;
  for(const p of particles)removeMesh(p.mesh);particles.length=0;
  running=true;paused=false;$('pause-overlay').classList.add('hidden');$('info-overlay').classList.add('hidden');$('touch-controls').style.display='block';$('pause-button').style.display='block';distance=0;coins=0;speed=worldSpeedStart;elapsed=0;comboStreak=0;comboMultiplier=1;comboTimer=0;nearMisses=0;bestCombo=0;resetCombo();refreshWallet();lastShownDistance=-1;lastProgressTick=-1;
  lane=1;laneTarget=1;jumpY=0;jumpV=0;slideTime=0;hitReact=0;animBlend=0;runPhase=0;spawnTimer=.8;powerTimer=9;magnetTime=0;doubleTime=0;scoreTime=0;hoverTime=0;slowTime=0;shield=selectedSkin===3||selectedSkin===9?2:0;
  player.root.position.set(0,0,2.5);player.root.scale.set(1,1,1);
  $('distance').textContent='0 м';$('coins').textContent='0';$('power-status').textContent='';
  $('overlay').classList.add('hidden');$('touch-hint').style.opacity='1';
}
function endRun() {
  if(!running)return;
  hitReact=.72;hitDirection=(Math.random()<.5?-1:1);shake=.48;
  running=false;paused=false;daily.runs=(daily.runs||0)+1;
  trackStat('runs',1);store.set('or3d_lifetime',JSON.stringify(lifetimeStats));store.set('or3d_coins',totalCoins);const baseXP=Math.floor(distance/10)+coins*3;const earnedXP=Math.floor(baseXP*(selectedSkin===6?1.12:selectedSkin===1?1.05:1));xp+=earnedXP;store.set('or3d_xp',xp);saveDaily();
  $('pause-overlay').classList.add('hidden');$('touch-controls').style.display='none';$('pause-button').style.display='none';
  const score=Math.floor(distance);
  if(score>best){best=score;store.set('or3d_best',best)}
  applySkin(selectedSkin);
$('touch-controls').style.display='none';$('pause-button').style.display='none';
$('best').textContent=best+' м';$('menu-best').textContent=best+' м';refreshWallet();
  $('intro').textContent='Забег окончен! '+score+' м · '+coins+' монет · '+nearMisses+' опасных сближений · макс. комбо ×'+Math.min(4,1+Math.floor(bestCombo/5))+' · баланс '+totalCoins.toLocaleString('ru-RU')+' · +'+earnedXP+' XP. Уровень '+level()+'.';
  $('play').innerHTML='ЕЩЁ РАЗ <span>↻</span>';
  $('overlay').classList.remove('hidden');$('touch-hint').style.opacity='0';
  $('flash').classList.add('hit');setTimeout(()=>$('flash').classList.remove('hit'),170);
}
function swipeStart(e) {
  if(!running)return;
  swipe={x:e.clientX,y:e.clientY};
  try{canvas.setPointerCapture(e.pointerId)}catch{}
}
function swipeEnd(e) {
  if(!swipe)return;
  const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;
  if(Math.abs(dx)>Math.abs(dy)&&Math.abs(dx)>24)changeLane(dx>0?1:-1);
  else if(dy < -22)jump();
  else if(dy > 22)slide();
  else jump();
  swipe=null;
}
canvas.addEventListener('pointerdown',swipeStart);
canvas.addEventListener('pointerup',swipeEnd);
canvas.addEventListener('pointercancel',()=>swipe=null);
$('play').addEventListener('click',startRun);
$('pause-button').addEventListener('click',pauseRun);
$('resume').addEventListener('click',resumeRun);
$('restart').addEventListener('click',startRun);
$('quit-run').addEventListener('click',()=>{paused=false;running=false;$('pause-overlay').classList.add('hidden');$('overlay').classList.remove('hidden');$('touch-controls').style.display='none';});
$('missions-open').addEventListener('click',()=>showInfo('missions'));
$('garage-open').addEventListener('click',()=>showInfo('garage'));
$('settings-open').addEventListener('click',()=>showInfo('settings'));
$('info-close').addEventListener('click',()=>$('info-overlay').classList.add('hidden'));
$('info-content').addEventListener('click',e=>{
 if(e.target.closest('[data-daily-reward]')){claimLoginReward();return}
 if(e.target.id==='achievements-open'){showAchievements();return}
 const achievement=e.target.closest('[data-achievement]');if(achievement){const a=achievementCatalog.find(x=>x.id===achievement.dataset.achievement);if(a&&!achievementClaims.has(a.id)&&(lifetimeStats[a.stat]||0)>=a.goal){achievementClaims.add(a.id);totalCoins+=a.reward;xp+=a.reward;store.set('or3d_achievement_claims',JSON.stringify([...achievementClaims]));store.set('or3d_coins',totalCoins);store.set('or3d_xp',xp);refreshWallet();showAchievements();}return}
 const contract=e.target.closest('[data-contract]');if(contract){const c=contractCatalog.find(x=>x.id===contract.dataset.contract);if(c){const stage=c.stages.findIndex((v,i)=>!contractClaims.has(c.id+':'+(i+1)));const current=c.stages[stage];if(current&&(lifetimeStats[c.stat]||0)>=current.goal){contractClaims.add(c.id+':'+(stage+1));totalCoins+=current.reward;xp+=Math.floor(current.reward*.6);store.set('or3d_contract_claims',JSON.stringify([...contractClaims]));store.set('or3d_coins',totalCoins);store.set('or3d_xp',xp);refreshWallet();showInfo('missions');}}return}
 const claim=e.target.closest('[data-claim]');
 if(claim){const m=missionList().find(x=>x.id===claim.dataset.claim);if(m&&m.done&&!m.claimed){
  daily.claimed.push(m.id);totalCoins+=m.reward;xp+=m.reward;
  store.set('or3d_coins',totalCoins);store.set('or3d_xp',xp);saveDaily();refreshWallet();showInfo('missions');
 }}
 const b=e.target.closest('[data-skin]');
 if(b){const id=Number(b.dataset.skin),skin=skinCatalog[id];if(!skin)return;
  if(!ownedSkins.has(id)){if(totalCoins<skin.cost){b.textContent='НЕ ХВАТАЕТ МОНЕТ';return}
   totalCoins-=skin.cost;ownedSkins.add(id);store.set('or3d_coins',totalCoins);store.set('or3d_owned',JSON.stringify([...ownedSkins]));
  }
  applySkin(id);refreshWallet();showInfo('garage');
 }
 const up=e.target.closest('[data-upgrade]');
 if(up){const u=upgradeCatalog.find(x=>x.id===up.dataset.upgrade);if(u){const lv=upgradeLevels[u.id],cost=upgradeCost(u);if(lv<u.max&&totalCoins>=cost){totalCoins-=cost;upgradeLevels[u.id]++;saveUpgrades();store.set('or3d_coins',totalCoins);refreshWallet();showInfo('garage')}}}
 if(e.target.id==='vibration-toggle'){vibrationEnabled=!vibrationEnabled;store.set('or3d_vibration',vibrationEnabled?'1':'0');showInfo('settings')}
});
$('touch-controls').addEventListener('pointerdown',e=>{
  const control=e.target.closest('[data-control]');if(!control||!running)return;
  e.preventDefault();
  if(control.dataset.control==='left')changeLane(-1);
  if(control.dataset.control==='right')changeLane(1);
  if(control.dataset.control==='jump')jump();
  if(control.dataset.control==='slide')slide();
});
addEventListener('keydown',e=>{
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
  if(e.code==='ArrowLeft'||e.code==='KeyA')changeLane(-1);
  if(e.code==='ArrowRight'||e.code==='KeyD')changeLane(1);
  if(e.code==='ArrowUp'||e.code==='Space'||e.code==='KeyW')jump();
  if(e.code==='ArrowDown'||e.code==='KeyS')slide();
  if(!running&&(e.code==='Enter'||e.code==='Space'))startRun();
});
$('best').textContent=best+' м';$('menu-best').textContent=best+' м';refreshWallet();

let lastFrameTime=0,qualitySampleTime=0,qualityFrames=0;
function animate(now=0) {
  requestAnimationFrame(animate);
  if(document.hidden){clock.getDelta();lastFrameTime=0;return}
  const frameInterval=running?(mobile()?1000/30:1000/60):1000/30;
  if(now-lastFrameTime<frameInterval)return;
  lastFrameTime=now;
  const dt=Math.min(clock.getDelta(),.05),t=clock.elapsedTime;
  if(running){qualitySampleTime+=dt;qualityFrames++;}
  if(qualitySampleTime>=2.5){
    const fps=qualityFrames/qualitySampleTime;
    const previous=adaptiveScale;
    if(fps<(mobile()?27:48))adaptiveScale=Math.max(mobile()?.62:.72,adaptiveScale-.1);
    else if(fps>(mobile()?34:58))adaptiveScale=Math.min(1,adaptiveScale+.035);
    if(adaptiveScale!==previous){renderer.setPixelRatio(pixelRatio());renderer.setSize(innerWidth,innerHeight,false)}
    qualitySampleTime=0;qualityFrames=0;
  }
  if(running) {
    elapsed+=dt;speed=Math.min(17+elapsed*.34,31)*(slowTime>0?.72:1);
    const distanceDelta=speed*dt*.72*(scoreTime>0?1.5:1)*(selectedSkin===4?1.08:1);distance+=distanceDelta;daily.distance+=distanceDelta;trackStat('distance',distanceDelta);
    dailySaveTick+=dt;if(dailySaveTick>.75){saveDaily();store.set('or3d_lifetime',JSON.stringify(lifetimeStats));store.set('or3d_coins',totalCoins);store.set('or3d_xp',xp);refreshWallet();dailySaveTick=0}
    const shownDistance=Math.floor(distance);
    if(shownDistance!==lastShownDistance){$('distance').textContent=shownDistance+' м';lastShownDistance=shownDistance}
    if((elapsed*10|0)!==lastProgressTick){$('progress').style.width=(distance%500)/5+'%';lastProgressTick=(elapsed*10|0)}
    lane=THREE.MathUtils.damp(lane, laneTarget, 14, dt);
    runPhase+=dt*(10+speed*.22);
    animBlend=THREE.MathUtils.damp(animBlend,slideTime>0?2:jumpY>.05?1:0,12,dt);
    player.root.position.x=THREE.MathUtils.damp(player.root.position.x,lanes[laneTarget],14,dt);
    jumpV-=25*dt;jumpY=Math.max(0,jumpY+jumpV*dt);if(jumpY===0)jumpV=0;
    slideTime=Math.max(0,slideTime-dt);
    player.root.position.y=jumpY;
    player.root.scale.y=THREE.MathUtils.damp(player.root.scale.y,slideTime>0?.58:1,18,dt);
    player.root.rotation.z=THREE.MathUtils.damp(player.root.rotation.z,(lanes[laneTarget]-player.root.position.x)*-.06,9,dt);
    if(jumpY<.05&&slideTime<=0) {
      const stride=Math.sin(runPhase);
      player.legs[0].rotation.x=stride*.72;
      player.legs[1].rotation.x=-stride*.72;
      player.arms[0].rotation.x=-stride*.58-.12;
      player.arms[1].rotation.x=stride*.58-.12;
      player.root.position.y=jumpY+Math.abs(stride)*.045;
      player.root.rotation.x=THREE.MathUtils.damp(player.root.rotation.x,-.045,8,dt);
      player.root.rotation.y=THREE.MathUtils.damp(player.root.rotation.y,(lanes[laneTarget]-player.root.position.x)*.055,8,dt);
    } else {
      const air=THREE.MathUtils.clamp(jumpY/1.5,0,1);
      player.legs[0].rotation.x=THREE.MathUtils.damp(player.legs[0].rotation.x,-.65*air,12,dt);
      player.legs[1].rotation.x=THREE.MathUtils.damp(player.legs[1].rotation.x,.42*air,12,dt);
      player.arms[0].rotation.x=THREE.MathUtils.damp(player.arms[0].rotation.x,-.9*air,10,dt);
      player.arms[1].rotation.x=THREE.MathUtils.damp(player.arms[1].rotation.x,-.9*air,10,dt);
      player.root.rotation.x=THREE.MathUtils.damp(player.root.rotation.x,-.12*air,9,dt);
    }
    if(slideTime>0) {
      player.legs[0].rotation.x=THREE.MathUtils.damp(player.legs[0].rotation.x,-1.0,14,dt);
      player.legs[1].rotation.x=THREE.MathUtils.damp(player.legs[1].rotation.x,-1.0,14,dt);
      player.arms[0].rotation.x=THREE.MathUtils.damp(player.arms[0].rotation.x,-.3,14,dt);
      player.arms[1].rotation.x=THREE.MathUtils.damp(player.arms[1].rotation.x,-.3,14,dt);
      player.root.rotation.x=THREE.MathUtils.damp(player.root.rotation.x,.42,12,dt);
    } else {
      player.root.rotation.x=THREE.MathUtils.damp(player.root.rotation.x,0,8,dt);
    }
    shadow.position.x=player.root.position.x;
    shadow.scale.setScalar(1-jumpY*.12);
    shadow.material.opacity=.26-jumpY*.05;

    for(const g of segments) {
      g.position.z+=speed*dt;
      if(g.position.z>segmentLength) {
        // Recycle the already-built segment. Rebuilding hundreds of meshes and
        // buffers during a run caused periodic CPU/GPU stalls on mobile.
        const minZ=Math.min(...segments.map(s=>s.position.z));
        g.position.z=minZ-segmentLength;
      }
    }
    spawnTimer-=dt;powerTimer-=dt;
    if(spawnTimer<=0) {
      const rowZ=-96,r=Math.random();
      const obstacleType=r<.23?'train':r<.38?'barrier':r<.51?'slide':r<.63?'crate':r<.72?'bin':r<.81?'spikes':r<.89?'pothole':r<.95?'signal':'cart';
      const firstLane=Math.floor(Math.random()*3);
      const secondLane=(firstLane+1+Math.floor(Math.random()*2))%3;
      addObstacle(obstacleType,firstLane,rowZ);
      // Increase challenge gradually while always leaving one lane fully clear.
      const pairChance=THREE.MathUtils.clamp((elapsed-12)/95,0,.48);
      const blocked=[firstLane];
      if(Math.random()<pairChance&&obstacleType!=='train') {
        const types=['barrier','crate','bin','spikes','pothole','signal','cart'];
        const secondType=types[Math.floor(Math.random()*types.length)];
        addObstacle(secondType,secondLane,rowZ);
        blocked.push(secondLane);
      }
      const rewardChoices=[0,1,2].filter(index=>!blocked.includes(index));
      const rewardLane=rewardChoices[Math.floor(Math.random()*rewardChoices.length)];
      if(Math.random()<.9)spawnCoinLine(rowZ-7,rewardLane,7,Math.random()<.36);
      spawnTimer=Math.max(.94,1.62-elapsed*.0038)+Math.random()*.38;
    }
    if(powerTimer<=0){spawnPower(-88);powerTimer=15+Math.random()*10}
    for(let i=obstacles.length-1;i>=0;i--) {
      const o=obstacles[i];
      o.mesh.position.z+=speed*(o.speedFactor||1)*dt;o.z=o.mesh.position.z;
      if(o.moving) {
        o.roll+=speed*(o.speedFactor||1)*dt*.95;
        for(const wheel of o.wheels) wheel.rotation.x=o.roll;
        // Alternating roof beacons pulse as the opposing train approaches.
        if(o.beacons) for(let beaconIndex=0;beaconIndex<o.beacons.length;beaconIndex++) {
          const beacon=o.beacons[beaconIndex];
          const pulse=Math.pow(Math.max(0,Math.sin(t*7+beaconIndex*Math.PI)),1.8);
          beacon.material.emissiveIntensity=.25+pulse*2.15;
          const scale=.82+pulse*.38;
          beacon.scale.setScalar(scale);
        }
        // A restrained suspension response keeps the carriage from looking rigid.
        o.mesh.rotation.x=Math.sin(o.roll*.16)*.004;
      }
      if(o.mesh.position.z>17){removeMesh(o.mesh);obstacles.splice(i,1);continue}
      const same=Math.abs(player.root.position.x-lanes[o.lane])<1.05;
      const dz=Math.abs(o.mesh.position.z-player.root.position.z);
      // A last-second lane change beside an oncoming train earns a near-miss bonus.
      if(o.type==='train'&&o.moving&&!o.nearMissAwarded&&dz<10.2&&dz>7.6&&
         Math.abs(player.root.position.x-lanes[o.lane])>1.05&&
         Math.abs(player.root.position.x-lanes[o.lane])<3.9) {
        o.nearMissAwarded=true;nearMisses++;daily.nearMisses=(daily.nearMisses||0)+1;
        trackStat('nearMisses',1);registerCombo();
        const bonus=5*comboMultiplier;coins+=bonus;totalCoins+=bonus;daily.coins+=bonus;trackStat('coins',bonus);
        $('coins').textContent=coins;refreshWallet();
        $('power-status').textContent='БЛИЗКО! +' + bonus + ' МОНЕТ · КОМБО ×'+comboMultiplier;
        burst(player.root.position.x,1.35,player.root.position.z,0x55eaff,18);
        if(vibrationEnabled&&navigator.vibrate)navigator.vibrate([10,18,10]);
      }
      if(same&&dz<(o.type==='train'?7.6:1.0)) {
        const safe=(o.type==='slide'||o.type==='signal'?slideTime>0:o.type==='barrier'?jumpY>1.18:o.type==='crate'||o.type==='bin'?jumpY>1.55:o.type==='pothole'?jumpY>.9:o.type==='spikes'?jumpY>1.25:o.type==='cart'?jumpY>.95:o.type==='train'?false:jumpY>1.45);
        if(!safe) {
          if(hoverTime>0){hoverTime=0;$('power-status').textContent='ЭНЕРГОЩИТ ПОГЛОТИЛ УДАР';burst(player.root.position.x,1.4,2.5,0x68ffbd,22);o.mesh.position.z=19;continue;}
          hitReact=.48;hitDirection=player.root.position.x<lanes[o.lane]?-1:1;
          if(shield>0){shield--;shake=.24;o.mesh.position.z=19;player.root.rotation.z=hitDirection*.24;burst(player.root.position.x,1,2.5,0x55eaff,22);$('power-status').textContent='ЩИТ: '+shield;if(vibrationEnabled&&navigator.vibrate)navigator.vibrate([18,20,35])}
          else {if(vibrationEnabled&&navigator.vibrate)navigator.vibrate([35,25,55]);burst(player.root.position.x,1,2.5,0xff5264,18);endRun();break}
        }
      }
    }
    for(let i=pickups.length-1;i>=0;i--) {
      const p=pickups[i];p.mesh.position.z+=speed*dt;p.mesh.rotation.y+=dt*3;
      if(p.type==='coin')p.mesh.position.y=p.baseY+Math.sin(t*5+p.phase)*.055;
      else p.mesh.position.y=1.6+Math.sin(t*4+i)*.13;
      if(magnetTime>0&&p.type==='coin'&&Math.abs(p.mesh.position.z-2.5)<19) {
        p.mesh.position.x=THREE.MathUtils.damp(p.mesh.position.x,player.root.position.x,5,dt);
        p.mesh.position.z=THREE.MathUtils.damp(p.mesh.position.z,2.5,2.5,dt);
      }
      if(p.mesh.position.z>17){removeMesh(p.mesh);pickups.splice(i,1);continue}
      if(Math.abs(p.mesh.position.x-player.root.position.x)<.85&&Math.abs(p.mesh.position.z-2.5)<1.15) {
        if(p.type==='coin'){registerCombo();const gain=((doubleTime>0?2:1)+upgradeLevels.coin+(selectedSkin===8?1:0)+((selectedSkin===2)?1:0))*comboMultiplier;coins+=gain;totalCoins+=gain;daily.coins+=gain;trackStat('coins',gain);xp+=2*gain;$('coins').textContent=coins;if(vibrationEnabled&&navigator.vibrate)navigator.vibrate(8);burst(p.mesh.position.x,1.4,p.mesh.position.z,0xffd34f,7)}
        else if(p.type==='magnet'){magnetTime=12+upgradeLevels.magnet*3+(selectedSkin===5?3:0);daily.powers++;trackStat('powers',1);$('power-status').textContent='МАГНИТ 12с';burst(p.mesh.position.x,1.5,p.mesh.position.z,0x45e8ff,16)}
        else if(p.type==='double'){doubleTime=10+upgradeLevels.double*2+(selectedSkin===7?3:0);daily.powers++;trackStat('powers',1);$('power-status').textContent='МОНЕТЫ ×2 · 10с';burst(p.mesh.position.x,1.5,p.mesh.position.z,0xffd34f,18)}
        else if(p.type==='shield'){shield=Math.min(2+upgradeLevels.shield,shield+1);daily.powers++;trackStat('powers',1);$('power-status').textContent='ЩИТ: '+shield;burst(p.mesh.position.x,1.5,p.mesh.position.z,0x66ffb5,16)}
        else if(p.type==='turbo'){scoreTime=12;$('power-status').textContent='ТУРБО-ОЧКИ · 12с';daily.powers++;trackStat('powers',1);burst(p.mesh.position.x,1.5,p.mesh.position.z,0xffd34f,20)}
        else if(p.type==='hover'){hoverTime=7;$('power-status').textContent='ЭНЕРГОЩИТ · 7с';daily.powers++;trackStat('powers',1);burst(p.mesh.position.x,1.5,p.mesh.position.z,0x66ffb5,20)}
        else{slowTime=7;$('power-status').textContent='ЗАМЕДЛЕНИЕ · 7с';daily.powers++;trackStat('powers',1);burst(p.mesh.position.x,1.5,p.mesh.position.z,0x56baff,20)}
        removeMesh(p.mesh);pickups.splice(i,1);
      }
    }
    comboTimer=Math.max(0,comboTimer-dt);if(comboStreak&&$('combo-fill'))$('combo-fill').style.width=(comboTimer/2.35*100)+'%';if(comboTimer<=0&&comboStreak)resetCombo();
    magnetTime=Math.max(0,magnetTime-dt);doubleTime=Math.max(0,doubleTime-dt);scoreTime=Math.max(0,scoreTime-dt);hoverTime=Math.max(0,hoverTime-dt);slowTime=Math.max(0,slowTime-dt);
    if(magnetTime<=0&&$('power-status').textContent.startsWith('МАГНИТ'))$('power-status').textContent=shield?'ЩИТ: '+shield:doubleTime>0?'МОНЕТЫ ×2 · '+Math.ceil(doubleTime)+'с':'';
    if(doubleTime<=0&&$('power-status').textContent.startsWith('МОНЕТЫ'))$('power-status').textContent=shield?'ЩИТ: '+shield:magnetTime>0?'МАГНИТ '+Math.ceil(magnetTime)+'с':'';
    if(scoreTime<=0&&$('power-status').textContent.startsWith('ТУРБО'))$('power-status').textContent='';
    if(hoverTime<=0&&$('power-status').textContent.startsWith('ЭНЕРГОЩИТ'))$('power-status').textContent='';
    if(slowTime<=0&&$('power-status').textContent.startsWith('ЗАМЕДЛЕНИЕ'))$('power-status').textContent='';
    for(let i=particles.length-1;i>=0;i--) {
      const p=particles[i];p.life-=dt;p.mesh.position.addScaledVector(p.v,dt);p.v.y-=8*dt;
      if(p.life<=0){removeMesh(p.mesh);particles.splice(i,1)}
    }
    if(shake>0)shake=Math.max(0,shake-dt);
  }
  if(hitReact>0) {
    hitReact=Math.max(0,hitReact-dt);
    const k=hitReact/.72;
    player.root.rotation.z=THREE.MathUtils.damp(player.root.rotation.z,hitDirection*.34*k,18,dt);
    player.root.rotation.x=THREE.MathUtils.damp(player.root.rotation.x,.22*k,15,dt);
    player.legs[0].rotation.x=THREE.MathUtils.damp(player.legs[0].rotation.x,-.8*k,15,dt);
    player.legs[1].rotation.x=THREE.MathUtils.damp(player.legs[1].rotation.x,.65*k,15,dt);
    player.arms[0].rotation.x=THREE.MathUtils.damp(player.arms[0].rotation.x,-1.15*k,15,dt);
    player.arms[1].rotation.x=THREE.MathUtils.damp(player.arms[1].rotation.x,-1.15*k,15,dt);
    player.root.position.x+=hitDirection*k*.012;
  }
  const followX=player.root.position.x*.42;
  const shakeX=shake>0?Math.sin(t*53)*shake*.17:0;
  const shakeY=shake>0?Math.cos(t*67)*shake*.11:0;
  camera.position.x=THREE.MathUtils.damp(camera.position.x,followX+shakeX,5.5,dt);
  camera.position.y=THREE.MathUtils.damp(camera.position.y,5.0+jumpY*.08+shakeY,3.2,dt);
  camera.position.z=THREE.MathUtils.damp(camera.position.z,11.6,3,dt);
  camera.lookAt(player.root.position.x*.18+shakeX*.5,1.25+jumpY*.08+shakeY*.5,-11.5);
  renderer.render(scene,camera);
}
animate();
addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelRatio());renderer.setSize(innerWidth,innerHeight);
  if(!mobile())sun.shadow.needsUpdate=true;
});
addEventListener('visibilitychange',()=>{if(document.hidden){saveDaily();store.set('or3d_lifetime',JSON.stringify(lifetimeStats));store.set('or3d_coins',totalCoins);store.set('or3d_xp',xp)}else{clock.getDelta();lastFrameTime=0}});
