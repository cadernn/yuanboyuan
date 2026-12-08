import * as THREE from 'three';

/**
 * 表面真实感工具集（消除"塑料感"的核心模块）
 *
 * 塑料感的数学原因：MeshStandardMaterial 的 roughness 是常量、没有法线扰动、
 * 颜色是纯色 → 表面在几何上"完美光滑且均匀"，任何光源打上去都是教科书渐变，
 * 人眼立刻判为 CG。
 *
 * 真实材质具备三件事，本模块逐一补齐：
 * 1. 粗糙度有空间起伏（同一表面有的地方更亮更油、有的地方更哑）
 * 2. 微观法线扰动（砂粒、石材麻点、木纹、布纹）
 * 3. 接触污渍（贴地处积灰发暗、大面色块有宏观脏污与被日光洗白的差异）
 */

/* ---------------- 确定性值噪声 / fbm（可复现，不用 Math.random） ---------------- */
function hash2(x, y) {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return ((h >>> 0) % 100000) / 100000;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const v00 = hash2(xi, yi);
  const v10 = hash2(xi + 1, yi);
  const v01 = hash2(xi, yi + 1);
  const v11 = hash2(xi + 1, yi + 1);
  const a = v00 + (v10 - v00) * xf;
  const b = v01 + (v11 - v01) * xf;
  return a + (b - a) * yf;
}

function fbm(x, y, octaves = 4, lacunarity = 2.03, gain = 0.5) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let fx = x;
  let fy = y;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(fx, fy) * amp;
    norm += amp;
    amp *= gain;
    fx *= lacunarity;
    fy *= lacunarity;
  }
  return sum / norm;
}

/* ---------------- 灰度贴图生成（DataTexture，无 DOM 依赖，SSR/无头环境都能跑） ---------------- */
function makeGrayscaleTexture(size, sample, { repeat = [1, 1], name = 'detail' } = {}) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = Math.max(0, Math.min(255, Math.round(sample(x / size, y / size) * 255)));
      const i = (y * size + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.name = name;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 粗糙度斑块贴图：低频大斑（油光/干涩的分区）+ 高频细粒（砂粒、石粒）
 * 输出 0.55~1.0 的灰度，材质 roughness=1.0 时即等于"真实粗糙度场"
 */
function makeRoughnessTexture(size = 256, { repeat = [4, 4] } = {}) {
  return makeGrayscaleTexture(
    size,
    (u, v) => {
      const blotch = fbm(u * 5.2, v * 5.2, 4);
      const grain = fbm(u * 34, v * 34, 2);
      // 大斑主导明暗，细粒只做轻微扰动
      const value = 0.62 + blotch * 0.34 + (grain - 0.5) * 0.1;
      return Math.min(1, Math.max(0.35, value));
    },
    { repeat, name: 'roughness-noise' }
  );
}

/** 凹凸贴图：中频颗粒 + 少量线条，用于石材麻点 / 木纹 / 布纹 */
function makeBumpTexture(size = 256, { repeat = [4, 4], lineScale = 0 } = {}) {
  return makeGrayscaleTexture(
    size,
    (u, v) => {
      const grain = fbm(u * 46, v * 46, 3);
      const mid = fbm(u * 13, v * 13, 3);
      let value = grain * 0.55 + mid * 0.45;
      if (lineScale > 0) {
        // 竖向纤维/木纹/砖缝质感
        const fiber = Math.sin(u * lineScale * Math.PI * 2 + mid * 3.2) * 0.5 + 0.5;
        value = value * 0.72 + fiber * 0.28;
      }
      return value;
    },
    { repeat, name: 'bump-noise' }
  );
}

/** 树冠/灌木叶簇斑驳贴图（深绿底 + 亮叶簇 + 暗缝隙），与顶点色相乘 */
function makeLeafTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const clump = fbm(u * 9, v * 9, 4);
      const leaf = fbm(u * 30, v * 30, 2);
      const crev = fbm(u * 62, v * 62, 2);
      // 以 1.0 为基准做 ±20% 的明暗起伏（均值≈1，不会把树冠整体压黑）
      const bright = 1.0 + (clump - 0.5) * 0.34 + (leaf - 0.5) * 0.2 - (crev - 0.5) * 0.14;
      const i = (y * size + x) * 4;
      data[i] = Math.min(255, Math.round(255 * Math.min(1, bright * 1.04)));
      data[i + 1] = Math.min(255, Math.round(255 * Math.min(1, bright * 1.03)));
      data[i + 2] = Math.min(255, Math.round(255 * Math.min(1, bright * 0.9)));
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/* ---------------- 纹理缓存：同 repeat 共享一张贴图，控制显存 ---------------- */
const texCache = new Map();

function cachedTexture(kind, repeatX, repeatY, opts = {}) {
  const key = `${kind}|${repeatX}|${repeatY}|${opts.lineScale || 0}`;
  let tex = texCache.get(key);
  if (tex) return tex;
  const repeat = [repeatX, repeatY];
  if (kind === 'rough') tex = makeRoughnessTexture(256, { repeat });
  else if (kind === 'bump') tex = makeBumpTexture(256, { repeat, lineScale: opts.lineScale || 0 });
  else tex = makeLeafTexture(256);
  texCache.set(key, tex);
  return tex;
}

/* ---------------- 世界空间污渍/贴地积灰 着色器注入 ---------------- */
const grimeQueue = new WeakSet();

/**
 * 给材质注入两件事（一次编译，长期生效）：
 * 1. 世界空间宏观脏污：同一面大色块不再是一整片纯色（消除"色卡塑料块"）
 * 2. 贴地积灰：距地 0~dirtHeight 米内向下渐变变暗并偏冷（物体"落地"、不再像悬浮积木）
 */
export function injectWorldGrime(material, opts = {}) {
  if (grimeQueue.has(material)) return material;
  grimeQueue.add(material);

  const groundY = opts.groundY ?? 1.0;
  const dirtHeight = opts.dirtHeight ?? 2.2;
  const dirtStrength = opts.dirtStrength ?? 0.34;
  const grimeStrength = opts.grimeStrength ?? 0.09;
  const grimeScale = opts.grimeScale ?? 0.055;

  const key = `grime-${groundY}-${dirtHeight}-${dirtStrength}-${grimeStrength}-${grimeScale}`;

  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrimeWorld;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 grimeLocal = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          grimeLocal = instanceMatrix * grimeLocal;
        #endif
        vGrimeWorld = (modelMatrix * grimeLocal).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vGrimeWorld;
        float grimeHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float grimeNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = grimeHash(i);
          float b = grimeHash(i + vec2(1.0, 0.0));
          float c = grimeHash(i + vec2(0.0, 1.0));
          float d = grimeHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          // 1) 贴地积灰：越接近地面越暗、越偏冷（雨天/草坪回溅的真实痕迹）
          float heightAbove = vGrimeWorld.y - ${groundY.toFixed(2)};
          float dirt = (1.0 - smoothstep(0.0, ${dirtHeight.toFixed(2)}, abs(heightAbove)))
                     * step(-0.6, heightAbove) * ${dirtStrength.toFixed(3)};
          vec3 dirtColor = vec3(0.63, 0.66, 0.62);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * dirtColor, dirt);

          // 2) 世界空间宏观脏污：低频斑块让纯色面不再均匀
          float g1 = grimeNoise(vGrimeWorld.xz * ${grimeScale.toFixed(4)} + vGrimeWorld.y * 0.07);
          float g2 = grimeNoise(vGrimeWorld.xz * ${(grimeScale * 4.7).toFixed(4)});
          float grime = (g1 * 0.65 + g2 * 0.35 - 0.5) * ${(grimeStrength * 2).toFixed(4)};
          diffuseColor.rgb *= 1.0 + grime;
          // 3) 污渍整体略降饱和度，避免"高纯度塑料色"
          float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum), ${Math.min(0.5, grimeStrength * 1.6).toFixed(3)});
        }`
      );
  };
  material.customProgramCacheKey = () => key;
  material.needsUpdate = true;
  return material;
}

/**
 * 一次性给材质补齐"真实表面三件套"：粗糙度起伏 + 微观凹凸 + 世界脏污
 * @param {THREE.MeshStandardMaterial} material
 * @param {{repeat?:[number,number], bumpScale?:number, roughBoost?:number, lineScale?:number,
 *          groundY?:number, dirtHeight?:number, dirtStrength?:number, grimeStrength?:number}} opts
 */
export function enhanceSurface(material, opts = {}) {
  if (!material || !material.isMeshStandardMaterial) return material;
  if (material.userData.surfaceEnhanced) return material;
  material.userData.surfaceEnhanced = true;

  const [rx, ry] = opts.repeat || [4, 4];
  const bumpScale = opts.bumpScale ?? 0.05;

  if (!material.roughnessMap) {
    material.roughnessMap = cachedTexture('rough', rx, ry);
    // 原 roughness 作为整体哑光基准，贴图在其上做空间扰动
    material.roughness = Math.min(1, (material.roughness ?? 1) * 1.02);
  }
  if (!material.bumpMap && !material.normalMap) {
    material.bumpMap = cachedTexture('bump', rx, ry, { lineScale: opts.lineScale || 0 });
    material.bumpScale = bumpScale;
  }

  injectWorldGrime(material, {
    groundY: opts.groundY ?? 1.0,
    dirtHeight: opts.dirtHeight ?? 2.2,
    dirtStrength: opts.dirtStrength ?? 0.32,
    grimeStrength: opts.grimeStrength ?? 0.075,
    grimeScale: opts.grimeScale ?? 0.055,
  });

  material.needsUpdate = true;
  return material;
}

/**
 * 植被补光（关键）：低模树冠的背光面/底面在物理光照下会变成一团近黑纸板。
 * 真实叶片是半透明的，背光面会透出叶绿与天光。这里注入一项与朝向无关的
 * 漫反射自发光项来模拟次表面透射 + 叶间多次散射，成本几乎为零。
 */
export function applyFoliageLighting(material, amount = 0.26) {
  if (!material || material.userData.foliageLighting) return material;
  material.userData.foliageLighting = true;
  const key = `foliage-fill-${amount.toFixed(3)}`;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      // 叶片透射 + 叶间散射的伪造项（不受法线朝向影响，消灭"黑纸板"）
      reflectedLight.indirectDiffuse += diffuseColor.rgb * ${amount.toFixed(3)};`
    );
  };
  material.customProgramCacheKey = () => key + '|' + (material.userData.surfaceKey || '');
  material.needsUpdate = true;
  return material;
}

/** 树冠材质：贴一张叶簇斑驳贴图，与顶点色 / 实例色相乘 */
export function applyLeafTexture(material, repeat = 2) {
  if (!material) return material;
  if (!material.map) {
    const tex = cachedTexture('leaf', repeat, repeat);
    material.map = tex;
  }
  material.roughnessMap = cachedTexture('rough', repeat * 2, repeat * 2);
  material.roughness = 1.0;
  material.bumpMap = cachedTexture('bump', repeat * 2, repeat * 2);
  material.bumpScale = 0.02;
  material.needsUpdate = true;
  applyFoliageLighting(material, 0.3);
  return material;
}

/** 角色材质：布料/毛发的细微粗糙度起伏（让 Q 版角色不再像吹塑玩具） */
/**
 * 角色轮廓光（Rim Light）：在菲涅尔边缘补一圈柔光。
 * 这是"实物打光"与"塑料渲染"最直接的差别——手办/玩偶摄影一定会打轮廓光，
 * 否则背光面就是一块死黑剪影。
 */
export function applyCharacterRim(material, { strength = 0.22, tint = [1.0, 0.96, 0.9] } = {}) {
  if (!material || material.userData.characterRim) return material;
  material.userData.characterRim = true;
  const key = `char-rim-${strength}`;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      {
        vec3 viewDir = normalize(vViewPosition);
        float rimDot = 1.0 - abs(dot(normalize(normal), viewDir));
        float rim = pow(clamp(rimDot, 0.0, 1.0), 3.2);
        reflectedLight.directSpecular += vec3(${tint[0].toFixed(3)}, ${tint[1].toFixed(3)}, ${tint[2].toFixed(3)}) * rim * ${strength.toFixed(3)};
      }`
    );
  };
  material.customProgramCacheKey = () => key;
  material.needsUpdate = true;
  return material;
}

/**
 * 角色材质统一处理：微观粗糙度 + 布料凹凸 + 微弱自发光填充 + 轮廓光
 */
export function applyCharacterDetail(material, { fabric = true, fill = 0.14 } = {}) {
  if (!material || !material.isMeshStandardMaterial) return material;
  if (material.userData.surfaceEnhanced) return material;
  material.userData.surfaceEnhanced = true;
  // 只有布料给凹凸：皮肤/头发给凹凸会在球面上形成难看的花斑
  material.roughnessMap = cachedTexture('rough', 3, 3);
  if (fabric) {
    material.bumpMap = cachedTexture('bump', 7, 7);
    material.bumpScale = 0.012;
  }
  // 极轻的自发光"填充"：让角色背光面不至于塌成纯黑剪影（也是手办/黏土玩偶的观感）
  if (!material.emissive) material.emissive = new THREE.Color(0x000000);
  material.emissive.copy(material.color || new THREE.Color(0xffffff)).multiplyScalar(fill);
  material.emissiveIntensity = 1;
  applyCharacterRim(material, { strength: 0.2 });
  material.needsUpdate = true;
  return material;
}

export const detailTextures = {
  leaf: (repeat = 2) => cachedTexture('leaf', repeat, repeat),
  roughness: (rx = 4, ry = 4) => cachedTexture('rough', rx, ry),
  bump: (rx = 4, ry = 4) => cachedTexture('bump', rx, ry),
};
