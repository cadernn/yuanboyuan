import * as THREE from 'three';
import { clamp, damp } from './util.js';
import { applyCharacterDetail } from './detail.js';

const RUN_SPEED = 16;
const SPRINT_SPEED = 30;
const FLY_SPEED = 60;
const FLY_BOOST_SPEED = 94;
const GRAVITY = 42;
const JUMP_VEL = 22;

/* ---------------- 黄未宝三视图 1:1 还原面部贴图 ---------------- */
function makeWeibaoFaceTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');

  g.fillStyle = '#ffe0c7';
  g.fillRect(0, 0, 512, 256);

  const cx = 256;
  const eyeY = 128;

  for (const sx of [-54, 54]) {
    const grd = g.createRadialGradient(cx + sx, eyeY + 24, 3, cx + sx, eyeY + 24, 28);
    grd.addColorStop(0, 'rgba(255, 138, 128, 0.58)');
    grd.addColorStop(0.65, 'rgba(255, 152, 140, 0.22)');
    grd.addColorStop(1, 'rgba(255, 152, 140, 0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(cx + sx, eyeY + 24, 28, 0, Math.PI * 2);
    g.fill();
  }

  for (const sx of [-34, 34]) {
    const ex = cx + sx;

    g.strokeStyle = '#5a3a2a';
    g.lineWidth = 6.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(ex - 13, eyeY - 26);
    g.quadraticCurveTo(ex, eyeY - 32, ex + 13, eyeY - 26);
    g.stroke();

    g.fillStyle = '#fffdfa';
    g.beginPath();
    g.ellipse(ex, eyeY, 13.5, 15.5, 0, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#251a17';
    g.beginPath();
    g.ellipse(ex, eyeY + 1, 10.5, 12.8, 0, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#4e332a';
    g.beginPath();
    g.ellipse(ex, eyeY + 6, 6.2, 4.2, 0, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(ex - 3.6, eyeY - 4.2, 4.0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(ex + 3.8, eyeY + 4.0, 1.8, 0, Math.PI * 2);
    g.fill();
  }

  g.fillStyle = 'rgba(220, 150, 120, 0.35)';
  g.beginPath();
  g.ellipse(cx, eyeY + 19, 7, 4.5, 0, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = '#d9645f';
  g.beginPath();
  g.arc(cx, eyeY + 31, 11.5, 0.08 * Math.PI, 0.92 * Math.PI);
  g.closePath();
  g.fill();

  g.fillStyle = '#ffaba4';
  g.beginPath();
  g.ellipse(cx, eyeY + 38, 6.2, 3.4, 0, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = '#7a3c35';
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(cx, eyeY + 31, 11.5, 0.08 * Math.PI, 0.92 * Math.PI);
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStripeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#dce8f2';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#9bb8d3';
  for (let x = 0; x < 128; x += 8) {
    g.fillRect(x, 0, 3.5, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlaidCuffTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#263654';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(235, 242, 250, 0.72)';
  for (let i = 0; i < 128; i += 16) {
    g.fillRect(i, 0, 4, 128);
    g.fillRect(0, i, 128, 4);
  }
  g.fillStyle = 'rgba(130, 160, 200, 0.45)';
  for (let i = 8; i < 128; i += 16) {
    g.fillRect(i, 0, 2, 128);
    g.fillRect(0, i, 128, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSweaterPrintTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);

  g.save();
  g.translate(128, 132);
  g.fillStyle = 'rgba(242, 249, 255, 0.72)';
  g.strokeStyle = '#536c82';
  g.lineWidth = 6;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  g.beginPath();
  g.moveTo(-66, 12);
  g.quadraticCurveTo(-78, -28, -32, -32);
  g.quadraticCurveTo(-18, -56, 8, -40);
  g.quadraticCurveTo(38, -54, 52, -22);
  g.quadraticCurveTo(78, -6, 62, 24);
  g.quadraticCurveTo(36, 44, -22, 40);
  g.quadraticCurveTo(-60, 38, -66, 12);
  g.closePath();
  g.fill();
  g.stroke();

  g.fillStyle = '#485f74';
  g.beginPath();
  g.arc(-36, -6, 4.5, 0, Math.PI * 2);
  g.arc(-14, -8, 4.5, 0, Math.PI * 2);
  g.fill();

  g.beginPath();
  g.arc(-25, 4, 8, 0.1 * Math.PI, 0.9 * Math.PI);
  g.stroke();

  g.beginPath();
  g.moveTo(4, -20);
  g.quadraticCurveTo(18, -30, 32, -16);
  g.stroke();
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNameTagTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 72;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(10, 26, 38, 0.62)';
  g.beginPath();
  g.roundRect(16, 10, 224, 52, 26);
  g.fill();
  g.strokeStyle = 'rgba(182, 218, 245, 0.88)';
  g.lineWidth = 3;
  g.stroke();

  g.fillStyle = '#ffffff';
  g.font = '700 32px "PingFang SC", "Microsoft YaHei", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('黄未宝', 128, 37);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 6, 64, 64, 58);
  grd.addColorStop(0, 'rgba(10, 20, 15, 0.55)');
  grd.addColorStop(0.55, 'rgba(10, 20, 15, 0.24)');
  grd.addColorStop(1, 'rgba(10, 20, 15, 0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/* ========================================================================
 * 主角：黄未宝（关节级自然奔跑动画 + 顺滑御风飞行）
 * ======================================================================== */
export class HuangWeibao {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);

    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.forward = new THREE.Vector3(0, 0, -1);

    this.mode = 'ground'; // 'ground' | 'jump' | 'flight'
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.speed = 0;
    this.energy = 100;
    this.runCycle = 0;
    this.runBlend = 0;
    this.lastStepHalf = 0;
    this.airTime = 0;
    this.coyoteTimer = 0;
    this.landingSquash = 0;
    this.shakeAmp = 0;
    this.groundHeight = 1.15;
    this.prevSpace = false;
    this.prevF = false;
    this.lastSpaceTime = -10;

    // 角色专属"反光板"：跟随相机方向的柔和补光，仅通过 layer 1 作用于角色，
    // 不会抬高场景整体亮度，也不会破坏场景的明暗结构。
    this.fillLight = new THREE.DirectionalLight(0xd6e8ff, 1.15);
    this.fillLight.castShadow = false;
    this.fillLight.layers.set(1);
    this.fillLightTarget = new THREE.Object3D();
    scene.add(this.fillLightTarget);
    this.fillLight.target = this.fillLightTarget;
    scene.add(this.fillLight);

    this._camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._camOffset = new THREE.Vector3();
    this._camQuat = new THREE.Quaternion();
    this._look = new THREE.Vector3();
    this._tmpVec = new THREE.Vector3();

    this.buildCharacter();
    this.buildEffects();
    this.reset(300, 1.15, 950, 0, 'ground');
  }

  buildCharacter() {
    this.visual = new THREE.Group();
    this.visual.scale.setScalar(1.38);
    this.group.add(this.visual);

    this.poseGroup = new THREE.Group();
    this.visual.add(this.poseGroup);

    // 布料/皮肤/毛发都带微观起伏与粗糙度差异，否则 Q 版角色会像吹塑玩具
    const skinMat = applyCharacterDetail(new THREE.MeshStandardMaterial({ color: 0xf7cfb4, roughness: 0.78 }), { fabric: false, fill: 0.2 });
    const hairMat = applyCharacterDetail(new THREE.MeshStandardMaterial({ color: 0x6d4634, roughness: 0.9 }), { fabric: true, fill: 0.3 });
    hairMat.bumpScale = 0.05; // 发丝方向性起伏，避免脑袋像一颗光滑巧克力球
    const sweaterMat = applyCharacterDetail(new THREE.MeshStandardMaterial({ color: 0x8fb0cd, roughness: 0.96 }), { fill: 0.24 });
    const sweaterRibMat = applyCharacterDetail(new THREE.MeshStandardMaterial({ color: 0x7d9dba, roughness: 0.97 }), { fill: 0.24 });
    const stripeMat = applyCharacterDetail(new THREE.MeshStandardMaterial({ map: makeStripeTexture(), roughness: 0.92 }), { fill: 0.26 });
    const jeansMat = applyCharacterDetail(new THREE.MeshStandardMaterial({ color: 0x25344f, roughness: 0.96 }), { fill: 0.18 });
    const cuffMat = applyCharacterDetail(new THREE.MeshStandardMaterial({ map: makePlaidCuffTexture(), roughness: 0.94 }), { fill: 0.24 });
    const shoeBlue = applyCharacterDetail(new THREE.MeshStandardMaterial({ color: 0x2f4a7c, roughness: 0.66 }), { fabric: false });
    const whiteMat = applyCharacterDetail(new THREE.MeshStandardMaterial({ color: 0xeef2f7, roughness: 0.6 }), { fabric: false });

    /* --- 躯干 --- */
    this.torso = new THREE.Group();
    this.torso.position.y = 1.08;
    this.poseGroup.add(this.torso);

    const bodyCore = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.36, 10, 16), sweaterMat);
    bodyCore.scale.set(1.06, 1.0, 0.92);
    bodyCore.position.y = 0.06;
    this.torso.add(bodyCore);

    const ribHem = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.37, 0.13, 16), sweaterRibMat);
    ribHem.scale.set(1.04, 1.0, 0.9);
    ribHem.position.y = -0.25;
    this.torso.add(ribHem);

    const chestPrint = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.42),
      new THREE.MeshBasicMaterial({ map: makeSweaterPrintTexture(), transparent: true })
    );
    chestPrint.position.set(0, 0.04, -0.345);
    chestPrint.rotation.y = Math.PI;
    this.torso.add(chestPrint);

    const neckRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.065, 8, 18), stripeMat);
    neckRing.rotation.x = Math.PI / 2;
    neckRing.position.y = 0.42;
    this.torso.add(neckRing);

    for (const sx of [-1, 1]) {
      const collarTab = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.14), stripeMat);
      collarTab.position.set(sx * 0.12, 0.4, -0.18);
      collarTab.rotation.set(0.45, -sx * 0.38, -sx * 0.25);
      this.torso.add(collarTab);
    }

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.16, 10), skinMat);
    neck.position.y = 0.48;
    this.torso.add(neck);

    /* --- 软萌脑袋 --- */
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.94, 0);
    this.torso.add(this.headGroup);

    const headMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 32, 24),
      applyCharacterDetail(new THREE.MeshStandardMaterial({ map: makeWeibaoFaceTexture(), roughness: 0.76 }), { fabric: false, fill: 0.22 })
    );
    headMesh.scale.set(1.02, 1.0, 0.98);
    headMesh.rotation.y = Math.PI / 2;
    this.headGroup.add(headMesh);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), skinMat);
    nose.position.set(0, -0.055, -0.53);
    nose.scale.set(1.05, 0.92, 0.9);
    this.headGroup.add(nose);

    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 10), skinMat);
      ear.scale.set(0.65, 1.08, 0.85);
      ear.position.set(sx * 0.55, -0.02, 0.02);
      ear.rotation.y = -sx * 0.22;
      this.headGroup.add(ear);
    }

    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.576, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hairCap.scale.set(1.01, 1.01, 0.99);
    hairCap.rotation.x = 0.52;
    hairCap.position.set(0, 0.035, 0.025);
    this.headGroup.add(hairCap);

    for (const sx of [-1, 1]) {
      const sideburn = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.14, 6, 8), hairMat);
      sideburn.position.set(sx * 0.48, 0.09, -0.06);
      sideburn.rotation.z = sx * 0.15;
      this.headGroup.add(sideburn);
    }

    /* --- 带肘关节的两段式手臂（自然弯曲摆臂） --- */
    const buildArm = (sx) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(sx * 0.42, 0.27, 0);

      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), sweaterMat);
      shoulder.add(cap);

      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.24, 10), stripeMat);
      upper.position.y = -0.12;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.y = -0.24;
      shoulder.add(elbow);

      const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), stripeMat);
      elbow.add(elbowJoint);

      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.21, 10), stripeMat);
      lower.position.y = -0.11;
      elbow.add(lower);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.075, 10), sweaterRibMat);
      cuff.position.y = -0.22;
      elbow.add(cuff);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), skinMat);
      hand.scale.set(1.0, 1.08, 0.92);
      hand.position.y = -0.31;
      elbow.add(hand);

      this.torso.add(shoulder);
      return { shoulder, elbow };
    };
    const lArm = buildArm(-1);
    const rArm = buildArm(1);
    this.leftArm = lArm.shoulder;
    this.leftElbow = lArm.elbow;
    this.rightArm = rArm.shoulder;
    this.rightElbow = rArm.elbow;

    /* --- 带膝关节的两段式长裤双腿（还原参考图后脚屈膝奔跑神态！） --- */
    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), jeansMat);
    pelvis.scale.set(1.04, 0.72, 0.9);
    pelvis.position.y = 0.74;
    this.poseGroup.add(pelvis);

    this.shoeGlowMat = new THREE.MeshBasicMaterial({
      color: 0x7ef2ff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const buildLeg = (sx) => {
      const hip = new THREE.Group();
      hip.position.set(sx * 0.175, 0.72, 0);

      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.145, 0.28, 12), jeansMat);
      thigh.position.y = -0.14;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.y = -0.28;
      hip.add(knee);

      const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), jeansMat);
      knee.add(kneeJoint);

      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.145, 0.18, 12), jeansMat);
      shin.position.y = -0.09;
      knee.add(shin);

      const plaidCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.158, 0.13, 12), cuffMat);
      plaidCuff.position.y = -0.22;
      knee.add(plaidCuff);

      const shoeUpper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.39), shoeBlue);
      shoeUpper.position.set(0, -0.34, -0.05);
      knee.add(shoeUpper);

      const shoeToe = new THREE.Mesh(new THREE.SphereGeometry(0.118, 10, 8), shoeBlue);
      shoeToe.scale.set(1.0, 0.64, 1.0);
      shoeToe.position.set(0, -0.35, -0.22);
      knee.add(shoeToe);

      for (const sz of [-0.04, -0.14]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.034, 0.052), whiteMat);
        strap.position.set(0, -0.29, sz);
        knee.add(strap);
      }

      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.062, 0.43), whiteMat);
      sole.position.set(0, -0.42, -0.06);
      knee.add(sole);

      const jet = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.72, 8), this.shoeGlowMat);
      jet.rotation.x = Math.PI / 2;
      jet.position.set(0, -0.38, 0.42);
      knee.add(jet);

      this.poseGroup.add(hip);
      return { hip, knee, jet };
    };
    const lLeg = buildLeg(-1);
    const rLeg = buildLeg(1);
    this.leftLeg = lLeg.hip;
    this.leftKnee = lLeg.knee;
    this.leftJet = lLeg.jet;
    this.rightLeg = rLeg.hip;
    this.rightKnee = rLeg.knee;
    this.rightJet = rLeg.jet;

    // 角色全部实体投射太阳阴影，同时控制环境反射柔和自然不发油
    this.poseGroup.traverse((c) => {
      if (c.isMesh) {
        c.layers.enable(1); // 接收角色专属补光
        if (c.material !== this.shoeGlowMat) {
          c.castShadow = true;
          if (c.material && 'envMapIntensity' in c.material) {
            c.material.envMapIntensity = 0.65;
          }
        }
      }
    });
  }

  buildEffects() {
    // 脚底贴地接触阴影（让走路和跳跃瞬间有扎实落地感！）
    this.shadowDiscMat = new THREE.MeshBasicMaterial({
      map: makeContactShadowTexture(),
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    this.shadowDisc = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), this.shadowDiscMat);
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.scene.add(this.shadowDisc);

    this.windAuraMat = new THREE.MeshBasicMaterial({
      color: 0x8ef5ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.windAura = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.55, 4.0, 14, 1, true), this.windAuraMat);
    this.windAura.rotation.x = Math.PI / 2;
    this.windAura.position.set(0, 1.2, 0.8);
    this.visual.add(this.windAura);

    this.burstMat = new THREE.MeshBasicMaterial({
      color: 0x9cf7ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.burstRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.65, 24), this.burstMat);
    this.burstRing.rotation.x = -Math.PI / 2;
    this.burstAge = 99;
    this.scene.add(this.burstRing);

    this.trailCount = 42;
    this.trailCursor = 0;
    this.trailTimer = 0;
    this.trails = [];
    const tGeo = new THREE.SphereGeometry(0.32, 6, 6);
    for (let i = 0; i < this.trailCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x8ef5ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(tGeo, mat);
      m.visible = false;
      this.scene.add(m);
      this.trails.push({ mesh: m, mat, life: 0, maxLife: 0.45, vel: new THREE.Vector3() });
    }
  }

  triggerShake(amount = 0.45) {
    this.shakeAmp = Math.max(this.shakeAmp, amount);
  }

  triggerBurst(colorHex = 0x8ff7ff) {
    this.burstRing.position.set(this.position.x, this.position.y + 0.45, this.position.z);
    this.burstMat.color.setHex(colorHex);
    this.burstAge = 0;
  }

  spawnTrail(x, y, z, colorHex, scale = 1, maxLife = 0.42, vy = 1.2) {
    const p = this.trails[this.trailCursor++ % this.trailCount];
    p.mesh.position.set(x, y, z);
    p.mesh.scale.setScalar(scale);
    p.mesh.visible = true;
    p.mat.color.setHex(colorHex);
    p.mat.opacity = 0.72;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.vel.set((Math.random() - 0.5) * 2.4, vy, (Math.random() - 0.5) * 2.4);
  }

  reset(x, y, z, yaw = 0, mode = 'ground') {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.roll = 0;
    this.mode = mode;
    this.speed = mode === 'flight' ? FLY_SPEED : 0;
    this.energy = 100;
    this.runCycle = 0;
    this.runBlend = 0;
    this.lastStepHalf = 0;
    this.airTime = 0;
    this.coyoteTimer = 0;
    this.landingSquash = 0;
    this.groundHeight = y;
    this.group.visible = true;
    this.shadowDisc.visible = true;
    for (const t of this.trails) {
      t.life = 0;
      t.mesh.visible = false;
    }
    this.syncTransform(0.016, 0, false);
  }

  enterFlight(audio, boostUp = 10) {
    this.mode = 'flight';
    this.speed = Math.max(this.speed + 20, FLY_SPEED);
    this.pitch = clamp(this.pitch, 0.14, 0.45);
    this.position.y = Math.max(this.position.y + 1.2, 4.0);
    this.velocity.y = boostUp;
    this.triggerBurst(0xffd766);
    if (audio) audio.takeoff();
  }

  update(dt, input, world, audio, elapsed) {
    const events = { splashed: false, tookOff: false, landed: false, jumped: false, hitForest: false };
    const ground = world.getGroundInfo(this.position.x, this.position.z);
    this.groundHeight = ground.height;

    const spacePressed = input.jump && !this.prevSpace;
    const fPressed = input.toggleFlight && !this.prevF;
    this.prevSpace = input.jump;
    this.prevF = input.toggleFlight;

    const wantsBoost = input.boost && this.energy > 0.5;
    if (wantsBoost && (this.mode === 'flight' || Math.abs(this.speed) > 4)) {
      this.energy = Math.max(0, this.energy - (this.mode === 'flight' ? 28 : 15) * dt);
    } else {
      this.energy = Math.min(100, this.energy + (this.mode === 'ground' ? 32 : 14) * dt);
    }

    if (fPressed) {
      if (this.mode === 'flight') {
        this.mode = 'jump';
        this.velocity.y = -4;
        this.pitch = 0;
      } else {
        this.enterFlight(audio, 12);
        events.tookOff = true;
      }
    }

    /* ---------------- 姿态 1：地面自然快跑 / 跳跃 ---------------- */
    if (this.mode === 'ground' || this.mode === 'jump') {
      // 低速灵活转向，高速略微收敛防止飘甩（手感校准）
      const speedTurnDamp = 1 - clamp(Math.abs(this.speed) / SPRINT_SPEED, 0, 1) * 0.24;
      const turnRate = (this.mode === 'ground' ? 2.85 : 1.95) * speedTurnDamp;
      this.yaw += input.turn * turnRate * dt;
      // 只有移动时转弯才轻度压弯，站定转身时不歪斜
      const turnLean = Math.abs(this.speed) > 2 ? input.turn * 0.24 : 0;
      this.roll = damp(this.roll, turnLean, 10, dt);
      this.pitch = damp(this.pitch, 0, 10, dt);

      const maxGround = wantsBoost ? SPRINT_SPEED : RUN_SPEED;
      let targetSpeed = 0;
      if (input.move > 0) targetSpeed = maxGround;
      else if (input.move < 0) targetSpeed = -8;
      else if (this.mode === 'jump') targetSpeed = this.speed * 0.99;

      this.speed = damp(this.speed, targetSpeed, input.move !== 0 ? 11.0 : 12.0, dt);
      if (Math.abs(this.speed) < 0.08 && input.move === 0) this.speed = 0;

      this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const oldX = this.position.x;
      const oldZ = this.position.z;
      const nextX = oldX + this.forward.x * this.speed * dt;
      const nextZ = oldZ + this.forward.z * this.speed * dt;

      // 成片密林区步行碰撞约束：地面或低空跳跃不能穿入密林，自动沿步道边缘丝滑滑动
      const canHitForest = world.isForestBlocked && this.position.y < 9.5;
      if (canHitForest && world.isForestBlocked(nextX, nextZ, 1.05)) {
        const tryX = !world.isForestBlocked(nextX, oldZ, 1.05);
        const tryZ = !world.isForestBlocked(oldX, nextZ, 1.05);
        if (tryX && !tryZ) {
          this.position.x = nextX;
        } else if (tryZ && !tryX) {
          this.position.z = nextZ;
        } else if (tryX && tryZ) {
          if (Math.abs(nextX - oldX) >= Math.abs(nextZ - oldZ)) this.position.x = nextX;
          else this.position.z = nextZ;
        } else {
          this.speed *= 0.35;
        }
        events.hitForest = true;
      } else {
        this.position.x = nextX;
        this.position.z = nextZ;
      }

      const gAfter = world.getGroundInfo(this.position.x, this.position.z);
      this.groundHeight = gAfter.height;

      if (this.mode === 'ground') {
        if (gAfter.walkable) {
          this.position.y = damp(this.position.y, gAfter.height, 22, dt);
          this.velocity.y = 0;
          this.coyoteTimer = 0.22;
        } else {
          this.mode = 'jump';
          this.velocity.y = Math.max(4, Math.abs(this.speed) * 0.22);
          this.airTime = 0;
        }

        if (spacePressed) {
          const dtSpace = elapsed - this.lastSpaceTime;
          this.lastSpaceTime = elapsed;
          if (dtSpace < 0.34) {
            this.enterFlight(audio, 14);
            events.tookOff = true;
          } else {
            this.mode = 'jump';
            this.velocity.y = JUMP_VEL + (wantsBoost ? 4 : 0);
            this.airTime = 0;
            this.triggerBurst(0x8cf2ff);
            if (audio) audio.jump();
            events.jumped = true;
          }
        }

        // 严格按速度推进步频，每半个周期精准触发落脚音效与轻尘
        if (Math.abs(this.speed) > 0.6) {
          const dir = this.speed >= 0 ? 1 : -1;
          this.runCycle += Math.abs(this.speed) * 0.62 * dt * dir;
          const halfIdx = Math.floor(this.runCycle / Math.PI);
          if (halfIdx !== this.lastStepHalf) {
            this.lastStepHalf = halfIdx;
            if (audio) audio.step(wantsBoost);
            this.spawnTrail(
              this.position.x + (Math.random() - 0.5) * 0.9,
              this.position.y + 0.18,
              this.position.z + (Math.random() - 0.5) * 0.9,
              wantsBoost ? 0xffe07a : 0xeef5e6,
              wantsBoost ? 0.95 : 0.6,
              0.28,
              1.4
            );
          }
        }
      } else {
        this.airTime += dt;
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

        if (spacePressed) {
          this.enterFlight(audio, 10);
          events.tookOff = true;
        } else {
          this.velocity.y -= GRAVITY * dt;
          this.position.y += this.velocity.y * dt;

          // 若从高空降落恰好落在密林上方，自动在树梢御风起飞，避免卡进树林
          const canopyH = world.getForestCanopyHeight?.(this.position.x, this.position.z) || 0;
          if (canopyH > 0 && this.velocity.y <= 0 && this.position.y <= canopyH + 1.2) {
            this.position.y = canopyH + 2.0;
            this.enterFlight(audio, 10);
            events.tookOff = true;
            events.hitForest = true;
          } else if (gAfter.walkable && this.velocity.y <= 0 && this.position.y <= gAfter.height + 0.4) {
            this.position.y = gAfter.height;
            this.velocity.y = 0;
            this.mode = 'ground';
            this.landingSquash = 1.0;
            this.triggerShake(0.24);
            if (audio) audio.land();
            events.landed = true;
          } else if (!gAfter.walkable && this.position.y < 0.35) {
            events.splashed = true;
          }
        }
      }
    }

    /* ---------------- 姿态 2：御风飞行（完整保留玩家好评的飞行手感！） ---------------- */
    if (this.mode === 'flight') {
      this.roll = damp(this.roll, input.turn * 1.12, input.turn ? 5.6 : 2.8, dt);
      this.roll = clamp(this.roll, -1.2, 1.2);

      let targetPitch = input.move * 0.62;
      if (input.jump) targetPitch = Math.max(targetPitch, 0.46);
      if (input.descend) targetPitch = Math.min(targetPitch, -0.58);
      this.pitch = damp(this.pitch, targetPitch, 4.8, dt);
      this.pitch = clamp(this.pitch, -0.82, 0.82);

      this.yaw += Math.sin(this.roll) * 1.62 * dt * (0.75 + 0.25 * (this.speed / FLY_SPEED));

      const targetFly = wantsBoost ? FLY_BOOST_SPEED : FLY_SPEED;
      this.speed = damp(this.speed, targetFly, 2.6, dt);

      const cosP = Math.cos(this.pitch);
      this.forward.set(-Math.sin(this.yaw) * cosP, Math.sin(this.pitch), -Math.cos(this.yaw) * cosP).normalize();
      this.position.addScaledVector(this.forward, this.speed * dt);

      if (this.position.y > 560) {
        this.position.y = 560;
        this.pitch = Math.min(this.pitch, 0);
      }

      const gNow = world.getGroundInfo(this.position.x, this.position.z);
      this.groundHeight = gNow.height;

      const canopyNow = world.getForestCanopyHeight?.(this.position.x, this.position.z) || 0;
      const inBlockedForest = canopyNow > 0 || world.isForestBlocked?.(this.position.x, this.position.z, 1.05);

      if (canopyNow > 0 && this.position.y < canopyNow + 1.8) {
        // 掠林低飞自动托举到树梢上方，不会穿模进林冠
        this.position.y = canopyNow + 1.8;
        if (this.pitch < 0) this.pitch = damp(this.pitch, 0.05, 12, dt);
      } else if (!inBlockedForest && gNow.walkable && this.position.y <= gNow.height + 1.4 && (this.pitch < -0.05 || input.descend)) {
        this.position.y = gNow.height;
        this.mode = 'ground';
        this.speed = Math.min(SPRINT_SPEED, Math.max(RUN_SPEED, this.speed * 0.42));
        this.pitch = 0;
        this.landingSquash = 1.0;
        this.triggerBurst(0x7ef2ff);
        if (audio) audio.land();
        events.landed = true;
      } else if (gNow.walkable && this.position.y < gNow.height + 1.1) {
        this.position.y = gNow.height + 1.1;
        if (this.pitch < 0) this.pitch = 0;
      } else if (!gNow.walkable && this.position.y < 1.9) {
        this.position.y = 1.9;
        if (this.pitch < 0) this.pitch = damp(this.pitch, 0.04, 12, dt);
        this.spawnTrail(
          this.position.x + (Math.random() - 0.5) * 2.2,
          0.45,
          this.position.z + (Math.random() - 0.5) * 2.2,
          0xd6f8ff,
          1.45,
          0.45,
          4.2
        );
      }

      this.trailTimer += dt;
      const interval = wantsBoost ? 0.022 : 0.042;
      if (this.trailTimer >= interval) {
        this.trailTimer = 0;
        const backX = this.position.x - this.forward.x * 2.2;
        const backY = this.position.y + 1.3 - this.forward.y * 2.2;
        const backZ = this.position.z - this.forward.z * 2.2;
        this.spawnTrail(
          backX + (Math.random() - 0.5) * 0.9,
          backY + (Math.random() - 0.5) * 0.7,
          backZ + (Math.random() - 0.5) * 0.9,
          wantsBoost ? 0xffd766 : 0x8ef5ff,
          wantsBoost ? 1.2 : 0.8,
          wantsBoost ? 0.5 : 0.36,
          0.4
        );
      }
    }

    this.syncTransform(dt, elapsed, wantsBoost);
    return {
      ...events,
      mode: this.mode,
      boosting: wantsBoost,
      altitude: this.position.y,
      surface: ground.surface,
    };
  }

  /* ---------------- 关节级自然动作与接触阴影同步 ---------------- */
  syncTransform(dt, elapsed, boosting = false) {
    this.group.position.copy(this.position);
    this.group.rotation.set(0, this.yaw, 0);

    // 贴地阴影跟随高度自然缩放与淡出
    const aboveGround = Math.max(0, this.position.y - this.groundHeight);
    this.shadowDisc.position.set(this.position.x, this.groundHeight + 0.06, this.position.z);
    const shScale = clamp(1 - aboveGround / 28, 0.25, 1.0);
    this.shadowDisc.scale.setScalar(shScale);
    this.shadowDiscMat.opacity = clamp(0.72 * (1 - aboveGround / 24), 0, 0.72);
    this.shadowDisc.visible = this.group.visible && this.shadowDiscMat.opacity > 0.02;

    this.landingSquash = damp(this.landingSquash, 0, 11, dt);
    const sx = 1.38 * (1 + this.landingSquash * 0.14);
    const sy = 1.38 * (1 - this.landingSquash * 0.18);
    this.visual.scale.set(sx, sy, sx);

    if (this.mode === 'flight') {
      const targetPosePitch = -Math.PI * 0.42 + this.pitch * 0.72;
      this.poseGroup.rotation.x = damp(this.poseGroup.rotation.x, targetPosePitch, 9, dt);
      this.poseGroup.rotation.z = damp(this.poseGroup.rotation.z, this.roll * 0.95, 9, dt);
      this.poseGroup.position.y = damp(this.poseGroup.position.y, 1.35 + Math.sin(elapsed * 5) * 0.08, 8, dt);
      this.torso.rotation.y = damp(this.torso.rotation.y, 0, 10, dt);
      this.headGroup.rotation.x = damp(this.headGroup.rotation.x, 0.88, 10, dt);

      if (boosting) {
        this.leftArm.rotation.x = damp(this.leftArm.rotation.x, Math.PI * 0.94, 10, dt);
        this.rightArm.rotation.x = damp(this.rightArm.rotation.x, Math.PI * 0.94, 10, dt);
        this.leftArm.rotation.z = damp(this.leftArm.rotation.z, 0.16, 10, dt);
        this.rightArm.rotation.z = damp(this.rightArm.rotation.z, -0.16, 10, dt);
      } else {
        this.leftArm.rotation.x = damp(this.leftArm.rotation.x, 0.35, 10, dt);
        this.rightArm.rotation.x = damp(this.rightArm.rotation.x, 0.35, 10, dt);
        this.leftArm.rotation.z = damp(this.leftArm.rotation.z, 1.25 + Math.sin(elapsed * 6) * 0.08, 10, dt);
        this.rightArm.rotation.z = damp(this.rightArm.rotation.z, -1.25 - Math.sin(elapsed * 6) * 0.08, 10, dt);
      }
      this.leftElbow.rotation.x = damp(this.leftElbow.rotation.x, 0.15, 10, dt);
      this.rightElbow.rotation.x = damp(this.rightElbow.rotation.x, 0.15, 10, dt);

      this.leftLeg.rotation.x = damp(this.leftLeg.rotation.x, -0.16 + Math.sin(elapsed * 8) * 0.06, 10, dt);
      this.rightLeg.rotation.x = damp(this.rightLeg.rotation.x, -0.32 - Math.sin(elapsed * 8) * 0.06, 10, dt);
      this.leftKnee.rotation.x = damp(this.leftKnee.rotation.x, -0.25, 10, dt);
      this.rightKnee.rotation.x = damp(this.rightKnee.rotation.x, -0.35, 10, dt);

      const jetScale = boosting ? 1.85 : 1.0;
      this.leftJet.visible = true;
      this.rightJet.visible = true;
      this.leftJet.scale.set(jetScale * 0.7, jetScale, jetScale * 0.7);
      this.rightJet.scale.set(jetScale * 0.7, jetScale, jetScale * 0.7);
      this.shoeGlowMat.color.setHex(boosting ? 0xffd766 : 0x8ef5ff);

      this.windAuraMat.opacity = damp(this.windAuraMat.opacity, boosting ? 0.34 : 0.12, 8, dt);
      this.windAuraMat.color.setHex(boosting ? 0xffd766 : 0x8ef5ff);
      this.windAura.rotation.y += dt * 6;
    } else if (this.mode === 'jump') {
      // 还原参考图「跳跃」元气欢呼姿态！
      this.poseGroup.rotation.x = damp(this.poseGroup.rotation.x, -0.1, 10, dt);
      this.poseGroup.rotation.z = damp(this.poseGroup.rotation.z, this.roll * 0.65, 10, dt);
      this.poseGroup.position.y = damp(this.poseGroup.position.y, 0.14, 10, dt);
      this.torso.rotation.y = damp(this.torso.rotation.y, 0, 10, dt);
      this.headGroup.rotation.x = damp(this.headGroup.rotation.x, 0.06, 10, dt);

      this.leftArm.rotation.x = damp(this.leftArm.rotation.x, 0.25, 12, dt);
      this.leftArm.rotation.z = damp(this.leftArm.rotation.z, 2.55, 12, dt);
      this.leftElbow.rotation.x = damp(this.leftElbow.rotation.x, 0.25, 12, dt);

      this.rightArm.rotation.x = damp(this.rightArm.rotation.x, 0.55, 12, dt);
      this.rightArm.rotation.z = damp(this.rightArm.rotation.z, -0.55, 12, dt);
      this.rightElbow.rotation.x = damp(this.rightElbow.rotation.x, 0.9, 12, dt);

      this.leftLeg.rotation.x = damp(this.leftLeg.rotation.x, 0.72, 12, dt);
      this.leftKnee.rotation.x = damp(this.leftKnee.rotation.x, -0.68, 12, dt);
      this.rightLeg.rotation.x = damp(this.rightLeg.rotation.x, -0.42, 12, dt);
      this.rightKnee.rotation.x = damp(this.rightKnee.rotation.x, -0.82, 12, dt);

      this.leftJet.visible = false;
      this.rightJet.visible = false;
      this.windAuraMat.opacity = damp(this.windAuraMat.opacity, 0, 10, dt);
    } else {
      // 地面静止呼吸 ↔ 自然屈膝奔跑平滑混合（彻底消除原地踏步与僵硬感！）
      const speedAbs = Math.abs(this.speed);
      const targetBlend = clamp(speedAbs / 5.5, 0, 1);
      this.runBlend = damp(this.runBlend, targetBlend, 12, dt);
      const speedNorm = clamp(speedAbs / SPRINT_SPEED, 0, 1);

      const s = Math.sin(this.runCycle);
      const c = Math.cos(this.runCycle);
      const strideAmp = (0.58 + speedNorm * 0.42) * this.runBlend;

      // 静止柔和呼吸 vs 奔跑轻快弹性起伏
      const idleBreath = Math.sin(elapsed * 2.6) * 0.024 * (1 - this.runBlend);
      const runHop = Math.abs(s) * (0.09 + speedNorm * 0.09) * this.runBlend;
      this.poseGroup.position.y = damp(this.poseGroup.position.y, idleBreath + runHop, 20, dt);

      // 跑动时微倾，站定立刻挺拔站直
      const forwardLean = -(0.06 + speedNorm * 0.16) * this.runBlend;
      this.poseGroup.rotation.x = damp(this.poseGroup.rotation.x, forwardLean, 14, dt);
      this.poseGroup.rotation.z = damp(this.poseGroup.rotation.z, this.roll * 0.75, 12, dt);
      this.torso.rotation.y = damp(this.torso.rotation.y, s * 0.15 * this.runBlend, 16, dt);
      this.headGroup.rotation.x = damp(this.headGroup.rotation.x, -forwardLean * 0.6, 14, dt);

      // 大腿前摆 + 后蹬小腿自然向后屈膝（Three.js 中绕 +X 为向前踢、绕 -X 为向后屈膝）
      const lHipT = s * strideAmp;
      const rHipT = -s * strideAmp;
      // 腿向后摆或提腿过渡时膝盖自然向后弯曲，触地支撑时伸直
      const lKneeT = -clamp(-c * 0.55 + Math.max(0, -s) * 0.65, 0, 1.15) * this.runBlend;
      const rKneeT = -clamp(c * 0.55 + Math.max(0, s) * 0.65, 0, 1.15) * this.runBlend;

      this.leftLeg.rotation.x = damp(this.leftLeg.rotation.x, lHipT, 20, dt);
      this.rightLeg.rotation.x = damp(this.rightLeg.rotation.x, rHipT, 20, dt);
      this.leftKnee.rotation.x = damp(this.leftKnee.rotation.x, lKneeT, 20, dt);
      this.rightKnee.rotation.x = damp(this.rightKnee.rotation.x, rKneeT, 20, dt);

      // 手臂自然曲肘前后摆动（参考图奔跑动作：前臂向前上方轻屈！）
      const lArmT = -s * strideAmp * 0.92;
      const rArmT = s * strideAmp * 0.92;
      const armOut = 0.14 + 0.18 * this.runBlend;
      const lElbowT = (0.14 + (0.72 + Math.max(0, -s) * 0.35) * this.runBlend);
      const rElbowT = (0.14 + (0.72 + Math.max(0, s) * 0.35) * this.runBlend);

      this.leftArm.rotation.x = damp(this.leftArm.rotation.x, lArmT, 20, dt);
      this.rightArm.rotation.x = damp(this.rightArm.rotation.x, rArmT, 20, dt);
      this.leftArm.rotation.z = damp(this.leftArm.rotation.z, armOut, 14, dt);
      this.rightArm.rotation.z = damp(this.rightArm.rotation.z, -armOut, 14, dt);
      this.leftElbow.rotation.x = damp(this.leftElbow.rotation.x, lElbowT, 18, dt);
      this.rightElbow.rotation.x = damp(this.rightElbow.rotation.x, rElbowT, 18, dt);

      const showSprintJet = boosting && speedNorm > 0.55;
      this.leftJet.visible = showSprintJet;
      this.rightJet.visible = showSprintJet;
      this.windAuraMat.opacity = damp(this.windAuraMat.opacity, 0, 10, dt);
    }

    if (this.burstAge < 0.45) {
      this.burstAge += dt;
      const t = this.burstAge / 0.45;
      this.burstRing.visible = true;
      this.burstRing.scale.setScalar(1 + t * 5.2);
      this.burstMat.opacity = (1 - t) * 0.72;
    } else {
      this.burstRing.visible = false;
    }

    for (const p of this.trails) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      const ratio = p.life / p.maxLife;
      p.mat.opacity = ratio * 0.65;
      p.mesh.scale.multiplyScalar(1 + dt * 1.4);
    }
  }

  /** 更新角色专属补光（从相机方向以 35° 俯角打向角色，模拟摄影师的反光板） */
  updateFillLight(camera) {
    if (!this.fillLight) return;
    const visible = this.group.visible;
    this.fillLight.visible = visible;
    if (!visible) return;
    this.fillLight.position.set(
      camera.position.x,
      camera.position.y + 3.2,
      camera.position.z
    );
    this.fillLightTarget.position.set(this.position.x, this.position.y + 1.5, this.position.z);
    this.fillLightTarget.updateMatrixWorld();
  }

  /** 智能追尾摄像机（速度拉远 + 落地/穿环微震动 + 按需更新投影矩阵） */
  updateCamera(camera, dt) {
    const isFlight = this.mode === 'flight';
    const speedExtra = isFlight
      ? clamp((this.speed - FLY_SPEED) / (FLY_BOOST_SPEED - FLY_SPEED), 0, 1) * 2.8
      : clamp((Math.abs(this.speed) - RUN_SPEED) / (SPRINT_SPEED - RUN_SPEED), 0, 1) * 1.4;
    const dist = (isFlight ? 16.2 : 10.4) + speedExtra;
    const height = isFlight ? 5.4 : 4.0;
    const pitchFactor = isFlight ? this.pitch * 0.45 : -0.14;

    this._camQuat.setFromEuler(this._camEuler.set(pitchFactor, this.yaw, 0, 'YXZ'));
    this._camOffset.set(0, height, dist).applyQuaternion(this._camQuat);

    const tx = this.position.x + this._camOffset.x;
    const ty = Math.max(2.0, this.position.y + this._camOffset.y);
    const tz = this.position.z + this._camOffset.z;

    const k = 1 - Math.exp(-(isFlight ? 6.2 : 9.2) * dt);
    camera.position.x += (tx - camera.position.x) * k;
    camera.position.y += (ty - camera.position.y) * k;
    camera.position.z += (tz - camera.position.z) * k;

    // 落地/穿环轻微镜头震动反馈
    if (this.shakeAmp > 0.005) {
      this.shakeAmp = damp(this.shakeAmp, 0, 11, dt);
      camera.position.x += (Math.random() - 0.5) * this.shakeAmp;
      camera.position.y += (Math.random() - 0.5) * this.shakeAmp * 0.8;
    }

    const lookAhead = isFlight ? 34 : 16;
    this._tmpVec.set(-Math.sin(this.yaw), isFlight ? Math.sin(this.pitch) : 0, -Math.cos(this.yaw));
    this._look.copy(this.position).addScaledVector(this._tmpVec, lookAhead);
    this._look.y += isFlight ? 2.4 : 2.5;

    camera.up.set(0, 1, 0);
    camera.lookAt(this._look);

    const targetFov = isFlight
      ? 65 + Math.max(0, this.speed - FLY_SPEED) * 0.34
      : 57 + Math.max(0, Math.abs(this.speed) - RUN_SPEED) * 0.42;
    const nextFov = damp(camera.fov, targetFov, 5.2, dt);
    if (Math.abs(nextFov - camera.fov) > 0.01) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  }
}
