import * as THREE from 'three';
import {
  buildParkLandmarks,
  makeCityFacadeTexture,
  makeCityEmissiveTexture,
  makeGranitePavingMaps,
  makeGraniteSeawallTexture,
} from './landmarks.js';
import { enhanceSurface, applyLeafTexture, injectWorldGrime, detailTextures } from './detail.js';
import { mergeStaticMeshes } from './optimize.js';
import { buildIslandForest, EDU_EXTRA_ROADS } from './forest.js';

const THEMES = {
  day: {
    name: '晴日',
    horizon: 0xcbe3f2,
    skyTop: '#1d6ec2',
    skyMid: '#72bce8',
    skyBottom: '#b8d4e0',
    fogDensity: 0.00022,
    sunDir: new THREE.Vector3(-0.48, 0.64, 0.42).normalize(),
    sunColor: 0xfff2d6,
    sunIntensity: 3.55,
    hemiSky: 0xd4efff,
    hemiGround: 0x4b633c,
    hemiIntensity: 0.46,
    ambientIntensity: 0.02,
    envIntensity: 0.5,
    waterDeep: '#083f5c',
    waterShallow: '#2a95ad',
    cloudColor: 0xffffff,
    cloudOpacity: 0.92,
    nightGlow: 0.0,
    cityEmissive: 0.0,
    starStrength: 0.0,
    post: {
      threshold: 1.2,
      bloomStrength: 0.2,
      exposure: 0.96,
      tint: 0xfdfeff,
      saturation: 1.05,
      vignette: 0.16,
      contrast: 1.26,
      split: 1.0,
    },
  },
  sunset: {
    name: '黄昏',
    horizon: 0xe0a184,
    skyTop: '#243563',
    skyMid: '#c8796d',
    skyBottom: '#61404e',
    fogDensity: 0.0003,
    sunDir: new THREE.Vector3(-0.8, 0.33, -0.32).normalize(),
    sunColor: 0xffb377,
    sunIntensity: 3.05,
    // 黄昏的关键不是"全部染红"：暖色主光 + 冷紫补光，画面才有层次
    hemiSky: 0x8e93c6,
    hemiGround: 0x2b2432,
    hemiIntensity: 0.56,
    ambientIntensity: 0.015,
    envIntensity: 0.52,
    waterDeep: '#0f2740',
    waterShallow: '#b06753',
    cloudColor: 0xffc8a2,
    cloudOpacity: 0.85,
    nightGlow: 0.68,
    cityEmissive: 0.56,
    starStrength: 0.18,
    post: {
      threshold: 0.94,
      bloomStrength: 0.38,
      exposure: 1.02,
      tint: 0xfff5ec,
      saturation: 1.08,
      vignette: 0.2,
      contrast: 1.2,
      split: 1.0,
    },
  },
  night: {
    name: '夜景',
    horizon: 0x0d1e33,
    skyTop: '#040914',
    skyMid: '#0c1d35',
    skyBottom: '#081321',
    fogDensity: 0.00036,
    sunDir: new THREE.Vector3(-0.55, 0.48, -0.5).normalize(),
    sunColor: 0x9ac8ff,
    sunIntensity: 1.55,
    hemiSky: 0x305885,
    hemiGround: 0x0e1a24,
    hemiIntensity: 0.24,
    ambientIntensity: 0.01,
    envIntensity: 0.46,
    waterDeep: '#041222',
    waterShallow: '#143f5c',
    cloudColor: 0x304863,
    cloudOpacity: 0.38,
    nightGlow: 1.0,
    cityEmissive: 1.35,
    starStrength: 1.0,
    post: {
      threshold: 0.76,
      bloomStrength: 0.52,
      exposure: 1.14,
      tint: 0xf4f8ff,
      saturation: 1.06,
      vignette: 0.24,
      contrast: 1.12,
      split: 0.75,
    },
  },
};

const COLOR = {
  // 全部压向"苔绿/橄榄绿"：真实亚热带草地在日光下不会发出荧光绿
  land: '#6d8264',
  pond: '#2a7f92',
  grass: '#6d8d52',
  forest: '#4c6b42',
  park: '#6f9152',
};

/* ---------------- 几何工具 ---------------- */
function shapeFromPoly(poly) {
  const s = new THREE.Shape();
  for (let i = 0; i < poly.length; i++) {
    const [x, z] = poly[i];
    if (i === 0) s.moveTo(x, -z);
    else s.lineTo(x, -z);
  }
  s.closePath();
  return s;
}

function flatPolygon(poly, y, material, uvScale = 0) {
  const geo = new THREE.ShapeGeometry(shapeFromPoly(poly));
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y, 0);
  if (uvScale > 0) {
    const p = geo.attributes.position;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = p.getX(i) / uvScale;
      uv[i * 2 + 1] = p.getZ(i) / uvScale;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

function solidIsland(poly, topY, bottomY, topMat, sideMat) {
  const geo = new THREE.ExtrudeGeometry(shapeFromPoly(poly), {
    depth: topY - bottomY,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bottomY, 0);

  // 为顶面草坪与侧面花岗岩驳岸生成规范的世界空间 UV（杜绝纹理拉伸）
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const ny = n.getY(i);
    if (Math.abs(ny) > 0.5) {
      uv[i * 2] = x / 16;
      uv[i * 2 + 1] = z / 16;
    } else {
      uv[i * 2] = (x + z) / 14;
      uv[i * 2 + 1] = (y - bottomY) / 6;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

  const mesh = new THREE.Mesh(geo, [topMat, sideMat]);
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

/** 合并几何体并烘焙柔和垂向假 AO 顶点色（顶部受光偏亮、冠底偏暗，立体感立现！） */
function mergeStylizedFoliage(list, aoMinY, aoMaxY) {
  let totalVerts = 0;
  const nonIndexed = list.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of nonIndexed) totalVerts += g.attributes.position.count;

  const pos = new Float32Array(totalVerts * 3);
  const nor = new Float32Array(totalVerts * 3);
  const col = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const span = Math.max(0.01, aoMaxY - aoMinY);

  let offset = 0;
  for (const g of nonIndexed) {
    g.computeVertexNormals();
    const gp = g.attributes.position;
    const gn = g.attributes.normal;
    pos.set(gp.array, offset * 3);
    nor.set(gn.array, offset * 3);
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i);
      const z = gp.getZ(i);
      // 平面投影 UV：保证叶簇贴图在任意低模上都不拉伸
      uvs[(offset + i) * 2] = x * 0.5 + z * 0.5;
      uvs[(offset + i) * 2 + 1] = x * 0.5 - z * 0.5;
      const y = gp.getY(i);
      const ny = gn.getY(i);
      const t = Math.max(0, Math.min(1, (y - aoMinY) / span));
      // 冠底压暗模拟树冠内腔遮蔽，冠顶微暖提亮模拟阳光穿透叶梢
      const shade = 0.62 + t * 0.44 + Math.max(0, ny) * 0.1;
      const idx = (offset + i) * 3;
      col[idx] = Math.min(1.15, shade * (0.96 + t * 0.08));
      col[idx + 1] = Math.min(1.15, shade * (0.98 + t * 0.05));
      col[idx + 2] = Math.min(1.1, shade * (0.95 - t * 0.04));
    }
    offset += gp.count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return out;
}

/** 1. 低面数立体多簇榕树冠（60 三角面，相比原 400 面减面 85% + 烘焙树冠 AO！） */
function makeBanyanCanopyGeometry() {
  const parts = [
    [0, 0.32, 0, 1.42, 0.92, 1.42],
    [0.86, 0.02, 0.42, 0.95, 0.72, 0.95],
    [-0.78, 0.12, -0.52, 0.98, 0.76, 0.98],
  ];
  const geos = parts.map(([x, y, z, sx, sy, sz], idx) => {
    const g = new THREE.IcosahedronGeometry(1, 0);
    g.rotateY(idx * 1.1);
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    return g;
  });
  return mergeStylizedFoliage(geos, -0.75, 1.25);
}

/** 2. 厦门市树·凤凰木宽伞形盛开花冠（60 三角面，减面 81%！） */
function makeFlameTreeCanopyGeometry() {
  const parts = [
    [0, 0.36, 0, 2.05, 0.54, 2.05],
    [1.05, 0.16, 0.55, 1.18, 0.38, 1.18],
    [-1.0, 0.18, -0.5, 1.15, 0.38, 1.15],
  ];
  const geos = parts.map(([x, y, z, sx, sy, sz], idx) => {
    const g = new THREE.IcosahedronGeometry(1, 0);
    g.rotateY(idx * 0.9);
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    return g;
  });
  return mergeStylizedFoliage(geos, -0.25, 0.95);
}

/** 3. 滨海大王椰 / 椰子树轻盈舒展羽叶冠（36 三角面，减面 85%！） */
function makePalmCrownGeometry() {
  const geos = [];
  const fronds = 6;
  for (let i = 0; i < fronds; i++) {
    const ang = (i / fronds) * Math.PI * 2;
    const tilt = i % 2 === 0 ? 0.35 : 0.62;
    // 用 3 段折弯叶条构成自然下垂羽叶（仅 6 面/片）
    const p = new THREE.PlaneGeometry(0.68, 2.55, 1, 3);
    const pos = p.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const yLocal = pos.getY(v) + 1.275; // 0..2.55
      const t = yLocal / 2.55;
      const widthScale = Math.sin(t * Math.PI) * 1.15 + 0.12;
      pos.setX(v, pos.getX(v) * widthScale);
      const archY = Math.sin(t * Math.PI * 0.82) * 0.68 - t * t * (0.65 + tilt * 0.5);
      pos.setY(v, archY);
      pos.setZ(v, yLocal);
    }
    p.rotateY(ang);
    geos.push(p);
  }
  return mergeStylizedFoliage(geos, -0.85, 0.72);
}

/** 4. 水岸落羽杉双层羽状尖塔冠（20 三角面，减面 52%！） */
function makeCypressCanopyGeometry() {
  const tiers = [
    [0, -0.35, 1.18, 2.1],
    [0, 0.92, 0.76, 1.9],
  ];
  const geos = tiers.map(([, y, r, h]) => {
    const g = new THREE.ConeGeometry(r, h, 5, 1, true);
    g.translate(0, y, 0);
    return g;
  });
  return mergeStylizedFoliage(geos, -1.4, 1.9);
}

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function polyBounds(poly) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of poly) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

function distToSegmentSq(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-6) return (px - x1) ** 2 + (pz - z1) ** 2;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / len2));
  const qx = x1 + dx * t;
  const qz = z1 + dz * t;
  return (px - qx) ** 2 + (pz - qz) ** 2;
}

/* ---------------- 程序化 PMREM 环境光照（IBL，彻底告别塑料平光！） ---------------- */
function createThemeEnvMap(pmrem, theme) {
  const envScene = new THREE.Scene();

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uTop: { value: new THREE.Color(theme.skyTop) },
      uMid: { value: new THREE.Color(theme.skyMid) },
      uHorizon: { value: new THREE.Color(theme.horizon) },
      uGround: { value: new THREE.Color(theme.hemiGround) },
      uSun: { value: theme.sunDir.clone() },
      uSunCol: { value: new THREE.Color(theme.sunColor) },
      uSunBoost: { value: theme.nightGlow > 0.8 ? 1.8 : 4.2 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSun;
      uniform vec3 uSunCol;
      uniform float uSunBoost;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
        col = mix(col, uTop, smoothstep(0.22, 0.78, h));
        col = mix(col, uGround, smoothstep(0.02, -0.35, h));
        float sunDot = max(dot(d, normalize(uSun)), 0.0);
        col += uSunCol * (pow(sunDot, 96.0) * uSunBoost + pow(sunDot, 10.0) * 0.35);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), skyMat);
  envScene.add(dome);

  const rt = pmrem.fromScene(envScene, 0.035);
  dome.geometry.dispose();
  skyMat.dispose();
  return rt;
}

/* ---------------- 电影级杏林湾水面 Shader（天空倒影 + 非规则多波 + 地标夜景水光！） ---------------- */
function makeWaterMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCam;
      uniform vec3 uSun;
      uniform vec3 uSunCol;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyMid;
      uniform vec3 uHorizon;
      uniform float uFogDensity;
      uniform float uNightGlow;
      uniform vec2 uMoonPos;
      uniform vec2 uXinglinPos;
      varying vec3 vWorld;

      // 5 组非正交方向波纹，彻底消除人工正弦棋盘格
      vec2 waveGrad(vec2 p, float t) {
        vec2 g = vec2(0.0);
        float a1 = dot(p, vec2(0.043, 0.029)) + t * 0.92;
        g += vec2(0.043, 0.029) * cos(a1) * 1.15;

        float a2 = dot(p, vec2(-0.031, 0.057)) - t * 1.18;
        g += vec2(-0.031, 0.057) * cos(a2) * 0.92;

        float a3 = dot(p, vec2(0.095, -0.068)) + t * 1.65;
        g += vec2(0.095, -0.068) * cos(a3) * 0.42;

        float a4 = dot(p, vec2(-0.142, -0.116)) - t * 2.15;
        g += vec2(-0.142, -0.116) * cos(a4) * 0.22;

        float a5 = dot(p, vec2(0.24, 0.19)) + t * 2.75;
        g += vec2(0.24, 0.19) * cos(a5) * 0.11;
        return g;
      }

      vec3 sampleSky(vec3 dir) {
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 s = mix(uHorizon, uSkyMid, smoothstep(0.0, 0.28, h));
        s = mix(s, uSkyTop, smoothstep(0.2, 0.78, h));
        return s;
      }

      void main() {
        vec3 toCam = uCam - vWorld;
        float dist = length(toCam);
        vec3 V = toCam / max(dist, 0.001);
        vec2 p = vWorld.xz;

        // 远景高频波纹平滑衰减，避免远方水波闪烁噪点
        float detailFade = 1.0 - smoothstep(260.0, 2600.0, dist);
        vec2 grad = waveGrad(p, uTime) * (0.28 + 0.72 * detailFade);
        vec3 N = normalize(vec3(-grad.x * 1.65, 1.0, -grad.y * 1.65));

        // 物理菲涅尔（Schlick）+ 真实天空半球镜面反射
        float NdotV = max(dot(N, V), 0.0);
        float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);

        vec3 R = reflect(-V, N);
        R.y = abs(R.y);
        vec3 skyRefl = sampleSky(R);

        // 水体散射色：略微混入近岸翠蓝感
        float bayVar = 0.5 + 0.5 * sin(p.x * 0.0022 + p.y * 0.0018);
        vec3 waterBody = mix(uDeep, uShallow, 0.16 + 0.26 * bayVar);

        vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.92 + 0.08, 0.0, 0.95));

        // 太阳/月光波光路径（锐利碎金高光 + 柔和宽反光）
        vec3 H = normalize(uSun + V);
        float specSharp = pow(max(dot(N, H), 0.0), 260.0);
        float specBroad = pow(max(dot(N, H), 0.0), 26.0) * 0.18;
        col += uSunCol * (specSharp * 2.1 + specBroad);

        // 黄昏与夜景：月光环青金倒影 + 杏林阁暖金倒影（水波拉长光柱效果！）
        float glowFac = 0.18 + uNightGlow * 0.95;
        vec2 dMoon = p - uMoonPos;
        float moonDist = length(dMoon);
        float moonRipple = 0.65 + 0.35 * sin(moonDist * 0.35 - uTime * 2.4 + grad.x * 8.0);
        float moonGlow = exp(-moonDist * 0.0115) * moonRipple * glowFac;
        col += vec3(0.32, 0.86, 1.0) * moonGlow * 0.68;

        vec2 dXing = p - uXinglinPos;
        float xingDist = length(dXing);
        float xingGlow = exp(-xingDist * 0.009) * (0.7 + 0.3 * sin(grad.y * 12.0 + uTime * 2.0)) * uNightGlow;
        col += vec3(1.0, 0.68, 0.28) * xingGlow * 0.52;

        // 与 scene.fog (FogExp2) 精确同步的指数大气雾
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uHorizon, clamp(fogF, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/* ---------------- 升级版大气散射天空 + 轻卷云 + 夜景星穹 ---------------- */
function makeSky(theme) {
  const uniforms = {
    uTop: { value: new THREE.Color(theme.skyTop) },
    uMid: { value: new THREE.Color(theme.skyMid) },
    uHorizon: { value: new THREE.Color(theme.horizon) },
    uBottom: { value: new THREE.Color(theme.skyBottom) },
    uSun: { value: theme.sunDir.clone() },
    uSunCol: { value: new THREE.Color(theme.sunColor) },
    uStarStrength: { value: theme.starStrength },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uBottom;
      uniform vec3 uSun;
      uniform vec3 uSunCol;
      uniform float uStarStrength;
      uniform float uTime;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
        col = mix(col, uTop, smoothstep(0.18, 0.72, h));
        col = mix(col, uBottom, smoothstep(0.02, -0.35, h));

        // 太阳米氏散射晕 + 日轮
        float sunDot = max(dot(d, normalize(uSun)), 0.0);
        float disk = pow(sunDot, 520.0);
        float mie = pow(sunDot, 14.0);
        float horizonMie = pow(sunDot, 4.0) * exp(-abs(h) * 6.0);
        col += uSunCol * (disk * 3.4 + mie * 0.26 + horizonMie * 0.16);

        // 夜景微烁星辰
        if (uStarStrength > 0.01 && h > 0.08) {
          vec2 uv = d.xz / (h + 0.35) * 65.0;
          vec2 cell = floor(uv);
          vec2 f = fract(uv) - 0.5;
          float rnd = hash21(cell);
          if (rnd > 0.965) {
            float twinkle = 0.65 + 0.35 * sin(uTime * (2.0 + rnd * 4.0) + rnd * 60.0);
            float star = smoothstep(0.18, 0.02, length(f)) * twinkle * smoothstep(0.08, 0.32, h);
            col += vec3(0.86, 0.92, 1.0) * star * uStarStrength * 1.15;
          }
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(8500, 32, 18), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  return { mesh, uniforms };
}

/* ---------------- 岛屿草坪宏观防重复纹理着色器注入 ---------------- */
function injectGrassMacroVariation(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosGrass;\nvarying vec2 vGrassUv;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWorldPosGrass = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #ifdef USE_MAP
          vGrassUv = vMapUv;
        #else
          vGrassUv = vec2(0.0);
        #endif`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosGrass;\nvarying vec2 vGrassUv;')
      .replace(
        '#include <map_fragment>',
        `
        #ifdef USE_MAP
          // 双尺度采样：以 3.37 倍非整数比例二次取样并混合，彻底打散可见平铺接缝
          vec3 grassA = texture2D(map, vGrassUv).rgb;
          vec3 grassB = texture2D(map, vGrassUv * 3.37 + vec2(0.37, 0.71)).rgb;
          vec3 grassC = texture2D(map, vGrassUv * 11.9 + vec2(0.63, 0.19)).rgb;
          vec3 grassCol = grassA * 0.58 + grassB * 0.3 + grassC * 0.12;
          diffuseColor.rgb *= grassCol;
        #endif

        // ---- 草坪材质重建：只保留贴图的"明暗细节"，色相换成真实草地反照率 ----
        // 原贴图是高饱和卡通翠绿，直接当 albedo 用必然像塑料草皮。
        // 真实亚热带草坪反照率 ≈ 橄榄苔绿（线性 0.25, 0.33, 0.17）。
        float texLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        // 真实亚热带草坪反照率（厦门常绿草坪：偏绿但不过饱和，不发黄褐）
        vec3 grassAlbedo = vec3(0.165, 0.275, 0.125) * (0.76 + texLuma * 1.1);

        // 世界空间宏观自然草色变化（打破平铺棋盘格，增加阳光草甸与林荫层次）
        vec2 wp = vWorldPosGrass.xz;
        float macro1 = sin(wp.x * 0.013 + cos(wp.y * 0.011) * 1.8) * cos(wp.y * 0.015 - wp.x * 0.007);
        float macro2 = sin(wp.x * 0.041 - wp.y * 0.036) * 0.5 + 0.5;
        float macro3 = sin(wp.x * 0.0031 + wp.y * 0.0027) * 0.5 + 0.5;
        vec3 warmMeadow = vec3(1.06, 1.08, 0.86);
        vec3 coolShade  = vec3(0.76, 0.90, 0.78);
        vec3 macroTint  = mix(coolShade, warmMeadow, clamp(0.5 + macro1 * 0.32 + (macro2 - 0.5) * 0.16 + (macro3 - 0.5) * 0.24, 0.0, 1.0));

        // 少量轻微养护斑差
        float dryPatch = smoothstep(0.68, 0.9, macro3 * 0.6 + macro2 * 0.4);
        grassAlbedo = mix(grassAlbedo, vec3(0.24, 0.26, 0.14), dryPatch * 0.3);

        diffuseColor.rgb = grassAlbedo * macroTint;
        `
      );
  };
  mat.customProgramCacheKey = () => 'grass-natural-v3';
}

/* ---------------- 云 ---------------- */
function makeCloudTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  const blobs = [
    [88, 150, 62], [140, 138, 72], [188, 155, 52], [120, 168, 58], [165, 172, 50],
  ];
  for (const [x, y, r] of blobs) {
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(255,255,255,0.92)');
    grd.addColorStop(0.55, 'rgba(255,255,255,0.48)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ==================================================================== */
export function buildWorld(scene, park, renderer = null) {
  const root = new THREE.Group();
  scene.add(root);

  let currentTheme = 'day';
  const initTheme = THEMES[currentTheme];
  const fog = new THREE.FogExp2(initTheme.horizon, initTheme.fogDensity);
  scene.fog = fog;
  scene.background = new THREE.Color(initTheme.horizon);

  /* --- 程序化天空 IBL 环境反射贴图（三套天色预烘焙，PBR 质感的核心！） --- */
  const envCache = {};
  let pmrem = null;
  if (renderer) {
    pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    envCache.day = createThemeEnvMap(pmrem, THEMES.day);
    scene.environment = envCache.day.texture;
    scene.environmentIntensity = THEMES.day.envIntensity;
  }

  /* --- 灯光 + 实时柔和太阳投影（1 盏方向光投影 + 真实天光对比，拒绝平光！） --- */
  const hemi = new THREE.HemisphereLight(initTheme.hemiSky, initTheme.hemiGround, initTheme.hemiIntensity);
  scene.add(hemi);

  const sunTarget = new THREE.Object3D();
  scene.add(sunTarget);

  const sun = new THREE.DirectionalLight(initTheme.sunColor, initTheme.sunIntensity);
  sun.target = sunTarget;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 25;
  sun.shadow.camera.far = 850;
  const shadowSpan = 132;
  sun.shadow.camera.left = -shadowSpan;
  sun.shadow.camera.right = shadowSpan;
  sun.shadow.camera.top = shadowSpan;
  sun.shadow.camera.bottom = -shadowSpan;
  sun.shadow.bias = -0.00045;
  sun.shadow.normalBias = 0.09;
  sun.position.copy(initTheme.sunDir).multiplyScalar(320);
  scene.add(sun);

  const ambient = new THREE.AmbientLight(0xffffff, initTheme.ambientIntensity);
  scene.add(ambient);

  /* --- 天空 --- */
  const skyObj = makeSky(initTheme);
  scene.add(skyObj.mesh);

  /* --- 大地 --- */
  const landMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(COLOR.land), roughness: 1, metalness: 0 });
  enhanceSurface(landMat, { repeat: [260, 260], bumpScale: 0.0, grimeStrength: 0.12, dirtStrength: 0 });
  const land = new THREE.Mesh(new THREE.PlaneGeometry(24000, 24000), landMat);
  land.rotation.x = -Math.PI / 2;
  land.position.y = -1.0;
  land.receiveShadow = true;
  root.add(land);

  /* --- 杏林湾水面（天空镜面反射 + 地标夜光水纹倒影） --- */
  const moonLm = park.landmarks.find((l) => l.type === 'moonring') || { x: -155, z: -942 };
  const xingLm = park.landmarks.find((l) => l.name === '杏林阁') || { x: 55, z: -572 };
  const waterUniforms = {
    uTime: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    uSun: { value: initTheme.sunDir.clone() },
    uSunCol: { value: new THREE.Color(initTheme.sunColor) },
    uDeep: { value: new THREE.Color(initTheme.waterDeep) },
    uShallow: { value: new THREE.Color(initTheme.waterShallow) },
    uSkyTop: { value: new THREE.Color(initTheme.skyTop) },
    uSkyMid: { value: new THREE.Color(initTheme.skyMid) },
    uHorizon: { value: new THREE.Color(initTheme.horizon) },
    uFogDensity: { value: initTheme.fogDensity },
    uNightGlow: { value: initTheme.nightGlow },
    uMoonPos: { value: new THREE.Vector2(moonLm.x, moonLm.z) },
    uXinglinPos: { value: new THREE.Vector2(xingLm.x, xingLm.z) },
  };
  const waterMat = makeWaterMaterial(waterUniforms);
  const waterMesh = new THREE.Group();
  const waterPolys = park.water.map((poly) => ({ poly, box: polyBounds(poly) }));
  for (const poly of park.water) waterMesh.add(flatPolygon(poly, 0.12, waterMat));
  root.add(waterMesh);

  const pondMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(COLOR.pond),
    roughness: 0.1,
    metalness: 0.4,
    transparent: true,
    opacity: 0.92,
  });
  for (const poly of park.ponds) root.add(flatPolygon(poly, 1.22, pondMat));

  /* --- 岛屿：WebP 轻量化草坪贴图 + 宏观防重复着色器 + 花岗岩滨水驳岸 --- */
  const islandTopMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b9c9a6'),
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  injectGrassMacroVariation(islandTopMat);
  // 草坪微观草茎凹凸 + 粗糙度起伏（不再是一块纯色塑料板）
  islandTopMat.bumpMap = detailTextures.bump(60, 60);
  islandTopMat.bumpScale = 0.16;
  islandTopMat.roughnessMap = detailTextures.roughness(26, 26);

  new THREE.TextureLoader().load(
    './assets/tex_grass_park.webp',
    (tex) => {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      islandTopMat.map = tex;
      islandTopMat.needsUpdate = true;
    },
    undefined,
    () => {
      islandTopMat.color.set('#73ab57');
    }
  );

  const seawallTex = makeGraniteSeawallTexture();
  const islandSideMat = new THREE.MeshStandardMaterial({
    color: 0xd8d3c8,
    map: seawallTex,
    roughness: 0.92,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  enhanceSurface(islandSideMat, { repeat: [6, 6], bumpScale: 0.09, dirtHeight: 3.4, dirtStrength: 0.5, grimeStrength: 0.1 });

  const islandMeta = park.islands.map((isl) => ({
    name: isl.name,
    poly: isl.poly,
    box: polyBounds(isl.poly),
  }));
  for (const isl of park.islands) {
    root.add(solidIsland(isl.poly, 1.0, -5, islandTopMat, islandSideMat));
  }

  /* --- 精致园博苑地标群 + 跨岛多拱白石桥 --- */
  const landmarkRig = buildParkLandmarks(root, park);

  /* --- 静态合批：把上千个建筑零件按材质烘焙成单个几何体（Draw Call 降一个数量级） --- */
  const animatedAncestor = (mesh) => {
    let p = mesh;
    while (p) {
      if (p.userData && p.userData.animated) return true;
      p = p.parent;
    }
    return false;
  };
  mergeStaticMeshes(root, animatedAncestor);
  const inClearZone = (x, z, extra = 0) =>
    landmarkRig.clearZones.some((cz) => (x - cz.x) ** 2 + (z - cz.z) ** 2 < (cz.r + extra) ** 2);

  /* --- 岛内绿地层次色块（加 polygonOffset 彻底杜绝高空 Z-fighting 闪烁！） --- */
  const makeGreenOverlayMat = (hex, opacity) =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness: 0.98,
      metalness: 0,
      envMapIntensity: 0.3,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
    });
  const greenMats = {
    park: makeGreenOverlayMat(COLOR.park, 0.16),
    grass: makeGreenOverlayMat(COLOR.grass, 0.12),
    forest: makeGreenOverlayMat(COLOR.forest, 0.24),
  };
  for (const g of park.greens) {
    let cx = 0, cz = 0;
    for (const p of g.poly) { cx += p[0]; cz += p[1]; }
    cx /= g.poly.length; cz /= g.poly.length;
    const onIsland = park.islands.some((isl) => pointInPoly(cx, cz, isl.poly));
    root.add(flatPolygon(g.poly, onIsland ? 1.04 : -0.5, greenMats[g.kind] || greenMats.grass));
  }

  /* --- 合并 OSM 原始道路与教育岛实景接驳步道（确保所有景点与桥头 100% 物理连通） --- */
  const allRoads = [...park.roads, ...EDU_EXTRA_ROADS];

  /* --- 成片树林系统（首期全覆盖中华教育岛：非道路与景点全部铺设连片立体密林 + 步行阻挡） --- */
  const forestClearZones = [
    ...landmarkRig.clearZones,
    ...(landmarkRig.spots || []).map((sp) => ({ x: sp.x, z: sp.z, r: 12 })),
  ];
  const islandForests = [];
  for (const isl of park.islands) {
    if (!isl.name || !isl.name.includes('教育')) continue;
    islandForests.push(buildIslandForest(root, isl, allRoads, forestClearZones));
  }
  const inForestIsland = (x, z) => islandForests.some((f) => f.containsPoint(x, z));

  /* --- 花岗岩石材铺装园路（接入完整 PBR 凹凸 + 粗糙度贴图！） --- */
  const bridgeSegments = [];
  const ROAD_COL = {
    main: new THREE.Color('#ebe4d6'),
    path: new THREE.Color('#f4eee0'),
    bridge: new THREE.Color('#e0d8c8'),
  };
  {
    const pos = [], uv = [], col = [];
    const pushRoadQuad = (ax, az, bx, bz, cx, cz, dx, dz, y, len, w, color) => {
      const uLen = len / 6.5;
      const vW = w / 6.5;
      pos.push(ax, y, az, bx, y, bz, cx, y, cz, ax, y, az, cx, y, cz, dx, y, dz);
      uv.push(0, 0, uLen, 0, uLen, vW, 0, 0, uLen, vW, 0, vW);
      for (let i = 0; i < 6; i++) col.push(color.r, color.g, color.b);
    };
    const islandAt = (x, z) => {
      for (const isl of islandMeta) {
        if (x < isl.box.minX || x > isl.box.maxX || z < isl.box.minZ || z > isl.box.maxZ) continue;
        if (pointInPoly(x, z, isl.poly)) return true;
      }
      return false;
    };
    for (const r of allRoads) {
      const isPath = ['footway', 'path', 'steps', 'cycleway', 'pedestrian'].includes(r.kind);
      const color = r.bridge ? ROAD_COL.bridge : isPath ? ROAD_COL.path : ROAD_COL.main;
      const hw = Math.max(0.85, r.w * 0.5);
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [x1, z1] = r.pts[i];
        const [x2, z2] = r.pts[i + 1];
        const dx = x2 - x1, dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.6) continue;
        const nx = (-dz / len) * hw, nz = (dx / len) * hw;
        const onIsland = islandAt((x1 + x2) / 2, (z1 + z2) / 2);
        const y = r.bridge ? 4.44 : onIsland ? 1.16 : -0.4;
        pushRoadQuad(
          x1 + nx, z1 + nz, x2 + nx, z2 + nz,
          x2 - nx, z2 - nz, x1 - nx, z1 - nz,
          y, len, hw * 2, color
        );
        if (r.bridge) {
          const pad = hw + 2.2;
          bridgeSegments.push({
            x1, z1, x2, z2,
            halfW2: pad * pad,
            minX: Math.min(x1, x2) - pad,
            maxX: Math.max(x1, x2) + pad,
            minZ: Math.min(z1, z2) - pad,
            maxZ: Math.max(z1, z2) + pad,
            y: 4.44,
          });
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const roadMaps = makeGranitePavingMaps();
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadMaps.map,
      bumpMap: roadMaps.bumpMap,
      bumpScale: 0.07,
      roughnessMap: roadMaps.roughnessMap,
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
    });
    injectWorldGrime(roadMat, { groundY: 1.16, dirtHeight: 0.0, dirtStrength: 0, grimeStrength: 0.11, grimeScale: 0.09 });
    const roadMesh = new THREE.Mesh(geo, roadMat);
    roadMesh.receiveShadow = true;
    root.add(roadMesh);
  }

  /* --- 建筑：园内闽南坡顶展馆 + 园外集美新城玻璃幕墙天际线（WebP 轻量贴图 + IBL 反光） --- */
  const cityFacadeTex = makeCityFacadeTexture();
  const cityEmissiveTex = makeCityEmissiveTexture();
  const cityMat = new THREE.MeshStandardMaterial({
    map: cityFacadeTex,
    emissiveMap: cityEmissiveTex,
    emissive: new THREE.Color(0xffdfa8),
    emissiveIntensity: initTheme.cityEmissive,
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.4,
    side: THREE.DoubleSide,
  });
  enhanceSurface(cityMat, { repeat: [2, 2], bumpScale: 0.02, grimeStrength: 0.06, dirtStrength: 0.18, dirtHeight: 18 });
  new THREE.TextureLoader().load(
    './assets/tex_city_facade.webp',
    (loaded) => {
      loaded.wrapS = loaded.wrapT = THREE.RepeatWrapping;
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.anisotropy = 4;
      cityMat.map = loaded;
      cityMat.needsUpdate = true;
    },
    undefined,
    () => {}
  );

  {
    const CITY_PALETTE = [
      '#e4ebf0', '#d7e2ea', '#e8e2d5', '#cedbe4', '#dfe6ec',
      '#e5dccf', '#c8d6e0', '#d9e0e5', '#ece6da', '#d0dce4',
    ].map((h) => new THREE.Color(h));

    const PARK_WALL_PALETTE = ['#f5efe3', '#b84f37', '#ede4d4'].map((h) => new THREE.Color(h));
    const PARK_ROOF_PALETTE = ['#2b6158', '#c2572d', '#3d4a54'].map((h) => new THREE.Color(h));

    const cPos = [], cNor = [], cUv = [], cCol = [];
    const pushCity = (x, y, z, nx, ny, nz, u, v, c) => {
      cPos.push(x, y, z);
      cNor.push(nx, ny, nz);
      cUv.push(u, v);
      cCol.push(c.r, c.g, c.b);
    };

    const pPos = [], pNor = [], pCol = [];
    const pushPark = (x, y, z, nx, ny, nz, c) => {
      pPos.push(x, y, z);
      pNor.push(nx, ny, nz);
      pCol.push(c.r, c.g, c.b);
    };

    for (const b of park.buildings) {
      const poly = b.poly;
      let cx = 0, cz = 0;
      for (const p of poly) { cx += p[0]; cz += p[1]; }
      cx /= poly.length; cz /= poly.length;

      if (inClearZone(cx, cz, -2)) continue;

      const isParkBuilding = b.base > 0;
      const base = b.base;
      const h = isParkBuilding ? Math.min(Math.max(b.h, 5.5), 11) : b.h;
      const top = base + h;

      if (isParkBuilding) {
        const wallC = PARK_WALL_PALETTE[b.c % PARK_WALL_PALETTE.length];
        const roofC = PARK_ROOF_PALETTE[b.c % PARK_ROOF_PALETTE.length];
        const roofPeakY = top + Math.min(4.8, Math.max(2.6, h * 0.42));

        for (let i = 0; i < poly.length; i++) {
          const [x1, z1] = poly[i];
          const [x2, z2] = poly[(i + 1) % poly.length];
          let nx = z2 - z1, nz = -(x2 - x1);
          const nl = Math.hypot(nx, nz);
          if (nl < 1e-5) continue;
          nx /= nl; nz /= nl;
          const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
          if (nx * (mx - cx) + nz * (mz - cz) < 0) { nx = -nx; nz = -nz; }

          pushPark(x1, base, z1, nx, 0, nz, wallC);
          pushPark(x1, top, z1, nx, 0, nz, wallC);
          pushPark(x2, top, z2, nx, 0, nz, wallC);
          pushPark(x1, base, z1, nx, 0, nz, wallC);
          pushPark(x2, top, z2, nx, 0, nz, wallC);
          pushPark(x2, base, z2, nx, 0, nz, wallC);

          const ex1 = x1 + (x1 - cx) * 0.14;
          const ez1 = z1 + (z1 - cz) * 0.14;
          const ex2 = x2 + (x2 - cx) * 0.14;
          const ez2 = z2 + (z2 - cz) * 0.14;
          pushPark(ex1, top - 0.25, ez1, nx * 0.6, 0.8, nz * 0.6, roofC);
          pushPark(cx, roofPeakY, cz, nx * 0.6, 0.8, nz * 0.6, roofC);
          pushPark(ex2, top - 0.25, ez2, nx * 0.6, 0.8, nz * 0.6, roofC);
        }
      } else {
        const c = CITY_PALETTE[b.c % CITY_PALETTE.length];
        const roofC = c.clone().multiplyScalar(0.72);

        for (let i = 0; i < poly.length; i++) {
          const [x1, z1] = poly[i];
          const [x2, z2] = poly[(i + 1) % poly.length];
          const edgeLen = Math.hypot(x2 - x1, z2 - z1);
          if (edgeLen < 1e-3) continue;
          let nx = (z2 - z1) / edgeLen;
          let nz = -(x2 - x1) / edgeLen;
          const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
          if (nx * (mx - cx) + nz * (mz - cz) < 0) { nx = -nx; nz = -nz; }

          const uSpan = Math.max(0.5, edgeLen / 18);
          const vSpan = Math.max(0.5, h / 28);

          pushCity(x1, base, z1, nx, 0, nz, 0, 0, c);
          pushCity(x1, top, z1, nx, 0, nz, 0, vSpan, c);
          pushCity(x2, top, z2, nx, 0, nz, uSpan, vSpan, c);
          pushCity(x1, base, z1, nx, 0, nz, 0, 0, c);
          pushCity(x2, top, z2, nx, 0, nz, uSpan, vSpan, c);
          pushCity(x2, base, z2, nx, 0, nz, uSpan, 0, c);
        }

        const contour = poly.map(([x, z]) => new THREE.Vector2(x, z));
        const faces = THREE.ShapeUtils.triangulateShape(contour, []);
        for (const f of faces) {
          const a = poly[f[0]], b2 = poly[f[1]], c2 = poly[f[2]];
          const crossY = (b2[0] - a[0]) * (c2[1] - a[1]) - (b2[1] - a[1]) * (c2[0] - a[0]);
          const tri = crossY > 0 ? [a, b2, c2] : [a, c2, b2];
          for (const p of tri) pushCity(p[0], top, p[1], 0, 1, 0, 0.01, 0.01, roofC);
        }
      }
    }

    if (cPos.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(cNor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(cUv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(cCol, 3));
      root.add(new THREE.Mesh(geo, cityMat));
    }

    if (pPos.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(pNor, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(pCol, 3));
      const parkBMat = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.85, metalness: 0.04, side: THREE.DoubleSide,
      });
      enhanceSurface(parkBMat, { repeat: [3, 3], bumpScale: 0.03, dirtHeight: 3.0, dirtStrength: 0.4, grimeStrength: 0.1 });
      const parkBMesh = new THREE.Mesh(geo, parkBMat);
      parkBMesh.castShadow = true;
      parkBMesh.receiveShadow = true;
      root.add(parkBMesh);
    }
  }

  /* --- 空间分块 + 低面数 AO 亚热带植被（已启用成片树林的岛屿跳过旧散树） --- */
  {
    const filteredTrees = park.trees.filter((t) => !inClearZone(t.x, t.z, 2) && !inForestIsland(t.x, t.z));

    const extraPalms = [];
    // 地标锚点（与 landmarks 装配一致，经卫星图 + POI 核实）
    const gateLm = park.landmarks.find((l) => l.type === 'gate') || { x: 350, z: 1094 };
    const xingLm2 = park.landmarks.find((l) => l.name === '杏林阁') || { x: 55, z: -572 };
    const oceanLm = park.landmarks.find((l) => l.type === 'flowers') || { x: 284, z: -1025 };
    // 沿真实南门迎宾轴线两侧种植标志性大王椰棕榈列植
    const gateYaw = 0.23;
    const gCos = Math.cos(gateYaw);
    const gSin = Math.sin(gateYaw);
    for (let k = 0; k < 6; k++) {
      const dz = -4 + k * 15;
      for (const side of [-25, 25]) {
        extraPalms.push({
          x: gateLm.x + side * gCos + dz * gSin,
          z: gateLm.z - side * gSin + dz * gCos,
          b: 1.1,
          s: 1.55,
          kind: 2,
        });
      }
    }
    // 杏林阁山丘外围凤凰木与落羽杉
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      extraPalms.push({
        x: xingLm2.x + Math.cos(a) * 58,
        z: xingLm2.z + Math.sin(a) * 58,
        b: 1.0,
        s: 1.35 + (i % 3) * 0.22,
        kind: i % 3 === 0 ? 1 : 3,
      });
    }
    // 海洋岛生态花海水岸网红落羽杉林带
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      extraPalms.push({
        x: oceanLm.x + Math.cos(a) * 118,
        z: oceanLm.z + Math.sin(a) * 95,
        b: 1.0,
        s: 1.3 + (i % 3) * 0.25,
        kind: 3,
      });
    }
    const wetLm = park.landmarks.find((l) => l.type === 'wetland') || { x: -866, z: -781 };
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      extraPalms.push({
        x: wetLm.x + Math.cos(a) * 95,
        z: wetLm.z + Math.sin(a) * 55,
        b: 1.0,
        s: 1.25 + (i % 3) * 0.25,
        kind: 3,
      });
    }

    // 4×4 空间分块，每块独立启用 frustumCulled，镜头外的树完全不送 GPU！
    const CHUNK_SIZE = 720;
    const chunks = new Map();
    const putTree = (t, kind) => {
      const cx = Math.floor(t.x / CHUNK_SIZE);
      const cz = Math.floor(t.z / CHUNK_SIZE);
      const key = `${cx},${cz}`;
      let cell = chunks.get(key);
      if (!cell) {
        cell = { 0: [], 1: [], 2: [], 3: [], trunks: [] };
        chunks.set(key, cell);
      }
      cell[kind].push({ ...t, kind });
      cell.trunks.push({ ...t, kind });
    };

    for (const t of filteredTrees) {
      const hash = Math.abs(Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1;
      let kind = 0;
      if (t.t === 2 || hash > 0.78) kind = 2;
      else if (hash < 0.14) kind = 1;
      else if (t.t === 1 || hash < 0.34) kind = 3;
      putTree(t, kind);
    }
    for (const ep of extraPalms) putTree(ep, ep.kind);

    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 1, 5, 1, true);
    const trunkMat = enhanceSurface(
      new THREE.MeshStandardMaterial({ color: 0x6b4e38, roughness: 1 }),
      { repeat: [2, 3], bumpScale: 0.35, lineScale: 5, dirtStrength: 0.45, dirtHeight: 2.0, grimeStrength: 0.1 }
    );

    const foliageDefs = [
      {
        geo: makeBanyanCanopyGeometry(),
        mat: applyLeafTexture(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0 }), 2),
        colorA: new THREE.Color('#4e8a3c'),
        colorB: new THREE.Color('#83b054'),
      },
      {
        geo: makeFlameTreeCanopyGeometry(),
        mat: applyLeafTexture(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0 }), 2),
        colorA: new THREE.Color('#cf4a2a'),
        colorB: new THREE.Color('#ef7a34'),
      },
      {
        geo: makePalmCrownGeometry(),
        mat: applyLeafTexture(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide }), 3),
        colorA: new THREE.Color('#4f8c3e'),
        colorB: new THREE.Color('#8cb552'),
      },
      {
        geo: makeCypressCanopyGeometry(),
        mat: applyLeafTexture(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide }), 2),
        colorA: new THREE.Color('#477f3c'),
        colorB: new THREE.Color('#b06a30'),
      },
    ];

    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();

    for (const cell of chunks.values()) {
      // 树干实例化（不投阴影省一半 Shadow Pass）
      if (cell.trunks.length) {
        const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, cell.trunks.length);
        trunkMesh.castShadow = false;
        trunkMesh.receiveShadow = true;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (let i = 0; i < cell.trunks.length; i++) {
          const t = cell.trunks[i];
          const s = t.s * 1.15;
          const trunkH = t.kind === 0 ? 3.0 * s : t.kind === 1 ? 3.6 * s : t.kind === 2 ? 6.2 * s : 2.4 * s;
          const trunkW = t.kind === 0 ? 1.1 * s : t.kind === 1 ? 1.0 * s : t.kind === 2 ? 0.72 * s : 0.85 * s;
          dummy.position.set(t.x, t.b + trunkH / 2, t.z);
          dummy.rotation.set(0, 0, t.kind === 2 ? Math.sin(t.x) * 0.08 : 0);
          dummy.scale.set(trunkW, trunkH, trunkW);
          dummy.updateMatrix();
          trunkMesh.setMatrixAt(i, dummy.matrix);
          if (t.x < minX) minX = t.x;
          if (t.x > maxX) maxX = t.x;
          if (t.z < minZ) minZ = t.z;
          if (t.z > maxZ) maxZ = t.z;
        }
        trunkMesh.instanceMatrix.needsUpdate = true;
        trunkMesh.boundingSphere = new THREE.Sphere(
          new THREE.Vector3((minX + maxX) * 0.5, 6, (minZ + maxZ) * 0.5),
          Math.hypot(maxX - minX, maxZ - minZ) * 0.5 + 18
        );
        trunkMesh.frustumCulled = true;
        root.add(trunkMesh);
      }

      // 树冠实例化（每块独立精准包围球 + 视锥剔除 + 太阳柔和投影）
      for (const kind of [0, 1, 2, 3]) {
        const list = cell[kind];
        if (!list.length) continue;
        const def = foliageDefs[kind];
        const inst = new THREE.InstancedMesh(def.geo, def.mat, list.length);
        inst.castShadow = true;
        inst.receiveShadow = false;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;

        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          const s = t.s * 1.15;
          let y, sx, sy, sz;
          if (kind === 0) {
            y = t.b + 4.5 * s;
            sx = sy = sz = 2.0 * s;
          } else if (kind === 1) {
            y = t.b + 4.8 * s;
            sx = sz = 2.3 * s; sy = 1.8 * s;
          } else if (kind === 2) {
            y = t.b + 6.3 * s;
            sx = sy = sz = 1.65 * s;
          } else {
            y = t.b + 5.2 * s;
            sx = sz = 1.45 * s; sy = 2.15 * s;
          }

          dummy.position.set(t.x, y, t.z);
          dummy.rotation.set(0, (t.x * 13.7 + t.z * 7.1) % (Math.PI * 2), 0);
          dummy.scale.set(sx, sy, sz);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);

          const mixT = (Math.sin(t.x * 0.7 + t.z * 1.3) + 1) / 2;
          tmpColor.copy(def.colorA).lerp(def.colorB, kind === 3 ? (mixT > 0.72 ? mixT : mixT * 0.25) : mixT);
          inst.setColorAt(i, tmpColor);

          if (t.x < minX) minX = t.x;
          if (t.x > maxX) maxX = t.x;
          if (t.z < minZ) minZ = t.z;
          if (t.z > maxZ) maxZ = t.z;
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.instanceColor.needsUpdate = true;
        inst.boundingSphere = new THREE.Sphere(
          new THREE.Vector3((minX + maxX) * 0.5, 8, (minZ + maxZ) * 0.5),
          Math.hypot(maxX - minX, maxZ - minZ) * 0.5 + 22
        );
        inst.frustumCulled = true;
        root.add(inst);
      }
    }
  }

  /* --- 低面数带 AO 三角梅与时令花圃（已启用成片树林的岛屿跳过旧散花圃） --- */
  if (park.gardens?.length) {
    const filteredGardens = park.gardens.filter((g) => !inClearZone(g.x, g.z, 0) && !inForestIsland(g.x, g.z));
    const geo = mergeStylizedFoliage([new THREE.IcosahedronGeometry(1, 0)], -1, 1);
    const mat = applyLeafTexture(
      new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1 }),
      3
    );
    const inst = new THREE.InstancedMesh(geo, mat, filteredGardens.length);
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const tmp = new THREE.Color();
    const flowerPalette = [0xd93c74, 0xebb438, 0xf26744, 0x9b5de0, 0xe8749e];
    filteredGardens.forEach((g, i) => {
      dummy.position.set(g.x, 1.3, g.z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(g.r * 1.0, 0.48, g.r * 1.0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      tmp.setHex(flowerPalette[i % flowerPalette.length]);
      inst.setColorAt(i, tmp);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    root.add(inst);
  }

  /* --- 云 --- */
  const clouds = [];
  {
    const tex = makeCloudTexture();
    for (let i = 0; i < 24; i++) {
      const baseOpacity = 0.34 + Math.random() * 0.2;
      const mat = new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity: baseOpacity,
        depthWrite: false, color: 0xffffff,
      });
      const sp = new THREE.Sprite(mat);
      const ang = Math.random() * Math.PI * 2;
      const rad = 950 + Math.random() * 3400;
      sp.position.set(Math.cos(ang) * rad, 250 + Math.random() * 230, Math.sin(ang) * rad - 550);
      const s = 420 + Math.random() * 640;
      sp.scale.set(s, s * 0.52, 1);
      sp.userData.speed = 1.2 + Math.random() * 1.6;
      sp.userData.baseOpacity = baseOpacity;
      clouds.push(sp);
      scene.add(sp);
    }
  }

  /* --- 地面高度与地表类型查询（含跨岛桥梁、亲水栈桥、微丘花海缓坡地貌） --- */
  function sampleHillHeight(x, z) {
    let bestY = -Infinity;
    const hills = landmarkRig.hills || [];
    for (let i = 0; i < hills.length; i++) {
      const h = hills[i];
      const d = Math.hypot((x - h.x) / h.rx, (z - h.z) / h.rz);
      if (d < 1) {
        const y = h.baseY + h.h * Math.pow(Math.cos(d * Math.PI * 0.5), 1.65) + 0.15;
        if (y > bestY) bestY = y;
      }
    }
    return bestY;
  }

  function getGroundInfo(x, z) {
    for (let i = 0; i < bridgeSegments.length; i++) {
      const s = bridgeSegments[i];
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      if (distToSegmentSq(x, z, s.x1, s.z1, s.x2, s.z2) <= s.halfW2) {
        return { walkable: true, height: s.y, surface: 'bridge' };
      }
    }

    let padY = -Infinity;
    for (const pad of landmarkRig.pads) {
      if ((x - pad.x) ** 2 + (z - pad.z) ** 2 <= pad.r * pad.r) {
        if (pad.y > padY) padY = pad.y;
      }
    }
    if (padY > -Infinity) {
      return { walkable: true, height: Math.max(padY, sampleHillHeight(x, z)), surface: 'plaza' };
    }

    for (let i = 0; i < islandMeta.length; i++) {
      const isl = islandMeta[i];
      if (x < isl.box.minX || x > isl.box.maxX || z < isl.box.minZ || z > isl.box.maxZ) continue;
      if (pointInPoly(x, z, isl.poly)) {
        const hY = sampleHillHeight(x, z);
        return { walkable: true, height: Math.max(1.15, hY), surface: 'island', islandName: isl.name };
      }
    }

    for (let i = 0; i < waterPolys.length; i++) {
      const w = waterPolys[i];
      if (x < w.box.minX || x > w.box.maxX || z < w.box.minZ || z > w.box.maxZ) continue;
      if (pointInPoly(x, z, w.poly)) {
        return { walkable: false, height: 0.12, surface: 'water' };
      }
    }

    return { walkable: true, height: -0.4, surface: 'land' };
  }

  /* --- 昼夜氛围切换（同步切换 IBL 环境贴图 + 雾效 + 水面反射 + 灯光 + 辉光） --- */
  function setTheme(name) {
    const key = name in THEMES ? name : 'day';
    const t = THEMES[key];
    currentTheme = key;

    fog.color.setHex(t.horizon);
    fog.density = t.fogDensity;
    scene.background.setHex(t.horizon);

    if (pmrem) {
      if (!envCache[key]) envCache[key] = createThemeEnvMap(pmrem, t);
      scene.environment = envCache[key].texture;
      // 关键：环境光只做"填阴影"，不能盖过主光，否则阴影消失、画面立刻变塑料
      scene.environmentIntensity = t.envIntensity;
    }

    skyObj.uniforms.uTop.value.set(t.skyTop);
    skyObj.uniforms.uMid.value.set(t.skyMid);
    skyObj.uniforms.uHorizon.value.setHex(t.horizon);
    skyObj.uniforms.uBottom.value.set(t.skyBottom);
    skyObj.uniforms.uSun.value.copy(t.sunDir);
    skyObj.uniforms.uSunCol.value.setHex(t.sunColor);
    skyObj.uniforms.uStarStrength.value = t.starStrength;

    sun.color.setHex(t.sunColor);
    sun.intensity = t.sunIntensity;

    hemi.color.setHex(t.hemiSky);
    hemi.groundColor.setHex(t.hemiGround);
    hemi.intensity = t.hemiIntensity;
    ambient.intensity = t.ambientIntensity;

    waterUniforms.uSun.value.copy(t.sunDir);
    waterUniforms.uSunCol.value.setHex(t.sunColor);
    waterUniforms.uDeep.value.set(t.waterDeep);
    waterUniforms.uShallow.value.set(t.waterShallow);
    waterUniforms.uSkyTop.value.set(t.skyTop);
    waterUniforms.uSkyMid.value.set(t.skyMid);
    waterUniforms.uHorizon.value.setHex(t.horizon);
    waterUniforms.uFogDensity.value = t.fogDensity;
    waterUniforms.uNightGlow.value = t.nightGlow;

    cityMat.emissiveIntensity = t.cityEmissive;
    landmarkRig.setNightGlow(t.nightGlow);

    for (const c of clouds) {
      c.material.color.setHex(t.cloudColor);
      c.material.opacity = c.userData.baseOpacity * t.cloudOpacity;
    }

    return currentTheme;
  }

  function cycleTheme() {
    const order = ['day', 'sunset', 'night'];
    const next = order[(order.indexOf(currentTheme) + 1) % order.length];
    return setTheme(next);
  }

  /* --- 每帧更新（含太阳投影范围跟随 + 地标字标动态显隐） --- */
  const clock = { t: 0 };
  function update(dt, elapsed, camera, focusPos) {
    clock.t += dt;
    waterUniforms.uTime.value = clock.t;
    waterUniforms.uCam.value.copy(camera.position);
    skyObj.uniforms.uTime.value = clock.t;
    skyObj.mesh.position.copy(camera.position);
    landmarkRig.update(dt, camera);

    const fx = focusPos ? focusPos.x : camera.position.x;
    const fz = focusPos ? focusPos.z : camera.position.z;
    const snapX = Math.round(fx / 4) * 4;
    const snapZ = Math.round(fz / 4) * 4;
    const dir = THEMES[currentTheme].sunDir;
    sunTarget.position.set(snapX, 0, snapZ);
    sunTarget.updateMatrixWorld();
    sun.position.set(snapX + dir.x * 320, dir.y * 320, snapZ + dir.z * 320);

    for (const c of clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 5200) c.position.x = -5200;
    }
  }

  function isForestBlocked(x, z, radius = 1.05) {
    for (let i = 0; i < islandForests.length; i++) {
      if (islandForests[i].isBlocked(x, z, radius)) return true;
    }
    return false;
  }

  function getForestCanopyHeight(x, z) {
    let best = 0;
    for (let i = 0; i < islandForests.length; i++) {
      const h = islandForests[i].getCanopyHeight(x, z);
      if (h > best) best = h;
    }
    return best;
  }

  return {
    root,
    sky: skyObj.mesh,
    sun,
    moonring: landmarkRig.moonring,
    spots: landmarkRig.spots || [],
    extraRoads: EDU_EXTRA_ROADS,
    forestStats: islandForests.map((f) => f.stats),
    update,
    waterUniforms,
    getGroundInfo,
    isForestBlocked,
    getForestCanopyHeight,
    setTheme,
    cycleTheme,
    getTheme: () => currentTheme,
    getPostParams: () => THEMES[currentTheme].post,
    themeNames: { day: '晴日', sunset: '黄昏', night: '夜景' },
  };
}
