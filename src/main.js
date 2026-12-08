import * as THREE from 'three';
import { buildWorld } from './world.js';
import { HuangWeibao } from './player.js';
import { Course, START, WAYPOINTS } from './course.js';
import { HUD } from './hud.js';
import { GameAudio } from './audio.js';
import { PostPipeline } from './post.js';
import { clamp, damp } from './util.js';

window.__gameBooted = true;

/* ---------------- 渲染器 / 场景 ---------------- */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.prepend(renderer.domElement);

// 后处理会产生多次 render()，info 必须手动按帧重置，否则 HUD 只统计到最后一个小 pass
renderer.info.autoReset = false;
const post = new PostPipeline(renderer);

const scene = new THREE.Scene();
// 收紧 near/far 比例提升深度缓冲精度，消除岛屿与道路远距 Z-fighting
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 1.2, 9500);
camera.position.set(1400, 300, -50);

const hud = new HUD();
const audio = new GameAudio();
const keys = new Set();

const touchState = {
  move: 0,
  turn: 0,
  boost: false,
  jump: false,
  toggleFlight: false,
  descend: false,
};

const state = {
  mode: 'loading', // 'loading' | 'menu' | 'playing' | 'finished'
  freeRoam: false,
  paused: false,
  elapsed: 0,
  time: 0,
  penalty: 0,
  score: 0,
  rings: 0,
  best: 0,
  lastFrame: performance.now(),
  lastBoundaryToast: -99,
  lastForestToast: -99,
  showPerf: false,
  perfTimer: 0,
  perfFrames: 0,
  rafId: 0,
};

const input = {
  move: 0,
  turn: 0,
  boost: false,
  jump: false,
  toggleFlight: false,
  descend: false,
};

/* ---------------- 俯瞰地图模式状态 ---------------- */
const OVERVIEW_MIN_H = 110;
const OVERVIEW_MAX_H = 2600;
const OVERVIEW_DEFAULT_CENTER = { x: 40, z: -80, h: 1550 };

const overview = {
  active: false,
  x: 40,
  z: -80,
  targetX: 40,
  targetZ: -80,
  height: 920,
  targetHeight: 920,
  yaw: 0,
  targetYaw: 0,
  dragging: false,
  rotating: false,
  lastX: 0,
  lastY: 0,
  pinchDist: 0,
};

let world;
let player;
let course;

/* ---------------- 初始化 ---------------- */
const startBtn = document.getElementById('startBtn');
const roamBtn = document.getElementById('roamBtn');
const overviewStartBtn = document.getElementById('overviewStartBtn');
startBtn.disabled = true;
roamBtn.disabled = true;
if (overviewStartBtn) overviewStartBtn.disabled = true;
startBtn.textContent = '园区加载中…';

init().catch((err) => {
  console.error(err);
  startBtn.textContent = '加载失败';
  hud.toast('地图数据加载失败', 'bad', 0);
});

async function init() {
  const res = await fetch('./data/park.json');
  if (!res.ok) throw new Error(`park.json ${res.status}`);
  const park = await res.json();

  world = buildWorld(scene, park, renderer);
  post.setThemeParams(world.getPostParams());
  player = new HuangWeibao(scene);
  player.group.visible = false;
  course = new Course(scene, world.moonring);

  hud.setTotal(course.total);
  hud.initMap(park, START, WAYPOINTS, world.extraRoads || []);
  hud.initSpots(world.spots, teleportToSpot);
  hud.setThemeLabel(world.themeNames[world.getTheme()]);
  hud.setMuted(audio.muted);
  state.best = readBest();
  hud.setBest(state.best);

  state.mode = 'menu';
  camera.fov = 52;
  camera.updateProjectionMatrix();
  startBtn.disabled = false;
  roamBtn.disabled = false;
  if (overviewStartBtn) overviewStartBtn.disabled = false;
  startBtn.textContent = '开始跑酷挑战';

  bindEvents();
  bindOverviewControls();
  bindTouchControls();
  scheduleLoop();

  window.__game = {
    THREE, scene, camera, renderer, post, world, player, course, state, hud,
    overview, setOverview, teleportToSpot,
  };
}

/* ---------------- 渲染循环调度（失焦真停渲，不烧 GPU） ---------------- */
function scheduleLoop() {
  if (state.rafId || document.hidden) return;
  state.lastFrame = performance.now();
  state.rafId = requestAnimationFrame(loop);
}

function stopLoop() {
  if (!state.rafId) return;
  cancelAnimationFrame(state.rafId);
  state.rafId = 0;
}

/* ---------------- 事件 ---------------- */
function bindEvents() {
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    post.resize(window.innerWidth, window.innerHeight);
  });

  window.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;

    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(k)) e.preventDefault();
    keys.add(k);

    if (k === 'v' && state.mode === 'playing' && !state.paused) {
      setOverview(!overview.active);
      return;
    }
    if (k === 'escape' && overview.active) {
      setOverview(false);
      return;
    }
    if (overview.active) {
      if (k === '=' || k === '+') zoomOverview(0.78);
      if (k === '-' || k === '_') zoomOverview(1.28);
    }

    if (k === 'r' && state.mode !== 'loading') startGame(state.freeRoam);
    if ((k === 'p' || k === 'escape') && state.mode === 'playing') togglePause();
    if (k === 'm') toggleMute();
    if (k === 't' && world) switchTheme();
    if (k === 'i') togglePerfOverlay();
    if (k === 'tab' && state.mode === 'playing') {
      toggleFreeRoam();
    }
  });

  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => {
    keys.clear();
    overview.dragging = false;
    overview.rotating = false;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopLoop();
      if (state.mode === 'playing' && !state.paused) togglePause();
    } else {
      scheduleLoop();
    }
  });

  startBtn.addEventListener('click', () => startGame(false));
  roamBtn.addEventListener('click', () => startGame(true));
  if (overviewStartBtn) {
    overviewStartBtn.addEventListener('click', () => {
      startGame(true);
      setOverview(true, { fitAll: true });
    });
  }
  document.getElementById('againBtn').addEventListener('click', () => startGame(false));
  document.getElementById('againRoamBtn').addEventListener('click', () => startGame(true));
  document.getElementById('resumeBtn').addEventListener('click', () => togglePause());
  document.getElementById('themeBtn').addEventListener('click', () => switchTheme());
  document.getElementById('muteBtn').addEventListener('click', () => toggleMute());
  document.getElementById('overviewBtn')?.addEventListener('click', () => {
    if (state.mode === 'playing') setOverview(!overview.active);
  });
  document.getElementById('minimapWrap')?.addEventListener('click', () => {
    if (state.mode === 'playing') setOverview(!overview.active);
  });
  document.getElementById('modeBadge').addEventListener('click', () => {
    if (state.mode === 'playing') toggleFreeRoam();
  });
}

/* ---------------- 俯瞰地图模式控制（放大/缩小/平移/旋转） ---------------- */
function setOverview(on, opts = {}) {
  if (state.mode !== 'playing' && on) return;
  overview.active = !!on;
  overview.dragging = false;
  overview.rotating = false;
  keys.clear();

  if (overview.active) {
    if (opts.fitAll) {
      overview.targetX = OVERVIEW_DEFAULT_CENTER.x;
      overview.targetZ = OVERVIEW_DEFAULT_CENTER.z;
      overview.targetHeight = OVERVIEW_DEFAULT_CENTER.h;
      overview.targetYaw = 0;
    } else if (opts.x !== undefined && opts.z !== undefined) {
      overview.targetX = opts.x;
      overview.targetZ = opts.z;
      overview.targetHeight = clamp(opts.h ?? 360, OVERVIEW_MIN_H, OVERVIEW_MAX_H);
    } else {
      overview.targetX = player.position.x;
      overview.targetZ = player.position.z;
      overview.targetHeight = clamp(opts.h ?? 820, OVERVIEW_MIN_H, OVERVIEW_MAX_H);
      overview.targetYaw = 0;
    }
    if (opts.instant) {
      overview.x = overview.targetX;
      overview.z = overview.targetZ;
      overview.height = overview.targetHeight;
      overview.yaw = overview.targetYaw;
    }
    audio.setWind(0, false, false, false, 30);
    renderer.domElement.style.cursor = 'grab';
    hud.toast(opts.toast ?? '俯瞰地图模式 · 滚轮/按钮可放大缩小，拖拽可平移', 'good', 1600);
  } else {
    renderer.domElement.style.cursor = 'default';
    hud.toast('已回到跟随视角', 'good', 800);
  }

  hud.setOverview(overview.active, overview.targetHeight);
}

function zoomOverview(factor) {
  if (!overview.active) return;
  overview.targetHeight = clamp(overview.targetHeight * factor, OVERVIEW_MIN_H, OVERVIEW_MAX_H);
  hud.updateOverviewZoom(overview.targetHeight);
}

function bindOverviewControls() {
  const dom = renderer.domElement;

  document.getElementById('ovZoomIn')?.addEventListener('click', () => zoomOverview(0.74));
  document.getElementById('ovZoomOut')?.addEventListener('click', () => zoomOverview(1.34));
  document.getElementById('ovFitAll')?.addEventListener('click', () => {
    if (!overview.active) return;
    overview.targetX = OVERVIEW_DEFAULT_CENTER.x;
    overview.targetZ = OVERVIEW_DEFAULT_CENTER.z;
    overview.targetHeight = OVERVIEW_DEFAULT_CENTER.h;
    overview.targetYaw = 0;
    hud.updateOverviewZoom(overview.targetHeight);
  });
  document.getElementById('ovFocusPlayer')?.addEventListener('click', () => {
    if (!overview.active) return;
    overview.targetX = player.position.x;
    overview.targetZ = player.position.z;
    overview.targetHeight = 320;
    hud.updateOverviewZoom(overview.targetHeight);
  });
  document.getElementById('ovExitBtn')?.addEventListener('click', () => setOverview(false));

  // 鼠标滚轮平滑放大缩小
  dom.addEventListener(
    'wheel',
    (e) => {
      if (!overview.active) return;
      e.preventDefault();
      const factor = Math.exp(clamp(e.deltaY, -240, 240) * 0.0016);
      zoomOverview(factor);
    },
    { passive: false }
  );

  // 右键菜单屏蔽（俯瞰模式下右键用于旋转视角）
  dom.addEventListener('contextmenu', (e) => {
    if (overview.active) e.preventDefault();
  });

  // 鼠标左键拖拽平移 / 右键或 Shift+左键旋转
  dom.addEventListener('mousedown', (e) => {
    if (!overview.active) return;
    overview.lastX = e.clientX;
    overview.lastY = e.clientY;
    if (e.button === 2 || e.shiftKey) {
      overview.rotating = true;
    } else if (e.button === 0) {
      overview.dragging = true;
      dom.style.cursor = 'grabbing';
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (!overview.active || (!overview.dragging && !overview.rotating)) return;
    const dx = e.clientX - overview.lastX;
    const dy = e.clientY - overview.lastY;
    overview.lastX = e.clientX;
    overview.lastY = e.clientY;

    if (overview.rotating) {
      overview.targetYaw -= dx * 0.006;
    } else if (overview.dragging) {
      // 拖拽 1px 严格对应当前俯瞰高度下的屏幕世界米数，手感跟手
      const worldPerPx = (overview.height * 1.12) / Math.max(320, window.innerHeight);
      const cos = Math.cos(overview.yaw);
      const sin = Math.sin(overview.yaw);
      const moveRight = -dx * worldPerPx;
      const moveForward = -dy * worldPerPx;
      overview.targetX = clamp(overview.targetX + moveRight * cos - moveForward * sin, -1700, 1450);
      overview.targetZ = clamp(overview.targetZ + moveRight * sin + moveForward * cos, -1950, 1450);
    }
  });

  window.addEventListener('mouseup', () => {
    if (!overview.dragging && !overview.rotating) return;
    overview.dragging = false;
    overview.rotating = false;
    if (overview.active) dom.style.cursor = 'grab';
  });

  // 移动端单指平移 + 双指捏合缩放
  dom.addEventListener(
    'touchstart',
    (e) => {
      if (!overview.active) return;
      if (e.touches.length === 1) {
        overview.dragging = true;
        overview.lastX = e.touches[0].clientX;
        overview.lastY = e.touches[0].clientY;
      } else if (e.touches.length === 2) {
        overview.dragging = false;
        const a = e.touches[0];
        const b = e.touches[1];
        overview.pinchDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      }
    },
    { passive: true }
  );

  dom.addEventListener(
    'touchmove',
    (e) => {
      if (!overview.active) return;
      e.preventDefault();
      if (e.touches.length === 1 && overview.dragging) {
        const dx = e.touches[0].clientX - overview.lastX;
        const dy = e.touches[0].clientY - overview.lastY;
        overview.lastX = e.touches[0].clientX;
        overview.lastY = e.touches[0].clientY;
        const worldPerPx = (overview.height * 1.12) / Math.max(320, window.innerHeight);
        const cos = Math.cos(overview.yaw);
        const sin = Math.sin(overview.yaw);
        overview.targetX = clamp(overview.targetX + (-dx * cos + dy * sin) * worldPerPx, -1700, 1450);
        overview.targetZ = clamp(overview.targetZ + (-dx * sin - dy * cos) * worldPerPx, -1950, 1450);
      } else if (e.touches.length === 2) {
        const a = e.touches[0];
        const b = e.touches[1];
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        if (overview.pinchDist > 10 && d > 10) {
          zoomOverview(overview.pinchDist / d);
        }
        overview.pinchDist = d;
      }
    },
    { passive: false }
  );

  dom.addEventListener('touchend', () => {
    overview.dragging = false;
    overview.pinchDist = 0;
  });
}

function updateOverviewCamera(dt) {
  // 俯瞰模式下支持 WASD / 方向键平移地图，Q/E 旋转
  const moveFwd =
    (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
    (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  const moveRight =
    (keys.has('d') || keys.has('arrowright') ? 1 : 0) -
    (keys.has('a') || keys.has('arrowleft') ? 1 : 0);

  if (moveFwd !== 0 || moveRight !== 0) {
    const panSpeed = overview.height * 0.85;
    const cos = Math.cos(overview.yaw);
    const sin = Math.sin(overview.yaw);
    overview.targetX = clamp(overview.targetX + (moveRight * cos + moveFwd * sin) * panSpeed * dt, -1700, 1450);
    overview.targetZ = clamp(overview.targetZ + (moveRight * sin - moveFwd * cos) * panSpeed * dt, -1950, 1450);
  }
  if (keys.has('q')) overview.targetYaw += 1.2 * dt;
  if (keys.has('e')) overview.targetYaw -= 1.2 * dt;

  overview.x = damp(overview.x, overview.targetX, 9, dt);
  overview.z = damp(overview.z, overview.targetZ, 9, dt);
  overview.height = damp(overview.height, overview.targetHeight, 9, dt);
  overview.yaw = damp(overview.yaw, overview.targetYaw, 9, dt);

  // 76° 立体鸟瞰微倾角：既有地图清晰方位感，又能看清杏林阁、月光环、山丘与桥梁的 3D 立体高度
  const tiltBack = overview.height * 0.24;
  const cx = overview.x + Math.sin(overview.yaw) * tiltBack;
  const cz = overview.z + Math.cos(overview.yaw) * tiltBack;
  camera.position.set(cx, overview.height, cz);
  camera.up.set(0, 1, 0);
  camera.lookAt(overview.x, 4, overview.z);

  const targetFov = 48;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = damp(camera.fov, targetFov, 7, dt);
    camera.updateProjectionMatrix();
  }
  hud.updateOverviewZoom(overview.height);
}

/* ---------------- 左侧下拉：景点快速移动 ---------------- */
function teleportToSpot(spot) {
  if (!spot || !world || !player) return;

  // 若还在封面，自动以自由漫游进入
  if (state.mode === 'menu') {
    startGame(true);
  }
  if (state.paused) togglePause();

  audio.init();
  audio.ping(880, 0.26, 0.1, 'triangle');

  // 跑酷竞速模式下使用瞬移，自动切为自由漫游以保持计时公平
  let switchedToRoam = false;
  if (!state.freeRoam) {
    state.freeRoam = true;
    course.setEnabled(false);
    hud.setFreeRoam(true);
    switchedToRoam = true;
  }

  const g = world.getGroundInfo(spot.x, spot.z);
  const y = g.walkable ? g.height : 2.0;
  const lx = spot.lookX ?? spot.x;
  const lz = spot.lookZ ?? spot.z - 30;
  const yaw = Math.hypot(spot.x - lx, spot.z - lz) > 1 ? Math.atan2(spot.x - lx, spot.z - lz) : 0;

  player.group.visible = true;
  player.reset(spot.x, y, spot.z, yaw, 'ground');
  player.triggerBurst(0x5ff2ff);

  if (overview.active) {
    overview.targetX = lx;
    overview.targetZ = lz;
    overview.targetHeight = clamp(spot.overviewH ?? 280, OVERVIEW_MIN_H, OVERVIEW_MAX_H);
    hud.updateOverviewZoom(overview.targetHeight);
  } else {
    camera.position.set(spot.x + Math.sin(yaw) * 13.5, y + 5.2, spot.z + Math.cos(yaw) * 13.5);
    camera.lookAt(lx, y + 4.5, lz);
    player.updateFillLight(camera);
  }

  hud.toast(
    switchedToRoam ? `已抵达 · ${spot.name}（已切至自由漫游）` : `已抵达 · ${spot.name}`,
    'good',
    1500
  );
}

function bindTouchControls() {
  const wrap = document.getElementById('touchControls');
  const joyPad = document.getElementById('joyPad');
  const joyKnob = document.getElementById('joyKnob');
  if (!wrap || !joyPad || !joyKnob) return;

  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (isTouch) wrap.classList.add('active');

  let joyId = null;
  let joyCx = 0;
  let joyCy = 0;
  const maxR = 44;

  const updateJoy = (clientX, clientY) => {
    const dx = clientX - joyCx;
    const dy = clientY - joyCy;
    const d = Math.hypot(dx, dy);
    const scale = d > maxR ? maxR / d : 1;
    const nx = dx * scale;
    const ny = dy * scale;
    joyKnob.style.transform = `translate(${nx}px, ${ny}px)`;
    touchState.turn = clamp(-nx / maxR, -1, 1);
    touchState.move = clamp(-ny / maxR, -1, 1);
  };

  const resetJoy = () => {
    joyId = null;
    joyKnob.style.transform = 'translate(0px, 0px)';
    touchState.move = 0;
    touchState.turn = 0;
  };

  joyPad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.init();
    wrap.classList.add('active');
    const rect = joyPad.getBoundingClientRect();
    joyId = e.pointerId;
    joyCx = rect.left + rect.width * 0.5;
    joyCy = rect.top + rect.height * 0.5;
    joyPad.setPointerCapture(e.pointerId);
    updateJoy(e.clientX, e.clientY);
  });
  joyPad.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyId) return;
    e.preventDefault();
    updateJoy(e.clientX, e.clientY);
  });
  joyPad.addEventListener('pointerup', (e) => {
    if (e.pointerId === joyId) resetJoy();
  });
  joyPad.addEventListener('pointercancel', resetJoy);

  const bindBtn = (id, field) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    const down = (e) => {
      e.preventDefault();
      audio.init();
      touchState[field] = true;
      btn.classList.add('down');
    };
    const up = (e) => {
      e.preventDefault();
      touchState[field] = false;
      btn.classList.remove('down');
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
  };

  bindBtn('tJump', 'jump');
  bindBtn('tBoost', 'boost');
  bindBtn('tFlight', 'toggleFlight');
  bindBtn('tDescend', 'descend');
}

function toggleMute() {
  audio.init();
  audio.setMuted(!audio.muted);
  hud.setMuted(audio.muted);
  if (state.mode === 'playing') {
    hud.toast(audio.muted ? '已静音' : '音效已开启', 'good', 700);
  }
}

function togglePerfOverlay() {
  state.showPerf = !state.showPerf;
  state.perfTimer = 0;
  state.perfFrames = 0;
  hud.setPerf(state.showPerf, 'FPS -- | Tris -- | Calls --');
}

function switchTheme() {
  const next = world.cycleTheme();
  post.setThemeParams(world.getPostParams());
  const label = world.themeNames[next];
  hud.setThemeLabel(label);
  if (state.mode === 'playing') {
    hud.toast(`已切换 · ${label}园博苑`, 'good', 950);
  }
}

function toggleFreeRoam() {
  state.freeRoam = !state.freeRoam;
  course.setEnabled(!state.freeRoam);
  hud.setFreeRoam(state.freeRoam);
  hud.toast(state.freeRoam ? '自由漫游模式 · 尽情逛园博苑' : '已切回跑酷竞速模式', 'good', 1100);
}

/* ---------------- 流程 ---------------- */
function startGame(freeRoam = false) {
  if (state.mode === 'loading') return;

  audio.init();
  state.mode = 'playing';
  state.freeRoam = freeRoam;
  state.paused = false;
  overview.active = false;
  renderer.domElement.style.cursor = 'default';
  hud.setOverview(false, overview.height);
  state.time = 0;
  state.penalty = 0;
  state.score = 0;
  state.rings = 0;
  state.lastFrame = performance.now();

  const startYaw = START.yaw || 0;
  player.group.visible = true;
  player.reset(START.x, START.y, START.z, startYaw, 'ground');
  course.reset();
  course.setEnabled(!freeRoam);

  input.move = input.turn = 0;
  input.boost = input.jump = input.toggleFlight = input.descend = false;

  camera.fov = 58;
  camera.updateProjectionMatrix();
  camera.position.set(START.x + Math.sin(startYaw) * 12.5, START.y + 5.0, START.z + Math.cos(startYaw) * 12.5);
  camera.lookAt(START.x - Math.sin(startYaw) * 40, START.y + 4, START.z - Math.cos(startYaw) * 40);

  hud.reset();
  hud.setFreeRoam(freeRoam);
  hud.show();
  hud.showStart(false);
  hud.hideEnd();
  hud.showPause(false);

  hud.toast(
    freeRoam ? '自由漫游 · W疾跑 / 双击空格或按F御风起飞' : '黄未宝出发！冲过南门牌楼，双击空格起飞',
    'good',
    2400
  );
}

function togglePause() {
  if (state.mode !== 'playing') return;
  state.paused = !state.paused;
  hud.showPause(state.paused);
  if (state.paused) audio.setWind(0, false, false, false, 30);
  keys.clear();
}

function handleWaterSplash() {
  audio.crash();
  player.triggerShake(0.65);
  if (state.freeRoam) {
    hud.toast('踏浪起飞！', 'good', 900);
    player.enterFlight(audio, 18);
    return;
  }

  state.penalty += 3;
  hud.toast('落水啦 · +3s', 'bad', 1100);

  let x = START.x, y = START.y, z = START.z, yaw = START.yaw || 0, mode = 'ground';
  if (course.index > 0) {
    const last = course.rings[course.index - 1];
    const n = last.normal;
    if (last.isGround) {
      x = last.pos.x - n.x * 20;
      y = 1.15;
      z = last.pos.z - n.z * 20;
      yaw = Math.atan2(-n.x, -n.z);
      mode = 'ground';
    } else {
      x = last.pos.x - n.x * 42;
      y = Math.max(18, last.pos.y + 8);
      z = last.pos.z - n.z * 42;
      yaw = Math.atan2(-n.x, -n.z);
      mode = 'flight';
    }
  }

  player.reset(x, y, z, yaw, mode);
  course.onRespawn();
  camera.position.set(x + Math.sin(yaw) * 16, y + 6, z + Math.cos(yaw) * 16);
}

function finish() {
  state.mode = 'finished';
  state.rings = course.total;
  state.score = course.total * 1000 + Math.max(0, Math.round((260 - (state.time + state.penalty)) * 10));
  audio.finish();
  player.triggerShake(0.5);

  const finalTime = state.time + state.penalty;
  const isBest = !state.best || finalTime < state.best;
  if (isBest) {
    state.best = finalTime;
    writeBest(finalTime);
    hud.setBest(finalTime);
  }

  hud.updateTarget(null, camera, player.position);
  hud.showEnd({
    time: finalTime,
    rings: course.total,
    total: course.total,
    score: state.score,
    best: state.best,
    isBest,
  });
  hud.toast('', 'good', 0);
}

/* ---------------- 主循环 ---------------- */
function loop(now) {
  state.rafId = 0;
  if (document.hidden) return;
  state.rafId = requestAnimationFrame(loop);

  const dt = clamp((now - state.lastFrame) / 1000, 0, 0.05);
  state.lastFrame = now;
  state.elapsed += dt;
  renderer.info.reset();
  let sceneTris = 0;
  let sceneCalls = 0;

  let surface = 'island';

  if (state.mode === 'menu') {
    menuCamera(state.elapsed);
  } else if (!state.paused) {
    if (overview.active) {
      // 俯瞰地图模式：冻结角色物理，流畅操控高空缩放与平移，水面/风车/地标持续动画
      updateOverviewCamera(dt);
      course.update(player.position, dt, state.elapsed);
      player.updateFillLight(camera);
      hud.update({
        rings: state.rings,
        total: course.total,
        time: state.time + state.penalty,
        speed: 0,
        alt: overview.height,
        pos: { x: overview.x, z: overview.z },
        boost: player.energy,
        stance: player.mode,
      });
      hud.drawMap(player, course, state.elapsed, overview);
    } else {
      if (state.mode === 'playing') {
        readInput();
        const ev = player.update(dt, input, world, audio, state.elapsed);
        surface = ev.surface;
        if (!state.freeRoam) state.time += dt;

        if (ev.tookOff) {
          hud.toast('御风飞行！', 'good', 750);
        } else if (ev.hitForest && state.elapsed - state.lastForestToast > 3.5) {
          state.lastForestToast = state.elapsed;
          hud.toast('前方为教育岛密林 · 请沿步道前行，或按 F 起飞越林', 'good', 1300);
        }

        if (ev.splashed) {
          handleWaterSplash();
        } else {
          if (!state.freeRoam) {
            handleCourseEvent(course.update(player.position, dt, state.elapsed));
          } else {
            course.update(player.position, dt, state.elapsed);
          }
          checkBounds();
        }
      } else {
        const ev = player.update(
          dt,
          { move: 0, turn: 0.25, boost: false, jump: false, toggleFlight: false, descend: false },
          world,
          null,
          state.elapsed
        );
        surface = ev.surface;
        course.update(player.position, dt, state.elapsed);
      }

      player.updateCamera(camera, dt);
      player.updateFillLight(camera);

      hud.update({
        rings: state.rings,
        total: course.total,
        time: state.time + state.penalty,
        speed: player.speed,
        alt: player.position.y,
        pos: player.position,
        boost: player.energy,
        stance: player.mode,
      });
      hud.updateTarget(state.mode === 'playing' && !state.freeRoam ? course.current : null, camera, player.position);
      hud.drawMap(player, course, state.elapsed, overview);
      audio.setWind(
        player.speed,
        state.mode === 'playing' && input.boost,
        player.mode === 'flight',
        surface === 'water',
        player.position.y
      );
    }
  }

  const focusPos =
    state.mode === 'menu'
      ? { x: -179, z: -765 }
      : overview.active
        ? { x: overview.x, z: overview.z }
        : player?.position;
  world.update(dt, state.elapsed, camera, focusPos);

  // 先单独统计主场景的 triangles / calls（后处理 pass 不混进画面预算）
  if (state.showPerf) {
    renderer.info.reset();
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    sceneTris = renderer.info.render.triangles;
    sceneCalls = renderer.info.render.calls;
    renderer.info.reset();
  }

  post.render(scene, camera);

  if (state.showPerf) {
    state.perfTimer += dt;
    state.perfFrames++;
    if (state.perfTimer >= 0.4) {
      const fps = Math.round(state.perfFrames / state.perfTimer);
      const trisK = (sceneTris / 1000).toFixed(1);
      hud.setPerf(
        true,
        `FPS ${fps} | Tris ${trisK}k | Calls ${sceneCalls}${post.enabled ? (post.ssaoEnabled ? ' | SSAO+Bloom' : ' | Bloom') : ' | Post OFF'}`
      );
      state.perfTimer = 0;
      state.perfFrames = 0;
    }
  }
}

function readInput() {
  const keyMove =
    (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
    (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  const keyTurn =
    (keys.has('a') || keys.has('arrowleft') ? 1 : 0) -
    (keys.has('d') || keys.has('arrowright') ? 1 : 0);

  input.move = keyMove !== 0 ? keyMove : touchState.move;
  input.turn = keyTurn !== 0 ? keyTurn : touchState.turn;
  input.boost = keys.has('shift') || touchState.boost;
  input.jump = keys.has(' ') || touchState.jump;
  input.toggleFlight = keys.has('f') || touchState.toggleFlight;
  input.descend = keys.has('c') || touchState.descend;
}

function handleCourseEvent(ev) {
  if (!ev.passed) return;

  if (ev.finished) {
    finish();
    return;
  }

  state.rings = course.index;
  state.score = course.index * 1000;
  audio.ring();
  player.triggerShake(0.32);

  const nextLabel = ev.nextRing?.label;
  const msg = nextLabel
    ? `环门 ${course.index}/${course.total} · ${nextLabel}`
    : `环门 ${course.index} / ${course.total}`;
  hud.toast(msg, 'good', 1200);
}

function checkBounds() {
  const x = player.position.x;
  const z = player.position.z;
  if (x < -2700 || x > 2800 || z < -2700 || z > 2300) {
    if (state.elapsed - state.lastBoundaryToast > 3) {
      state.lastBoundaryToast = state.elapsed;
      hud.toast('已飞出园博苑边界，请返航', 'bad', 1200);
    }
  }
}

function menuCamera(t) {
  // 环绕真实核心岛链：教育岛书院 (-438, -781) ↔ 月光环 (-155, -942) ↔ 杏林阁 (55, -572)
  const a = t * 0.085 + 0.45;
  const cx = -179, cz = -765;
  camera.position.set(cx + Math.cos(a) * 720, 200 + Math.sin(a * 0.8) * 38, cz + Math.sin(a) * 720);
  camera.lookAt(-179, 26, -765);
}

/* ---------------- 本地最佳成绩 ---------------- */
const BEST_KEY = 'yuanboyuan.huangweibao.best';
function readBest() {
  try {
    const v = parseFloat(localStorage.getItem(BEST_KEY));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}
function writeBest(v) {
  try {
    localStorage.setItem(BEST_KEY, String(v));
  } catch {
    /* 隐私模式忽略 */
  }
}
