import * as THREE from 'three';
import { enhanceSurface, applyLeafTexture, injectWorldGrime } from './detail.js';

/* ========================================================================
 * 厦门园博苑实景风貌核心地标、嘉庚建筑群、多拱白石桥与花海程序化建模
 * ======================================================================== */

/* ---------------- 高清程序化建筑与石材贴图 ---------------- */
function makeBrickTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d4c6b2';
  g.fillRect(0, 0, 256, 256);

  const rows = 16;
  const cols = 8;
  const rh = 256 / rows;
  const cw = 256 / cols;
  const tones = ['#aa4834', '#9d3f2c', '#b7523b', '#913827', '#af4d36'];

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      g.fillStyle = tones[(r * 7 + col * 3 + 99) % tones.length];
      g.fillRect(col * cw + offset + 1.5, r * rh + 1.5, cw - 3, rh - 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRoofTileTexture(baseHex = '#c45a2a', ribHex = '#8a3918', highlightHex = '#df7944') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 16) {
    g.fillStyle = ribHex;
    g.fillRect(x, 0, 4, 256);
    g.fillStyle = highlightHex;
    g.fillRect(x + 4, 0, 3, 256);
  }
  g.fillStyle = 'rgba(0,0,0,0.16)';
  for (let y = 0; y < 256; y += 24) {
    g.fillRect(0, y, 256, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 厦门花岗岩广场/园路铺装 PBR 贴图组（颜色 + 凹凸 + 粗糙度） */
export function makeGranitePavingMaps() {
  const size = 512;
  const colC = document.createElement('canvas');
  const bumpC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  colC.width = colC.height = bumpC.width = bumpC.height = roughC.width = roughC.height = size;

  const cg = colC.getContext('2d');
  const bg = bumpC.getContext('2d');
  const rg = roughC.getContext('2d');

  // 砖缝底色（略暗、凹陷、高粗糙）
  cg.fillStyle = '#aba396';
  cg.fillRect(0, 0, size, size);
  bg.fillStyle = '#282828';
  bg.fillRect(0, 0, size, size);
  rg.fillStyle = '#f2f2f2';
  rg.fillRect(0, 0, size, size);

  const tones = ['#dfd9cd', '#d6cfc2', '#e4dfd4', '#cfc8ba', '#dbd4c7', '#d8d1c4'];
  const tileW = 64;
  const tileH = 32;
  const hash = (a, b) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  for (let row = 0; row < 16; row++) {
    const ox = (row % 2) * (tileW * 0.5);
    for (let col = -1; col <= 8; col++) {
      const x = col * tileW + ox;
      const y = row * tileH;
      const hVal = hash(row + 11, col + 37);
      const tone = tones[Math.floor(hVal * tones.length) % tones.length];

      // 颜色砖面
      cg.fillStyle = tone;
      cg.fillRect(x + 1.5, y + 1.5, tileW - 3, tileH - 3);
      // 顶部微倒角高光 & 底部微暗边
      cg.fillStyle = 'rgba(255,255,255,0.20)';
      cg.fillRect(x + 2, y + 2, tileW - 4, 2);
      cg.fillStyle = 'rgba(70,62,54,0.10)';
      cg.fillRect(x + 2, y + tileH - 3.5, tileW - 4, 1.5);

      // 凹凸砖面（每块砖有细微高低差）
      const bLvl = Math.round(196 + hVal * 26);
      bg.fillStyle = `rgb(${bLvl},${bLvl},${bLvl})`;
      bg.fillRect(x + 2, y + 2, tileW - 4, tileH - 4);

      // 粗糙度砖面（石材带微颗粒反光，粗糙度 ~0.68-0.80）
      const rLvl = Math.round(172 + hVal * 28);
      rg.fillStyle = `rgb(${rLvl},${rLvl},${rLvl})`;
      rg.fillRect(x + 2, y + 2, tileW - 4, tileH - 4);
    }
  }

  // 细密花岗岩云母与石英麻点（同时写入颜色、凹凸与粗糙度）
  for (let i = 0; i < 4200; i++) {
    const px = (i * 197.31) % size;
    const py = (i * 313.73) % size;
    const s = i % 3 === 0 ? 2 : 1.4;
    if (i % 5 === 0) {
      cg.fillStyle = 'rgba(255,255,255,0.20)';
      bg.fillStyle = 'rgba(245,245,245,0.22)';
      rg.fillStyle = 'rgba(130,130,130,0.26)';
    } else if (i % 2 === 0) {
      cg.fillStyle = 'rgba(82,76,68,0.14)';
      bg.fillStyle = 'rgba(90,90,90,0.20)';
      rg.fillStyle = 'rgba(225,225,225,0.20)';
    } else {
      cg.fillStyle = 'rgba(128,120,110,0.10)';
      bg.fillStyle = 'rgba(160,160,160,0.15)';
      rg.fillStyle = 'rgba(190,190,190,0.18)';
    }
    cg.fillRect(px, py, s, s);
    bg.fillRect(px, py, s, s);
    rg.fillRect(px, py, s, s);
  }

  const setup = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };

  return {
    map: setup(colC, true),
    bumpMap: setup(bumpC, false),
    roughnessMap: setup(roughC, false),
  };
}

/** 兼容导出：仅返回花岗岩漫反射贴图 */
export function makeGranitePavingTexture() {
  return makeGranitePavingMaps().map;
}

/** 厦门花岗岩滨水驳岸条石护坡贴图 */
export function makeGraniteSeawallTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#6f6b62';
  g.fillRect(0, 0, 256, 256);

  const tones = ['#aba599', '#9d978b', '#b5afa2', '#8e897e', '#a49f93'];
  const rows = 8;
  const cols = 4;
  const rh = 256 / rows;
  const cw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const ox = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      g.fillStyle = tones[(r * 7 + col * 5 + 41) % tones.length];
      g.fillRect(col * cw + ox + 2, r * rh + 2, cw - 4, rh - 4);
      // 底部潮湿水线暗色
      if (r >= 6) {
        g.fillStyle = 'rgba(38, 60, 56, 0.32)';
        g.fillRect(col * cw + ox + 2, r * rh + 2, cw - 4, rh - 4);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function makeCityFacadeTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#c8d2d8';
  g.fillRect(0, 0, 256, 512);

  const cols = 8;
  const rows = 20;
  const cw = 256 / cols;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.fillRect(0, r * rh, 256, 3);
    for (let col = 0; col < cols; col++) {
      const seed = Math.sin(r * 19.7 + col * 7.3) * 43758.5453;
      const frac = seed - Math.floor(seed);
      g.fillStyle = frac > 0.65 ? '#587b92' : frac > 0.3 ? '#416176' : '#314c5e';
      g.fillRect(col * cw + 4, r * rh + 5, cw - 8, rh - 10);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeCityEmissiveTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#000000';
  g.fillRect(0, 0, 256, 512);

  const cols = 8;
  const rows = 20;
  const cw = 256 / cols;
  const rh = 512 / rows;
  const warm = ['#ffdfa0', '#ffd07d', '#fff0c8', '#9be2ff'];

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const seed = Math.sin(r * 31.1 + col * 17.9 + 5.2) * 43758.5453;
      const frac = seed - Math.floor(seed);
      if (frac > 0.62) {
        g.fillStyle = warm[Math.floor((frac * 100) % warm.length)];
        g.fillRect(col * cw + 5, r * rh + 6, cw - 10, rh - 12);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlaqueTexture(text, { bg = '#6e1919', fg = '#ffd86b', border = '#e5b84b', vertical = false } = {}) {
  const c = document.createElement('canvas');
  c.width = vertical ? 160 : 512;
  c.height = vertical ? 420 : 140;
  const g = c.getContext('2d');

  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);

  g.strokeStyle = border;
  g.lineWidth = 8;
  g.strokeRect(8, 8, c.width - 16, c.height - 16);
  g.lineWidth = 2;
  g.strokeRect(18, 18, c.width - 36, c.height - 36);

  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 6;

  if (vertical) {
    const chars = [...text];
    const step = (c.height - 80) / chars.length;
    g.font = `700 ${Math.min(76, Math.round(step * 0.78))}px "Songti SC", "STSong", "PingFang SC", serif`;
    chars.forEach((ch, idx) => {
      g.fillText(ch, c.width / 2, 46 + step * (idx + 0.5));
    });
  } else {
    const size = text.length > 5 ? 54 : 68;
    g.font = `700 ${size}px "Songti SC", "STSong", "PingFang SC", serif`;
    g.fillText(text, c.width / 2, c.height / 2 + 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let activeLandmarkLabels = [];

function makeLabelSprite(text, subtitle = '') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 144;
  const g = c.getContext('2d');

  g.font = '700 42px "PingFang SC", "Microsoft YaHei", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,0.68)';
  g.shadowBlur = 16;
  g.fillStyle = '#fffaf0';
  g.fillText(text, 256, subtitle ? 52 : 72);

  if (subtitle) {
    g.font = '500 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillStyle = '#ffd98a';
    g.fillText(subtitle, 256, 100);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.0 })
  );
  sp.scale.set(48, 13.5, 1);
  sp.visible = false;
  activeLandmarkLabels.push(sp);
  return sp;
}

/** 优先加载本地高清无缝贴图，失败时平滑保留程序化贴图 */
function loadTileTexture(url, fallbackTex, repeatX = 2, repeatY = 2) {
  fallbackTex.repeat.set(repeatX, repeatY);
  const loader = new THREE.TextureLoader();
  const slot = { tex: fallbackTex, onReady: [] };
  loader.load(
    url,
    (loaded) => {
      loaded.wrapS = loaded.wrapT = THREE.RepeatWrapping;
      loaded.repeat.set(repeatX, repeatY);
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.anisotropy = 8;
      slot.tex = loaded;
      for (const fn of slot.onReady) fn(loaded);
    },
    undefined,
    () => {}
  );
  return slot;
}

function enableShadows(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return obj;
}

/** 合并带顶点色与垂向柔和假 AO 的几何体（用于高细节低 Draw Call 的花坛与灌木） */
function mergeColoredGeometries(items) {
  let totalVerts = 0;
  const prepared = items.map(({ geo, color, aoFloor = 0, aoRange = 1 }) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();
    totalVerts += g.attributes.position.count;
    return { g, color: new THREE.Color(color), aoFloor, aoRange };
  });

  const pos = new Float32Array(totalVerts * 3);
  const nor = new Float32Array(totalVerts * 3);
  const col = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const { g, color, aoFloor, aoRange } of prepared) {
    const gp = g.attributes.position;
    const gn = g.attributes.normal;
    pos.set(gp.array, offset * 3);
    nor.set(gn.array, offset * 3);
    for (let i = 0; i < gp.count; i++) {
      const y = gp.getY(i);
      const t = Math.max(0, Math.min(1, (y - aoFloor) / Math.max(0.001, aoRange)));
      // 底部压暗 24% 模拟缝隙遮蔽，顶部微亮 8%
      const shade = 0.76 + t * 0.32;
      const idx = (offset + i) * 3;
      col[idx] = Math.min(1, color.r * shade);
      col[idx + 1] = Math.min(1, color.g * shade);
      col[idx + 2] = Math.min(1, color.b * shade);
    }
    offset += gp.count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

/** 生成按真实米数平铺的花岗岩广场材质（杜绝长宽比拉伸） */
function makeWorldScaledGraniteMaterial(pavingMaps, widthM, lengthM, tintHex = 0xeee9df, tileMeters = 5.4) {
  const rx = Math.max(1, widthM / tileMeters);
  const rz = Math.max(1, lengthM / tileMeters);
  const cloneTex = (src) => {
    const t = src.clone();
    t.repeat.set(rx, rz);
    t.needsUpdate = true;
    return t;
  };
  return new THREE.MeshStandardMaterial({
    color: tintHex,
    map: cloneTex(pavingMaps.map),
    bumpMap: cloneTex(pavingMaps.bumpMap),
    bumpScale: 0.08,
    roughnessMap: cloneTex(pavingMaps.roughnessMap),
    roughness: 1.0,
    metalness: 0.04,
  });
}

/* ---------------- 共享材质库 ---------------- */
function createMaterialBank() {
  const brickSlot = loadTileTexture('./assets/tex_minnan_brick.webp', makeBrickTexture(), 2.5, 1.6);
  const jadeSlot = loadTileTexture('./assets/tex_jade_roof.webp', makeRoofTileTexture('#245f57', '#163f39', '#3b857a'), 3.5, 2);
  const orangeSlot = loadTileTexture('./assets/tex_orange_roof.webp', makeRoofTileTexture('#c76628', '#8c3f14', '#e48a46'), 3.5, 2);
  const grassSlot = loadTileTexture('./assets/tex_grass_park.webp', makeGranitePavingTexture(), 6, 6);
  const slateRoofTex = makeRoofTileTexture('#3b464f', '#252d34', '#566470');
  const pavingMaps = makeGranitePavingMaps();
  pavingMaps.map.repeat.set(4, 4);
  pavingMaps.bumpMap.repeat.set(4, 4);
  pavingMaps.roughnessMap.repeat.set(4, 4);
  const seawallTex = makeGraniteSeawallTexture();
  seawallTex.repeat.set(4, 1.5);

  const redBrick = new THREE.MeshStandardMaterial({ map: brickSlot.tex, roughness: 0.84, metalness: 0.04, envMapIntensity: 0.65 });
  const jadeRoof = new THREE.MeshStandardMaterial({ map: jadeSlot.tex, roughness: 0.34, metalness: 0.18, envMapIntensity: 1.15 });
  const orangeRoof = new THREE.MeshStandardMaterial({ map: orangeSlot.tex, roughness: 0.34, metalness: 0.16, envMapIntensity: 1.15 });
  const hillGrass = new THREE.MeshStandardMaterial({ color: 0x7eb85d, map: grassSlot.tex, roughness: 0.94, metalness: 0, envMapIntensity: 0.45 });

  brickSlot.onReady.push((t) => { redBrick.map = t; redBrick.needsUpdate = true; });
  jadeSlot.onReady.push((t) => { jadeRoof.map = t; jadeRoof.needsUpdate = true; });
  orangeSlot.onReady.push((t) => { orangeRoof.map = t; orangeRoof.needsUpdate = true; });
  grassSlot.onReady.push((t) => { hillGrass.map = t; hillGrass.color.setHex(0xdff2d2); hillGrass.needsUpdate = true; });

  const bank = {
    pavingMaps,
    makePlazaMat: (w, l, tint = 0xeee9df, tileMeters = 5.4) =>
      makeWorldScaledGraniteMaterial(pavingMaps, w, l, tint, tileMeters),
    granite: new THREE.MeshStandardMaterial({
      color: 0xeee9df,
      map: pavingMaps.map,
      bumpMap: pavingMaps.bumpMap,
      bumpScale: 0.08,
      roughnessMap: pavingMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
    }),
    graniteSolid: new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.84, metalness: 0.04 }),
    graniteTrim: new THREE.MeshStandardMaterial({ color: 0xbeb7a9, roughness: 0.82, metalness: 0.05 }),
    graniteDark: new THREE.MeshStandardMaterial({ color: 0xcbc4b5, map: seawallTex, roughness: 0.9, metalness: 0.04 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x4b3b2c, roughness: 0.98, metalness: 0 }),
    ironDark: new THREE.MeshStandardMaterial({ color: 0x35312e, roughness: 0.46, metalness: 0.48 }),
    foliageVC: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.01 }),
    flowerVC: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02 }),
    whiteWall: new THREE.MeshStandardMaterial({ color: 0xf6f2e8, roughness: 0.82, metalness: 0.02 }),
    redBrick,
    vermilion: new THREE.MeshStandardMaterial({ color: 0x9e2a20, roughness: 0.6, metalness: 0.08 }),
    darkWood: new THREE.MeshStandardMaterial({ color: 0x45261b, roughness: 0.78, metalness: 0.05 }),
    warmWood: new THREE.MeshStandardMaterial({ color: 0x946037, roughness: 0.74, metalness: 0.04 }),
    jadeRoof,
    orangeRoof,
    slateRoof: new THREE.MeshStandardMaterial({ map: slateRoofTex, roughness: 0.58, metalness: 0.08 }),
    hillGrass,
    gold: new THREE.MeshStandardMaterial({ color: 0xefc656, roughness: 0.24, metalness: 0.82, envMapIntensity: 1.45 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x8fb8cc,
      roughness: 0.08,
      metalness: 0.92,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
    }),
    steelWhite: new THREE.MeshStandardMaterial({ color: 0xf2f7fa, roughness: 0.28, metalness: 0.55, envMapIntensity: 1.3 }),
    sailWhite: new THREE.MeshStandardMaterial({ color: 0xfafcff, roughness: 0.42, metalness: 0.06, envMapIntensity: 0.85, side: THREE.DoubleSide }),
    warmGlow: new THREE.MeshStandardMaterial({
      color: 0xfff3d4,
      emissive: 0xffb84d,
      emissiveIntensity: 0.28,
      roughness: 0.3,
    }),
    lanternGlow: new THREE.MeshStandardMaterial({
      color: 0xf7efe0,
      emissive: 0xffb04a,
      emissiveIntensity: 0.14,
      roughness: 0.32,
    }),
    poolWater: new THREE.MeshStandardMaterial({
      color: 0x2f7f92,
      emissive: 0x0d3641,
      emissiveIntensity: 0.16,
      roughness: 0.05,
      metalness: 0.28,
      transparent: true,
      opacity: 0.9,
      envMapIntensity: 1.65,
    }),
  };

  /* ------------------------------------------------------------------
   * 材质真实化：为每种石材/木作/砖瓦/金属补上粗糙度起伏、微观凹凸与
   * 贴地积灰、宏观脏污。这是"塑料感 → 实物感"最关键的一步。
   * ------------------------------------------------------------------ */
  const surfacePlan = [
    // key, repeat, bumpScale, lineScale, groundY, dirtHeight, dirtStrength, grimeStrength
    ['granite', [4, 4], 0.06, 0, 1.0, 1.4, 0.28, 0.09],
    ['graniteSolid', [3, 3], 0.035, 0, 1.0, 1.8, 0.38, 0.085],
    ['graniteTrim', [3, 3], 0.03, 0, 1.0, 1.5, 0.4, 0.08],
    ['graniteDark', [5, 4], 0.06, 0, 0.4, 4.5, 0.46, 0.1],
    ['soil', [2, 2], 0.25, 0, 1.0, 1.0, 0.2, 0.14],
    ['ironDark', [2, 2], 0.02, 0, 1.0, 1.6, 0.2, 0.05],
    ['whiteWall', [4, 4], 0.025, 0, 1.0, 2.4, 0.4, 0.1],
    ['redBrick', [2.5, 1.6], 0.07, 0, 1.0, 2.2, 0.34, 0.09],
    ['vermilion', [2, 2], 0.04, 7, 1.0, 2.0, 0.3, 0.07],
    ['darkWood', [2, 2], 0.04, 9, 1.0, 2.0, 0.28, 0.06],
    ['warmWood', [2.4, 2.4], 0.05, 8, 1.0, 2.0, 0.32, 0.07],
    ['jadeRoof', [3, 2], 0.09, 0, 1.0, 2.6, 0.26, 0.075],
    ['orangeRoof', [3, 2], 0.09, 0, 1.0, 2.6, 0.26, 0.075],
    ['slateRoof', [3, 3], 0.06, 0, 1.0, 2.6, 0.28, 0.08],
    ['hillGrass', [10, 10], 0.18, 0, 1.0, 1.2, 0.2, 0.11],
    ['gold', [6, 6], 0.012, 0, 1.0, 1.4, 0.14, 0.05],
    ['glass', [8, 8], 0.006, 0, 1.0, 1.0, 0.06, 0.03],
    ['steelWhite', [6, 6], 0.014, 0, 1.0, 1.6, 0.16, 0.045],
    ['sailWhite', [4, 4], 0.02, 0, 1.0, 1.2, 0.14, 0.05],
  ];
  for (const [key, repeat, bumpScale, lineScale, groundY, dirtHeight, dirtStrength, grimeStrength] of surfacePlan) {
    const mat = bank[key];
    if (!mat) continue;
    enhanceSurface(mat, {
      repeat,
      bumpScale,
      lineScale,
      groundY,
      dirtHeight,
      dirtStrength,
      grimeStrength,
    });
  }

  // 花坛叶片/花簇：叶簇斑驳贴图（否则就是一坨纯色多面体塑料）
  applyLeafTexture(bank.foliageVC, 4);
  applyLeafTexture(bank.flowerVC, 5);

  // 园林灯罩保留自发光，但灯柱底座补一点石材颗粒
  injectWorldGrime(bank.lanternGlow, { groundY: 1.0, dirtHeight: 1.0, dirtStrength: 0.1, grimeStrength: 0.03 });

  return bank;
}

/* ---------------- 通用古建几何部件 ---------------- */

/** 真实凹弧飞檐多边形屋顶（支持四方形攒尖/重檐飞檐，如真实杏林阁！） */
function makeCurvedPolygonalRoof(innerR, outerR, height, sides, roofMat, ridgeMat, goldMat) {
  const group = new THREE.Group();

  const pts = [];
  const segs = 8;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const r = innerR + (outerR - innerR) * Math.pow(t, 0.84);
    const y = height * Math.pow(1 - t, 1.55) + Math.pow(t, 4.6) * height * 0.18;
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, sides);
  group.add(new THREE.Mesh(geo, roofMat));

  const soffit = new THREE.Mesh(
    new THREE.RingGeometry(Math.max(0.2, innerR * 0.8), outerR * 0.96, sides),
    ridgeMat
  );
  soffit.rotation.x = Math.PI / 2;
  soffit.position.y = height * 0.08;
  group.add(soffit);

  const tipGeo = new THREE.ConeGeometry(0.26, 0.95, 4);
  for (let i = 0; i < sides; i++) {
    const ang = (i / sides) * Math.PI * 2;
    const sx = Math.sin(ang);
    const cz = Math.cos(ang);
    const curvePts = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const r = innerR + (outerR * 1.04 - innerR) * Math.pow(t, 0.86);
      const y = height * Math.pow(1 - t, 1.55) + Math.pow(t, 4.0) * height * 0.28 + 0.16;
      curvePts.push(new THREE.Vector3(sx * r, y, cz * r));
    }
    const ridgeCurve = new THREE.CatmullRomCurve3(curvePts);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(ridgeCurve, 8, 0.2, 5, false), ridgeMat));

    const endPt = curvePts[curvePts.length - 1];
    const tip = new THREE.Mesh(tipGeo, goldMat);
    tip.position.set(endPt.x + sx * 0.25, endPt.y + 0.34, endPt.z + cz * 0.25);
    tip.rotation.order = 'YXZ';
    tip.rotation.y = ang;
    tip.rotation.x = 0.44;
    group.add(tip);
  }

  return group;
}

/** 闽南歇山顶 + 双曲燕尾脊（嘉庚建筑与闽南古厝灵魂） */
function makeMinnanSwallowtailRoof(width, depth, height, roofMat, ridgeMat, goldMat) {
  const g = new THREE.Group();
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  const slopeLen = Math.hypot(halfD, height);
  const slopeAng = Math.atan2(height, halfD);

  const slopeGeo = new THREE.BoxGeometry(width, 0.55, slopeLen * 1.06);
  for (const s of [-1, 1]) {
    const panel = new THREE.Mesh(slopeGeo, roofMat);
    panel.position.set(0, height * 0.5, s * halfD * 0.5);
    panel.rotation.x = s * slopeAng;
    g.add(panel);
  }

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-halfD * 0.94, 0);
  gableShape.lineTo(halfD * 0.94, 0);
  gableShape.lineTo(0, height * 0.96);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: width * 0.86, bevelEnabled: false });
  gableGeo.rotateY(Math.PI / 2);
  gableGeo.translate(-width * 0.43, 0, 0);
  g.add(new THREE.Mesh(gableGeo, ridgeMat));

  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(width * 0.96, 0.75, 0.8), ridgeMat);
  ridgeBeam.position.y = height + 0.2;
  g.add(ridgeBeam);

  for (const sx of [-1, 1]) {
    const curvePts = [
      new THREE.Vector3(sx * (halfW * 0.44), height + 0.22, 0),
      new THREE.Vector3(sx * (halfW * 0.86), height + 0.42, 0),
      new THREE.Vector3(sx * (halfW * 1.04), height + 1.32, 0),
      new THREE.Vector3(sx * (halfW * 1.13), height + 2.35, 0),
    ];
    const curve = new THREE.CatmullRomCurve3(curvePts);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.36, 6, false), ridgeMat));

    for (const sz of [-0.36, 0.36]) {
      const fork = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.15, 5), goldMat);
      fork.position.set(sx * (halfW * 1.15), height + 2.68, sz);
      fork.rotation.z = -sx * 0.52;
      fork.rotation.x = sz * 0.42;
      g.add(fork);
    }

    for (const sz of [-1, 1]) {
      const corner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.15, 4), goldMat);
      corner.position.set(sx * (halfW * 1.01), 0.32, sz * (halfD * 1.02));
      corner.rotation.z = -sx * 0.48;
      corner.rotation.x = sz * 0.48;
      g.add(corner);
    }
  }

  return g;
}

/** 精致闽南花岗岩三角梅花坛（石材压顶沿 + 种植土 + 多簇绿叶底丛 + 立体三角梅花团） */
function buildBougainvilleaPlanter(width, length, flowerTones, M, seed = 1) {
  const g = new THREE.Group();
  const boxH = 0.72;

  // 花箱石材本体
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, boxH, length), M.graniteSolid);
  body.position.y = boxH * 0.5;
  g.add(body);

  // 顶部外挑石材压顶石沿（四边框），中间露出深褐种植土
  const rimH = 0.14;
  const rimT = 0.34;
  const sideRailGeo = new THREE.BoxGeometry(rimT, rimH, length + 0.24);
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(sideRailGeo, M.graniteTrim);
    rail.position.set(sx * (width * 0.5 - rimT * 0.35), boxH + rimH * 0.45, 0);
    g.add(rail);
  }
  const endRailGeo = new THREE.BoxGeometry(width + 0.24, rimH, rimT);
  for (const sz of [-1, 1]) {
    const rail = new THREE.Mesh(endRailGeo, M.graniteTrim);
    rail.position.set(0, boxH + rimH * 0.45, sz * (length * 0.5 - rimT * 0.35));
    g.add(rail);
  }

  const soil = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.5, width - rimT * 1.4), 0.1, Math.max(0.5, length - rimT * 1.4)),
    M.soil
  );
  soil.position.y = boxH + 0.02;
  g.add(soil);

  // 伪随机生成绿叶底丛与错落花簇
  const rand = (n) => {
    const v = Math.sin(seed * 91.7 + n * 47.13) * 43758.5453;
    return v - Math.floor(v);
  };

  const leafPalette = ['#2d6431', '#387439', '#43813f', '#27592c'];
  const leafItems = [];
  const flowerItems = [];

  const innerW = Math.max(1.0, width - 0.9);
  const innerL = Math.max(1.8, length - 1.1);
  const bushCount = Math.max(6, Math.round((length / 10) * 9));

  for (let i = 0; i < bushCount; i++) {
    const t = bushCount === 1 ? 0.5 : i / (bushCount - 1);
    const zBase = (t - 0.5) * innerL;
    const bx = (rand(i * 3 + 1) - 0.5) * innerW * 0.72;
    const bz = zBase + (rand(i * 3 + 2) - 0.5) * 0.9;
    const r = 0.72 + rand(i * 3 + 3) * 0.42;
    const sy = 0.62 + rand(i * 3 + 4) * 0.28;
    const by = boxH + r * sy * 0.58;

    const bushGeo = new THREE.IcosahedronGeometry(r, 1);
    bushGeo.scale(1.05 + rand(i * 5) * 0.25, sy, 1.05 + rand(i * 5 + 1) * 0.3);
    bushGeo.rotateY(rand(i * 5 + 2) * Math.PI * 2);
    bushGeo.translate(bx, by, bz);

    leafItems.push({
      geo: bushGeo,
      color: leafPalette[i % leafPalette.length],
      aoFloor: boxH,
      aoRange: 1.45,
    });

    // 在每团绿叶顶部及外侧边缘点缀 3-4 朵立体小花簇
    const bloomsPerBush = 3 + (i % 2);
    for (let j = 0; j < bloomsPerBush; j++) {
      const k = i * 11 + j;
      const ang = rand(k * 7 + 1) * Math.PI * 2;
      const rad = r * (0.28 + rand(k * 7 + 2) * 0.62);
      const fx = bx + Math.cos(ang) * rad;
      const fz = bz + Math.sin(ang) * rad;
      const fr = 0.26 + rand(k * 7 + 3) * 0.22;
      const fy = by + r * sy * (0.48 + rand(k * 7 + 4) * 0.44);

      const fGeo = new THREE.IcosahedronGeometry(fr, 0);
      fGeo.scale(1.12, 0.78 + rand(k * 7 + 5) * 0.28, 1.12);
      fGeo.rotateY(rand(k * 7 + 6) * Math.PI);
      fGeo.rotateZ((rand(k * 7 + 7) - 0.5) * 0.5);
      fGeo.translate(fx, fy, fz);

      flowerItems.push({
        geo: fGeo,
        color: flowerTones[(i + j) % flowerTones.length],
        aoFloor: boxH + 0.45,
        aoRange: 1.25,
      });
    }
  }

  g.add(new THREE.Mesh(mergeColoredGeometries(leafItems), M.foliageVC));
  g.add(new THREE.Mesh(mergeColoredGeometries(flowerItems), M.flowerVC));
  return g;
}

/** 中式新古典园林庭院灯（石材底座 + 铁艺灯柱 + 磨砂灯罩 + 挑檐灯帽） */
function buildGardenLamp(M, height = 4.5) {
  const g = new THREE.Group();

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 0.76), M.graniteTrim);
  plinth.position.y = 0.21;
  g.add(plinth);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.28, 8), M.ironDark);
  collar.position.y = 0.56;
  g.add(collar);

  const poleH = height - 0.95;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, poleH, 8), M.ironDark);
  pole.position.y = 0.7 + poleH * 0.5;
  g.add(pole);

  const neckY = 0.7 + poleH;
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.2, 0.2, 8), M.ironDark);
  basePlate.position.y = neckY + 0.08;
  g.add(basePlate);

  // 磨砂玻璃灯笼罩
  const globe = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.62, 8), M.lanternGlow);
  globe.position.y = neckY + 0.48;
  g.add(globe);

  // 四角铁艺灯骨
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.66, 0.05), M.ironDark);
    rib.position.set(Math.cos(a) * 0.35, neckY + 0.48, Math.sin(a) * 0.35);
    g.add(rib);
  }

  // 小巧中式四角挑檐灯帽 + 宝顶
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.34, 4), M.ironDark);
  cap.rotation.y = Math.PI * 0.25;
  cap.position.y = neckY + 0.94;
  g.add(cap);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), M.gold);
  finial.position.y = neckY + 1.15;
  g.add(finial);

  return g;
}

/** 方形汉白玉围栏 */
function addSquareBalustrade(parent, halfSize, y, mat, postH = 1.3) {
  const railGeo = new THREE.BoxGeometry(halfSize * 2, 0.24, 0.24);
  const postGeo = new THREE.BoxGeometry(0.42, postH, 0.42);
  for (let side = 0; side < 4; side++) {
    const sg = new THREE.Group();
    sg.rotation.y = (side * Math.PI) / 2;
    const topR = new THREE.Mesh(railGeo, mat);
    topR.position.set(0, y + postH * 0.86, halfSize);
    sg.add(topR);
    const botR = new THREE.Mesh(railGeo, mat);
    botR.position.set(0, y + 0.26, halfSize);
    sg.add(botR);
    const count = 6;
    for (let i = -count; i <= count; i++) {
      if (Math.abs(i) <= 1) continue; // 中央留出石阶口
      const p = new THREE.Mesh(postGeo, mat);
      p.position.set((i / count) * halfSize, y + postH * 0.5, halfSize);
      sg.add(p);
    }
    parent.add(sg);
  }
}

function addBalustradeRing(parent, radius, y, sides, mat, postH = 1.35) {
  const railTop = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.18, 6, sides), mat);
  railTop.rotation.x = Math.PI / 2;
  railTop.position.y = y + postH * 0.85;
  parent.add(railTop);

  const railBot = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.22, 6, sides), mat);
  railBot.rotation.x = Math.PI / 2;
  railBot.position.y = y + 0.25;
  parent.add(railBot);

  const postGeo = new THREE.BoxGeometry(0.36, postH, 0.36);
  for (let i = 0; i < sides; i++) {
    const ang = (i / sides) * Math.PI * 2;
    const p = new THREE.Mesh(postGeo, mat);
    p.position.set(Math.sin(ang) * radius, y + postH * 0.5, Math.cos(ang) * radius);
    parent.add(p);
  }
}

/* ========================================================================
 * 1. 杏林阁（参照真实照片：闽台岛绿丘之上 · 四方形明七层橘黄琉璃瓦飞檐高阁！）
 * ======================================================================== */
function buildXinglinPavilion(x, z, M) {
  const g = new THREE.Group();
  g.position.set(x, 1.0, z);

  // 实景标志性的园林绿丘山坡（杏林阁矗立在缓坡小丘之上！）
  const hillBase = new THREE.Mesh(new THREE.CylinderGeometry(36, 52, 6.2, 24), M.hillGrass);
  hillBase.position.y = 3.1;
  g.add(hillBase);

  // 山丘外围弧形花岗岩挡土石墙
  const retainWall = new THREE.Mesh(new THREE.CylinderGeometry(36.5, 39, 3.0, 24), M.graniteDark);
  retainWall.position.y = 1.5;
  g.add(retainWall);

  // 丘顶双层方形汉白玉须弥座台基
  const baseY = 6.2;
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(42, 2.4, 42), M.granite);
  t1.position.y = baseY + 1.2;
  g.add(t1);
  addSquareBalustrade(g, 20.4, baseY + 2.4, M.graniteSolid, 1.25);

  const t2 = new THREE.Mesh(new THREE.BoxGeometry(31, 2.2, 31), M.graniteDark);
  t2.position.y = baseY + 3.5;
  g.add(t2);
  addSquareBalustrade(g, 15.0, baseY + 4.6, M.graniteSolid, 1.15);

  // 四向宽阔登阁石阶（实例化合批，40 级石阶仅 1 次 Draw Call）
  const dummy = new THREE.Object3D();
  const stepMats = [];
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const sa = Math.sin(ang);
    const ca = Math.cos(ang);
    for (let s = 0; s < 10; s++) {
      const dist = 42.5 - s * 2.65;
      dummy.position.set(sa * dist, 0.55 + s * 1.0, ca * dist);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stepMats.push(dummy.matrix.clone());
    }
    const sg = new THREE.Group();
    sg.rotation.y = ang;
    for (const sx of [-4.2, 4.2]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.0, 28), M.graniteSolid);
      rail.position.set(sx, 5.4, 30.2);
      rail.rotation.x = 0.36;
      sg.add(rail);
    }
    g.add(sg);
  }
  const stepInst = new THREE.InstancedMesh(new THREE.BoxGeometry(7.8, 1.1, 2.5), M.graniteSolid, stepMats.length);
  stepMats.forEach((m, idx) => stepInst.setMatrixAt(idx, m));
  stepInst.instanceMatrix.needsUpdate = true;
  g.add(stepInst);

  // 实景四方形七层重檐木构高阁（每层回廊红柱 + 暖光花格窗 + 橘黄/金黄琉璃瓦飞檐翘角！）
  const tiers = 7;
  let y = baseY + 4.6;
  const colGeo = new THREE.CylinderGeometry(0.3, 0.34, 1, 8);
  const colMats = [];
  const barMats = [];

  for (let i = 0; i < tiers; i++) {
    const scale = 1 - i * 0.088;
    const coreW = 20.5 * scale;
    const verandaHalf = 12.6 * scale;
    const storyH = i === 0 ? 7.2 : 6.0 - i * 0.16;

    // 殿身主体（红木柱壁）
    const core = new THREE.Mesh(new THREE.BoxGeometry(coreW, storyH, coreW), M.vermilion);
    core.position.y = y + storyH * 0.5;
    g.add(core);

    // 暖光中式雕花格扇窗带（黄昏/夜景通体金碧辉煌）
    const winBand = new THREE.Mesh(
      new THREE.BoxGeometry(coreW + 0.16, storyH * 0.48, coreW + 0.16),
      M.warmGlow
    );
    winBand.position.y = y + storyH * 0.52;
    g.add(winBand);

    // 收集窗棂竖格条 & 四周外挑回廊朱红列柱矩阵（统一实例化，省掉 252 次 Draw Call！）
    for (let side = 0; side < 4; side++) {
      const ang = (side * Math.PI) / 2;
      const sa = Math.sin(ang);
      const ca = Math.cos(ang);
      const barDist = coreW * 0.5 + 0.1;
      for (let k = -2; k <= 2; k++) {
        const lx = k * (coreW * 0.19);
        dummy.position.set(lx * ca + barDist * sa, y + storyH * 0.52, -lx * sa + barDist * ca);
        dummy.rotation.set(0, ang, 0);
        dummy.scale.set(0.24, storyH * 0.52, 0.24);
        dummy.updateMatrix();
        barMats.push(dummy.matrix.clone());
      }
      for (let k = -1.5; k <= 1.5; k += 1) {
        const lx = k * (verandaHalf * 0.62);
        dummy.position.set(lx * ca + verandaHalf * sa, y + storyH * 0.5, -lx * sa + verandaHalf * ca);
        dummy.rotation.set(0, ang, 0);
        dummy.scale.set(1, storyH, 1);
        dummy.updateMatrix();
        colMats.push(dummy.matrix.clone());
      }
    }

    // 斗拱额枋层
    const bracket = new THREE.Mesh(
      new THREE.BoxGeometry(verandaHalf * 2.12, 0.95, verandaHalf * 2.12),
      M.darkWood
    );
    bracket.position.y = y + storyH - 0.35;
    g.add(bracket);

    // 四方形弧形飞檐橘黄/金黄琉璃瓦屋顶（rotation.y = Math.PI / 4 让屋顶四角精准对齐方阁四角！）
    const isTop = i === tiers - 1;
    const roofH = isTop ? 7.8 : 3.4 * (1 - i * 0.03);
    const roof = makeCurvedPolygonalRoof(
      isTop ? 0.35 : coreW * 0.55,
      verandaHalf * (isTop ? 1.72 : 1.56),
      roofH,
      4,
      M.orangeRoof,
      M.darkWood,
      M.gold
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = y + storyH - 0.1;
    g.add(roof);

    // 三层正南北双面高悬「杏林阁」鎏金竖匾
    if (i === 2) {
      const plaqueTex = makePlaqueTexture('杏林阁', { bg: '#691815', fg: '#ffe078', vertical: true });
      const plaqueMat = new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.36 });
      for (const s of [-1, 1]) {
        const board = new THREE.Mesh(new THREE.BoxGeometry(2.8, 5.8, 0.34), plaqueMat);
        board.position.set(0, y + storyH * 0.55, s * (verandaHalf + 0.55));
        if (s < 0) board.rotation.y = Math.PI;
        g.add(board);
      }
    }

    y += storyH + (isTop ? roofH : roofH * 0.56);
  }

  const colInst = new THREE.InstancedMesh(colGeo, M.vermilion, colMats.length);
  colMats.forEach((m, idx) => colInst.setMatrixAt(idx, m));
  colInst.instanceMatrix.needsUpdate = true;
  g.add(colInst);

  const barInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.darkWood, barMats.length);
  barMats.forEach((m, idx) => barInst.setMatrixAt(idx, m));
  barInst.instanceMatrix.needsUpdate = true;
  g.add(barInst);

  // 鎏金相轮葫芦宝顶
  const fBase = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.0, 1.6, 8), M.gold);
  fBase.position.y = y - 0.3;
  g.add(fBase);
  const orb1 = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 8), M.gold);
  orb1.position.y = y + 1.2;
  g.add(orb1);
  const orb2 = new THREE.Mesh(new THREE.SphereGeometry(0.72, 10, 8), M.gold);
  orb2.position.y = y + 2.8;
  g.add(orb2);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 4.8, 8), M.gold);
  spire.position.y = y + 5.6;
  g.add(spire);

  // 平台四角宫灯石柱
  for (const sx of [-19, 19]) {
    for (const sz of [-19, 19]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 3.6, 6), M.graniteSolid);
      post.position.set(sx, baseY + 4.2, sz);
      g.add(post);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.2, 1.0), M.lanternGlow);
      bulb.position.set(sx, baseY + 6.4, sz);
      g.add(bulb);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.2, 0.9, 4), M.orangeRoof);
      cap.position.set(sx, baseY + 7.4, sz);
      cap.rotation.y = Math.PI / 4;
      g.add(cap);
    }
  }

  const label = makeLabelSprite('杏林阁', '闽台岛 · 园博苑核心地标');
  label.position.set(0, y + 16, 0);
  g.add(label);

  enableShadows(g);
  return {
    group: g,
    clearRadius: 56,
    pad: { x, z, r: 34, y: baseY + 2.6 },
    hill: { x, z, rx: 56, rz: 56, h: 6.2, baseY: 1.0 },
  };
}

/** 构造自然起伏的园林微丘地貌（支持草坡、四季花海梯田、滨海沙滩等真实地貌） */
function makeContouredMoundGeo(rx, rz, height, segR = 14, segA = 28) {
  const geo = new THREE.PlaneGeometry(rx * 2, rz * 2, segA, segR);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const nx = x / rx;
    const nz = z / rz;
    const d = Math.hypot(nx, nz);
    if (d >= 1) {
      // 将方形边界温和收进椭圆轮廓并贴平地面
      const inv = 1 / Math.max(d, 1e-4);
      p.setX(i, x * inv);
      p.setZ(i, z * inv);
      p.setY(i, 0);
    } else {
      const ripple = 1 + 0.08 * Math.sin(nx * 4.5 + nz * 3.2);
      const y = height * Math.pow(Math.cos(d * Math.PI * 0.5), 1.65) * ripple;
      p.setY(i, Math.max(0, y));
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/* ========================================================================
 * 2. 月光环（教育岛东北岸外海面 + 亲水栈桥接岸）
 * ======================================================================== */
function buildMoonRing(x, z, h, r, M) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xf4fbff,
    emissive: 0x38bed6,
    emissiveIntensity: 0.78,
    metalness: 0.3,
    roughness: 0.25,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0x7ef2ff,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const ringGroup = new THREE.Group();
  ringGroup.position.y = h;
  g.add(ringGroup);

  const outerR = r + 2.6;
  const innerR = r - 2.3;
  const depthZ = 2.8;

  for (const sz of [-depthZ * 0.5, depthZ * 0.5]) {
    const outerT = new THREE.Mesh(new THREE.TorusGeometry(outerR, 0.74, 10, 72), M.steelWhite);
    outerT.position.z = sz;
    ringGroup.add(outerT);

    const innerT = new THREE.Mesh(new THREE.TorusGeometry(innerR, 0.64, 10, 72), M.steelWhite);
    innerT.position.z = sz;
    ringGroup.add(innerT);
  }

  ringGroup.add(new THREE.Mesh(new THREE.TorusGeometry(r, 1.45, 12, 80), ringMat));
  ringGroup.add(new THREE.Mesh(new THREE.TorusGeometry(r, 6.2, 10, 56), glowMat));

  // 48 组交错斜撑钢桁架（实例化合批：144 次 Draw Call → 2 次！）
  const trussCount = 48;
  const radialLen = outerR - innerR;
  const strutGeo = new THREE.CylinderGeometry(0.16, 0.16, radialLen * 1.4, 5);
  const crossGeo = new THREE.CylinderGeometry(0.14, 0.14, depthZ * 1.15, 5);
  const strutInst = new THREE.InstancedMesh(strutGeo, M.steelWhite, trussCount * 2);
  const tieInst = new THREE.InstancedMesh(crossGeo, M.steelWhite, trussCount);
  const mrDummy = new THREE.Object3D();
  let si = 0;

  for (let i = 0; i < trussCount; i++) {
    const a = (i / trussCount) * Math.PI * 2;
    const midR = (outerR + innerR) * 0.5;
    const cx = Math.cos(a) * midR;
    const cy = Math.sin(a) * midR;

    for (const sz of [-depthZ * 0.45, depthZ * 0.45]) {
      mrDummy.position.set(cx, cy, sz);
      mrDummy.rotation.set(0, 0, a + (i % 2 === 0 ? 0.58 : -0.58));
      mrDummy.scale.set(1, 1, 1);
      mrDummy.updateMatrix();
      strutInst.setMatrixAt(si++, mrDummy.matrix);
    }

    mrDummy.position.set(Math.cos(a) * outerR, Math.sin(a) * outerR, 0);
    mrDummy.rotation.set(Math.PI / 2, 0, 0);
    mrDummy.scale.set(1, 1, 1);
    mrDummy.updateMatrix();
    tieInst.setMatrixAt(i, mrDummy.matrix);
  }
  strutInst.instanceMatrix.needsUpdate = true;
  tieInst.instanceMatrix.needsUpdate = true;
  ringGroup.add(strutInst);
  ringGroup.add(tieInst);

  // 双层水上花岗岩亲水圆台 + 环台景观灯
  const deck1 = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.22, 2.0, 48), M.graniteDark);
  deck1.position.y = 1.0;
  g.add(deck1);

  const deck2 = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.96, 1.0, 48), M.granite);
  deck2.position.y = 2.5;
  g.add(deck2);

  addBalustradeRing(g, r * 1.08, 2.0, 36, M.steelWhite, 1.15);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const uplight = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), M.lanternGlow);
    uplight.position.set(Math.cos(a) * (r * 0.96), 3.2, Math.sin(a) * (r * 0.96));
    g.add(uplight);
  }

  const ringBottom = Math.max(4, h - outerR + 1.5);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 2.3, ringBottom + 6, 8), M.steelWhite);
    leg.position.set(sx * (r * 0.42), (ringBottom + 4) * 0.5, 0);
    leg.rotation.z = sx * 0.24;
    g.add(leg);
  }

  // 水面月光涟漪光晕
  const waterHalo = new THREE.Mesh(
    new THREE.RingGeometry(r * 0.85, r * 1.65, 48),
    new THREE.MeshBasicMaterial({
      color: 0x7ef2ff,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  waterHalo.rotation.x = -Math.PI / 2;
  waterHalo.position.y = 0.35;
  g.add(waterHalo);

  const label = makeLabelSprite('月光环', '教育岛北岸水上地标 · 终点');
  label.position.set(0, h + outerR + 14, 0);
  g.add(label);

  // 连接中华教育岛东北岸观月台的独立固定亲水栈桥（不随圆环旋转）
  // 真实栈桥自教育岛东北岸向东北海面接出，环体在平台北侧水面；岸点落在补岛面东北岸内侧。
  const jettyGroup = new THREE.Group();
  const shoreX = -157;
  const shoreZ = -878;
  const jdx = x - shoreX;
  const jdz = z - shoreZ;
  const jLen = Math.hypot(jdx, jdz);
  const jAng = Math.atan2(jdx, jdz);
  const jetty = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.7, jLen), M.granite);
  jetty.position.set((x + shoreX) * 0.5, 1.85, (z + shoreZ) * 0.5);
  jetty.rotation.y = jAng;
  jettyGroup.add(jetty);
  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.05, jLen), M.steelWhite);
    rail.position.set((x + shoreX) * 0.5 + Math.cos(jAng) * s * 4.4, 2.65, (z + shoreZ) * 0.5 - Math.sin(jAng) * s * 4.4);
    rail.rotation.y = jAng;
    jettyGroup.add(rail);
  }
  const shoreDeck = new THREE.Mesh(new THREE.BoxGeometry(36, 0.9, 26), M.makePlazaMat(36, 26, 0xd8d2c4, 4.8));
  shoreDeck.position.set(shoreX, 1.4, shoreZ);
  jettyGroup.add(shoreDeck);

  enableShadows(g);
  enableShadows(jettyGroup);
  return {
    group: g,
    jettyGroup,
    ringMat,
    glowMat,
    waterHaloMat: waterHalo.material,
    baseColor: new THREE.Color(0xf4fbff),
    baseEmissive: new THREE.Color(0x38bed6),
    center: new THREE.Vector3(x, h, z),
    radius: innerR - 2.0,
    clearRadius: r + 18,
    pads: [
      { x, z, r: r * 1.15, y: 3.0 },
      { x: (x + shoreX) * 0.5, z: (z + shoreZ) * 0.5, r: 16, y: 2.2 },
      { x: shoreX, z: shoreZ, r: 22, y: 1.85 },
    ],
  };
}


/* ========================================================================
 * 3. 主展馆（主展岛 · 嘉庚风格红砖白石列柱 + 双曲燕尾脊 + 中轴水景广场）
 * ======================================================================== */
function buildMainExhibitionHall(x, z, M) {
  const g = new THREE.Group();
  g.position.set(x, 1.0, z);

  const podium = new THREE.Mesh(new THREE.BoxGeometry(110, 2.8, 68), M.makePlazaMat(110, 68, 0xd6d0c2, 5.4));
  podium.position.y = 1.4;
  g.add(podium);

  for (let i = 0; i < 4; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(36 + i * 2.5, 0.7, 2.2), M.graniteSolid);
    step.position.set(0, 2.45 - i * 0.68, 35.0 + i * 2.1);
    g.add(step);
  }

  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(58, 17, 42), M.whiteWall);
  mainBody.position.y = 11.3;
  g.add(mainBody);

  const glassAtrium = new THREE.Mesh(new THREE.BoxGeometry(38, 13.5, 42.8), M.glass);
  glassAtrium.position.y = 10.5;
  g.add(glassAtrium);

  const glowCore = new THREE.Mesh(new THREE.BoxGeometry(34, 11.5, 42.4), M.warmGlow);
  glowCore.position.y = 10.5;
  g.add(glowCore);

  const colGeo = new THREE.CylinderGeometry(0.65, 0.72, 15.5, 8);
  for (const sz of [-23, 23]) {
    for (let i = -4; i <= 4; i++) {
      const col = new THREE.Mesh(colGeo, M.redBrick);
      col.position.set(i * 6.4, 10.5, sz);
      g.add(col);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(58, 1.6, 2.2), M.graniteSolid);
    beam.position.set(0, 18.6, sz);
    g.add(beam);
  }

  const mainRoof = makeMinnanSwallowtailRoof(66, 52, 13.5, M.orangeRoof, M.graniteSolid, M.gold);
  mainRoof.position.y = 19.6;
  g.add(mainRoof);

  const upperBody = new THREE.Mesh(new THREE.BoxGeometry(32, 6.2, 20), M.redBrick);
  upperBody.position.y = 26.5;
  g.add(upperBody);
  const upperRoof = makeMinnanSwallowtailRoof(38, 26, 7.5, M.orangeRoof, M.graniteSolid, M.gold);
  upperRoof.position.y = 29.6;
  g.add(upperRoof);

  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(26, 12.5, 34), M.redBrick);
    wing.position.set(sx * 40, 9.0, 4);
    g.add(wing);

    const wingWin = new THREE.Mesh(new THREE.BoxGeometry(20, 6.5, 34.6), M.glass);
    wingWin.position.set(sx * 40, 9.5, 4);
    g.add(wingWin);

    const wingRoof = makeMinnanSwallowtailRoof(30, 38, 8.2, M.jadeRoof, M.graniteSolid, M.gold);
    wingRoof.position.set(sx * 40, 15.2, 4);
    g.add(wingRoof);
  }

  const plaqueMat = new THREE.MeshStandardMaterial({
    map: makePlaqueTexture('厦门园林博览苑', { bg: '#7a1c19', fg: '#ffde73' }),
    roughness: 0.4,
  });
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(19, 4.8, 0.6), plaqueMat);
  plaque.position.set(0, 18.4, 24.4);
  g.add(plaque);

  // 中轴花岗岩迎宾广场 + 倒影水池 + 两侧三角梅花坛与中式园林灯柱
  const hallPlazaMat = M.makePlazaMat(72, 118, 0xd8d2c4, 5.4);
  const plazaFloor = new THREE.Mesh(new THREE.BoxGeometry(72, 0.25, 118), hallPlazaMat);
  plazaFloor.position.set(0, 0.15, 92);
  g.add(plazaFloor);

  // 广场两侧花岗岩路缘石
  for (const sx of [-36.15, 36.15]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.36, 118.4), M.graniteTrim);
    curb.position.set(sx, 0.2, 92);
    g.add(curb);
  }

  const poolRim = new THREE.Mesh(new THREE.BoxGeometry(32, 0.55, 50), M.graniteSolid);
  poolRim.position.set(0, 0.35, 72);
  g.add(poolRim);
  const pool = new THREE.Mesh(new THREE.BoxGeometry(29.5, 0.35, 47.5), M.poolWater);
  pool.position.set(0, 0.5, 72);
  g.add(pool);

  // 广场两侧绿叶三角梅长花带 + 中式庭院灯
  const hallBougPalette = ['#c73268', '#da517f', '#b22558', '#e37096'];
  for (const sx of [-26, 26]) {
    const planter = buildBougainvilleaPlanter(6.0, 48, hallBougPalette, M, sx > 0 ? 17 : 29);
    planter.position.set(sx, 0.22, 72);
    g.add(planter);

    for (let k = 0; k < 4; k++) {
      const lz = 50 + k * 15;
      const lamp = buildGardenLamp(M, 4.9);
      lamp.position.set(sx * 0.76, 0.25, lz);
      g.add(lamp);
    }
  }

  // 实测西侧主展岛音乐喷泉圆池（相对展馆中心西侧）
  const fountainG = new THREE.Group();
  fountainG.position.set(x - 86, 0.0, z - 10);
  const fRim = new THREE.Mesh(new THREE.CylinderGeometry(17.5, 18.2, 0.75, 28), M.graniteSolid);
  fRim.position.y = 0.42;
  fountainG.add(fRim);
  const fWater = new THREE.Mesh(new THREE.CylinderGeometry(16.2, 16.2, 0.4, 28), M.poolWater);
  fWater.position.y = 0.65;
  fountainG.add(fWater);
  const fCore = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.6, 1.8, 14), M.graniteTrim);
  fCore.position.y = 1.2;
  fountainG.add(fCore);
  const jetMat = new THREE.MeshBasicMaterial({
    color: 0xd8f8ff,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const centerJet = new THREE.Mesh(new THREE.ConeGeometry(1.1, 8.5, 8), jetMat);
  centerJet.position.y = 6.0;
  fountainG.add(centerJet);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const j = new THREE.Mesh(new THREE.ConeGeometry(0.55, 4.8, 6), jetMat);
    j.position.set(Math.cos(a) * 8.2, 3.1, Math.sin(a) * 8.2);
    j.rotation.z = Math.cos(a) * 0.25;
    j.rotation.x = -Math.sin(a) * 0.25;
    fountainG.add(j);
  }
  g.add(fountainG);

  const label = makeLabelSprite('主展览馆 · 园博广场', '主展岛 · 嘉庚风貌');
  label.position.set(0, 50, 0);
  g.add(label);

  enableShadows(g);
  return {
    group: g,
    clearRadius: 78,
    pad: { x, z, r: 50, y: 3.8 },
  };
}

/* ========================================================================
 * 4. 园博苑南门迎宾牌楼（实测位置：主展岛最南端双桥入口迎宾轴线）
 * ======================================================================== */
function buildSouthGateArch(x, z, M, yaw = 0.23) {
  const g = new THREE.Group();
  g.position.set(x, 1.0, z);
  g.rotation.y = yaw;

  // 南门迎宾花岗岩大广场（精准贴合主展岛南端 54m × 126m 实测迎宾轴线）
  const entryPlazaMat = M.makePlazaMat(54, 126, 0xd7d0c1, 5.2);
  const entryPlaza = new THREE.Mesh(new THREE.BoxGeometry(54, 0.22, 126), entryPlazaMat);
  entryPlaza.position.set(0, 0.14, 14);
  g.add(entryPlaza);

  // 广场东西两侧花岗岩路缘石
  for (const sx of [-27.2, 27.2]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.34, 126.4), M.graniteTrim);
    curb.position.set(sx, 0.19, 14);
    g.add(curb);
  }

  // 迎宾中轴拼花石材引导带
  const runnerMat = M.makePlazaMat(7.6, 120, 0xd8d1c4, 4.2);
  runnerMat.polygonOffset = true;
  runnerMat.polygonOffsetFactor = -1;
  runnerMat.polygonOffsetUnits = -1;
  const runner = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 120), runnerMat);
  runner.rotation.x = -Math.PI / 2;
  runner.position.set(0, 0.262, 14);
  g.add(runner);

  const trimBandMat = M.graniteTrim.clone();
  trimBandMat.polygonOffset = true;
  trimBandMat.polygonOffsetFactor = -2;
  trimBandMat.polygonOffsetUnits = -2;
  for (const sx of [-4.05, 4.05]) {
    const band = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 120), trimBandMat);
    band.rotation.x = -Math.PI / 2;
    band.position.set(sx, 0.266, 14);
    g.add(band);
  }

  const colPositions = [-16.5, -8.5, 8.5, 16.5];
  const colHeights = [12.5, 16.5, 16.5, 12.5];

  colPositions.forEach((cx, idx) => {
    const h = colHeights[idx];
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.0, 2.9), M.graniteSolid);
    base.position.set(cx, 1.15, 0);
    g.add(base);
    // 传统白色鼓形石柱础
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.12, 0.72, 12), M.graniteTrim);
    drum.position.set(cx, 2.48, 0);
    g.add(drum);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.8, h, 12), M.vermilion);
    col.position.set(cx, 2.6 + h * 0.5, 0);
    g.add(col);
    // 柱顶斗拱承托层
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 2.1), M.darkWood);
    cap.position.set(cx, 2.6 + h - 0.5, 0);
    g.add(cap);
  });

  // 主门双层额枋 + 中间镂空栏格与雀替，填充牌匾左右空档
  const centerBeam = new THREE.Mesh(new THREE.BoxGeometry(18.5, 1.9, 1.8), M.vermilion);
  centerBeam.position.set(0, 14.2, 0);
  g.add(centerBeam);
  const upperBeam = new THREE.Mesh(new THREE.BoxGeometry(18.2, 1.1, 1.5), M.darkWood);
  upperBeam.position.set(0, 17.4, 0);
  g.add(upperBeam);
  for (const dx of [-7.0, -5.8, 5.8, 7.0]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.1, 1.0), M.vermilion);
    strut.position.set(dx, 16.0, 0);
    g.add(strut);
  }
  // 斗拱挑檐小横木阵列
  for (let i = -7; i <= 7; i++) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 2.5), M.warmWood);
    bracket.position.set(i * 1.18, 17.85, 0);
    g.add(bracket);
  }

  for (const sx of [-12.5, 12.5]) {
    const sideBeam = new THREE.Mesh(new THREE.BoxGeometry(9.2, 1.5, 1.4), M.vermilion);
    sideBeam.position.set(sx, 11.4, 0);
    g.add(sideBeam);
    const sideUpper = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.9, 1.2), M.darkWood);
    sideUpper.position.set(sx, 13.4, 0);
    g.add(sideUpper);
    for (const dx of [-2.4, 0, 2.4]) {
      const sStrut = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.4, 0.85), M.vermilion);
      sStrut.position.set(sx + dx, 12.45, 0);
      g.add(sStrut);
    }
  }

  const midRoof = makeMinnanSwallowtailRoof(21, 6.2, 4.6, M.jadeRoof, M.graniteSolid, M.gold);
  midRoof.position.set(0, 18.0, 0);
  g.add(midRoof);

  for (const sx of [-12.8, 12.8]) {
    const sideRoof = makeMinnanSwallowtailRoof(11.5, 5.2, 3.3, M.jadeRoof, M.graniteSolid, M.gold);
    sideRoof.position.set(sx, 14.0, 0);
    g.add(sideRoof);
  }

  const plaqueMat = new THREE.MeshStandardMaterial({
    map: makePlaqueTexture('厦门园博苑', { bg: '#6e1919', fg: '#ffe078' }),
    roughness: 0.38,
  });
  for (const sz of [-1.05, 1.05]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(11.6, 3.2, 0.25), plaqueMat);
    p.position.set(0, 15.85, sz);
    if (sz < 0) p.rotation.y = Math.PI;
    g.add(p);
  }

  for (const sx of [-6.8, 6.8]) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.62, 8, 8), M.lanternGlow);
    l.position.set(sx, 12.6, 0);
    g.add(l);
  }

  // 起点大道两侧：真实绿叶底丛 + 立体三角梅花箱与中式园林庭院灯
  const crimsonBoug = ['#c73068', '#d9487d', '#b02458', '#e26a95'];
  const goldenBoug = ['#d99f2c', '#e6b744', '#c58922', '#ecc966'];
  for (const sx of [-18.5, 18.5]) {
    for (let k = 0; k < 4; k++) {
      const bz = 14 + k * 17;
      const tones = k % 2 === 0 ? crimsonBoug : goldenBoug;
      const planter = buildBougainvilleaPlanter(4.2, 9.6, tones, M, (sx > 0 ? 100 : 200) + k * 13);
      planter.position.set(sx, 0.24, bz);
      g.add(planter);

      const lamp = buildGardenLamp(M, 4.4);
      lamp.position.set(sx * 0.8, 0.25, bz);
      g.add(lamp);
    }
  }

  enableShadows(g);
  return { group: g, clearRadius: 34 };
}

/* ========================================================================
 * 5. 集美塔（杏林湾对岸天际线 · 嘉庚红砖绿瓦七层高塔）
 * ======================================================================== */
function buildJimeiTower(x, z, M) {
  const g = new THREE.Group();
  g.position.set(x, 0.0, z);

  const base = new THREE.Mesh(new THREE.BoxGeometry(36, 5, 36), M.granite);
  base.position.y = 2.5;
  g.add(base);

  let y = 5.0;
  for (let i = 0; i < 7; i++) {
    const s = 1 - i * 0.085;
    const w = 18 * s;
    const h = 7.4 - i * 0.2;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), i % 2 === 0 ? M.redBrick : M.whiteWall);
    body.position.y = y + h * 0.5;
    g.add(body);

    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 1.01, h * 0.35, w * 1.01), M.warmGlow);
    win.position.y = y + h * 0.55;
    g.add(win);

    const roof = makeCurvedPolygonalRoof(i === 6 ? 0.4 : w * 0.48, w * 0.96, i === 6 ? 6.8 : 2.9, 4, M.jadeRoof, M.graniteSolid, M.gold);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = y + h - 0.1;
    g.add(roof);

    y += h + (i === 6 ? 6.8 : 1.5);
  }

  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.6, 5.5, 6), M.gold);
  spire.position.y = y + 2.5;
  g.add(spire);

  const label = makeLabelSprite('集美塔', '集美新城地标');
  label.position.set(0, y + 16, 0);
  g.add(label);

  enableShadows(g);
  return { group: g, clearRadius: 34 };
}

/* ========================================================================
 * 6. 各主题岛特色建筑与网红景观
 * ======================================================================== */

/** 中华教育岛 · 杏林书院 (-438, -781) & 儿童乐园（待实测补点） */
function buildEducationPavilion(x, z, M) {
  const g = new THREE.Group();
  g.position.set(x, 1.0, z);

  const base = new THREE.Mesh(new THREE.BoxGeometry(44, 2.2, 36), M.makePlazaMat(44, 36, 0xd8d2c4, 4.8));
  base.position.y = 1.1;
  g.add(base);

  let y = 2.2;
  for (let i = 0; i < 3; i++) {
    const w = 24 - i * 4.5;
    const d = 18 - i * 3.2;
    const h = 5.8 - i * 0.4;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M.whiteWall);
    wall.position.y = y + h * 0.5;
    g.add(wall);

    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, h * 0.42, d + 0.3), M.warmGlow);
    win.position.y = y + h * 0.52;
    g.add(win);

    const roof = makeMinnanSwallowtailRoof(w + 5.5, d + 5.2, 4.4 - i * 0.4, M.slateRoof, M.graniteSolid, M.gold);
    roof.position.y = y + h;
    g.add(roof);
    y += h + 2.8;
  }

  // 书院两侧厢房回廊
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(7.2, 5.2, 22), M.whiteWall);
    wing.position.set(sx * 19.5, 4.8, 6);
    g.add(wing);
    const wRoof = makeMinnanSwallowtailRoof(9.5, 24, 3.0, M.slateRoof, M.darkWood, M.gold);
    wRoof.position.set(sx * 19.5, 7.4, 6);
    g.add(wRoof);
  }

  const plaqueMat = new THREE.MeshStandardMaterial({
    map: makePlaqueTexture('杏林书院', { bg: '#1e3242', fg: '#ffd86b' }),
    roughness: 0.4,
  });
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(9.0, 2.7, 0.32), plaqueMat);
  plaque.position.set(0, 12.2, 9.6);
  g.add(plaque);

  const label = makeLabelSprite('杏林书院', '中华教育岛 · 国学书院');
  label.position.set(0, y + 14, 0);
  g.add(label);

  enableShadows(g);
  return { group: g, clearRadius: 36, pad: { x, z, r: 26, y: 3.2 } };
}

/** 中华教育岛西端 · 园博苑儿童乐园（-705, -762） */
function buildChildrenPark(x, z, M) {
  const g = new THREE.Group();
  g.position.set(x, 1.0, z);

  const sandMat = enhanceSurface(new THREE.MeshStandardMaterial({ color: 0xe6d2a2, roughness: 0.96 }), {
    repeat: [6, 6],
    bumpScale: 0.08,
    dirtStrength: 0.12,
    grimeStrength: 0.07,
  });
  const sandPit = new THREE.Mesh(new THREE.CylinderGeometry(24, 25, 0.32, 28), sandMat);
  sandPit.position.y = 0.16;
  g.add(sandPit);

  // 彩色遮阳张拉膜顶棚 + 亲子滑梯塔
  const colors = [0xe86b52, 0xf0b840, 0x4caed4];
  colors.forEach((hex, idx) => {
    const ang = (idx / 3) * Math.PI * 2 + 0.4;
    const cx = Math.cos(ang) * 11;
    const cz = Math.sin(ang) * 11;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 7.5, 8), M.steelWhite);
    pole.position.set(cx, 3.8, cz);
    g.add(pole);
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(7.6, 2.2, 6),
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.72, side: THREE.DoubleSide })
    );
    canopy.position.set(cx, 7.6, cz);
    g.add(canopy);
  });

  const fort = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.2, 6.2, 8), M.warmWood);
  fort.position.set(0, 3.1, 0);
  g.add(fort);
  const fortRoof = new THREE.Mesh(new THREE.ConeGeometry(5.2, 3.4, 8), M.orangeRoof);
  fortRoof.position.set(0, 7.9, 0);
  g.add(fortRoof);

  const label = makeLabelSprite('儿童乐园', '中华教育岛西区');
  label.position.set(0, 22, 0);
  g.add(label);

  enableShadows(g);
  return { group: g, clearRadius: 30 };
}

/** 中华教育岛 · 中轴广场与教育展区节点群（圣贤广场 / 名校展区牌坊 / 雕像群 / 状元游街雕塑） */
function buildEducationIslandSites(M) {
  const g = new THREE.Group();
  const clear = [];

  // 1. 圣贤广场（中轴南段）-150, -620：石材铺装方台 + 中心雕塑圆台 + 环栏
  {
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(46, 1.0, 38), M.makePlazaMat(46, 38, 0xd8d2c4, 4.8));
    plaza.position.set(-150, 1.0, -620);
    g.add(plaza);
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 2.4, 12), M.graniteSolid);
    pedestal.position.set(-150, 2.2, -620);
    g.add(pedestal);
    const statue = new THREE.Mesh(new THREE.ConeGeometry(2.2, 6.5, 8), M.slateRoof);
    statue.position.set(-150, 6.6, -620);
    g.add(statue);
    const lbl = makeLabelSprite('圣贤广场', '教育岛中轴 · 先贤纪念台');
    lbl.position.set(-150, 16, -620);
    g.add(lbl);
    clear.push({ x: -150, z: -620, r: 30 });
  }

  // 2. 名校展区（中轴北段）-220, -560：三门石牌坊 + 两侧展园长椅
  {
    const gate = new THREE.Group();
    const colGeo = new THREE.CylinderGeometry(0.5, 0.62, 7.2, 8);
    for (const sx of [-6, 0, 6]) {
      const col = new THREE.Mesh(colGeo, M.graniteSolid);
      col.position.set(sx, 3.6, 0);
      gate.add(col);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(16, 1.4, 1.6), M.whiteWall);
    beam.position.set(0, 7.2, 0);
    gate.add(beam);
    const roof = makeMinnanSwallowtailRoof(18, 4.4, 3.2, M.slateRoof, M.graniteSolid, M.gold);
    roof.position.set(0, 8.0, 0);
    gate.add(roof);
    gate.position.set(-220, 1.0, -560);
    g.add(gate);
    const lbl = makeLabelSprite('港澳台名校展区', '教育岛中轴北段');
    lbl.position.set(-220, 15, -560);
    g.add(lbl);
    clear.push({ x: -220, z: -560, r: 26 });
  }

  // 3. 教育雕像群 -300, -700：三座汉白玉人物立像 + 圆形浅雕台
  {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(15, 16, 0.8, 20), M.graniteTrim);
    base.position.set(-300, 1.0, -700);
    g.add(base);
    const names = ['老子', '张之洞', '蔡元培'];
    const offsets = [[-8, 0], [0, 4], [8, 0]];
    offsets.forEach(([dx, dz], i) => {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 1.8), M.graniteSolid);
      plinth.position.set(-300 + dx, 1.7, -700 + dz);
      g.add(plinth);
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 3.4, 8), M.whiteWall);
      torso.position.set(-300 + dx, 3.9, -700 + dz);
      g.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), M.warmGlow);
      head.position.set(-300 + dx, 6.1, -700 + dz);
      g.add(head);
    });
    const lbl = makeLabelSprite('教育名人雕像群', '老子 · 张之洞 · 蔡元培');
    lbl.position.set(-300, 14, -700);
    g.add(lbl);
    clear.push({ x: -300, z: -700, r: 26 });
  }

  // 4. 状元游街雕塑 -520, -560：北侧拱桥端立魁星笔架小品
  {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(6, 1.6, 6), M.graniteSolid);
    plinth.position.set(-520, 1.0, -560);
    g.add(plinth);
    const brush = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 7.5, 8), M.warmWood);
    brush.position.set(-520, 5.4, -560);
    brush.rotation.z = 0.28;
    g.add(brush);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), M.gold);
    cap.position.set(-518.8, 9.0, -560);
    g.add(cap);
    const lbl = makeLabelSprite('状元游街雕塑', '教育岛北侧节点');
    lbl.position.set(-520, 14, -560);
    g.add(lbl);
    clear.push({ x: -520, z: -560, r: 22 });
  }

  enableShadows(g);
  return { group: g, clearZones: clear };
}

/** 海洋岛 · 起伏四季花海丘陵 (284, -1025) + 东南岸滨海金色沙滩 (490, -862) */
function buildOceanLandmark(x, z, M) {
  const g = new THREE.Group();
  g.position.set(x, 1.0, z);

  // 1. 立体起伏四季花海缓坡地貌（告别死平圆环！）
  const hillH = 7.4;
  const hillRx = 82;
  const hillRz = 68;
  const moundGeo = makeContouredMoundGeo(hillRx, hillRz, hillH, 16, 32);
  const mp = moundGeo.attributes.position;
  const mCol = new Float32Array(mp.count * 3);
  const bands = [
    new THREE.Color('#6f964e'), // 坡脚绿草
    new THREE.Color('#c84478'), // 波斯菊粉红
    new THREE.Color('#e0aa36'), // 向日葵金黄
    new THREE.Color('#8654c4'), // 马鞭草紫
    new THREE.Color('#d95e42'), // 一串红暖橙
  ];
  for (let i = 0; i < mp.count; i++) {
    const px = mp.getX(i);
    const py = mp.getY(i);
    const pz = mp.getZ(i);
    const wave = Math.sin(px * 0.048 + pz * 0.036) * 0.5 + 0.5;
    const t = Math.min(1, py / hillH);
    const idx = t < 0.14 ? 0 : 1 + (Math.floor((wave * 3.8 + t * 2.2) * 1.1) % 4);
    const c = bands[idx];
    const shade = 0.82 + t * 0.24;
    mCol[i * 3] = Math.min(1, c.r * shade);
    mCol[i * 3 + 1] = Math.min(1, c.g * shade);
    mCol[i * 3 + 2] = Math.min(1, c.b * shade);
  }
  moundGeo.setAttribute('color', new THREE.BufferAttribute(mCol, 3));
  const flowerHillMat = applyLeafTexture(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }),
    8
  );
  g.add(new THREE.Mesh(moundGeo, flowerHillMat));

  // 丘顶观花木平台 + 轻盈白帆遮阳雕塑
  const topDeck = new THREE.Mesh(new THREE.CylinderGeometry(16, 17.5, 1.2, 24), M.warmWood);
  topDeck.position.y = hillH + 0.35;
  g.add(topDeck);

  const sailSpecs = [
    { px: -5, pz: 1, h: 16, w: 8.5, ry: 0.3 },
    { px: 4, pz: -3, h: 21, w: 10.5, ry: -0.25 },
  ];
  for (const s of sailSpecs) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(s.w * 0.9, s.h * 0.35, 0, s.h);
    shape.quadraticCurveTo(-s.w * 0.22, s.h * 0.5, 0, 0);
    const sail = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.38, bevelEnabled: false }), M.sailWhite);
    sail.position.set(s.px, hillH + 0.95, s.pz);
    sail.rotation.y = s.ry;
    g.add(sail);
  }

  // 2. 东南岸线滨海金色沙滩（独立锚点 490, -862，相对花海中心偏移）
  const beachDx = 490 - x;
  const beachDz = -862 - z;
  const beachG = new THREE.Group();
  beachG.position.set(beachDx, 0.0, beachDz);
  const sandMat = enhanceSurface(new THREE.MeshStandardMaterial({ color: 0xe6cfa0, roughness: 0.95 }), {
    repeat: [8, 8],
    bumpScale: 0.1,
    dirtStrength: 0.15,
    grimeStrength: 0.08,
  });
  const beachGeo = makeContouredMoundGeo(46, 32, 1.4, 8, 20);
  const beachMesh = new THREE.Mesh(beachGeo, sandMat);
  beachMesh.rotation.y = 0.45;
  beachG.add(beachMesh);

  // 沙滩亲水木栈道与遮阳草亭
  const boardwalk = new THREE.Mesh(new THREE.BoxGeometry(52, 0.35, 4.4), M.warmWood);
  boardwalk.position.set(-8, 1.25, -14);
  boardwalk.rotation.y = 0.45;
  beachG.add(boardwalk);

  for (const bx of [-14, 10]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 4.0, 6), M.warmWood);
    post.position.set(bx, 2.2, 4);
    beachG.add(post);
    const umb = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.4, 8), M.sailWhite);
    umb.position.set(bx, 4.5, 4);
    beachG.add(umb);
  }
  const beachLabel = makeLabelSprite('海洋岛滨海沙滩', '金色亲水沙滩');
  beachLabel.position.set(0, 18, 0);
  beachG.add(beachLabel);
  g.add(beachG);

  const label = makeLabelSprite('海洋岛', '四季花海丘陵');
  label.position.set(0, hillH + 30, 0);
  g.add(label);

  enableShadows(g);
  return {
    group: g,
    clearRadius: 72,
    extraClearZones: [{ x: x + beachDx, z: z + beachDz, r: 44 }],
    hill: { x, z, rx: hillRx, rz: hillRz, h: hillH, baseY: 1.0 },
    pad: { x, z, r: 17, y: 1.0 + hillH + 0.95 },
  };
}

/** 温泉岛 · 滨水唐风汤屋度假群（25, -327，面朝清远桥与杏林湾） */
function buildHotSpringPavilion(x, z, M) {
  const g = new THREE.Group();
  g.position.set(x, 1.0, z);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(62, 1.2, 34), M.warmWood);
  deck.position.y = 0.6;
  g.add(deck);

  // 双露天温泉汤池
  for (const [px, pz, pr] of [[12, 4, 10.5], [-16, 7, 8.0]]) {
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(pr + 0.9, pr + 1.2, 0.55, 20), M.graniteDark);
    rim.position.set(px, 1.25, pz);
    g.add(rim);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, 0.3, 20), M.poolWater);
    pool.position.set(px, 1.4, pz);
    g.add(pool);
  }

  // 主汤屋与侧翼木构汤馆
  const houses = [
    { px: -6, pz: -7, w: 22, d: 13, h: 7.5 },
    { px: 18, pz: -8, w: 16, d: 11, h: 6.2 },
  ];
  for (const item of houses) {
    const house = new THREE.Mesh(new THREE.BoxGeometry(item.w, item.h, item.d), M.warmWood);
    house.position.set(item.px, 1.2 + item.h * 0.5, item.pz);
    g.add(house);
    const screen = new THREE.Mesh(new THREE.BoxGeometry(item.w * 0.76, item.h * 0.52, item.d + 0.25), M.warmGlow);
    screen.position.set(item.px, 1.2 + item.h * 0.5, item.pz);
    g.add(screen);
    const roof = makeMinnanSwallowtailRoof(item.w + 4.8, item.d + 4.4, 5.2, M.slateRoof, M.darkWood, M.gold);
    roof.position.set(item.px, 1.2 + item.h, item.pz);
    g.add(roof);
  }

  const gazebo = new THREE.Group();
  gazebo.position.set(-22, 1.2, -5);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 5.2, 6), M.vermilion);
    c.position.set(Math.sin(a) * 4.5, 2.6, Math.cos(a) * 4.5);
    gazebo.add(c);
  }
  const gRoof = makeCurvedPolygonalRoof(0.25, 6.8, 3.6, 6, M.jadeRoof, M.darkWood, M.gold);
  gRoof.position.y = 5.1;
  gazebo.add(gRoof);
  g.add(gazebo);

  const label = makeLabelSprite('温泉岛', '滨水唐风汤屋群');
  label.position.set(0, 26, 0);
  g.add(label);

  enableShadows(g);
  return { group: g, clearRadius: 38, pad: { x, z, r: 30, y: 2.2 } };
}

/** 闽台岛 · 闽南红砖古厝聚落（围绕杏林阁所在闽台岛中心 55, -572 布置） */
function buildMinnanVillage(x, z, M) {
  const g = new THREE.Group();
  const houses = [
    { dx: -62, dz: -34, w: 22, d: 13, h: 6.4, ry: 0.12 },
    { dx: 12, dz: -6, w: 20, d: 12, h: 6.0, ry: -0.22 },
    { dx: 46, dz: -56, w: 19, d: 11, h: 5.8, ry: 0.25 },
    { dx: 80, dz: -3, w: 18, d: 11, h: 5.8, ry: -0.08 },
  ];

  for (const h of houses) {
    const hg = new THREE.Group();
    hg.position.set(x + h.dx, 1.0, z + h.dz);
    hg.rotation.y = h.ry;

    const stoneBase = new THREE.Mesh(new THREE.BoxGeometry(h.w + 1.4, 1.5, h.d + 1.4), M.graniteSolid);
    stoneBase.position.y = 0.75;
    hg.add(stoneBase);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(h.w, h.h, h.d), M.redBrick);
    wall.position.y = 1.5 + h.h * 0.5;
    hg.add(wall);

    const door = new THREE.Mesh(new THREE.BoxGeometry(3.6, 4.2, h.d + 0.25), M.darkWood);
    door.position.set(0, 3.6, 0);
    hg.add(door);

    const win = new THREE.Mesh(new THREE.BoxGeometry(h.w * 0.78, 2.2, h.d + 0.2), M.warmGlow);
    win.position.set(0, 4.4, 0);
    hg.add(win);

    const roof = makeMinnanSwallowtailRoof(h.w + 3.4, h.d + 3.2, 4.2, M.orangeRoof, M.graniteSolid, M.gold);
    roof.position.y = 1.5 + h.h;
    hg.add(roof);

    g.add(hg);
  }

  const label = makeLabelSprite('闽台古厝群', '闽台岛 · 红砖燕尾脊');
  label.position.set(x, 24, z);
  g.add(label);

  enableShadows(g);
  return {
    group: g,
    clearZones: houses.map((h) => ({ x: x + h.dx, z: z + h.dz, r: 20 })),
  };
}

/** 主展岛四大实景分区名园：江南园区(215,405) · 岭南园&东码头(500,504) · 北方园区(258,126) · 民族风情园情人谷(478,285) */
function buildMainIslandThemeGardens(M) {
  const g = new THREE.Group();
  const clearZones = [];
  const pads = [];
  const hills = [];

  // 1. 江南园区 (215, 405)：粉墙黛瓦水榭 + 江南荷塘 + 九曲木桥
  {
    const jg = new THREE.Group();
    jg.position.set(215, 1.0, 405);
    const pond = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 0.25, 24), M.poolWater);
    pond.position.set(0, 0.14, 0);
    jg.add(pond);
    const hallBase = new THREE.Mesh(new THREE.BoxGeometry(24, 1.2, 16), M.granite);
    hallBase.position.set(0, 0.6, -18);
    jg.add(hallBase);
    const hallWall = new THREE.Mesh(new THREE.BoxGeometry(19, 6.2, 12), M.whiteWall);
    hallWall.position.set(0, 4.3, -18);
    jg.add(hallWall);
    const hallWin = new THREE.Mesh(new THREE.BoxGeometry(13, 3.0, 12.25), M.warmGlow);
    hallWin.position.set(0, 4.3, -18);
    jg.add(hallWin);
    const hallRoof = makeMinnanSwallowtailRoof(23.5, 16, 4.5, M.slateRoof, M.darkWood, M.gold);
    hallRoof.position.set(0, 7.4, -18);
    jg.add(hallRoof);
    // 池上九曲木桥与湖心亭
    const seg1 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.4, 22), M.warmWood);
    seg1.position.set(-4, 0.65, 2);
    seg1.rotation.y = 0.28;
    jg.add(seg1);
    const pavRoof = makeCurvedPolygonalRoof(0.25, 6.2, 3.4, 6, M.slateRoof, M.darkWood, M.gold);
    pavRoof.position.set(2, 5.2, 4);
    jg.add(pavRoof);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.8, 6), M.darkWood);
      col.position.set(2 + Math.sin(a) * 3.8, 2.8, 4 + Math.cos(a) * 3.8);
      jg.add(col);
    }
    const lbl = makeLabelSprite('江南园区', '粉墙黛瓦 · 水街曲桥');
    lbl.position.set(0, 24, -6);
    jg.add(lbl);
    g.add(jg);
    clearZones.push({ x: 215, z: 405, r: 34 });
  }

  // 2. 岭南园 (500, 504) + 东码头伸水栈桥 (602, 483)
  {
    const lg = new THREE.Group();
    lg.position.set(500, 1.0, 504);
    const court = new THREE.Mesh(new THREE.BoxGeometry(34, 1.0, 28), M.makePlazaMat(34, 28, 0xd9d2c4, 4.8));
    court.position.y = 0.5;
    lg.add(court);
    const main = new THREE.Mesh(new THREE.BoxGeometry(20, 6.8, 12), M.whiteWall);
    main.position.set(0, 4.4, -6);
    lg.add(main);
    const lWin = new THREE.Mesh(new THREE.BoxGeometry(14, 3.2, 12.25), M.warmGlow);
    lWin.position.set(0, 4.4, -6);
    lg.add(lWin);
    const lRoof = makeMinnanSwallowtailRoof(24, 16, 4.8, M.jadeRoof, M.graniteSolid, M.gold);
    lRoof.position.set(0, 7.8, -6);
    lg.add(lRoof);
    // 岭南院墙月洞门
    for (const sx of [-11, 11]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(10, 3.4, 0.7), M.whiteWall);
      wall.position.set(sx, 2.7, 12);
      lg.add(wall);
    }
    const lbl = makeLabelSprite('岭南园', '广府庭院 · 东码头');
    lbl.position.set(0, 24, 0);
    lg.add(lbl);
    g.add(lg);
    clearZones.push({ x: 500, z: 504, r: 28 });

    // 东码头木栈桥（伸向杏林湾东侧水面）
    const pier = new THREE.Group();
    pier.position.set(594, 0.0, 483);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(48, 0.55, 8.0), M.warmWood);
    deck.position.y = 1.65;
    pier.add(deck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(14, 0.65, 22), M.warmWood);
    head.position.set(24, 1.7, 0);
    pier.add(head);
    g.add(pier);
    pads.push({ x: 604, z: 483, r: 22, y: 2.0 });
  }

  // 3. 北方园区 (258, 126)：微丘缓坡 + 皇家红墙黄瓦重檐方亭
  {
    const ng = new THREE.Group();
    ng.position.set(258, 1.0, 126);
    const mound = new THREE.Mesh(makeContouredMoundGeo(46, 38, 4.6, 10, 22), M.hillGrass);
    ng.add(mound);
    const base = new THREE.Mesh(new THREE.BoxGeometry(24, 2.0, 20), M.granite);
    base.position.y = 4.6 + 0.8;
    ng.add(base);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(18, 6.8, 14), M.vermilion);
    hall.position.y = 4.6 + 5.2;
    ng.add(hall);
    const nWin = new THREE.Mesh(new THREE.BoxGeometry(13, 3.2, 14.25), M.warmGlow);
    nWin.position.y = 4.6 + 5.2;
    ng.add(nWin);
    const nRoof = makeMinnanSwallowtailRoof(23, 18.5, 5.4, M.orangeRoof, M.gold, M.gold);
    nRoof.position.y = 4.6 + 8.6;
    ng.add(nRoof);
    const lbl = makeLabelSprite('北方园区', '皇家园林 · 沈阳园');
    lbl.position.set(0, 28, 0);
    ng.add(lbl);
    g.add(ng);
    clearZones.push({ x: 258, z: 126, r: 40 });
    hills.push({ x: 258, z: 126, rx: 46, rz: 38, h: 4.6, baseY: 1.0 });
  }

  enableShadows(g);
  return { group: g, clearZones, pads, hills };
}

/** 民族风情园 · 情人谷（主展岛东半岛）：丘陵谷地 + 民族鼓楼木亭 + 花带 */
function buildEthnicGarden(x, z, M) {
  const g = new THREE.Group();
  g.position.set(x, 1.0, z);
  const mound = new THREE.Mesh(makeContouredMoundGeo(44, 40, 4.2, 10, 22), M.hillGrass);
  g.add(mound);
  let ty = 4.2;
  for (let i = 0; i < 3; i++) {
    const r = 6.2 - i * 1.4;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.8, 3.6, 6), M.warmWood);
    body.position.y = ty + 1.8;
    g.add(body);
    const roof = makeCurvedPolygonalRoof(i === 2 ? 0.25 : r * 0.45, r * 1.38, i === 2 ? 4.2 : 2.3, 6, M.slateRoof, M.darkWood, M.gold);
    roof.position.y = ty + 3.5;
    g.add(roof);
    ty += 3.6 + (i === 2 ? 4.2 : 1.3);
  }
  const lbl = makeLabelSprite('民族风情园', '情人谷 · 鼓楼');
  lbl.position.set(0, ty + 12, 0);
  g.add(lbl);

  enableShadows(g);
  return {
    group: g,
    clearRadius: 36,
    hills: [{ x, z, rx: 44, rz: 40, h: 4.2, baseY: 1.0 }],
    pads: [{ x, z, r: 30, y: 2.2 }],
  };
}

/** 国际园（主展岛西北 70, 130：荷兰旋转风车 + 欧式柱廊 + 金鱼草花海） */
function buildInternationalGarden(x, z, M) {
  const g = new THREE.Group();
  g.position.set(x, 1.0, z);

  // 欧式对称花坛与金鱼草彩带
  const flowerMat = applyLeafTexture(
    new THREE.MeshStandardMaterial({ color: 0xe6ad3e, roughness: 0.94 }),
    5
  );
  const flowerPatch = new THREE.Mesh(new THREE.CylinderGeometry(30, 31, 0.24, 28), flowerMat);
  flowerPatch.position.y = 0.12;
  g.add(flowerPatch);

  // 荷兰旋转风车塔
  const base = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 8.0, 2.2, 12), M.graniteSolid);
  base.position.y = 1.1;
  g.add(base);

  const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 5.8, 19, 12), M.redBrick);
  tower.position.y = 11.7;
  g.add(tower);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(4.8, 4.8, 12), M.slateRoof);
  cap.position.y = 23.6;
  g.add(cap);

  const blades = new THREE.Group();
  blades.userData.animated = true; // 风车叶片独立旋转，合批时跳过
  blades.position.set(0, 18.8, 4.4);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.3, 8), M.darkWood);
  hub.rotation.x = Math.PI / 2;
  blades.add(hub);

  for (let i = 0; i < 4; i++) {
    const armG = new THREE.Group();
    armG.rotation.z = (i * Math.PI) / 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.4, 12.8, 0.32), M.darkWood);
    spar.position.y = 6.4;
    armG.add(spar);
    const sail = new THREE.Mesh(new THREE.BoxGeometry(2.4, 9.8, 0.14), M.sailWhite);
    sail.position.set(1.1, 7.2, 0.15);
    armG.add(sail);
    blades.add(armG);
  }
  g.add(blades);

  // 西侧法式白色柱廊拱门
  const colG = new THREE.Group();
  colG.position.set(-20, 0, 10);
  colG.rotation.y = 0.35;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(20, 0.9, 5.5), M.graniteSolid);
  plinth.position.y = 0.45;
  colG.add(plinth);
  for (let i = -3; i <= 3; i++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 6.2, 8), M.whiteWall);
    c.position.set(i * 2.8, 4.0, 0);
    colG.add(c);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(20.6, 1.2, 3.2), M.whiteWall);
  lintel.position.set(0, 7.6, 0);
  colG.add(lintel);
  g.add(colG);

  const label = makeLabelSprite('国际园', '法国园 · 荷兰风车花海');
  label.position.set(0, 34, 0);
  g.add(label);

  enableShadows(g);
  return { group: g, blades, clearRadius: 34 };
}

/** D 岛 · 生态湿地岛（待卫星/实测补点；占位 -866, -781，生态湿塘、亲水木栈道与木构观鸟塔） */
function buildWetlandIsland(x, z, M) {
  const g = new THREE.Group();
  g.position.set(x, 1.0, z);

  // 生态湿地浅滩水塘
  for (const [px, pz, r] of [[-26, 6, 26], [30, -8, 22]]) {
    const marsh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.18, 24), M.poolWater);
    marsh.position.set(px, 0.12, pz);
    g.add(marsh);
  }

  // 贯穿湿地的亲水原木栈道
  const walk1 = new THREE.Mesh(new THREE.BoxGeometry(92, 0.36, 4.2), M.warmWood);
  walk1.position.set(0, 0.52, 0);
  walk1.rotation.y = -0.14;
  g.add(walk1);

  const deck = new THREE.Mesh(new THREE.CylinderGeometry(11, 11.5, 0.5, 12), M.warmWood);
  deck.position.set(0, 0.65, 0);
  g.add(deck);

  // 双层木构生态观鸟亭
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 11.5, 6), M.warmWood);
    col.position.set(Math.sin(a) * 5.2, 6.2, Math.cos(a) * 5.2);
    g.add(col);
  }
  const midFloor = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 6.8, 0.45, 6), M.warmWood);
  midFloor.position.y = 6.2;
  g.add(midFloor);
  const roof = makeCurvedPolygonalRoof(0.3, 8.8, 4.2, 6, M.slateRoof, M.darkWood, M.gold);
  roof.position.y = 11.6;
  g.add(roof);

  const label = makeLabelSprite('生态湿地岛', 'D岛 · 湿地栈道观鸟亭');
  label.position.set(0, 26, 0);
  g.add(label);

  enableShadows(g);
  return { group: g, clearRadius: 34 };
}

/* ========================================================================
 * 7. 实景多拱白石桥群（仿园博苑「蕴珍桥 / 皓月桥」：弧形石拱洞 + 白石望柱栏杆 + 暖光桥灯）
 * ======================================================================== */
function makeStoneArchSegmentGeometry() {
  // 侧面弧形拱洞几何（宽 1 单位沿 Z 轴跨度、高 4.4 单位、厚 1 单位沿 X 轴）
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(-0.5, 1.0);
  shape.lineTo(0.5, 1.0);
  shape.lineTo(0.5, 0);
  shape.lineTo(0.38, 0);
  shape.absarc(0, 0, 0.38, 0, Math.PI, false);
  shape.lineTo(-0.5, 0);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.0, bevelEnabled: false, curveSegments: 10 });
  geo.translate(0, 0, -0.5);
  geo.rotateY(Math.PI / 2); // 让跨度沿 Z 轴、厚度沿 X 轴
  return geo;
}

function buildParkBridges(park, M) {
  const g = new THREE.Group();
  const isHighway = (kind) => kind === 'trunk' || kind === 'motorway' || kind === 'primary';
  const nearBridges = park.roads.filter(
    (r) => r.bridge && r.pts.length >= 2 && r.pts.some(([x, z]) => x > -1550 && x < 1150 && z > -1450 && z < 1350)
  );
  const scenicBridges = nearBridges.filter((r) => !isHighway(r.kind));
  const highwayBridges = nearBridges.filter((r) => isHighway(r.kind));

  const archMatrices = [];
  const deckMatrices = [];
  const railMatrices = [];
  const postMatrices = [];
  const lampMatrices = [];
  const hwDeckMatrices = [];
  const hwPierMatrices = [];
  const dummy = new THREE.Object3D();

  // 1. 园内真实景观石拱桥（蕴珍桥、空明桥、清远桥、皓洁桥、南门桥、北门桥等）
  for (const r of scenicBridges) {
    const bw = Math.max(4.4, Math.min(r.w, 10.5));
    const deckY = 4.4;

    for (let i = 0; i < r.pts.length - 1; i++) {
      const [x1, z1] = r.pts[i];
      const [x2, z2] = r.pts[i + 1];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 6) continue;

      const ang = Math.atan2(dx, dz);
      const nx = -dz / len;
      const nz = dx / len;

      dummy.position.set((x1 + x2) * 0.5, deckY - 0.25, (z1 + z2) * 0.5);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(bw + 0.9, 0.55, len + 0.6);
      dummy.updateMatrix();
      deckMatrices.push(dummy.matrix.clone());

      for (const s of [-1, 1]) {
        const ox = nx * (bw * 0.5 + 0.18) * s;
        const oz = nz * (bw * 0.5 + 0.18) * s;
        dummy.position.set((x1 + x2) * 0.5 + ox, deckY + 0.68, (z1 + z2) * 0.5 + oz);
        dummy.rotation.set(0, ang, 0);
        dummy.scale.set(0.42, 1.15, len + 0.3);
        dummy.updateMatrix();
        railMatrices.push(dummy.matrix.clone());
      }

      const archSpan = 18;
      const numArches = Math.max(1, Math.round(len / archSpan));
      const actualSpan = len / numArches;
      for (let k = 0; k < numArches; k++) {
        const t = (k + 0.5) / numArches;
        const ax = x1 + dx * t;
        const az = z1 + dz * t;
        dummy.position.set(ax, 0.0, az);
        dummy.rotation.set(0, ang, 0);
        dummy.scale.set(bw * 0.94, deckY - 0.3, actualSpan);
        dummy.updateMatrix();
        archMatrices.push(dummy.matrix.clone());
      }

      const postStep = 14;
      const posts = Math.max(1, Math.floor(len / postStep));
      for (let k = 0; k <= posts; k++) {
        const t = k / Math.max(1, posts);
        const px = x1 + dx * t;
        const pz = z1 + dz * t;
        for (const s of [-1, 1]) {
          const lx = px + nx * (bw * 0.5 + 0.2) * s;
          const lz = pz + nz * (bw * 0.5 + 0.2) * s;
          dummy.position.set(lx, deckY + 0.95, lz);
          dummy.rotation.set(0, ang, 0);
          dummy.scale.set(0.58, 1.8, 0.58);
          dummy.updateMatrix();
          postMatrices.push(dummy.matrix.clone());

          if (k % 2 === 0) {
            dummy.position.set(lx, deckY + 2.15, lz);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(0.54, 0.54, 0.54);
            dummy.updateMatrix();
            lampMatrices.push(dummy.matrix.clone());
          }
        }
      }
    }
  }

  // 2. 外围城市快速路高架（如杏滨路/杏前路，现代灰混凝土桥墩，不挂古风灯笼）
  for (const r of highwayBridges) {
    const bw = Math.max(10, Math.min(r.w, 15));
    const deckY = 4.4;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [x1, z1] = r.pts[i];
      const [x2, z2] = r.pts[i + 1];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 6) continue;
      const ang = Math.atan2(dx, dz);
      dummy.position.set((x1 + x2) * 0.5, deckY - 0.45, (z1 + z2) * 0.5);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(bw, 0.95, len + 0.5);
      dummy.updateMatrix();
      hwDeckMatrices.push(dummy.matrix.clone());

      const piers = Math.max(1, Math.floor(len / 34));
      for (let k = 1; k <= piers; k++) {
        const t = k / (piers + 1);
        dummy.position.set(x1 + dx * t, 2.0, z1 + dz * t);
        dummy.rotation.set(0, ang, 0);
        dummy.scale.set(bw * 0.58, 4.4, 2.2);
        dummy.updateMatrix();
        hwPierMatrices.push(dummy.matrix.clone());
      }
    }
  }

  const makeInst = (geo, mat, mats, cast = true) => {
    if (!mats.length) return;
    const inst = new THREE.InstancedMesh(geo, mat, mats.length);
    inst.frustumCulled = false;
    inst.castShadow = cast;
    inst.receiveShadow = true;
    mats.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    g.add(inst);
  };

  makeInst(makeStoneArchSegmentGeometry(), M.graniteDark, archMatrices, true);
  makeInst(new THREE.BoxGeometry(1, 1, 1), M.granite, deckMatrices, true);
  makeInst(new THREE.BoxGeometry(1, 1, 1), M.graniteSolid, railMatrices, true);
  makeInst(new THREE.BoxGeometry(1, 1, 1), M.graniteSolid, postMatrices, true);
  makeInst(new THREE.SphereGeometry(1, 6, 6), M.lanternGlow, lampMatrices, false);
  makeInst(new THREE.BoxGeometry(1, 1, 1), M.graniteTrim, hwDeckMatrices, false);
  makeInst(new THREE.BoxGeometry(1, 1, 1), M.graniteDark, hwPierMatrices, false);

  // 为 4 座实测跨岛名桥添加高空识别字标
  const namedBridges = [
    ['蕴珍桥', '西一门 → 主展岛', 351, 922],
    ['空明桥', '主展岛 → 温泉岛', 58, 232],
    ['清远桥', '温泉岛 → 闽台岛', 40, -449],
    ['皓洁桥', '闽台岛 → 教育岛', -191, -676],
  ];
  for (const [name, sub, bx, bz] of namedBridges) {
    const lbl = makeLabelSprite(name, sub);
    lbl.position.set(bx, 18, bz);
    g.add(lbl);
  }

  return g;
}

/* ========================================================================
 * 统一入口（全部按 Apple Maps 混合卫星图 + OSM 实测校准坐标装配）
 * ======================================================================== */
export function buildParkLandmarks(root, park) {
  activeLandmarkLabels = [];
  const M = createMaterialBank();
  const clearZones = [];
  const pads = [];
  const hills = [];

  // 本地坐标锚点（由卫星图 + 高德/OSM POI 核实经纬度投影，原点 LAT0=24.5820, LON0=118.0665）
  const anchor = (name, fallback) => park.landmarks.find((l) => l.name === name) || fallback;
  const anchorType = (type, fallback) => park.landmarks.find((l) => l.type === type) || fallback;

  // 1. 杏林阁（闽台岛）55, -572（以月光环相对真实方位/距离推算）
  const xinglinData = anchor('杏林阁', { x: 55, z: -572 });
  const xinglin = buildXinglinPavilion(xinglinData.x, xinglinData.z, M);
  root.add(xinglin.group);
  clearZones.push({ x: xinglinData.x, z: xinglinData.z, r: xinglin.clearRadius });
  pads.push(xinglin.pad);
  hills.push(xinglin.hill);

  // 2. 月光环（教育岛东北岸外海域）-155, -942 + 亲水观月栈桥接岸（岸点 -157, -878）
  const moonData = anchorType('moonring', { x: -155, z: -942, h: 32, r: 24 });
  const moonring = buildMoonRing(moonData.x, moonData.z, moonData.h, moonData.r, M);
  root.add(moonring.group);
  root.add(moonring.jettyGroup);
  clearZones.push({ x: moonData.x, z: moonData.z, r: moonring.clearRadius });
  clearZones.push(...moonring.pads.map((p) => ({ x: p.x, z: p.z, r: 22 })));
  pads.push(...moonring.pads);

  // 北岸圆月观月广场 (-508, -1180)：教育岛北端临水观景平台，正对海上月光环
  {
    const plazaG = new THREE.Group();
    plazaG.position.set(-508, 1.0, -1180);
    const plazaMat = M.makePlazaMat(56, 40, 0xd8d2c4, 4.8);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(56, 0.9, 40), plazaMat);
    slab.position.y = 0.45;
    plazaG.add(slab);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(56, 1.05, 1.2), M.graniteTrim);
    rim.position.set(0, 0.9, -20);
    plazaG.add(rim);
    const plazaLbl = makeLabelSprite('圆月广场', '北岸观月平台 · 正对月光环');
    plazaLbl.position.set(0, 22, 0);
    plazaG.add(plazaLbl);
    root.add(plazaG);
    clearZones.push({ x: -508, z: -1180, r: 34 });
    pads.push({ x: -508, z: -1180, r: 28, y: 1.9 });
  }

  // 3. 主展览馆 356, 764 + 园博广场 372, 856 + 音乐喷泉 270, 753
  const hallData = anchorType('hall', { x: 356, z: 764 });
  const mainHall = buildMainExhibitionHall(hallData.x, hallData.z, M);
  root.add(mainHall.group);
  clearZones.push({ x: hallData.x, z: hallData.z, r: mainHall.clearRadius });
  clearZones.push({ x: 372, z: 856, r: 44 });
  clearZones.push({ x: 270, z: 753, r: 24 });
  pads.push(mainHall.pad);

  // 4. 南门迎宾牌楼 350, 1094（对齐真实南门桥轴线）；起跑点 358, 1142
  const southGate = buildSouthGateArch(350, 1094, M, 0.23);
  root.add(southGate.group);
  clearZones.push({ x: 350, z: 1094, r: southGate.clearRadius });
  clearZones.push({ x: 372, z: 856, r: 30 });

  // 5. 主展岛内部分区名园：江南园 / 岭南园&东码头 / 北方园（仍在主展岛多边形内）
  const themeGardens = buildMainIslandThemeGardens(M);
  root.add(themeGardens.group);
  clearZones.push(...themeGardens.clearZones);
  pads.push(...themeGardens.pads);
  hills.push(...themeGardens.hills);

  // 6. 国际园（主展岛西北）70, 130：荷兰旋转风车 + 欧式柱廊 + 花海
  const intlData = anchor('国际园', { x: 70, z: 130 });
  const intlGarden = buildInternationalGarden(intlData.x, intlData.z, M);
  root.add(intlGarden.group);
  clearZones.push({ x: intlData.x, z: intlData.z, r: intlGarden.clearRadius });

  // 7. 民族风情园（主展岛东半岛）493, 266
  const ethnicData = anchor('民族风情园', { x: 493, z: 266 });
  const ethnic = buildEthnicGarden(ethnicData.x, ethnicData.z, M);
  root.add(ethnic.group);
  clearZones.push({ x: ethnicData.x, z: ethnicData.z, r: ethnic.clearRadius });
  hills.push(...ethnic.hills);
  pads.push(...ethnic.pads);

  // 8. 中华教育岛 · 杏林书院 -438, -781 & 儿童乐园 -660, -760
  const eduData = anchor('杏林书院', { x: -438, z: -781 });
  const edu = buildEducationPavilion(eduData.x, eduData.z, M);
  root.add(edu.group);
  clearZones.push({ x: eduData.x, z: eduData.z, r: edu.clearRadius });
  pads.push(edu.pad);

  // 教育岛中轴广场 / 名校展区牌坊 / 雕像群 / 状元游街雕塑
  const eduSites = buildEducationIslandSites(M);
  root.add(eduSites.group);
  clearZones.push(...eduSites.clearZones);

  const kids = buildChildrenPark(-660, -760, M);
  root.add(kids.group);
  clearZones.push({ x: -660, z: -760, r: kids.clearRadius });

  // 9. 海洋岛 · 四季花海丘陵 284, -1025 + 滨海金色沙滩 490, -862
  const oceanData = anchor('海洋岛花海', { x: 284, z: -1025 });
  const ocean = buildOceanLandmark(oceanData.x, oceanData.z, M);
  root.add(ocean.group);
  clearZones.push({ x: oceanData.x, z: oceanData.z, r: ocean.clearRadius });
  clearZones.push(...ocean.extraClearZones);
  hills.push(ocean.hill);
  pads.push(ocean.pad);

  // 10. 温泉岛 · 滨水汤屋群 25, -327
  const hotData = anchor('温泉岛汤屋', { x: 25, z: -327 });
  const hotspring = buildHotSpringPavilion(hotData.x, hotData.z, M);
  root.add(hotspring.group);
  clearZones.push({ x: hotData.x, z: hotData.z, r: hotspring.clearRadius });
  pads.push(hotspring.pad);

  // 11. 闽台岛 · 闽南红砖古厝聚落（围绕杏林阁布置）
  const village = buildMinnanVillage(xinglinData.x, xinglinData.z, M);
  root.add(village.group);
  clearZones.push(...village.clearZones);

  // 12. D 岛 · 生态湿地岛（待卫星/实测补点；占位 -866, -781）
  const wetData = anchor('生态湿地岛', { x: -866, z: -781 });
  const wetland = buildWetlandIsland(wetData.x, wetData.z, M);
  root.add(wetland.group);
  clearZones.push({ x: wetData.x, z: wetData.z, r: wetland.clearRadius });

  // 13. 跨岛名桥群 + 外围高架
  const bridges = buildParkBridges(park, M);
  root.add(bridges);

  // 14. 景点快速移动目录（100% 对齐当前实景坐标，供左侧下拉栏与俯瞰地图复用）
  const spots = [
    // 核心地标
    { id: 'south-gate', group: '核心地标', name: '南门迎宾牌楼', sub: '主展岛南门起点', x: 358, z: 1142, lookX: 350, lookZ: 1094, overviewH: 260 },
    { id: 'plaza', group: '核心地标', name: '主展览馆 · 园博广场', sub: '嘉庚风貌主展区', x: hallData.x, z: hallData.z + 92, lookX: hallData.x, lookZ: hallData.z, overviewH: 300 },
    { id: 'fountain', group: '核心地标', name: '音乐喷泉广场', sub: '主展馆西侧水景', x: 270, z: 785, lookX: 270, lookZ: 753, overviewH: 220 },
    { id: 'xinglin', group: '核心地标', name: '杏林阁（七层古阁）', sub: '闽台岛核心地标', x: xinglinData.x, z: xinglinData.z + 52, lookX: xinglinData.x, lookZ: xinglinData.z, overviewH: 280 },
    { id: 'moonring', group: '核心地标', name: '月光环（观月栈台）', sub: '教育岛北岸水上', x: -157, z: -878, lookX: moonData.x, lookZ: moonData.z, overviewH: 260 },
    { id: 'moonsquare', group: '核心地标', name: '北岸圆月广场', sub: '隔海远眺月光环', x: -508, z: -1180, lookX: moonData.x, lookZ: moonData.z, overviewH: 360 },
    // 主展岛名园
    { id: 'jiangnan', group: '主展岛名园', name: '江南园区 · 水街曲桥', sub: '粉墙黛瓦荷塘', x: 215, z: 442, lookX: 215, lookZ: 405, overviewH: 240 },
    { id: 'lingnan', group: '主展岛名园', name: '岭南园 · 东码头', sub: '广府庭院亲水栈桥', x: 500, z: 536, lookX: 500, lookZ: 504, overviewH: 260 },
    { id: 'ethnic', group: '主展岛名园', name: '民族风情园 · 情人谷', sub: '东半岛鼓楼花谷', x: ethnicData.x, z: ethnicData.z + 44, lookX: ethnicData.x, lookZ: ethnicData.z, overviewH: 260 },
    { id: 'north', group: '主展岛名园', name: '北方园区 · 沈阳园', sub: '微丘皇家园林', x: 258, z: 172, lookX: 258, lookZ: 126, overviewH: 260 },
    { id: 'intl', group: '主展岛名园', name: '国际园 · 荷兰风车', sub: '欧式柱廊与花海', x: intlData.x, z: intlData.z + 42, lookX: intlData.x, lookZ: intlData.z, overviewH: 260 },
    // 离岛与湿地
    { id: 'hotspring', group: '离岛与湿地', name: '温泉岛 · 滨水汤屋', sub: '唐风汤馆与露天汤池', x: hotData.x, z: hotData.z + 26, lookX: hotData.x, lookZ: hotData.z, overviewH: 260 },
    { id: 'minnan', group: '离岛与湿地', name: '闽台岛 · 红砖古厝群', sub: '闽南燕尾脊聚落', x: xinglinData.x + 155, z: xinglinData.z + 65, lookX: xinglinData.x + 155, lookZ: xinglinData.z + 20, overviewH: 280 },
    { id: 'ocean-flower', group: '离岛与湿地', name: '海洋岛 · 四季花海', sub: '立体起伏花海丘顶', x: oceanData.x, z: oceanData.z, lookX: oceanData.x, lookZ: oceanData.z - 40, overviewH: 320 },
    { id: 'ocean-beach', group: '离岛与湿地', name: '海洋岛 · 滨海沙滩', sub: '东南金色亲水沙滩', x: oceanData.x + 195, z: oceanData.z + 155, lookX: oceanData.x + 210, lookZ: oceanData.z + 170, overviewH: 260 },
    { id: 'academy', group: '离岛与湿地', name: '中华教育岛 · 杏林书院', sub: '国学书院回廊', x: eduData.x, z: eduData.z + 28, lookX: eduData.x, lookZ: eduData.z, overviewH: 260 },
    { id: 'edu-plaza', group: '离岛与湿地', name: '教育岛 · 圣贤广场', sub: '中轴先贤纪念台', x: -150, z: -600, lookX: -150, lookZ: -620, overviewH: 240 },
    { id: 'edu-gate', group: '离岛与湿地', name: '教育岛 · 名校展区牌坊', sub: '中轴北段石牌坊', x: -220, z: -578, lookX: -220, lookZ: -560, overviewH: 240 },
    { id: 'edu-statues', group: '离岛与湿地', name: '教育岛 · 名人雕像群', sub: '老子 · 张之洞 · 蔡元培', x: -300, z: -680, lookX: -300, lookZ: -700, overviewH: 240 },
    { id: 'kids', group: '离岛与湿地', name: '教育岛 · 儿童乐园', sub: '亲子沙坑与遮阳棚', x: -660, z: -736, lookX: -660, lookZ: -760, overviewH: 240 },
    { id: 'wetland', group: '离岛与湿地', name: 'D 岛 · 生态湿地岛', sub: '湿地栈道观鸟亭', x: wetData.x, z: wetData.z + 36, lookX: wetData.x, lookZ: wetData.z, overviewH: 300 },
  ];

  const labelSprites = activeLandmarkLabels.slice();
  const tmpLabelPos = new THREE.Vector3();

  return {
    moonring,
    clearZones,
    pads,
    hills,
    spots,
    materials: M,
    update(dt, camera) {
      if (intlGarden.blades) intlGarden.blades.rotation.z -= dt * 0.55;
      if (camera) {
        // 地面低空视角隐藏远处地标字标（避免从屋檐/牌楼后切出半个字），升空或俯瞰时平滑淡入并按距离自适应大小
        const altAlpha = Math.max(0, Math.min(1, (camera.position.y - 16) / 16));
        const isHighOverview = camera.position.y > 140;
        const fadeStart = isHighOverview ? 2600 : 1200;
        const fadeSpan = isHighOverview ? 2600 : 1400;
        for (let i = 0; i < labelSprites.length; i++) {
          const sp = labelSprites[i];
          if (altAlpha <= 0.01) {
            sp.visible = false;
            continue;
          }
          sp.getWorldPosition(tmpLabelPos);
          const dist = camera.position.distanceTo(tmpLabelPos);
          const distAlpha = 1 - Math.max(0, Math.min(1, (dist - fadeStart) / fadeSpan));
          const op = altAlpha * distAlpha * 0.92;
          sp.visible = op > 0.02;
          sp.material.opacity = op;
          if (sp.visible) {
            const s = isHighOverview ? Math.max(1.0, Math.min(3.4, dist / 460)) : 1.0;
            sp.scale.set(48 * s, 13.5 * s, 1);
          }
        }
      }
    },
    setNightGlow(factor) {
      M.warmGlow.emissiveIntensity = 0.24 + factor * 1.45;
      M.lanternGlow.emissiveIntensity = 0.14 + factor * 2.1;
      M.poolWater.emissiveIntensity = 0.16 + factor * 0.68;
    },
  };
}
