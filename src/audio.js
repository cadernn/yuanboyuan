/**
 * 纯 WebAudio 程序化音效，不依赖任何音频素材。
 * 包含风声、脚步、跳跃、御风起飞、落地、穿环、落水与完赛音效。
 */
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.wind = null;
    this.water = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());

    // 风噪：偏棕噪声 + 低通，音量与速度挂钩
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 2.4;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300;
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
    this.wind = { gain, filter };

    // 低空贴水掠浪白噪带通声场（音画空间同步：贴近杏林湾水面时自动涌现海浪声！）
    const wBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const wd = wBuf.getChannelData(0);
    for (let i = 0; i < len; i++) wd[i] = (Math.random() * 2 - 1) * 0.65;
    const wSrc = ctx.createBufferSource();
    wSrc.buffer = wBuf;
    wSrc.loop = true;

    const wFilter = ctx.createBiquadFilter();
    wFilter.type = 'bandpass';
    wFilter.frequency.value = 950;
    wFilter.Q.value = 1.1;

    const wGain = ctx.createGain();
    wGain.gain.value = 0.0001;

    wSrc.connect(wFilter).connect(wGain).connect(ctx.destination);
    wSrc.start();
    this.water = { gain: wGain, filter: wFilter };
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.ctx) return;
    this.ctx.resume();
    if (this.wind) {
      this.wind.gain.gain.setTargetAtTime(muted ? 0.0001 : 0.015, this.ctx.currentTime, 0.08);
    }
    if (this.water && muted) {
      this.water.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
    }
  }

  setWind(speed, boost, isFlight = true, overWater = false, alt = 20) {
    if (!this.wind || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const base = isFlight ? 0.016 : 0.003;
    const level = base + (Math.abs(speed) / 100) * (isFlight ? 0.05 : 0.02) + (boost ? 0.032 : 0);
    this.wind.gain.gain.setTargetAtTime(level, t, 0.12);
    this.wind.filter.frequency.setTargetAtTime(220 + Math.abs(speed) * 9 + (boost ? 520 : 0), t, 0.15);

    if (this.water) {
      const prox = overWater ? Math.max(0, 1 - alt / 22) : 0;
      const wLevel = 0.0001 + prox * prox * (0.045 + Math.min(0.05, Math.abs(speed) * 0.0007));
      this.water.gain.gain.setTargetAtTime(wLevel, t, 0.12);
      this.water.filter.frequency.setTargetAtTime(750 + prox * 1200 + Math.abs(speed) * 6, t, 0.12);
    }
  }

  ping(freq = 880, dur = 0.5, gain = 0.16, type = 'sine') {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  step(sprint = false) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(sprint ? 165 : 135, t);
    osc.frequency.exponentialRampToValueAtTime(65, t + 0.055);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(sprint ? 0.055 : 0.038, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  jump() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(620, t + 0.16);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.11, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  takeoff() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(980, t + 0.28);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.13, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.36);
  }

  land() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  ring() {
    this.ping(1046.5, 0.35, 0.13);
    setTimeout(() => this.ping(1568, 0.5, 0.1), 90);
  }

  crash() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const len = this.ctx.sampleRate * 0.55;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(750, t);
    filter.frequency.exponentialRampToValueAtTime(180, t + 0.45);
    const g = this.ctx.createGain();
    g.gain.value = 0.28;
    src.connect(filter).connect(g).connect(this.ctx.destination);
    src.start();
  }

  finish() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, i) => setTimeout(() => this.ping(f, 1.1, 0.11), i * 120));
  }
}
