import * as THREE from 'three';
import { formatTime, formatDistance } from './util.js';

const MAP = { x0: -1750, x1: 1520, z0: -1760, z1: 1500, size: 376 };

const mapX = (x) => ((x - MAP.x0) / (MAP.x1 - MAP.x0)) * MAP.size;
const mapY = (z) => ((z - MAP.z0) / (MAP.z1 - MAP.z0)) * MAP.size;

function polyPath(ctx, poly) {
  ctx.beginPath();
  for (let i = 0; i < poly.length; i++) {
    const x = mapX(poly[i][0]);
    const y = mapY(poly[i][1]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

const STANCE_LABELS = {
  ground: { text: '地面疾跑', cls: 'ground' },
  jump: { text: '凌空腾跃', cls: 'jump' },
  flight: { text: '御风飞行', cls: 'flight' },
};

export class HUD {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      ringRow: document.getElementById('ringRow'),
      timeRow: document.getElementById('timeRow'),
      ringCount: document.getElementById('ringCount'),
      time: document.getElementById('time'),
      speed: document.getElementById('speed'),
      alt: document.getElementById('alt'),
      coord: document.getElementById('coord'),
      stanceBadge: document.getElementById('stanceBadge'),
      overviewBtn: document.getElementById('overviewBtn'),
      modeBadge: document.getElementById('modeBadge'),
      themeBtn: document.getElementById('themeBtn'),
      muteBtn: document.getElementById('muteBtn'),
      perfBadge: document.getElementById('perfBadge'),
      spotSelect: document.getElementById('spotSelect'),
      spotGoBtn: document.getElementById('spotGoBtn'),
      spotSub: document.getElementById('spotSub'),
      tpModeTag: document.getElementById('tpModeTag'),
      overviewControls: document.getElementById('overviewControls'),
      ovZoomText: document.getElementById('ovZoomText'),
      mapTip: document.getElementById('mapTip'),
      hint: document.getElementById('hint'),
      boost: document.getElementById('boost'),
      boostFill: document.getElementById('boostFill'),
      chip: document.getElementById('targetChip'),
      chipArrow: document.getElementById('targetArrow'),
      chipDist: document.getElementById('targetDist'),
      toast: document.getElementById('toast'),
      start: document.getElementById('start'),
      end: document.getElementById('end'),
      pause: document.getElementById('pause'),
      startTotal: document.getElementById('startTotal'),
      bestTime: document.getElementById('bestTime'),
      endTime: document.getElementById('endTime'),
      endRings: document.getElementById('endRings'),
      endScore: document.getElementById('endScore'),
      endBest: document.getElementById('endBest'),
      endLine: document.getElementById('endLine'),
      endBadge: document.getElementById('endBadge'),
    };

    this.mapCanvas = document.getElementById('minimap');
    this.mapCtx = this.mapCanvas.getContext('2d');
    this.base = document.createElement('canvas');
    this.base.width = this.base.height = MAP.size;
    this.baseCtx = this.base.getContext('2d');

    this.toastTimer = 0;
    this.total = 0;
    this.freeRoam = false;
    this._projVec = new THREE.Vector3();
  }

  setTotal(n) {
    this.total = n;
    this.el.startTotal.textContent = String(n);
    this.el.ringCount.textContent = `0 / ${n}`;
  }

  setBest(seconds) {
    this.el.bestTime.textContent = seconds ? formatTime(seconds) : '--';
  }

  setFreeRoam(isFree) {
    this.freeRoam = isFree;
    this.el.modeBadge.textContent = isFree ? '自由漫游 · Tab切换' : '跑酷竞速 · Tab切换';
    this.el.ringRow.style.opacity = isFree ? '0.45' : '1';
    this.el.timeRow.style.opacity = isFree ? '0.45' : '1';
    if (isFree) this.el.chip.classList.add('hidden');
  }

  setThemeLabel(label) {
    this.el.themeBtn.textContent = `天色：${label} (T)`;
  }

  setMuted(muted) {
    if (this.el.muteBtn) {
      this.el.muteBtn.textContent = muted ? '🔇 静音 (M)' : '🔊 音效 (M)';
    }
  }

  setPerf(show, text = '') {
    if (!this.el.perfBadge) return;
    this.el.perfBadge.classList.toggle('hidden', !show);
    if (show) this.el.perfBadge.textContent = text;
  }

  /** 初始化左侧「景点快速移动」下拉列表 */
  initSpots(spots, onSelect) {
    const sel = this.el.spotSelect;
    const goBtn = this.el.spotGoBtn;
    if (!sel) return;

    this._spots = spots || [];
    sel.innerHTML = '';

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = '— 选择景点快速抵达 —';
    sel.appendChild(placeholder);

    const groups = new Map();
    for (const sp of this._spots) {
      const gName = sp.group || '园博苑景点';
      if (!groups.has(gName)) groups.set(gName, []);
      groups.get(gName).push(sp);
    }

    for (const [gName, list] of groups.entries()) {
      const og = document.createElement('optgroup');
      og.label = gName;
      for (const sp of list) {
        const opt = document.createElement('option');
        opt.value = sp.id;
        opt.textContent = sp.name;
        og.appendChild(opt);
      }
      sel.appendChild(og);
    }

    const trigger = () => {
      const id = sel.value;
      if (!id) return;
      const found = this._spots.find((s) => s.id === id);
      if (!found) return;
      if (this.el.spotSub) this.el.spotSub.textContent = `${found.name} · ${found.sub || ''}`;
      sel.blur();
      onSelect(found);
    };

    sel.addEventListener('change', trigger);
    sel.addEventListener('keydown', (e) => e.stopPropagation());
    if (goBtn) {
      goBtn.addEventListener('click', () => {
        if (!sel.value && this._spots.length) sel.value = this._spots[0].id;
        trigger();
      });
    }
  }

  /** 切换俯瞰地图模式 UI 状态 */
  setOverview(active, height = 900) {
    if (this.el.overviewBtn) {
      this.el.overviewBtn.classList.toggle('overview-on', active);
      this.el.overviewBtn.textContent = active ? '退出俯瞰 (V)' : '俯瞰地图 (V)';
    }
    if (this.el.overviewControls) {
      this.el.overviewControls.classList.toggle('hidden', !active);
    }
    if (this.el.ovZoomText) {
      this.el.ovZoomText.textContent = `${Math.round(height)} m`;
    }
    if (this.el.mapTip) {
      this.el.mapTip.textContent = active ? '俯瞰中 · 点击退出' : '点击俯瞰 (V)';
    }
    if (this.el.tpModeTag) {
      this.el.tpModeTag.textContent = active ? '俯瞰定位' : '瞬移抵达';
    }
    if (this.el.hint) {
      this.el.hint.innerHTML = active
        ? '滚轮 / + − 放大缩小 &nbsp;·&nbsp; 左键拖拽 / WASD 平移 &nbsp;·&nbsp; 右键拖拽旋转 &nbsp;·&nbsp; 左侧下拉快速飞移景点 &nbsp;·&nbsp; V 退出俯瞰'
        : 'W/S 疾跑·爬升俯冲 &nbsp;·&nbsp; A/D 转向 &nbsp;·&nbsp; Space 跳/双击起飞 &nbsp;·&nbsp; F 切飞行 &nbsp;·&nbsp; V 俯瞰地图 &nbsp;·&nbsp; T 天色 &nbsp;·&nbsp; I 性能';
    }
    if (active && this.el.chip) {
      this.el.chip.classList.add('hidden');
    }
  }

  updateOverviewZoom(height) {
    if (this.el.ovZoomText) {
      this.el.ovZoomText.textContent = `${Math.round(height)} m`;
    }
  }

  reset() {
    this.el.ringCount.textContent = `0 / ${this.total}`;
    this.el.time.textContent = '00:00.0';
    this.el.chip.classList.add('hidden');
    this.toast('', 'good', 0);
  }

  show() {
    this.el.hud.classList.add('on');
  }

  hide() {
    this.el.hud.classList.remove('on');
  }

  showStart(show) {
    this.el.start.classList.toggle('hidden', !show);
  }

  showEnd(data) {
    this.el.endTime.textContent = formatTime(data.time);
    this.el.endRings.textContent = `${data.rings} / ${data.total}`;
    this.el.endScore.textContent = String(data.score);
    this.el.endBest.textContent = formatTime(data.best);
    this.el.endBadge.textContent = data.isBest ? 'NEW BEST · 新纪录' : 'COURSE COMPLETE';
    this.el.endLine.textContent = data.isBest
      ? '黄未宝刷新了园博苑最快纪录！杏林湾的清风都为你喝彩。'
      : '黄未宝一路从南门牌楼飞跃到月光环，打卡了整座厦门园博苑！';
    this.el.end.classList.remove('hidden');
  }

  hideEnd() {
    this.el.end.classList.add('hidden');
  }

  showPause(show) {
    this.el.pause.classList.toggle('hidden', !show);
  }

  toast(text, kind = 'good', duration = 1100) {
    clearTimeout(this.toastTimer);
    const t = this.el.toast;
    t.textContent = text;
    t.className = kind === 'bad' ? 'bad on' : 'good on';
    if (duration > 0) {
      this.toastTimer = setTimeout(() => {
        t.classList.remove('on');
      }, duration);
    } else {
      t.classList.remove('on');
    }
  }

  update({ rings, total, time, speed, alt, boost, stance, pos }) {
    this.el.ringCount.textContent = `${rings} / ${total}`;
    this.el.time.textContent = formatTime(time);
    this.el.speed.textContent = String(Math.round(Math.abs(speed) * 3.6));
    this.el.alt.textContent = String(Math.max(0, Math.round(alt)));
    if (this.el.coord) {
      this.el.coord.textContent = pos
        ? `${Math.round(pos.x)}, ${Math.round(pos.z)}`
        : '--, --';
    }
    const pct = Math.max(0, Math.min(100, boost));
    this.el.boostFill.style.width = `${pct}%`;
    this.el.boost.classList.toggle('low', pct < 25);

    const st = STANCE_LABELS[stance] || STANCE_LABELS.ground;
    this.el.stanceBadge.textContent = st.text;
    this.el.stanceBadge.className = `pill stance ${st.cls}`;
  }

  /** 屏幕上的下一环指示器 */
  updateTarget(ring, camera, playerPos) {
    if (!ring || this.freeRoam) {
      this.el.chip.classList.add('hidden');
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const v = this._projVec.copy(ring.pos).project(camera);
    let x = (v.x * 0.5 + 0.5) * w;
    let y = (-v.y * 0.5 + 0.5) * h;

    const behind = v.z > 1;
    if (behind) {
      x = w - x;
      y = h - y;
    }

    const margin = 78;
    const onScreen = !behind && x > margin && x < w - margin && y > margin && y < h - margin;
    if (!onScreen) {
      const cx = w / 2, cy = h / 2;
      let dx = x - cx, dy = y - cy;
      if (Math.abs(dx) < 1e-3 && Math.abs(dy) < 1e-3) dy = -1;
      const kx = (w / 2 - margin) / Math.abs(dx || 1e-6);
      const ky = (h / 2 - margin) / Math.abs(dy || 1e-6);
      const k = Math.min(kx, ky);
      x = cx + dx * k;
      y = cy + dy * k;
    }

    this.el.chip.classList.remove('hidden');
    this.el.chip.style.left = `${x}px`;
    this.el.chip.style.top = `${y}px`;
    const dist = formatDistance(ring.pos.distanceTo(playerPos));
    this.el.chipDist.textContent = ring.label ? `${ring.label} · ${dist}` : dist;

    const ang = (Math.atan2(y - h / 2, x - w / 2) * 180) / Math.PI;
    this.el.chipArrow.style.transform = `rotate(${ang}deg)`;
  }

  /* ---------------- 小地图 ---------------- */
  initMap(park, start, waypoints, extraRoads = []) {
    const ctx = this.baseCtx;
    ctx.clearRect(0, 0, MAP.size, MAP.size);
    ctx.fillStyle = '#82927b';
    ctx.fillRect(0, 0, MAP.size, MAP.size);

    ctx.fillStyle = '#2f6f86';
    for (const poly of park.water) { polyPath(ctx, poly); ctx.fill(); }

    ctx.fillStyle = '#79a75f';
    ctx.strokeStyle = '#5c8546';
    ctx.lineWidth = 1.1;
    for (const isl of park.islands) {
      polyPath(ctx, isl.poly);
      ctx.fillStyle = isl.name && isl.name.includes('教育') ? '#45743c' : '#79a75f';
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(89,135,68,0.5)';
    for (const g of park.greens) { polyPath(ctx, g.poly); ctx.fill(); }

    ctx.strokeStyle = 'rgba(232,226,210,0.88)';
    ctx.lineWidth = 1.1;
    for (const r of [...park.roads, ...extraRoads]) {
      if (r.w < 3.5 || !r.pts.length) continue;
      ctx.beginPath();
      for (let i = 0; i < r.pts.length; i++) {
        const x = mapX(r.pts[i][0]);
        const y = mapY(r.pts[i][1]);
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }

    ctx.save();
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = 'rgba(255,209,102,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(mapX(start.x), mapY(start.z));
    for (const wp of waypoints) ctx.lineTo(mapX(wp.x), mapY(wp.z));
    ctx.stroke();
    ctx.restore();

    for (const lm of park.landmarks) {
      ctx.beginPath();
      ctx.arc(mapX(lm.x), mapY(lm.z), lm.type === 'moonring' ? 3.8 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = lm.type === 'moonring' ? '#8ff7ff' : '#ffb26b';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(mapX(start.x), mapY(start.z), 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  drawMap(player, course, elapsed, overview = null) {
    const ctx = this.mapCtx;
    ctx.clearRect(0, 0, MAP.size, MAP.size);
    ctx.drawImage(this.base, 0, 0);

    if (course.enabled) {
      for (const r of course.rings) {
        const x = mapX(r.pos.x), y = mapY(r.pos.z);
        const active = r === course.current;
        ctx.beginPath();
        ctx.arc(x, y, active ? 4.2 + Math.sin(elapsed * 4) * 1.1 : 2.2, 0, Math.PI * 2);
        ctx.fillStyle = active ? '#ffd166' : r.passed ? 'rgba(79,191,134,0.8)' : 'rgba(95,242,255,0.75)';
        ctx.fill();
      }
    }

    const px = mapX(player.position.x);
    const py = mapY(player.position.z);
    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    const rx = -fz, ry = fx;
    ctx.beginPath();
    ctx.moveTo(px + fx * 9, py + fz * 9);
    ctx.lineTo(px - fx * 5 + rx * 4.6, py - fz * 5 + ry * 4.6);
    ctx.lineTo(px - fx * 5 - rx * 4.6, py - fz * 5 - ry * 4.6);
    ctx.closePath();
    ctx.fillStyle = player.mode === 'flight' ? '#ffd166' : '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 6;
    ctx.fill();
    ctx.shadowBlur = 0;

    // 俯瞰模式下绘制青色视野范围圆圈与十字中心
    if (overview && overview.active) {
      const ox = mapX(overview.x);
      const oy = mapY(overview.z);
      const rPx = Math.max(8, Math.min(82, (overview.height / 2400) * 95));
      ctx.save();
      ctx.strokeStyle = 'rgba(95, 242, 255, 0.92)';
      ctx.fillStyle = 'rgba(95, 242, 255, 0.14)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(ox, oy, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ox - 5, oy);
      ctx.lineTo(ox + 5, oy);
      ctx.moveTo(ox, oy - 5);
      ctx.lineTo(ox, oy + 5);
      ctx.stroke();
      ctx.restore();
    }
  }
}
