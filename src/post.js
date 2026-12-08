import * as THREE from 'three';

/**
 * 写实质感后处理管线（零外部依赖）：
 * 1. 半分辨率深度 SSAO + 深度感知双边模糊（真实压暗墙角、柱脚、屋檐、台阶与花坛缝隙，彻底消除“悬浮积木感”）
 * 2. 1/2 亮部提取 + 1/4 分离高斯模糊 Bloom（自然克制辉光）
 * 3. FXAA 边缘抗锯齿（配合 DepthTexture 无 MSAA 约束，线条干净锐利）
 * 4. Blender/Three.js 同款 AgX 电影级色调映射（告别 ACES 高饱和塑料橙/荧光绿）
 * 5. 极轻微摄影颗粒 + 柔和暗角（打破 CG 纯色平滑塑料面）
 * 移动端或不支持浮点/深度纹理的 GPU 自动降级直渲，保障流畅不黑屏。
 */
export class PostPipeline {
  constructor(renderer) {
    this.renderer = renderer;
    const isMobile =
      ('ontouchstart' in window || navigator.maxTouchPoints > 0) &&
      Math.min(window.innerWidth, window.innerHeight) < 820;

    const caps = this._checkSupport();
    this.supported = caps.hdr;
    this.ssaoSupported = caps.hdr && caps.depth;
    this.enabled = this.supported && !isMobile;
    this.ssaoEnabled = this.ssaoSupported && !isMobile;

    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);

    this.rtScene = null;
    this.rtAoA = null;
    this.rtAoB = null;
    this.rtBright = null;
    this.rtBlurA = null;
    this.rtBlurB = null;

    this._texelFull = new THREE.Vector2(1 / 1280, 1 / 720);
    this._texelHalf = new THREE.Vector2(1 / 640, 1 / 360);
    this._blurStepX = 1 / 320;
    this._blurStepY = 1 / 180;
    this._time = 0;

    /* --- Pass 1: 半分辨率深度 SSAO --- */
    this.ssaoMat = new THREE.ShaderMaterial({
      uniforms: {
        tDepth: { value: null },
        uTexel: { value: new THREE.Vector2() },
        uNear: { value: 1.2 },
        uFar: { value: 9500.0 },
        uTanHalfFov: { value: 0.577 },
        uAspect: { value: 1.777 },
        uStrength: { value: 1.6 },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDepth;
        uniform vec2 uTexel;
        uniform float uNear;
        uniform float uFar;
        uniform float uTanHalfFov;
        uniform float uAspect;
        uniform float uStrength;
        varying vec2 vUv;

        float linearDepth(vec2 uv) {
          float z = texture2D(tDepth, uv).x;
          float ndc = z * 2.0 - 1.0;
          return (2.0 * uNear * uFar) / (uFar + uNear - ndc * (uFar - uNear));
        }

        vec3 viewPos(vec2 uv, float d) {
          vec2 ndc = uv * 2.0 - 1.0;
          return vec3(ndc.x * uAspect * uTanHalfFov * d, ndc.y * uTanHalfFov * d, -d);
        }

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        void main() {
          float d = linearDepth(vUv);
          // 远景天空与极远处跳过 SSAO，保持干净透彻
          if (d > 280.0) {
            gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0);
            return;
          }

          vec3 P = viewPos(vUv, d);

          // 选较近一侧的邻域深度重建视空间法线，杜绝轮廓黑边
          float dR = linearDepth(vUv + vec2(uTexel.x, 0.0));
          float dL = linearDepth(vUv - vec2(uTexel.x, 0.0));
          float dU = linearDepth(vUv + vec2(0.0, uTexel.y));
          float dD = linearDepth(vUv - vec2(0.0, uTexel.y));

          vec3 dx = abs(dR - d) < abs(d - dL)
            ? viewPos(vUv + vec2(uTexel.x, 0.0), dR) - P
            : P - viewPos(vUv - vec2(uTexel.x, 0.0), dL);
          vec3 dy = abs(dU - d) < abs(d - dD)
            ? viewPos(vUv + vec2(0.0, uTexel.y), dU) - P
            : P - viewPos(vUv - vec2(0.0, uTexel.y), dD);

          vec3 N = normalize(cross(dx, dy));

          // 世界空间自适应采样半径（近处精细刻画台阶/柱脚，中景柔和压暗屋檐/庭院）
          float worldRadius = clamp(0.55 + d * 0.026, 0.55, 4.2);
          vec2 uvRadius = vec2(worldRadius / (d * uTanHalfFov * uAspect), worldRadius / (d * uTanHalfFov)) * 0.5;
          uvRadius = min(uvRadius, vec2(0.045));

          float randAng = hash12(gl_FragCoord.xy) * 6.2831853;
          float occ = 0.0;
          const int SAMPLES = 10;

          for (int i = 0; i < SAMPLES; i++) {
            float fi = (float(i) + 0.5) / float(SAMPLES);
            float ang = randAng + fi * 23.999632; // 黄金角旋转分布
            vec2 off = vec2(cos(ang), sin(ang)) * (uvRadius * sqrt(fi));
            vec2 suv = clamp(vUv + off, vec2(0.002), vec2(0.998));
            float sd = linearDepth(suv);
            vec3 S = viewPos(suv, sd);
            vec3 diff = S - P;
            float dist = length(diff);
            if (dist > 0.001 && dist < worldRadius * 1.45) {
              vec3 dir = diff / dist;
              float nd = max(0.0, dot(N, dir) - 0.14);
              float att = 1.0 - smoothstep(worldRadius * 0.25, worldRadius * 1.45, dist);
              occ += nd * att;
            }
          }

          float distFade = 1.0 - smoothstep(130.0, 275.0, d);
          float ao = 1.0 - clamp((occ / float(SAMPLES)) * uStrength * 2.2 * distFade, 0.0, 0.62);
          gl_FragColor = vec4(ao, ao, ao, 1.0);
        }
      `,
    });

    /* --- Pass 2: 深度感知双边模糊（抹平 SSAO 噪点同时死锁建筑边缘不溢色） --- */
    this.aoBlurMat = new THREE.ShaderMaterial({
      uniforms: {
        tAo: { value: null },
        tDepth: { value: null },
        uDir: { value: new THREE.Vector2() },
        uNear: { value: 1.2 },
        uFar: { value: 9500.0 },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tAo;
        uniform sampler2D tDepth;
        uniform vec2 uDir;
        uniform float uNear;
        uniform float uFar;
        varying vec2 vUv;

        float linearDepth(vec2 uv) {
          float z = texture2D(tDepth, uv).x;
          float ndc = z * 2.0 - 1.0;
          return (2.0 * uNear * uFar) / (uFar + uNear - ndc * (uFar - uNear));
        }

        void main() {
          float centerD = linearDepth(vUv);
          float sum = texture2D(tAo, vUv).r * 0.26;
          float wSum = 0.26;

          for (int i = 1; i <= 3; i++) {
            float fi = float(i);
            float wBase = i == 1 ? 0.22 : (i == 2 ? 0.11 : 0.04);
            for (int s = -1; s <= 1; s += 2) {
              vec2 suv = clamp(vUv + uDir * fi * float(s), vec2(0.002), vec2(0.998));
              float sd = linearDepth(suv);
              float dDiff = abs(sd - centerD) / max(centerD * 0.08, 0.35);
              float w = wBase * exp(-dDiff * dDiff);
              sum += texture2D(tAo, suv).r * w;
              wSum += w;
            }
          }

          float ao = sum / max(wSum, 0.0001);
          gl_FragColor = vec4(ao, ao, ao, 1.0);
        }
      `,
    });

    /* --- Pass 3: 亮部提取 --- */
    this.brightMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 1.12 },
        uKnee: { value: 0.45 },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float uThreshold;
        uniform float uKnee;
        varying vec2 vUv;
        void main() {
          vec3 col = texture2D(tDiffuse, vUv).rgb;
          float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          float soft = clamp(lum - uThreshold + uKnee, 0.0, 2.0 * uKnee);
          soft = (soft * soft) / max(4.0 * uKnee, 1e-4);
          float contrib = max(soft, lum - uThreshold) / max(lum, 1e-4);
          gl_FragColor = vec4(col * max(contrib, 0.0), 1.0);
        }
      `,
    });

    /* --- Pass 4: Bloom 分离高斯模糊 --- */
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uDir: { value: new THREE.Vector2(1, 0) },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 uDir;
        varying vec2 vUv;
        void main() {
          vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
          sum += texture2D(tDiffuse, vUv + uDir * 1.384615).rgb * 0.316216;
          sum += texture2D(tDiffuse, vUv - uDir * 1.384615).rgb * 0.316216;
          sum += texture2D(tDiffuse, vUv + uDir * 3.230769).rgb * 0.070270;
          sum += texture2D(tDiffuse, vUv - uDir * 3.230769).rgb * 0.070270;
          gl_FragColor = vec4(sum, 1.0);
        }
      `,
    });

    /* --- Pass 5: 最终合成（SSAO + FXAA + Bloom + AgX 电影色调映射 + 微胶片颗粒 + 暗角） --- */
    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        tAo: { value: null },
        uUseAo: { value: 1.0 },
        uTexel: { value: new THREE.Vector2() },
        uExposure: { value: 1.02 },
        uBloomStrength: { value: 0.24 },
        uVignette: { value: 0.14 },
        uTint: { value: new THREE.Color(0xffffff) },
        uSaturation: { value: 1.0 },
        uContrast: { value: 1.1 },
        uSplit: { value: 1.0 },
        uGrain: { value: 0.009 },
        uTime: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tScene;
        uniform sampler2D tBloom;
        uniform sampler2D tAo;
        uniform float uUseAo;
        uniform vec2 uTexel;
        uniform float uExposure;
        uniform float uBloomStrength;
        uniform float uVignette;
        uniform vec3 uTint;
        uniform float uSaturation;
        uniform float uContrast;
        uniform float uSplit;
        uniform float uGrain;
        uniform float uTime;
        varying vec2 vUv;

        // 轻量 FXAA 采样（消除屋檐、栏杆、月光环桁架锯齿）
        vec3 sampleFXAA(vec2 uv) {
          vec3 rgbM  = texture2D(tScene, uv).rgb;
          vec3 rgbNW = texture2D(tScene, uv + vec2(-uTexel.x, -uTexel.y)).rgb;
          vec3 rgbNE = texture2D(tScene, uv + vec2( uTexel.x, -uTexel.y)).rgb;
          vec3 rgbSW = texture2D(tScene, uv + vec2(-uTexel.x,  uTexel.y)).rgb;
          vec3 rgbSE = texture2D(tScene, uv + vec2( uTexel.x,  uTexel.y)).rgb;

          vec3 lumaW = vec3(0.299, 0.587, 0.114);
          float lM  = dot(rgbM,  lumaW);
          float lNW = dot(rgbNW, lumaW);
          float lNE = dot(rgbNE, lumaW);
          float lSW = dot(rgbSW, lumaW);
          float lSE = dot(rgbSE, lumaW);

          float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
          float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
          if (lMax - lMin < max(0.035, lMax * 0.12)) return rgbM;

          vec2 dir;
          dir.x = -((lNW + lNE) - (lSW + lSE));
          dir.y =  ((lNW + lSW) - (lNE + lSE));
          float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
          float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
          dir = clamp(dir * rcpDirMin, vec2(-4.0), vec2(4.0)) * uTexel;

          vec3 rgbA = 0.5 * (
            texture2D(tScene, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
            texture2D(tScene, uv + dir * (2.0 / 3.0 - 0.5)).rgb
          );
          vec3 rgbB = rgbA * 0.5 + 0.25 * (
            texture2D(tScene, uv + dir * -0.5).rgb +
            texture2D(tScene, uv + dir *  0.5).rgb
          );
          float lB = dot(rgbB, lumaW);
          return (lB < lMin || lB > lMax) ? rgbA : rgbB;
        }

        // Blender 4 / Three.js r170 同款 AgX 电影色调映射（彻底消除 ACES 过饱和塑料高光！）
        vec3 agxDefaultContrastApprox(vec3 x) {
          vec3 x2 = x * x;
          vec3 x4 = x2 * x2;
          return + 15.5 * x4 * x2
            - 40.14 * x4 * x
            + 31.96 * x4
            - 6.868 * x2 * x
            + 0.4298 * x2
            + 0.1191 * x
            - 0.00232;
        }

        vec3 agxToneMapping(vec3 color) {
          const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
            vec3(0.6274, 0.0691, 0.0164),
            vec3(0.3293, 0.9195, 0.0880),
            vec3(0.0433, 0.0113, 0.8956)
          );
          const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
            vec3( 1.6605, -0.1246, -0.0182),
            vec3(-0.5876,  1.1329, -0.1006),
            vec3(-0.0728, -0.0083,  1.1187)
          );
          const mat3 AgXInsetMatrix = mat3(
            vec3(0.8566271533, 0.1373189729, 0.1118982130),
            vec3(0.0951212405, 0.7612419906, 0.0767994186),
            vec3(0.0482516061, 0.1014390365, 0.8113023684)
          );
          const mat3 AgXOutsetMatrix = mat3(
            vec3( 1.1271005818, -0.1413297635, -0.1413297635),
            vec3(-0.1106066431,  1.1578237022, -0.1106066431),
            vec3(-0.0164939387, -0.0164939387,  1.2519364066)
          );
          color = LINEAR_SRGB_TO_LINEAR_REC2020 * max(color, vec3(0.0));
          color = AgXInsetMatrix * color;
          color = max(color, 1e-10);
          color = log2(color);
          color = (color - (-12.47393)) / (4.026069 - (-12.47393));
          color = clamp(color, 0.0, 1.0);
          color = agxDefaultContrastApprox(color);
          color = AgXOutsetMatrix * color;
          color = pow(max(vec3(0.0), color), vec3(2.2));
          color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
          return clamp(color, 0.0, 1.0);
        }

        vec3 linearToSrgb(vec3 c) {
          vec3 lo = c * 12.92;
          vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
          return mix(lo, hi, step(vec3(0.0031308), c));
        }

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        void main() {
          vec3 col = sampleFXAA(vUv);

          // 应用屏幕空间环境光遮蔽（AO 仅衰减漫反射暗部，且带轻微冷色阴影倾向，更接近真实天光）
          if (uUseAo > 0.5) {
            float ao = texture2D(tAo, vUv).r;
            vec3 aoTint = mix(vec3(0.76, 0.82, 0.90), vec3(1.0), ao);
            col *= mix(aoTint, vec3(1.0), smoothstep(1.2, 2.8, max(col.r, max(col.g, col.b))));
          }

          vec3 bloom = texture2D(tBloom, vUv).rgb;
          col += bloom * uBloomStrength;

          col *= uExposure;
          col = agxToneMapping(col);

          // ---- 摄影级"冷暖分离"分调色：暗部偏冷、高光偏暖 ----
          // CG 与实拍最大的观感差距就在这里：纯数学渲染出来的暗部与高光同色温。
          float splitLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
          vec3 shadowTint = vec3(0.837, 0.929, 1.079);
          vec3 highlightTint = vec3(1.071, 1.011, 0.937);
          vec3 splitTint = mix(vec3(1.0), mix(shadowTint, highlightTint, smoothstep(0.12, 0.78, splitLuma)), uSplit);
          col *= splitTint;

          // ---- 对比 S 曲线：AgX 本身偏灰，需要拉回"有胆量的黑与净的白" ----
          col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);

          // 自然写实色彩饱和度微调
          float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(vec3(luma), col, uSaturation);
          col *= uTint;

          // 极轻度光学暗角
          vec2 d = vUv - 0.5;
          float vig = 1.0 - dot(d, d) * uVignette * 2.0;
          col *= clamp(vig, 0.72, 1.0);

          vec3 srgb = linearToSrgb(clamp(col, 0.0, 1.0));

          // 细微摄影级胶片颗粒，打破数码纯色面与天空色带
          float grain = (hash12(gl_FragCoord.xy + fract(uTime) * 137.0) - 0.5) * uGrain;
          srgb = clamp(srgb + grain, 0.0, 1.0);

          gl_FragColor = vec4(srgb, 1.0);
        }
      `,
    });

    this.fsScene = new THREE.Scene();
    this.fsQuad = new THREE.Mesh(this.quadGeo, this.compositeMat);
    this.fsQuad.frustumCulled = false;
    this.fsScene.add(this.fsQuad);

    this.resize(window.innerWidth, window.innerHeight);
  }

  _checkSupport() {
    try {
      const gl = this.renderer.getContext();
      if (!gl) return { hdr: false, depth: false };
      const isWebGL2 = this.renderer.capabilities.isWebGL2;
      const hdr = isWebGL2
        ? !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
        : !!gl.getExtension('OES_texture_half_float');
      const depth = isWebGL2 || !!gl.getExtension('WEBGL_depth_texture');
      return { hdr, depth };
    } catch {
      return { hdr: false, depth: false };
    }
  }

  resize(width, height) {
    if (!this.supported) return;
    const dpr = this.renderer.getPixelRatio();
    const w = Math.max(2, Math.floor(width * dpr));
    const h = Math.max(2, Math.floor(height * dpr));
    const hw = Math.max(2, Math.floor(w * 0.5));
    const hh = Math.max(2, Math.floor(h * 0.5));
    const qw = Math.max(2, Math.floor(w * 0.25));
    const qh = Math.max(2, Math.floor(h * 0.25));

    const hdrOpts = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };

    const aoOpts = {
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };

    const sceneOpts = {
      ...hdrOpts,
      depthBuffer: true,
      samples: 0,
    };

    this.rtScene?.depthTexture?.dispose();
    this.rtScene?.dispose();
    this.rtAoA?.dispose();
    this.rtAoB?.dispose();
    this.rtBright?.dispose();
    this.rtBlurA?.dispose();
    this.rtBlurB?.dispose();

    this.rtScene = new THREE.WebGLRenderTarget(w, h, sceneOpts);
    if (this.ssaoSupported) {
      const dt = new THREE.DepthTexture(w, h);
      dt.minFilter = THREE.NearestFilter;
      dt.magFilter = THREE.NearestFilter;
      this.rtScene.depthTexture = dt;
      this.rtAoA = new THREE.WebGLRenderTarget(hw, hh, aoOpts);
      this.rtAoB = new THREE.WebGLRenderTarget(hw, hh, aoOpts);
    }

    this.rtBright = new THREE.WebGLRenderTarget(hw, hh, hdrOpts);
    this.rtBlurA = new THREE.WebGLRenderTarget(qw, qh, hdrOpts);
    this.rtBlurB = new THREE.WebGLRenderTarget(qw, qh, hdrOpts);

    this._texelFull.set(1 / w, 1 / h);
    this._texelHalf.set(1 / hw, 1 / hh);
    this._blurStepX = 1.15 / qw;
    this._blurStepY = 1.15 / qh;

    this.compositeMat.uniforms.uTexel.value.copy(this._texelFull);
    this.ssaoMat.uniforms.uTexel.value.copy(this._texelHalf);
  }

  setThemeParams({ threshold, bloomStrength, exposure, tint, saturation, vignette, contrast, split }) {
    this.brightMat.uniforms.uThreshold.value = threshold;
    this.compositeMat.uniforms.uBloomStrength.value = bloomStrength;
    this.compositeMat.uniforms.uExposure.value = exposure;
    this.compositeMat.uniforms.uTint.value.setHex(tint);
    this.compositeMat.uniforms.uSaturation.value = saturation;
    this.compositeMat.uniforms.uVignette.value = vignette;
    if (contrast !== undefined) this.compositeMat.uniforms.uContrast.value = contrast;
    if (split !== undefined) this.compositeMat.uniforms.uSplit.value = split;
  }

  render(scene, camera) {
    if (!this.enabled || !this.rtScene) {
      this.renderer.render(scene, camera);
      return;
    }

    this._time += 0.016;
    const r = this.renderer;
    const prevAutoClear = r.autoClear;
    r.autoClear = true;

    // 1. 主场景离屏 HDR 渲染（附带 DepthTexture）
    r.setRenderTarget(this.rtScene);
    r.render(scene, camera);

    // 2. 半分辨率深度 SSAO + 深度感知双边模糊
    const useAo = this.ssaoEnabled && this.rtScene.depthTexture && this.rtAoA && this.rtAoB;
    if (useAo) {
      this.ssaoMat.uniforms.tDepth.value = this.rtScene.depthTexture;
      this.ssaoMat.uniforms.uNear.value = camera.near;
      this.ssaoMat.uniforms.uFar.value = camera.far;
      this.ssaoMat.uniforms.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      this.ssaoMat.uniforms.uAspect.value = camera.aspect;

      this.fsQuad.material = this.ssaoMat;
      r.setRenderTarget(this.rtAoA);
      r.render(this.fsScene, this.orthoCam);

      this.aoBlurMat.uniforms.tDepth.value = this.rtScene.depthTexture;
      this.aoBlurMat.uniforms.uNear.value = camera.near;
      this.aoBlurMat.uniforms.uFar.value = camera.far;

      this.fsQuad.material = this.aoBlurMat;
      this.aoBlurMat.uniforms.tAo.value = this.rtAoA.texture;
      this.aoBlurMat.uniforms.uDir.value.set(this._texelHalf.x * 1.35, 0);
      r.setRenderTarget(this.rtAoB);
      r.render(this.fsScene, this.orthoCam);

      this.aoBlurMat.uniforms.tAo.value = this.rtAoB.texture;
      this.aoBlurMat.uniforms.uDir.value.set(0, this._texelHalf.y * 1.35);
      r.setRenderTarget(this.rtAoA);
      r.render(this.fsScene, this.orthoCam);
    }

    // 3. 半分辨率亮部提取 + 四分之一分辨率分离模糊 Bloom
    this.fsQuad.material = this.brightMat;
    this.brightMat.uniforms.tDiffuse.value = this.rtScene.texture;
    r.setRenderTarget(this.rtBright);
    r.render(this.fsScene, this.orthoCam);

    this.fsQuad.material = this.blurMat;

    this.blurMat.uniforms.tDiffuse.value = this.rtBright.texture;
    this.blurMat.uniforms.uDir.value.set(this._blurStepX, 0);
    r.setRenderTarget(this.rtBlurA);
    r.render(this.fsScene, this.orthoCam);

    this.blurMat.uniforms.tDiffuse.value = this.rtBlurA.texture;
    this.blurMat.uniforms.uDir.value.set(0, this._blurStepY);
    r.setRenderTarget(this.rtBlurB);
    r.render(this.fsScene, this.orthoCam);

    this.blurMat.uniforms.tDiffuse.value = this.rtBlurB.texture;
    this.blurMat.uniforms.uDir.value.set(this._blurStepX * 1.8, 0);
    r.setRenderTarget(this.rtBlurA);
    r.render(this.fsScene, this.orthoCam);

    this.blurMat.uniforms.tDiffuse.value = this.rtBlurA.texture;
    this.blurMat.uniforms.uDir.value.set(0, this._blurStepY * 1.8);
    r.setRenderTarget(this.rtBlurB);
    r.render(this.fsScene, this.orthoCam);

    // 4. 合成输出到屏幕（SSAO + FXAA + Bloom + AgX + 胶片微粒）
    this.fsQuad.material = this.compositeMat;
    this.compositeMat.uniforms.tScene.value = this.rtScene.texture;
    this.compositeMat.uniforms.tBloom.value = this.rtBlurB.texture;
    this.compositeMat.uniforms.tAo.value = useAo ? this.rtAoA.texture : null;
    this.compositeMat.uniforms.uUseAo.value = useAo ? 1.0 : 0.0;
    this.compositeMat.uniforms.uTime.value = this._time;
    r.setRenderTarget(null);
    r.render(this.fsScene, this.orthoCam);

    r.autoClear = prevAutoClear;
  }
}
