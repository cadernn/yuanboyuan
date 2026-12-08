import * as THREE from 'three';
import { damp } from './util.js';

/** 起点在月光环亲水栈桥岸台，面朝海上月光环环体 */
export const START = { x: -157, y: 1.85, z: -878, yaw: 3.11 };

/** 按游戏内实测校准坐标重排陆空全园航线：
 * 南门牌楼起跑 → 园博广场起飞 → 主展览馆&音乐喷泉 → 岭南园/东码头 → 民族风情园东半岛 → 江南园区 → 北方园区 → 国际园风车 → 温泉岛汤屋 → 清远桥 → 闽台古厝 → 杏林阁 → 海洋岛沙滩与花海 → 皓洁桥 → 杏林书院 → D岛生态湿地 → 终极冲刺海上月光环（背后正对杏林阁！） */
export const WAYPOINTS = [
  { x: 350, y: 6.2, z: 1094, ground: true, label: '穿过南门迎宾牌楼' },
  { x: 372, y: 6.5, z: 856, ground: true, label: '园博广场加速 · 双击空格起飞' },
  { x: 356, y: 46, z: 764, label: '飞越主展览馆 · 音乐喷泉' },
  { x: 500, y: 46, z: 504, label: '掠过岭南园 · 东码头' },
  { x: 493, y: 44, z: 266, label: '穿行民族风情园 · 东半岛' },
  { x: 215, y: 40, z: 405, label: '低掠江南园区水街' },
  { x: 258, y: 46, z: 126, label: '飞越北方园区' },
  { x: 70, y: 44, z: 130, label: '绕过国际园荷兰风车' },
  { x: 25, y: 42, z: -327, label: '掠过温泉岛滨水汤屋' },
  { x: 40, y: 36, z: -449, label: '飞越清远桥' },
  { x: 55, y: 44, z: -572, label: '低掠闽台红砖古厝 · 杏林阁' },
  { x: 284, y: 40, z: -1025, label: '打卡海洋岛滨海沙滩与花海' },
  { x: -191, y: 42, z: -676, label: '飞越皓洁桥' },
  { x: -438, y: 46, z: -781, label: '掠过中华教育岛 · 杏林书院' },
  { x: -866, y: 48, z: -781, label: '打卡 D 岛生态湿地（待补点）' },
  { x: -155, y: 32, z: -942, label: '月光环' }, // 终点：海上月光环，背后正望杏林阁！
];

const RING_R = 16.5;
const GROUND_RING_R = 10.5;
const COLORS = {
  future: 0x3fd3e6,
  active: 0xffd166,
  passed: 0x4fbf86,
};

function tangentAt(i) {
  const prev = i === 0 ? START : WAYPOINTS[i - 1];
  const next = i === WAYPOINTS.length - 1 ? WAYPOINTS[i] : WAYPOINTS[i + 1];
  const v = new THREE.Vector3(next.x - prev.x, (next.y || 0) - (prev.y || 0), next.z - prev.z);
  if (WAYPOINTS[i].ground) v.y = 0;
  if (v.lengthSq() < 1e-4) v.set(0, 0, -1);
  return v.normalize();
}

export class Course {
  constructor(scene, moonring) {
    this.scene = scene;
    this.moonring = moonring;
    this.rings = [];
    this.index = 0;
    this.enabled = true;
    this.group = new THREE.Group();
    scene.add(this.group);

    const airTorusGeo = new THREE.TorusGeometry(RING_R, 1.05, 10, 56);
    const airGlowGeo = new THREE.TorusGeometry(RING_R, 2.9, 8, 44);
    const groundTorusGeo = new THREE.TorusGeometry(GROUND_RING_R, 0.72, 10, 44);
    const groundGlowGeo = new THREE.TorusGeometry(GROUND_RING_R, 2.0, 8, 36);
    const beamGeo = new THREE.CylinderGeometry(1.1, 1.1, 210, 8, 1, true);

    WAYPOINTS.forEach((wp, i) => {
      const normal = tangentAt(i);
      const pos = new THREE.Vector3(wp.x, wp.y, wp.z);
      const isFinal = i === WAYPOINTS.length - 1;
      const isGround = !!wp.ground;

      const ring = {
        i,
        pos,
        normal,
        radius: isFinal ? 22 : isGround ? GROUND_RING_R + 2.5 : RING_R + 1.5,
        passed: false,
        prevSide: null,
        isFinal,
        isGround,
        label: wp.label || '',
      };

      if (isFinal && moonring) {
        moonring.group.rotation.y = Math.atan2(normal.x, normal.z);
        ring.pos = moonring.center.clone();
        ring.radius = moonring.radius + 2.5;
        ring.moonring = moonring;
      } else {
        const g = new THREE.Group();
        g.position.copy(pos);
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);

        const mat = new THREE.MeshBasicMaterial({
          color: COLORS.future, transparent: true, opacity: 0.82, side: THREE.DoubleSide,
        });
        const torus = new THREE.Mesh(isGround ? groundTorusGeo : airTorusGeo, mat);
        g.add(torus);

        const glowMat = new THREE.MeshBasicMaterial({
          color: COLORS.future, transparent: true, opacity: 0.16,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        });
        const glow = new THREE.Mesh(isGround ? groundGlowGeo : airGlowGeo, glowMat);
        g.add(glow);

        this.group.add(g);
        ring.group = g;
        ring.mat = mat;
        ring.glowMat = glowMat;
      }

      const beamMat = new THREE.MeshBasicMaterial({
        color: COLORS.active, transparent: true, opacity: 0.14,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(pos.x, 105, pos.z);
      beam.visible = false;
      this.group.add(beam);
      ring.beam = beam;

      this.rings.push(ring);
    });

    this.reset();
  }

  setEnabled(on) {
    this.enabled = on;
    this.group.visible = on;
    if (!on && this.moonring) {
      const mr = this.moonring;
      mr.ringMat.color.copy(mr.baseColor);
      mr.ringMat.emissive.copy(mr.baseEmissive);
      mr.ringMat.emissiveIntensity = 0.78;
      mr.glowMat.color.set(0x7ef2ff);
      mr.glowMat.opacity = 0.18;
    } else if (on) {
      this.activate(this.index);
    }
  }

  get current() {
    if (!this.enabled) return null;
    return this.index < this.rings.length ? this.rings[this.index] : null;
  }

  get total() {
    return this.rings.length;
  }

  styleRing(ring, mode) {
    if (ring.isFinal && ring.moonring) {
      const mr = ring.moonring;
      if (mode === 'passed') {
        mr.ringMat.color.set(0x9fe3c4);
        mr.ringMat.emissive.set(0x3fbf86);
        mr.ringMat.emissiveIntensity = 0.45;
        mr.glowMat.color.set(0x4fbf86);
        mr.glowMat.opacity = 0.08;
        if (mr.waterHaloMat) mr.waterHaloMat.color.set(0x4fbf86);
      } else if (mode === 'active') {
        mr.ringMat.color.set(0xfff3d6);
        mr.ringMat.emissive.set(0xffc94d);
        mr.ringMat.emissiveIntensity = 1.25;
        mr.glowMat.color.set(0xffd166);
        mr.glowMat.opacity = 0.3;
        if (mr.waterHaloMat) mr.waterHaloMat.color.set(0xffd166);
      } else {
        mr.ringMat.color.copy(mr.baseColor);
        mr.ringMat.emissive.copy(mr.baseEmissive);
        mr.ringMat.emissiveIntensity = 0.72;
        mr.glowMat.color.set(0x7ef2ff);
        mr.glowMat.opacity = 0.18;
        if (mr.waterHaloMat) mr.waterHaloMat.color.set(0x7ef2ff);
      }
      ring.beam.visible = this.enabled && mode === 'active';
      return;
    }

    const c = COLORS[mode] ?? COLORS.future;
    ring.mat.color.setHex(c);
    ring.glowMat.color.setHex(c);
    if (mode === 'active') {
      ring.group.visible = true;
      ring.mat.opacity = 0.96;
      ring.glowMat.opacity = 0.34;
    } else if (mode === 'next1') {
      ring.group.visible = true;
      ring.mat.opacity = 0.44;
      ring.glowMat.opacity = 0.08;
    } else if (mode === 'next2') {
      ring.group.visible = true;
      ring.mat.opacity = 0.16;
      ring.glowMat.opacity = 0.03;
    } else {
      // 已穿过或过远环门彻底隐藏，还天空以纯粹构图
      ring.group.visible = false;
    }
    ring.beam.visible = this.enabled && mode === 'active';
  }

  activate(i) {
    this.index = i;
    this.rings.forEach((r, idx) => {
      if (idx < i) this.styleRing(r, 'passed');
      else if (idx === i) this.styleRing(r, 'active');
      else if (idx === i + 1) this.styleRing(r, 'next1');
      else if (idx === i + 2) this.styleRing(r, 'next2');
      else this.styleRing(r, 'hidden');
      if (idx === i) r.prevSide = null;
    });
  }

  reset() {
    for (const r of this.rings) {
      r.passed = false;
      r.prevSide = null;
      if (r.group) r.group.scale.setScalar(1);
    }
    this.index = 0;
    this.activate(0);
  }

  onRespawn() {
    const r = this.current;
    if (r) r.prevSide = null;
  }

  update(pos, dt, elapsed) {
    const active = this.current;

    for (const r of this.rings) {
      if (r.group && this.enabled) {
        const isActive = r === active;
        const pulse = isActive ? 1 + Math.sin(elapsed * 3.6) * 0.045 : 1;
        r.group.scale.setScalar(damp(r.group.scale.x, pulse, 8, dt));
        if (r.glowMat && isActive) {
          r.glowMat.opacity = 0.24 + Math.sin(elapsed * 3.6) * 0.09;
        }
        if (isActive) r.beam.material.opacity = 0.1 + Math.sin(elapsed * 2.2) * 0.05;
      }
      if (r.isFinal && r.moonring) {
        if (r === active) {
          r.moonring.ringMat.emissiveIntensity = 1.15 + Math.sin(elapsed * 3.0) * 0.28;
        } else if (!this.enabled) {
          r.moonring.ringMat.emissiveIntensity = 0.75 + Math.sin(elapsed * 1.8) * 0.18;
        }
      }
    }

    if (!active) return { passed: false, finished: false };

    // 角色中心高度补偿
    const px = pos.x;
    const py = pos.y + 1.8;
    const pz = pos.z;

    const dx = px - active.pos.x;
    const dy = py - active.pos.y;
    const dz = pz - active.pos.z;
    const side = dx * active.normal.x + dy * active.normal.y + dz * active.normal.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const radial = Math.sqrt(Math.max(0, distSq - side * side));

    let passed = false;
    if (active.prevSide !== null && active.prevSide < 0 && side >= 0 && radial < active.radius) {
      passed = true;
    } else if (Math.abs(side) < 4.5 && radial < active.radius * 0.86) {
      // 容错：低速走过地面牌楼环门时不会漏判
      passed = true;
    }
    active.prevSide = side;

    if (!passed) return { passed: false, finished: false };

    active.passed = true;
    this.styleRing(active, 'passed');
    if (this.index < this.rings.length - 1) {
      this.activate(this.index + 1);
      return { passed: true, finished: false, ring: active, nextRing: this.current };
    }
    this.index = this.rings.length;
    return { passed: true, finished: true, ring: active };
  }
}
