#!/usr/bin/env node
/**
 * 把 OSM 原始数据转换成游戏用的低模地图数据 data/park.json
 * 数据来源: OpenStreetMap contributors, ODbL 1.0
 * 运行: node tools/build-park-data.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LAT0 = 24.5820;              // 地图原点：主展岛/温泉岛之间的园区中心
const LON0 = 118.0665;
const MX = 111320 * Math.cos(LAT0 * Math.PI / 180); // 每度经度米数
const MZ = 110900;                                   // 每度纬度米数

const project = (lat, lon) => [
  +((lon - LON0) * MX).toFixed(1),
  +(-(lat - LAT0) * MZ).toFixed(1),
];

const load = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const features = load('data/features.json');
const roadsRaw = load('data/roads.json');
const buildingsRaw = load('data/buildings.json');

/* ---------------- 几何工具 ---------------- */
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function simplify(points, tol = 2.5) {
  if (points.length <= 3) return points;
  const closed = dist(points[0], points[points.length - 1]) < 1e-6;
  const pts = closed ? points.slice(0, -1) : points.slice();
  if (pts.length <= 3) return closed ? [...pts, pts[0]] : pts;

  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const ax = pts[s][0], ay = pts[s][1];
    const bx = pts[e][0], by = pts[e][1];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let maxD2 = -1, idx = -1;
    for (let i = s + 1; i < e; i++) {
      const px = pts[i][0] - ax, py = pts[i][1] - ay;
      let d2;
      if (len2 === 0) d2 = px * px + py * py;
      else {
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len2));
        d2 = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      }
      if (d2 > maxD2) { maxD2 = d2; idx = i; }
    }
    if (maxD2 > tol * tol && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  const out = [];
  for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
  if (closed && dist(out[0], out[out.length - 1]) > 1e-6) out.push(out[0]);
  return out;
}

function area(poly) {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % n];
    a += x1 * z2 - x2 * z1;
  }
  return Math.abs(a) / 2;
}

function centroid(poly) {
  let x = 0, z = 0;
  for (const p of poly) { x += p[0]; z += p[1]; }
  return [x / poly.length, z / poly.length];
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

function ringArea(poly) { return area(poly); }

/* 把一个 relation 的成员 way 拼成闭合环 */
function stitch(waysLatLon) {
  const remain = waysLatLon.map((w) => w.slice());
  const rings = [];
  const near = (a, b) => Math.abs(a.lat - b.lat) < 2e-6 && Math.abs(a.lon - b.lon) < 2e-6;
  while (remain.length) {
    let cur = remain.shift();
    let grew = true;
    while (grew) {
      grew = false;
      for (let i = 0; i < remain.length; i++) {
        const w = remain[i];
        const end = cur[cur.length - 1], start = cur[0];
        if (near(end, w[0])) { cur = cur.concat(w.slice(1)); remain.splice(i, 1); grew = true; break; }
        if (near(end, w[w.length - 1])) { cur = cur.concat(w.slice(0, -1).reverse()); remain.splice(i, 1); grew = true; break; }
        if (near(start, w[w.length - 1])) { cur = w.slice(0, -1).concat(cur); remain.splice(i, 1); grew = true; break; }
        if (near(start, w[0])) { cur = w.slice(1).reverse().concat(cur); remain.splice(i, 1); grew = true; break; }
      }
    }
    rings.push(cur);
  }
  return rings;
}

const toLocal = (ring) => simplify(ring.map((p) => project(p.lat, p.lon)), 2.2);

/* ---------------- 水域 ---------------- */
const WATER = [];
const PONDS = [];

const bayRel = features.elements.find((e) => e.type === 'relation' && e.id === 2326042);
const memberIds = new Set(bayRel.members.map((m) => m.ref));
for (const role of ['outer']) {
  const ways = bayRel.members.filter((m) => m.role === role && m.type === 'way').map((m) => m.geometry);
  const rings = stitch(ways).map(toLocal).filter((r) => r.length >= 4);
  for (const r of rings) {
    const a = area(r);
    if (a < 20000) PONDS.push(r);   // 岛内小水塘，画在陆地之上
    else WATER.push(r);
  }
}
// 独立水体（不在 relation 内的湖泊/河道）
for (const e of features.elements) {
  const t = e.tags || {};
  if (e.type !== 'way' || memberIds.has(e.id)) continue;
  if (!(t.natural === 'water' || t.natural === 'wetland' || t.waterway === 'riverbank')) continue;
  if (!e.geometry || e.geometry.length < 4) continue;
  const r = toLocal(e.geometry);
  if (r.length >= 4) WATER.push(r);
}

/* ---------------- 岛与绿地 ---------------- */
// OSM 岛体几何沿用实测轮廓；OSM 标签整体偏粗、东南岸线内收，
// 岛名以卫星图 + 第三方 POI 核实的岛体归属为准（几何本身不动）。
const ISLAND_NAME_FIX = {
  174246339: 'D岛',          // 西北生态科普岛（西三门、毗邻中航城）
  174246340: '中华教育岛',    // 教育园 / 儿童公园 / 月光环所在岛
  174246341: '海洋岛',        // 东北滨海沙滩花海岛
  174247168: '闽台岛',        // 杏林阁红砖古厝岛
  174247171: '温泉岛',        // 天沐温泉度假村所在岛
  174247436: '主展岛',        // 南门—广场—主展馆中轴大岛
  1498612992: '主展岛东半岛',  // 东南半岛：民族风情园所在
};
const ISLANDS = [];
for (const e of features.elements.filter((e) => e.tags?.place === 'island' && e.geometry?.length >= 4)) {
  const poly = toLocal(e.geometry);
  if (poly.length < 4) continue;
  ISLANDS.push({ name: ISLAND_NAME_FIX[e.id] || e.tags.name || '', poly });
}

// OSM 闽台岛多边形在东北侧向北凸出一块水架，把月光环(346,-581)下方水道误包成岛面。
// 按卫星图岸线内收：z<-470 段东岸裁到 x<=230，让月光环及其南侧水道落回水面。
for (const isl of ISLANDS) {
  if (isl.name !== '闽台岛') continue;
  const cut = isl.poly.filter(([x, z]) => !(z < -470 && x > 230));
  if (cut.length >= 4) isl.poly = cut;
}

/* OSM 东南岸线内收约 60~300m，而真实「园博大道」中轴（南门花之门 → 广场 → 主展馆 → 月光环）
 * 纵贯主展岛南北。这里按卫星图岸线走向补两段贴合岛面多边形，把中轴锚点落回可行走岛面；
 * 多边形与既有 OSM 岛体重叠不影响点在多边形判定。 */
ISLANDS.push({
  name: '主展岛',
  // 主展岛中轴向南延伸：包住南门花之门(852,1375)与园博广场(874,1146)
  poly: [
    [300, 1100], [960, 1100], [1000, 1320], [880, 1420],
    [560, 1420], [300, 1300],
  ],
});
ISLANDS.push({
  name: '主展岛东半岛',
  // 东南大岛岸线向南补出：覆盖展馆—音乐喷泉一带真实陆面
  poly: [
    [500, -95], [900, -95], [920, 1080], [820, 1140], [520, 1080], [500, 500],
  ],
});
ISLANDS.push({
  name: '温泉岛',
  // 天沐温泉康养中心位于 OSM 温泉岛东侧岸外，补一段滨水岛面承接汤屋群(526,10)
  poly: [
    [40, -140], [560, -120], [560, 130], [60, 140],
  ],
});
ISLANDS.push({
  name: '中华教育岛',
  // OSM 教育岛多边形整体西偏约 120m，真实岛体（书院/儿童公园/古文字广场）落在其东岸外。
  // 按卫星图岸线补一段贴合岛面；月光环、海上生明月在东北岸外水面，不纳入本岛面。
  poly: [
    [-203, -464], [-152, -388], [30, -355], [172, -399],
    [250, -500], [213, -554], [71, -566], [-101, -510],
  ],
});

const GREENS = [];
for (const e of features.elements) {
  const t = e.tags || {};
  if (e.type !== 'way' || !e.geometry || e.geometry.length < 4) continue;
  let kind = null;
  if (t.leisure === 'park' || t.leisure === 'garden') kind = 'park';
  else if (t.landuse === 'grass' || t.landuse === 'meadow' || t.landuse === 'village_green' || t.landuse === 'recreation_ground') kind = 'grass';
  else if (t.landuse === 'forest') kind = 'forest';
  if (!kind) continue;
  const poly = toLocal(e.geometry);
  if (poly.length < 4) continue;
  GREENS.push({ kind, poly, name: t.name || '' });
}

/* ---------------- 道路 ---------------- */
const ROAD_WIDTH = {
  motorway: 15, trunk: 14, primary: 11, secondary: 9, tertiary: 7.5,
  residential: 6, unclassified: 5.5, living_street: 4.5, service: 3.5,
  pedestrian: 4, footway: 1.6, path: 1.6, cycleway: 2, steps: 1.6,
};
const ROADS = [];
for (const e of roadsRaw.elements) {
  if (e.type !== 'way' || !e.tags?.highway || !e.geometry || e.geometry.length < 2) continue;
  const hw = e.tags.highway;
  const w = ROAD_WIDTH[hw];
  if (!w) continue;
  const pts = simplify(e.geometry.map((p) => project(p.lat, p.lon)), hw.startsWith('foot') || hw === 'path' ? 2 : 3);
  if (pts.length < 2) continue;
  ROADS.push({
    w,
    pts,
    bridge: e.tags.bridge === 'yes' || e.tags.man_made === 'bridge' ? 1 : 0,
    kind: hw,
  });
}

const insideIslands = (x, z) => ISLANDS.some((i) => pointInPoly(x, z, i.poly));

/* ---------------- 建筑 ---------------- */
const BUILDINGS = [];
const parseHeight = (t) => {
  let h = parseFloat(t.height);
  if (Number.isFinite(h) && h > 0) return Math.min(h, 120);
  const lv = parseFloat(t['building:levels']);
  if (Number.isFinite(lv) && lv > 0) return Math.min(lv * 3.2, 120);
  const type = t.building;
  if (['garage', 'garages', 'shed', 'hut', 'carport'].includes(type)) return 3.2;
  if (['house', 'detached', 'residential'].includes(type)) return 9;
  if (['commercial', 'retail', 'office', 'hotel'].includes(type)) return 18;
  if (type === 'school' || type === 'university') return 14;
  return 8;
};

for (const e of buildingsRaw.elements) {
  if (e.type !== 'way' || !e.geometry || e.geometry.length < 4) continue;
  const poly = toLocal(e.geometry);
  if (poly.length < 4 || area(poly) < 12) continue;
  const c = centroid(poly);
  BUILDINGS.push({
    poly,
    h: parseHeight(e.tags || {}),
    base: insideIslands(c[0], c[1]) ? 1.0 : -1.0,
    // 调色板索引：白/米/蓝灰
    c: [0, 1, 2, 3][Math.abs(e.id) % 4],
  });
}

/* 远处的城市天际线（OSM 建筑稀疏，程序化补齐） */
let seed = 20260923;
const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

const inWater = (x, z) => WATER.some((w) => pointInPoly(x, z, w)) || PONDS.some((w) => pointInPoly(x, z, w));
const nearIsland = (x, z, pad) =>
  ISLANDS.some((i) => {
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    for (const p of i.poly) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]); }
    return x > minx - pad && x < maxx + pad && z > minz - pad && z < maxz + pad;
  });

let cityCount = 0;
for (let x = -3000; x <= 3200; x += 58) {
  for (let z = -3200; z <= 2400; z += 58) {
    const px = x + rng() * 24, pz = z + rng() * 24;
    if (rng() > 0.14) continue;
    if (nearIsland(px, pz, 170)) continue;
    if (inWater(px, pz)) continue;
    const w = 12 + rng() * 22, d = 12 + rng() * 22;
    const h = 8 + Math.pow(rng(), 2) * 55;
    const rot = rng() * Math.PI;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]
      .map(([cx, cz]) => [px + cx * cos - cz * sin, pz + cx * sin + cz * cos].map((v) => +v.toFixed(1)));
    BUILDINGS.push({ poly: corners, h: +h.toFixed(1), base: -1.0, c: [4, 5, 6, 7][cityCount % 4] });
    cityCount++;
  }
}

/* ---------------- 树木 ---------------- */
const TREES = [];
const treeKey = new Set();
function scatter(poly, count, base) {
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
  for (const p of poly) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]); }
  let placed = 0, tries = 0;
  while (placed < count && tries < count * 20) {
    tries++;
    const x = minx + rng() * (maxx - minx);
    const z = minz + rng() * (maxz - minz);
    if (!pointInPoly(x, z, poly)) continue;
    // 岛屿本体压在湾区水面多边形之上，所以岛上的树不能被"在水里"误杀
    if (PONDS.some((w) => pointInPoly(x, z, w))) continue;
    if (base !== 1.0 && inWater(x, z)) continue;
    const k = Math.round(x / 6) + ':' + Math.round(z / 6);
    if (treeKey.has(k)) continue;
    treeKey.add(k);
    TREES.push({
      x: +x.toFixed(1),
      z: +z.toFixed(1),
      s: +(0.7 + rng() * 0.9).toFixed(2),
      t: rng() < 0.16 ? 2 : rng() < 0.42 ? 1 : 0, // 0阔叶 1松 2棕榈
      b: base,
    });
    placed++;
  }
}
for (const isl of ISLANDS) {
  const a = area(isl.poly);
  scatter(isl.poly, Math.min(2600, Math.round(a / 340)), 1.0);
}
for (const g of GREENS) {
  if (area(g.poly) > 250000) continue; // 超大面不散树，避免满屏
  const base = insideIslands(...centroid(g.poly)) ? 1.0 : -1.0;
  const a = area(g.poly);
  scatter(g.poly, Math.min(520, Math.round(a / 1100)), base);
}

/* ---------------- 花圃（游戏化点缀） ---------------- */
const GARDENS = [];
const GARDEN_COLORS = [0xe88aa8, 0xf2cf6b, 0xf5efe4, 0xb79bdc, 0xf0a35e, 0xef7f6d];
for (const isl of ISLANDS) {
  const a = area(isl.poly);
  const count = Math.min(70, Math.round(a / 22000));
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
  for (const p of isl.poly) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]); }
  for (let i = 0, tries = 0; i < count && tries < count * 30; tries++) {
    const x = minx + rng() * (maxx - minx);
    const z = minz + rng() * (maxz - minz);
    if (!pointInPoly(x, z, isl.poly)) continue;
    if (PONDS.some((w) => pointInPoly(x, z, w))) continue;
    let nearBuilding = false;
    for (const b of BUILDINGS) {
      if (Math.abs(b.poly[0][0] - x) < 30 && Math.abs(b.poly[0][1] - z) < 30) { nearBuilding = true; break; }
    }
    if (nearBuilding) continue;
    GARDENS.push({ x: +x.toFixed(1), z: +z.toFixed(1), r: +(2.6 + rng() * 5).toFixed(1), c: Math.floor(rng() * GARDEN_COLORS.length) });
    i++;
  }
}

/* ---------------- 地标（以真实月光环为锚点，按真实相对方位/距离推算游戏坐标） ----------------
 * 口径：月光环游戏锚点固定 (-155, -942) 不动；其余景点用高德/卫星核实的真实经纬度，
 * 先投到米制平面（x 东向、z 北向反号），取其相对月光环的东向米差直接作游戏 x 差，
 * 北向米差 × 纵向比例 KZ=1.041 作游戏 z 差（KZ 由已对齐方位的主展岛点位反推中位）。
 * 不再套用旧投影原点整体平移。 */
const LANDMARKS = [];
// 月光环真实经纬度与游戏锚点（基准，不可改）
const MOON_REAL = [24.587237, 118.069921];
const MOON_GAME = { x: -155, z: -942 };
const KZ = 1.041;
const [moonRx, moonRz] = project(MOON_REAL[0], MOON_REAL[1]);
// 真实经纬度 -> 以月光环为锚点的游戏本地坐标
const anchorPt = (lat, lon) => {
  const [rx, rz] = project(lat, lon);
  const dx = rx - moonRx;                 // 东向米差 -> 游戏 x 差
  const north = -(rz - moonRz);            // 北向米（北为正）
  return { x: Math.round(MOON_GAME.x + dx), z: Math.round(MOON_GAME.z - north * KZ) };
};

// 杏林阁（闽台岛）24.584028,118.071994
LANDMARKS.push({ type: 'pagoda', name: '杏林阁', ...anchorPt(24.584028, 118.071994), h: 52, r: 10 });
// 月光环：教育岛东北岸外海域（锚点，不改）
LANDMARKS.push({ type: 'moonring', name: '月光环', ...MOON_GAME, h: 32, r: 24 });
// 主展览馆：主展岛中轴 24.572459,118.074968
LANDMARKS.push({ type: 'hall', name: '主展览馆', ...anchorPt(24.572459, 118.074968), h: 24, r: 46 });
// 南门花之门：主展岛南端主入口 24.569598,118.074911
LANDMARKS.push({ type: 'gate', name: '南门牌楼', ...anchorPt(24.569598, 118.074911) });
// 音乐喷泉：主展馆西侧广场 24.572551,118.074115
LANDMARKS.push({ type: 'fountain', name: '音乐喷泉', ...anchorPt(24.572551, 118.074115) });
// 园博广场：南门与展馆之间迎宾广场 24.571665,118.075131
LANDMARKS.push({ type: 'plaza', name: '园博广场', ...anchorPt(24.571665, 118.075131) });
// 中华教育岛 · 杏林书院 24.585844,118.067121
LANDMARKS.push({ type: 'academy', name: '杏林书院', ...anchorPt(24.585844, 118.067121) });
// 海洋岛花海（沙滩为其内部偏移子点）24.587952,118.074262
LANDMARKS.push({ type: 'flowers', name: '海洋岛花海', ...anchorPt(24.587952, 118.074262) });
// 温泉岛 · 滨水汤屋群 24.581914,118.071696
LANDMARKS.push({ type: 'hotspring', name: '温泉岛汤屋', ...anchorPt(24.581914, 118.071696) });
// 国际园：主展岛西北外国展园 24.577948,118.072140
LANDMARKS.push({ type: 'garden', name: '国际园', ...anchorPt(24.577948, 118.072140) });
// 民族风情园：主展岛东半岛 24.576775,118.076325
LANDMARKS.push({ type: 'ethnic', name: '民族风情园', ...anchorPt(24.576775, 118.076325) });
// D 岛生态湿地：公开库无独立可靠 POI（真实紧邻教育岛西侧）；游戏内落点待卫星/实测补点，
// 此处先给一个不参与相对推算的占位坐标，装配层同样标注待核。
LANDMARKS.push({ type: 'wetland', name: '生态湿地岛', x: -866, z: -781, pending: true });

/* ---------------- 输出 ---------------- */
const out = {
  meta: {
    name: '厦门园林博览苑',
    origin: { lat: LAT0, lon: LON0 },
    attribution: '地图数据 © OpenStreetMap 贡献者 (ODbL)',
    generated: new Date().toISOString().slice(0, 10),
  },
  water: WATER,
  ponds: PONDS,
  islands: ISLANDS,
  greens: GREENS,
  roads: ROADS,
  buildings: BUILDINGS,
  trees: TREES,
  gardens: GARDENS,
  gardensColors: GARDEN_COLORS,
  landmarks: LANDMARKS,
};

fs.writeFileSync(path.join(ROOT, 'data/park.json'), JSON.stringify(out));
const kb = (fs.statSync(path.join(ROOT, 'data/park.json')).size / 1024).toFixed(0);
console.log('--- 园博苑地图数据 ---');
console.log('水域', WATER.length, '块 / 小水塘', PONDS.length, '块');
console.log('岛屿', ISLANDS.length, ISLANDS.map((i) => `${i.name || '无名'}:${i.poly.length}点`).join(' '));
console.log('绿地', GREENS.length, '块');
console.log('道路', ROADS.length, '条');
console.log('建筑', BUILDINGS.length, `(其中程序化城市 ${cityCount})`);
console.log('树木', TREES.length, '棵 / 花圃', GARDENS.length, '处');
console.log('地标', LANDMARKS.map((l) => l.name).join(' / '));
console.log('输出 data/park.json', kb + 'KB');
