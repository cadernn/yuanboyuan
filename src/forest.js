import * as THREE from 'three';
import { applyFoliageLighting, applyLeafTexture, enhanceSurface } from './detail.js';

/**
 * 成片树林系统（首期覆盖：中华教育岛，架构支持扩展到任意岛屿）
 *
 * 三位一体设计：
 * 1. 专属成片树冠无缝 PBR 贴图（assets/tex_forest_canopy.webp + bump）+ 世界空间双尺度防重复着色器
 * 2. 栅格精确挖除道路与景点后的「连片起伏林冠体块 + 林缘立体乔木/树干」，总计仅 4 次 Draw Call
 * 3. 与视觉完全同源的 O(1) 步行碰撞栅格：地面步行只能沿着道路与景点区域行走，起飞可自由越林
 */

/** 中华教育岛补齐的接驳石板步道（确保全岛 7 大景点与 4 座跨岛桥头 100% 物理连通） */
export const EDU_EXTRA_ROADS = [
  { kind: 'pedestrian', w: 5.5, bridge: 0, pts: [[-157, -878], [-162, -830], [-148, -774]] },
  { kind: 'pedestrian', w: 5.5, bridge: 0, pts: [[-433, -833], [-438, -781], [-380, -735], [-300, -700]] },
  { kind: 'pedestrian', w: 5.0, bridge: 0, pts: [[-648, -709], [-660, -760], [-558, -759]] },
  { kind: 'pedestrian', w: 5.0, bridge: 0, pts: [[-639, -945], [-621, -917], [-635, -835], [-660, -760]] },
  { kind: 'pedestrian', w: 6.0, bridge: 0, pts: [[-286, -555], [-220, -560], [-195, -618], [-150, -620], [-100, -657]] },
  { kind: 'pedestrian', w: 5.0, bridge: 0, pts: [[-300, -700], [-238, -672], [-195, -618]] },
];

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function distToSegSq(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return (px - x1) ** 2 + (pz - z1) ** 2;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / l2));
  const qx = x1 + t * dx;
  const qz = z1 + t * dz;
  return (px - qx) ** 2 + (pz - qz) ** 2;
}

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** 生成成片林冠专用材质：自定义无缝贴图 + 凹凸 + 世界空间双尺度防重复 + 叶片透射补光 */
function makeForestCanopyMaterial() {
  const loader = new THREE.TextureLoader();

  // 程序化即时占位纹理（WebP 加载前 100ms 内也不会闪白）
  const fallbackC = document.createElement('canvas');
  fallbackC.width = fallbackC.height = 128;
  const fg = fallbackC.getContext('2d');
  fg.fillStyle = '#33592e';
  fg.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 60; i++) {
    const rx = (i * 47.3) % 128;
    const ry = (i * 83.7) % 128;
    fg.fillStyle = i % 2 === 0 ? '#426e37' : '#264622';
    fg.beginPath();
    fg.arc(rx, ry, 10 + (i % 8), 0, Math.PI * 2);
    fg.fill();
  }
  const fallbackTex = new THREE.CanvasTexture(fallbackC);
  fallbackTex.wrapS = fallbackTex.wrapT = THREE.RepeatWrapping;
  fallbackTex.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: fallbackTex,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    bumpScale: 0.55,
  });

  loader.load('./assets/tex_forest_canopy.webp', (tex) => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    mat.map = tex;
    mat.needsUpdate = true;
  });

  loader.load('./assets/tex_forest_canopy_bump.webp', (tex) => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    mat.bumpMap = tex;
    mat.needsUpdate = true;
  });

  // 世界空间双尺度防重复采样 + 亚热带林相自然色温起伏
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vForestWorld;\nvarying vec2 vForestUv;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vForestWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #ifdef USE_MAP
          vForestUv = vMapUv;
        #else
          vForestUv = vForestWorld.xz * 0.032;
        #endif`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vForestWorld;\nvarying vec2 vForestUv;')
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          // 非整数双尺度叠加采样，高空俯瞰彻底消除平铺接缝
          vec3 fA = texture2D(map, vForestUv).rgb;
          vec3 fB = texture2D(map, vForestUv * 0.43 + vec2(0.37, 0.71)).rgb;
          vec3 fC = texture2D(map, vForestUv * 1.73 + vec2(0.61, 0.23)).rgb;
          vec3 fMix = fA * 0.56 + fB * 0.28 + fC * 0.16;
          diffuseColor.rgb *= fMix;
        #endif
        vec2 fp = vForestWorld.xz;
        float m1 = sin(fp.x * 0.017 + cos(fp.y * 0.014) * 1.6) * cos(fp.y * 0.019 - fp.x * 0.009);
        float m2 = sin(fp.x * 0.053 - fp.y * 0.047) * 0.5 + 0.5;
        vec3 sunCanopy = vec3(1.12, 1.08, 0.88);
        vec3 deepCanopy = vec3(0.76, 0.88, 0.78);
        diffuseColor.rgb *= mix(deepCanopy, sunCanopy, clamp(0.5 + m1 * 0.35 + (m2 - 0.5) * 0.18, 0.0, 1.0));`
      );
  };
  mat.customProgramCacheKey = () => 'forest-canopy-v1';

  // 叶片背光透射柔和补光，避免成片密林背光面死黑
  applyFoliageLighting(mat, 0.24);
  return mat;
}

/** 低面多球冠几何体（用于林缘与林冠拔尖乔木，打破连片网格轮廓） */
function makeEdgeTreeGeometry() {
  const parts = [
    [0, 0.36, 0, 1.48, 0.96, 1.48],
    [0.92, 0.04, 0.46, 0.98, 0.74, 0.98],
    [-0.84, 0.14, -0.54, 1.0, 0.78, 1.0],
  ];
  const geos = parts.map(([x, y, z, sx, sy, sz], idx) => {
    const g = new THREE.IcosahedronGeometry(1, 0);
    g.rotateY(idx * 1.15);
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    return g.index ? g.toNonIndexed() : g;
  });

  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);

  let off = 0;
  for (const g of geos) {
    g.computeVertexNormals();
    const gp = g.attributes.position;
    const gn = g.attributes.normal;
    pos.set(gp.array, off * 3);
    nor.set(gn.array, off * 3);
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i);
      const ny = gn.getY(i);
      const t = Math.max(0, Math.min(1, (y + 0.75) / 2.0));
      const shade = 0.65 + t * 0.42 + Math.max(0, ny) * 0.08;
      const idx = (off + i) * 3;
      col[idx] = Math.min(1.12, shade * 0.98);
      col[idx + 1] = Math.min(1.12, shade * 1.02);
      col[idx + 2] = Math.min(1.08, shade * 0.9);
      uv[(off + i) * 2] = x * 0.5 + z * 0.5;
      uv[(off + i) * 2 + 1] = x * 0.5 - z * 0.5;
    }
    off += gp.count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

/**
 * 为指定岛屿构建「全覆盖连片树林 + 林缘立体乔木 + 步行道路阻挡栅格」
 * @param {THREE.Group} parent
 * @param {{name:string, poly:number[][]}} island
 * @param {Array<{w:number, bridge:number, pts:number[][]}>} allRoads
 * @param {Array<{x:number, z:number, r:number}>} clearZones
 */
export function buildIslandForest(parent, island, allRoads, clearZones) {
  const poly = island.poly;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of poly) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const CELL = 5.0;
  const pad = 10;
  const x0 = Math.floor((minX - pad) / CELL) * CELL;
  const z0 = Math.floor((minZ - pad) / CELL) * CELL;
  const cols = Math.ceil((maxX + pad - x0) / CELL);
  const rows = Math.ceil((maxZ + pad - z0) / CELL);

  // 筛出穿过/邻近本岛的道路线段（含桥头接驳），加速栅格挖除
  const segs = [];
  for (const r of allRoads) {
    const halfW = Math.max(2.6, r.w * 0.5) + (r.bridge ? 3.5 : 2.1);
    const pad2 = halfW * halfW;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i];
      const [bx, bz] = r.pts[i + 1];
      if (Math.max(ax, bx) < minX - 24 || Math.min(ax, bx) > maxX + 24) continue;
      if (Math.max(az, bz) < minZ - 24 || Math.min(az, bz) > maxZ + 24) continue;
      segs.push({
        ax, az, bx, bz, pad2,
        minX: Math.min(ax, bx) - halfW,
        maxX: Math.max(ax, bx) + halfW,
        minZ: Math.min(az, bz) - halfW,
        maxZ: Math.max(az, bz) + halfW,
      });
    }
  }

  // 筛出位于本岛附近的景点净空区
  const localZones = clearZones.filter(
    (cz) => cz.x + cz.r > minX - 20 && cz.x - cz.r < maxX + 20 && cz.z + cz.r > minZ - 20 && cz.z - cz.r < maxZ + 20
  );

  // 1. 生成栅格掩码：1 = 密林，0 = 岛外 / 道路 / 景点净空区
  const mask = new Uint8Array(cols * rows);
  const inIsland = new Uint8Array(cols * rows);

  for (let r = 0; r < rows; r++) {
    const cz = z0 + (r + 0.5) * CELL;
    for (let c = 0; c < cols; c++) {
      const cx = x0 + (c + 0.5) * CELL;
      if (!pointInPoly(cx, cz, poly)) continue;
      const idx = r * cols + c;
      inIsland[idx] = 1;

      // 挖除景点区域
      let cleared = false;
      for (let i = 0; i < localZones.length; i++) {
        const zc = localZones[i];
        const dx = cx - zc.x;
        const dz = cz - zc.z;
        const rr = zc.r + 1.5;
        if (dx * dx + dz * dz <= rr * rr) {
          cleared = true;
          break;
        }
      }
      if (cleared) continue;

      // 挖除所有道路走廊
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (cx < s.minX || cx > s.maxX || cz < s.minZ || cz > s.maxZ) continue;
        if (distToSegSq(cx, cz, s.ax, s.az, s.bx, s.bz) <= s.pad2) {
          cleared = true;
          break;
        }
      }
      if (cleared) continue;

      mask[idx] = 1;
    }
  }

  // 去掉孤立单格碎点，防止路交叉口出现尴尬的一小坨树
  const cleaned = new Uint8Array(mask);
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const idx = r * cols + c;
      if (!mask[idx]) continue;
      const n = mask[idx - 1] + mask[idx + 1] + mask[idx - cols] + mask[idx + cols];
      if (n <= 1) cleaned[idx] = 0;
    }
  }
  mask.set(cleaned);

  // 2. 计算每格到最近边缘（道路/景点/岸边）的步数，做出自然隆起圆顶林海
  const edgeDist = new Uint8Array(cols * rows);
  for (let i = 0; i < mask.length; i++) edgeDist[i] = mask[i] ? 5 : 0;

  // 正反向两次扫描完成曼哈顿距离变换
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (!mask[idx]) continue;
      let d = 5;
      if (r === 0 || c === 0) d = 1;
      else d = Math.min(d, edgeDist[idx - 1] + 1, edgeDist[idx - cols] + 1);
      edgeDist[idx] = d;
    }
  }
  for (let r = rows - 1; r >= 0; r--) {
    for (let c = cols - 1; c >= 0; c--) {
      const idx = r * cols + c;
      if (!mask[idx]) continue;
      let d = edgeDist[idx];
      if (r === rows - 1 || c === cols - 1) d = 1;
      else d = Math.min(d, edgeDist[idx + 1] + 1, edgeDist[idx + cols] + 1);
      edgeDist[idx] = d;
    }
  }

  // 3. 计算角点平滑高度场（(cols+1) × (rows+1)），让林冠起伏连绵流畅
  const vCols = cols + 1;
  const vRows = rows + 1;
  const baseY = 1.06;
  const vertexY = new Float32Array(vCols * vRows);

  for (let vr = 0; vr < vRows; vr++) {
    const wz = z0 + vr * CELL;
    for (let vc = 0; vc < vCols; vc++) {
      const wx = x0 + vc * CELL;
      let sumD = 0;
      let cnt = 0;
      for (let dr = -1; dr <= 0; dr++) {
        const rr = vr + dr;
        if (rr < 0 || rr >= rows) continue;
        for (let dc = -1; dc <= 0; dc++) {
          const cc = vc + dc;
          if (cc < 0 || cc >= cols) continue;
          const d = edgeDist[rr * cols + cc];
          if (d > 0) {
            sumD += d;
            cnt++;
          }
        }
      }
      if (cnt === 0) {
        vertexY[vr * vCols + vc] = baseY;
      } else {
        const avgD = sumD / 4; // 0.25 ~ 5.0：靠近林缘自然缓缓贴向地面
        const crownProfile = Math.min(1, avgD / 2.2);
        const wave =
          Math.sin(wx * 0.048 + wz * 0.032) * 1.15 +
          Math.cos(wx * 0.095 - wz * 0.078) * 0.72 +
          (hash2(vc, vr) - 0.5) * 1.15;
        const h = 2.5 + crownProfile * 5.6 + wave * (0.4 + 0.6 * crownProfile);
        vertexY[vr * vCols + vc] = baseY + Math.max(1.8, h);
      }
    }
  }

  // 4. 构建成片树林主体网格（起伏顶面 + 自然收边侧坡） + 林下深阴影底面
  const pos = [];
  const uv = [];
  const col = [];
  const floorPos = [];

  const UV_SCALE = 1 / 28; // 每 28 米平铺一次 512px 树冠贴图（约含 20+ 簇乔木）
  const pushV = (x, y, z, u, v, shade) => {
    pos.push(x, y, z);
    uv.push(u, v);
    col.push(shade, shade * 1.01, shade * 0.96);
  };

  const pushTri = (ax, ay, az, au, av, as, bx, by, bz, bu, bv, bs, cx, cy, cz, cu, cv, cs) => {
    pushV(ax, ay, az, au, av, as);
    pushV(bx, by, bz, bu, bv, bs);
    pushV(cx, cy, cz, cu, cv, cs);
  };

  const edgeTreeSpots = [];
  const interiorTreeSpots = [];

  for (let r = 0; r < rows; r++) {
    const za = z0 + r * CELL;
    const zb = za + CELL;
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (!mask[idx]) continue;

      const xa = x0 + c * CELL;
      const xb = xa + CELL;

      // 顶面四角高度
      const y00 = vertexY[r * vCols + c];
      const y10 = vertexY[r * vCols + (c + 1)];
      const y01 = vertexY[(r + 1) * vCols + c];
      const y11 = vertexY[(r + 1) * vCols + (c + 1)];

      const s00 = Math.min(1.06, 0.76 + (y00 - baseY) * 0.036);
      const s10 = Math.min(1.06, 0.76 + (y10 - baseY) * 0.036);
      const s01 = Math.min(1.06, 0.76 + (y01 - baseY) * 0.036);
      const s11 = Math.min(1.06, 0.76 + (y11 - baseY) * 0.036);

      // 顶面两三角形（逆时针朝 +Y）
      pushTri(
        xa, y00, za, xa * UV_SCALE, za * UV_SCALE, s00,
        xa, y01, zb, xa * UV_SCALE, zb * UV_SCALE, s01,
        xb, y11, zb, xb * UV_SCALE, zb * UV_SCALE, s11
      );
      pushTri(
        xa, y00, za, xa * UV_SCALE, za * UV_SCALE, s00,
        xb, y11, zb, xb * UV_SCALE, zb * UV_SCALE, s11,
        xb, y10, za, xb * UV_SCALE, za * UV_SCALE, s10
      );

      // 林下阴影底面（y = 1.07，紧贴草坪但高于岛面，避免闪烁）
      const fy = 1.07;
      floorPos.push(xa, fy, za, xa, fy, zb, xb, fy, zb, xa, fy, za, xb, fy, zb, xb, fy, za);

      // 四向边界检测：生成林缘斜坡侧墙（略向外倾落脚在林下，消除生硬直立墙感）
      const hasN = r > 0 && mask[idx - cols];
      const hasS = r < rows - 1 && mask[idx + cols];
      const hasW = c > 0 && mask[idx - 1];
      const hasE = c < cols - 1 && mask[idx + 1];
      const botShade = 0.44;
      const skirtOut = 0.65;

      if (!hasN) {
        pushTri(
          xa, y00, za, xa * UV_SCALE, za * UV_SCALE, s00 * 0.86,
          xb, y10, za, xb * UV_SCALE, za * UV_SCALE, s10 * 0.86,
          xb, baseY, za - skirtOut, xb * UV_SCALE, (za - 3) * UV_SCALE, botShade
        );
        pushTri(
          xa, y00, za, xa * UV_SCALE, za * UV_SCALE, s00 * 0.86,
          xb, baseY, za - skirtOut, xb * UV_SCALE, (za - 3) * UV_SCALE, botShade,
          xa, baseY, za - skirtOut, xa * UV_SCALE, (za - 3) * UV_SCALE, botShade
        );
      }
      if (!hasS) {
        pushTri(
          xb, y11, zb, xb * UV_SCALE, zb * UV_SCALE, s11 * 0.86,
          xa, y01, zb, xa * UV_SCALE, zb * UV_SCALE, s01 * 0.86,
          xa, baseY, zb + skirtOut, xa * UV_SCALE, (zb + 3) * UV_SCALE, botShade
        );
        pushTri(
          xb, y11, zb, xb * UV_SCALE, zb * UV_SCALE, s11 * 0.86,
          xa, baseY, zb + skirtOut, xa * UV_SCALE, (zb + 3) * UV_SCALE, botShade,
          xb, baseY, zb + skirtOut, xb * UV_SCALE, (zb + 3) * UV_SCALE, botShade
        );
      }
      if (!hasW) {
        pushTri(
          xa, y01, zb, xa * UV_SCALE, zb * UV_SCALE, s01 * 0.86,
          xa, y00, za, xa * UV_SCALE, za * UV_SCALE, s00 * 0.86,
          xa - skirtOut, baseY, za, (xa - 3) * UV_SCALE, za * UV_SCALE, botShade
        );
        pushTri(
          xa, y01, zb, xa * UV_SCALE, zb * UV_SCALE, s01 * 0.86,
          xa - skirtOut, baseY, za, (xa - 3) * UV_SCALE, za * UV_SCALE, botShade,
          xa - skirtOut, baseY, zb, (xa - 3) * UV_SCALE, zb * UV_SCALE, botShade
        );
      }
      if (!hasE) {
        pushTri(
          xb, y10, za, xb * UV_SCALE, za * UV_SCALE, s10 * 0.86,
          xb, y11, zb, xb * UV_SCALE, zb * UV_SCALE, s11 * 0.86,
          xb + skirtOut, baseY, zb, (xb + 3) * UV_SCALE, zb * UV_SCALE, botShade
        );
        pushTri(
          xb, y10, za, xb * UV_SCALE, za * UV_SCALE, s10 * 0.86,
          xb + skirtOut, baseY, zb, (xb + 3) * UV_SCALE, zb * UV_SCALE, botShade,
          xb + skirtOut, baseY, za, (xb + 3) * UV_SCALE, za * UV_SCALE, botShade
        );
      }

      // 收集林缘与林内拔尖乔木点位（让地面沿路步行与高空航拍都极具层次）
      const cx = (xa + xb) * 0.5;
      const cz = (za + zb) * 0.5;
      const avgY = (y00 + y10 + y01 + y11) * 0.25;
      const rnd = hash2(c * 3.1 + 7, r * 5.7 + 11);
      if (edgeDist[idx] === 1 && (c + r) % 3 === 0 && rnd > 0.36) {
        edgeTreeSpots.push({ x: cx, z: cz, topY: avgY, s: 1.05 + rnd * 0.55, accent: rnd > 0.92 });
      } else if (edgeDist[idx] >= 2 && (c % 5 === 0 && r % 5 === 0) && rnd > 0.35) {
        interiorTreeSpots.push({ x: cx, z: cz, topY: avgY, s: 1.3 + rnd * 0.7, accent: rnd > 0.88 });
      }
    }
  }

  const group = new THREE.Group();
  group.name = `forest_${island.name || 'island'}`;

  // Draw Call 1: 成片林冠起伏主体
  const canopyGeo = new THREE.BufferGeometry();
  canopyGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  canopyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  canopyGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  canopyGeo.computeVertexNormals();
  canopyGeo.computeBoundingSphere();

  const canopyMesh = new THREE.Mesh(canopyGeo, makeForestCanopyMaterial());
  canopyMesh.castShadow = true;
  canopyMesh.receiveShadow = true;
  canopyMesh.matrixAutoUpdate = false;
  canopyMesh.updateMatrix();
  group.add(canopyMesh);

  // Draw Call 2: 林下深幽落叶地面
  const floorGeo = new THREE.BufferGeometry();
  floorGeo.setAttribute('position', new THREE.Float32BufferAttribute(floorPos, 3));
  floorGeo.computeVertexNormals();
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x263a21,
    roughness: 1.0,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  floorMesh.matrixAutoUpdate = false;
  floorMesh.updateMatrix();
  group.add(floorMesh);

  // Draw Call 3 & 4: 林缘立体乔木冠 + 树干（实例化合批）
  const allTrees = [...edgeTreeSpots, ...interiorTreeSpots];
  if (allTrees.length) {
    const crownGeo = makeEdgeTreeGeometry();
    const crownMat = applyLeafTexture(
      new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0 }),
      2
    );
    const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, allTrees.length);
    crownInst.castShadow = true;
    crownInst.receiveShadow = false;

    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 1, 5, 1, true);
    const trunkMat = enhanceSurface(new THREE.MeshStandardMaterial({ color: 0x5c4330, roughness: 1 }), {
      repeat: [2, 3],
      bumpScale: 0.3,
      lineScale: 5,
      dirtStrength: 0.45,
      dirtHeight: 2.0,
    });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, edgeTreeSpots.length);
    trunkInst.castShadow = false;
    trunkInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();
    const cA = new THREE.Color('#3e7334');
    const cB = new THREE.Color('#6b9c48');
    const cFlame = new THREE.Color('#cc5430');

    for (let i = 0; i < allTrees.length; i++) {
      const t = allTrees[i];
      const crownY = t.topY + 0.8 + t.s * 0.9;
      dummy.position.set(t.x, crownY, t.z);
      dummy.rotation.set(0, (t.x * 13.7 + t.z * 7.3) % (Math.PI * 2), 0);
      dummy.scale.set(2.3 * t.s, 1.95 * t.s, 2.3 * t.s);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);

      if (t.accent) {
        tmpCol.copy(cFlame);
      } else {
        const mixT = (Math.sin(t.x * 0.13 + t.z * 0.19) + 1) * 0.5;
        tmpCol.copy(cA).lerp(cB, mixT);
      }
      crownInst.setColorAt(i, tmpCol);
    }
    crownInst.instanceMatrix.needsUpdate = true;
    crownInst.instanceColor.needsUpdate = true;
    crownInst.boundingSphere = canopyGeo.boundingSphere.clone();
    crownInst.frustumCulled = true;
    group.add(crownInst);

    for (let i = 0; i < edgeTreeSpots.length; i++) {
      const t = edgeTreeSpots[i];
      const h = t.topY + 1.0 - baseY;
      dummy.position.set(t.x, baseY + h * 0.5, t.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1.0 * t.s, Math.max(2.6, h), 1.0 * t.s);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    trunkInst.boundingSphere = canopyGeo.boundingSphere.clone();
    trunkInst.frustumCulled = true;
    group.add(trunkInst);
  }

  parent.add(group);

  // 5. O(1) 碰撞与高度查询 API（与视觉栅格 100% 同源）
  const sampleMask = (x, z) => {
    const c = Math.floor((x - x0) / CELL);
    const r = Math.floor((z - z0) / CELL);
    if (c < 0 || c >= cols || r < 0 || r >= rows) return 0;
    return mask[r * cols + c];
  };

  function isBlocked(x, z, radius = 1.05) {
    if (x < x0 || x > x0 + cols * CELL || z < z0 || z > z0 + rows * CELL) return false;
    if (sampleMask(x, z)) return true;
    if (radius > 0) {
      if (sampleMask(x + radius, z) || sampleMask(x - radius, z)) return true;
      if (sampleMask(x, z + radius) || sampleMask(x, z - radius)) return true;
    }
    return false;
  }

  function getCanopyHeight(x, z) {
    const c = Math.floor((x - x0) / CELL);
    const r = Math.floor((z - z0) / CELL);
    if (c < 0 || c >= cols || r < 0 || r >= rows) return 0;
    if (!mask[r * cols + c]) return 0;
    return (
      (vertexY[r * vCols + c] +
        vertexY[r * vCols + (c + 1)] +
        vertexY[(r + 1) * vCols + c] +
        vertexY[(r + 1) * vCols + (c + 1)]) *
      0.25
    );
  }

  function containsPoint(x, z) {
    const c = Math.floor((x - x0) / CELL);
    const r = Math.floor((z - z0) / CELL);
    if (c < 0 || c >= cols || r < 0 || r >= rows) return false;
    return inIsland[r * cols + c] === 1;
  }

  return {
    group,
    isBlocked,
    getCanopyHeight,
    containsPoint,
    stats: {
      cols,
      rows,
      forestCells: mask.reduce((s, v) => s + v, 0),
      edgeTrees: edgeTreeSpots.length,
      interiorTrees: interiorTreeSpots.length,
      canopyTris: Math.round(pos.length / 9),
    },
  };
}
