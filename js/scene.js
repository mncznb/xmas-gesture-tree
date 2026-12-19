// Three.js 场景：粒子树 / 散开、雪花、极光背景、照片卡片、自适应粒子数量。
import * as THREE from '../vendor/three/three.module.min.js';
import { SHAPE_IDS } from './themes.js';
import { Bunnies } from './bunnies.js';

const TREE_H = 10;      // 树高
const TREE_R = 4.2;     // 树底半径
const TREE_Y0 = -5.6;   // 树底 y

// ---------- 共用 shader 片段：粒子形状 ----------
const SHAPE_GLSL = /* glsl */`
float hexflake(vec2 p){
  float r = length(p);
  float a = atan(p.y, p.x);
  a = mod(a + 0.5235988, 1.0471976) - 0.5235988;     // 折叠到 60° 扇区
  vec2 q = r * vec2(cos(a), sin(a));
  q.y = abs(q.y);
  float arm = abs(q.y) + max(q.x - 0.92, 0.0) * 3.0;  // 主枝
  vec2 b = q - vec2(0.52, 0.0);                        // 侧枝
  vec2 bd = vec2(0.5, 0.8660254);
  float t = clamp(dot(b, bd), 0.0, 0.30);
  float branch = length(b - bd * t);
  vec2 b2 = q - vec2(0.25, 0.0);
  float t2 = clamp(dot(b2, bd), 0.0, 0.16);
  float branch2 = length(b2 - bd * t2);
  float d = min(arm, min(branch, branch2));
  float line = smoothstep(0.085, 0.02, d) * step(r, 1.0);
  float core = smoothstep(0.22, 0.0, r);
  return max(line, core * 0.9);
}
float crystal(vec2 p){
  // 细长六边形冰晶，边缘亮、中间半透明，模拟折光
  p.y *= 0.72;
  vec2 k = vec2(-0.8660254, 0.5);
  p = abs(p);
  p -= 2.0 * min(dot(k, p), 0.0) * k;
  float d = max(p.x * 0.8660254 + p.y * 0.5, p.y) - 0.62;
  float fill = smoothstep(0.02, -0.04, d);
  float edge = smoothstep(0.08, 0.0, abs(d + 0.04));
  float facet = smoothstep(0.06, 0.0, abs(p.x - p.y * 0.3 - 0.12)) * fill * 0.6;
  return fill * 0.28 + edge * 0.9 + facet;
}
float sparkle(vec2 p){
  float r = length(p);
  float s = 0.03 / (abs(p.x * p.y) * 6.0 + 0.03);
  return clamp(s * smoothstep(1.0, 0.1, r) + smoothstep(0.3, 0.0, r), 0.0, 1.0);
}
// 小爱心（p.y 向下为正，所以先翻过来）
float heart(vec2 p){
  vec2 q = vec2(p.x, -p.y) * 1.22 + vec2(0.0, 0.18);
  float x2 = q.x * q.x, y = q.y;
  float f = pow(x2 + y * y - 1.0, 3.0) - x2 * y * y * y;
  return smoothstep(0.06, -0.10, f);
}
// 小蝴蝶结：两片翅膀 + 中间的结 + 两根飘带
float bow(vec2 p){
  vec2 q = vec2(p.x, -p.y + 0.12);
  float ax = abs(q.x);
  float wing = max(abs(q.y) - (0.08 + 0.55 * max(ax - 0.08, 0.0)), length(vec2(ax - 0.55, q.y * 0.8)) - 0.42);
  float fill = smoothstep(0.04, -0.03, wing) * 0.85;
  float knot = smoothstep(0.19, 0.13, length(q * vec2(1.0, 0.85)));
  vec2 t = vec2(ax, q.y);
  vec2 dir = normalize(vec2(0.35, -0.78));
  float h = clamp(dot(t, dir), 0.0, 0.85);
  float tail = smoothstep(0.08, 0.04, length(t - dir * h)) * step(q.y, 0.0) * 0.85;
  return max(max(fill, knot), tail);
}
// 小圆球挂饰（带一点顶部的挂扣）
float bauble(vec2 p){
  float r = length(p - vec2(0.0, 0.1));
  float ball = smoothstep(0.82, 0.74, r);
  float cap = step(abs(p.x), 0.14) * step(-0.86, p.y) * step(p.y, -0.66);
  return max(ball, cap * 0.8);
}
float shapeAlpha(float shape, vec2 p){
  if (shape < 0.5) { float r = length(p); return smoothstep(1.0, 0.0, r) * smoothstep(1.0, 0.6, r) + smoothstep(0.35, 0.0, r) * 0.5; }
  if (shape < 1.5) return hexflake(p);
  if (shape < 2.5) return crystal(p);
  if (shape < 3.5) return step(max(abs(p.x), abs(p.y)), 0.7);
  if (shape < 4.5) return sparkle(p);
  if (shape < 5.5) return heart(p);
  if (shape < 6.5) return bow(p);
  return bauble(p);
}
vec2 rot2(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c*p.x - s*p.y, s*p.x + c*p.y); }
`;

const TREE_VERT = /* glsl */`
attribute vec3 aTree;
attribute vec3 aScatter;
attribute vec3 aColor;
attribute float aSize;
attribute float aSeed;
attribute float aShape;
attribute float aTop;   // 1 = 树顶雪花
uniform float uTime, uPhase, uMix, uPixelRatio, uSizeScale, uWind, uFlash, uSpin;
uniform float uLevel, uBass, uBeat, uTw;  // 音乐律动：音量、低音、重拍包络、闪烁相位
uniform float uCharm;  // 1 = 粉色小挂饰（小球 / 爱心 / 蝴蝶结）：不自转、会呼吸、重拍时闪一下
varying vec3 vColor;
varying float vAlpha, vShape, vRot, vFlash;
void main(){
  // 每个粒子有自己的延迟，炸开/聚拢时有层次感
  float m = clamp(uMix * 1.5 - aSeed * 0.5, 0.0, 1.0);
  m = m * m * (3.0 - 2.0 * m);
  // 散开目标点：暴风雪被风横向吹动并循环 / 星云缓慢旋涡（先算好目标点再插值，过渡时不会乱飞）
  vec3 s = aScatter;
  if (uWind > 0.0) {
    s.x = mod(s.x + uPhase * uWind * (0.55 + aSeed) + 18.0, 36.0) - 18.0;
    s.y += sin(uTime * 1.7 + aSeed * 50.0 + s.x * 0.3) * 0.6;
    s.z += cos(uTime * 1.3 + aSeed * 30.0) * 0.4;
  } else {
    float ang = uPhase * 0.12 / (0.4 + length(s.xz) * 0.08);
    s.xz = vec2(cos(ang) * s.x - sin(ang) * s.z, sin(ang) * s.x + cos(ang) * s.z);
  }
  // 律动：树跟着低音轻微脉动（水平方向胀缩一点）
  vec3 tp = aTree;
  tp.xz *= 1.0 + (0.03 * uBass + 0.035 * uBeat) * (1.0 - aTop);
  vec3 p = mix(tp, s, m);
  // 炸开时向外冲一下
  vec3 dir = normalize(s - aTree + 0.0001);
  p += dir * sin(m * 3.14159) * 1.6;
  // 树形时轻微呼吸闪动
  p += vec3(sin(uTime * 0.9 + aSeed * 41.0), cos(uTime * 0.8 + aSeed * 29.0), sin(uTime * 0.7 + aSeed * 17.0)) * (0.025 + 0.12 * m);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float flash = uFlash * (1.0 - m);
  float topBeat = aTop * uBeat;                     // 低音重拍时树顶雪花闪一下
  float music = (1.0 + 0.1 * uLevel + 0.12 * uBeat * (1.0 - aTop)) * (1.0 + topBeat * 0.45);
  float breathe = 0.5 + 0.5 * sin(uTime * 1.6 + aSeed * 40.0);
  music *= 1.0 + uCharm * (0.10 * breathe + 0.30 * uBeat + 0.22 * uLevel);
  gl_PointSize = aSize * uSizeScale * uPixelRatio * (1.0 + flash * 0.8) * (1.0 - 0.15 * m) * music * (220.0 / -mv.z);
  // uTw 随音量加快，闪烁幅度也随音量加深
  float tw = 0.65 + (0.35 + 0.15 * uLevel) * sin(uTw * (1.5 + aSeed * 3.0) + aSeed * 100.0);
  vColor = aColor;
  vAlpha = tw * (1.0 - 0.1 * m) * (1.0 + 0.3 * uLevel + 0.3 * uBeat);
  vAlpha = mix(vAlpha, (0.72 + 0.28 * breathe) * (1.0 + 0.3 * uLevel), uCharm);
  vShape = aShape;
  vRot = mix(uSpin * (uTime * (0.3 + aSeed) + aSeed * 20.0), 0.25 * sin(uTime * 0.9 + aSeed * 30.0), uCharm);
  vFlash = max(flash, topBeat * 0.9) + uCharm * (0.45 * uBeat + 0.35 * uLevel);
}`;

const TREE_FRAG = /* glsl */`
uniform float uAlpha, uCharm;
uniform vec3 uFlashColor;
varying vec3 vColor;
varying float vAlpha, vShape, vRot, vFlash;
${SHAPE_GLSL}
void main(){
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  p = rot2(p, vRot);
  float a = shapeAlpha(vShape, p);
  if (uCharm > 0.5) {
    // 挂饰：闪的时候保持粉色、只是更亮（不变成白色）；左上角一点高光，外面一圈柔和的粉色光晕
    vec3 cc = mix(vColor, vec3(1.0), 0.1 * vFlash) * (1.0 + 0.25 * vFlash);
    float hl = smoothstep(0.32, 0.0, length(p - vec2(-0.28, -0.22))) * 0.75;
    cc = mix(cc, vec3(1.0), hl * a);
    float glow = smoothstep(1.0, 0.2, length(p)) * (0.22 + 0.18 * vFlash);
    a = max(a * 0.95, glow);
    if (a < 0.01) discard;
    gl_FragColor = vec4(cc, a * vAlpha * uAlpha);
    return;
  }
  vec3 c = mix(vColor, uFlashColor, vFlash * 0.8);
  if (a < 0.01) discard;
  gl_FragColor = vec4(c * (0.9 + vFlash), a * vAlpha * uAlpha);
}`;

const SNOW_VERT = /* glsl */`
attribute vec3 aPos;
attribute float aSeed;
uniform float uTime, uPixelRatio, uSpeed, uWind, uLevel, uBeat;
varying float vAlpha, vRot;
void main(){
  vec3 p = aPos;
  float fall = uTime * uSpeed * (0.4 + aSeed * 0.8);
  p.y = mod(p.y - fall + 15.0, 30.0) - 15.0;
  p.x += sin(uTime * 0.5 + aSeed * 30.0) * 0.8 + uWind * (0.6 + aSeed);  // uWind 是累计的风偏移
  p.x = mod(p.x + 22.0, 44.0) - 22.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (0.5 + aSeed * 1.5) * uPixelRatio * (220.0 / -mv.z);
  vAlpha = (0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (2.0 + aSeed * 4.0) + aSeed * 90.0), 3.0)) * (1.0 + 0.6 * uLevel + 0.5 * uBeat);
  vRot = uTime * (aSeed - 0.5) * 2.0;
}`;

const SNOW_FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uShape;
varying float vAlpha, vRot;
${SHAPE_GLSL}
void main(){
  vec2 p = rot2((gl_PointCoord - 0.5) * 2.0, vRot);
  float a = shapeAlpha(uShape, p);
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a * vAlpha * 0.6);
}`;

const SKY_VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }`;

const SKY_FRAG = /* glsl */`
uniform float uTime, uAurora, uSpeed;
uniform vec3 uSky0, uSky1, uSky2, uColA, uColB, uColC;
uniform vec2 uRes;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), u.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), u.x), u.y);
}
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
void main(){
  vec2 uv = vUv;
  vec3 col = mix(uSky2, uSky1, smoothstep(0.0, 0.45, uv.y));
  col = mix(col, uSky0, smoothstep(0.45, 1.0, uv.y));
  if (uAurora > 0.0) {
    float t = uTime * uSpeed;
    float aspect = uRes.x / max(uRes.y, 1.0);
    vec2 p = vec2(uv.x * aspect, uv.y);
    // 两条缓慢流动的极光带：下沿清晰、向上拉出帘子，整体左右蜿蜒
    for (int k = 0; k < 2; k++) {
      float fk = float(k);
      float x = p.x + fk * 3.7;
      float center = 0.60 + fk * 0.13
        + 0.07 * sin(x * 2.1 + t * (2.5 + fk))
        + 0.04 * sin(x * 5.3 - t * 3.1)
        + 0.05 * (fbm(vec2(x * 1.1 + t * 2.0, fk * 7.0)) - 0.5);
      float d = uv.y - center;                                   // >0 在带子上方
      float lower = exp(-d * d * 900.0);                         // 明亮的下沿
      float upper = step(0.0, d) * exp(-d * (6.0 + fk * 3.0));    // 向上逐渐淡出的帘子
      float folds = fbm(vec2(x * 4.0 + center * 6.0 + t * 4.0, fk * 3.0));
      folds = smoothstep(0.3, 0.8, folds);
      float rays = 0.8 + 0.2 * sin(x * 45.0 + folds * 8.0);
      float a = (lower * 0.9 + upper * 0.6) * (0.35 + 0.65 * folds) * rays;
      vec3 base = k == 0 ? uColA : uColC;   // 第二条带子可以换成别的颜色（樱粉主题是粉紫色）
      vec3 c = mix(base, uColB, clamp(smoothstep(0.0, 0.16, d) + fk * 0.35, 0.0, 1.0));
      col += c * a * uAurora * (0.7 - fk * 0.25);
    }
  }
  // 轻微颗粒，防止色带
  col += (hash(uv * uRes + uTime) - 0.5) * 0.012;
  gl_FragColor = vec4(col, 1.0);
}`;

function hexToVec3(hex) { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); }

function pickWeighted(list, r) {
  let total = 0; for (const it of list) total += it.weight || 1;
  let x = r * total;
  for (const it of list) { x -= it.weight || 1; if (x <= 0) return it; }
  return list[list.length - 1];
}

export class XmasScene {
  constructor(canvas, theme, config) {
    this.canvas = canvas;
    this.theme = theme;
    this.config = config;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
    this.pixelRatio = this.maxPixelRatio;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
    this.camera.position.set(0, 0.6, 21);
    this.camera.lookAt(0, 0, 0);

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.mix = 0;            // 0 = 树，1 = 散开（动画中的当前值）
    this.mixTarget = 0;
    this.rotVel = 0;         // 手势/拖动带来的转速
    this.autoRotate = 0.12;  // 自转
    this.flash = 0;
    this.time = 0;
    this.cards = [];
    this.stats = { fps: 60, particles: 0, pixelRatio: this.pixelRatio, adjustments: 0 };

    this._buildSky();
    this._buildTree();
    this._buildCharms();
    this._buildSnow();
    this.bunnies = this.theme.bunnies && this.theme.bunnies.count > 0
      ? new Bunnies(this, this.theme.bunnies, { groundY: TREE_Y0 - 1.2, treeR: TREE_R, treeY0: TREE_Y0, treeH: TREE_H }) : null;
    this._resize();
    window.addEventListener('resize', () => this._resize());
    this._fpsAcc = { frames: 0, time: 0, goodSecs: 0 };
    this._last = performance.now();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  // ---------- 构建 ----------
  _buildSky() {
    const bg = this.theme.background;
    const au = bg.aurora;
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, depthWrite: false, depthTest: false,
      uniforms: {
        uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
        uAurora: { value: au ? au.intensity : 0 }, uSpeed: { value: au ? au.speed : 0 },
        uSky0: { value: hexToVec3(bg.sky[0]) }, uSky1: { value: hexToVec3(bg.sky[1]) }, uSky2: { value: hexToVec3(bg.sky[2]) },
        uColA: { value: hexToVec3(au ? au.colorA : '#000') }, uColB: { value: hexToVec3(au ? au.colorB : '#000') },
        uColC: { value: hexToVec3(au ? (au.colorC || au.colorA) : '#000') },
      },
    });
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    this.scene.add(sky);

    // 远处静态星星
    const n = bg.stars || 0;
    if (n > 0) {
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const th = Math.random() * Math.PI * 2, y = Math.random() * 1.4 - 0.2;
        pos[i * 3] = Math.cos(th) * 80; pos[i * 3 + 1] = y * 45; pos[i * 3 + 2] = -60 - Math.random() * 30;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.PointsMaterial({ color: 0xcfe6ff, size: 0.35, transparent: true, opacity: 0.7, depthWrite: false });
      const stars = new THREE.Points(g, m);
      stars.renderOrder = -5;
      this.scene.add(stars);
    }
  }

  // 散开时粒子要去的位置
  _scatterPoint() {
    if (this.theme.scatter.style === 'blizzard') {
      return new THREE.Vector3((Math.random() - 0.5) * 36, (Math.random() - 0.5) * 22, (Math.random() - 0.5) * 18 - 2);
    }
    const arm = Math.floor(Math.random() * 3), d = 3 + Math.pow(Math.random(), 0.7) * 13;
    const a = arm * 2.094 + d * 0.35 + (Math.random() - 0.5) * 0.9;
    const s = new THREE.Vector3(Math.cos(a) * d, (Math.random() - 0.5) * (6 - d * 0.2) + 0.5, Math.sin(a) * d);
    if (Math.random() < 0.25) s.set((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 30);
    return s;
  }

  _buildTree() {
    const cfg = this.config, th = this.theme.particles;
    // 初始粒子数：按屏幕大小和 CPU 核数估计，之后按帧率自动调整
    const cores = navigator.hardwareConcurrency || 4;
    const px = window.innerWidth * window.innerHeight;
    let start = cfg.maxParticles * Math.min(1, px / (1920 * 1080) + 0.25) * (cores >= 8 ? 1 : cores >= 4 ? 0.7 : 0.45);
    this.maxCount = cfg.maxParticles;
    this.count = Math.round(Math.max(cfg.minParticles, Math.min(cfg.maxParticles, start)));

    const N = this.maxCount;
    const aTree = new Float32Array(N * 3), aScatter = new Float32Array(N * 3), aColor = new Float32Array(N * 3);
    const aSize = new Float32Array(N), aSeed = new Float32Array(N), aShape = new Float32Array(N), aTop = new Float32Array(N);
    const tmp = new THREE.Color();
    const ornaments = [];
    for (let k = 0; k < 46; k++) {
      const t = Math.pow(Math.random(), 0.8) * 0.88;
      const ang = Math.random() * Math.PI * 2, r = TREE_R * (1 - t) * 0.95;
      ornaments.push(new THREE.Vector3(Math.cos(ang) * r, TREE_Y0 + t * TREE_H, Math.sin(ang) * r));
    }
    const topY = TREE_Y0 + TREE_H + 0.35;

    const set = (i, tree, def, size) => {
      aTree.set([tree.x, tree.y, tree.z], i * 3);
      tmp.set(def.color);
      aColor.set([tmp.r, tmp.g, tmp.b], i * 3);
      aShape[i] = SHAPE_IDS[def.shape] ?? 0;
      aSize[i] = size;
      aSeed[i] = Math.random();
      const s = this._scatterPoint();
      aScatter.set([s.x, s.y, s.z], i * 3);
    };

    // 树顶的冷光雪花放在最前面，减粒子时也不会被去掉
    const star = th.topStar;
    let i = 0;
    set(i++, new THREE.Vector3(0, topY, 0), star, star.size * 2.2);
    set(i++, new THREE.Vector3(0, topY, 0.01), { color: star.glow, shape: 'circle' }, star.size * 3.4);
    if (star.halo) set(i++, new THREE.Vector3(0, topY, -0.01), { color: star.halo, shape: 'circle' }, star.size * 5.2); // 粉色光晕
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2, r = 0.25 + Math.random() * 0.45;
      set(i++, new THREE.Vector3(Math.cos(a) * r, topY + Math.sin(a) * r, (Math.random() - 0.5) * 0.2), { color: star.color, shape: 'sparkle' }, 0.8 + Math.random());
    }
    this.fixedCount = i;
    aTop.fill(1, 0, i);
    // 用来让相机把整棵树放进画面的轮廓点（树顶、底部一圈、树干底）
    this._fitPts = [new THREE.Vector3(0, topY + 0.75, 0)];
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2, R = TREE_R * 1.02 + 0.1;
      this._fitPts.push(new THREE.Vector3(Math.cos(a) * R, TREE_Y0 - 0.1, Math.sin(a) * R));
      this._fitPts.push(new THREE.Vector3(Math.cos(a) * 0.45, TREE_Y0 - 1.2, Math.sin(a) * 0.45));
    }

    for (; i < N; i++) {
      const r = Math.random();
      let tree, def, size;
      if (r < 0.80) { // 树身：分层的圆锥，粒子偏向表面
        const t = 1 - Math.sqrt(Math.random()) * 0.98; // 越往下越多，表面密度均匀
        const tier = (t * 7) % 1;
        const rad = TREE_R * (1 - t) * (0.72 + 0.28 * (1 - tier)) * Math.pow(Math.random(), 0.32);
        const a = Math.random() * Math.PI * 2;
        tree = new THREE.Vector3(Math.cos(a) * rad, TREE_Y0 + t * TREE_H - tier * 0.35, Math.sin(a) * rad);
        def = pickWeighted(th.body, Math.random()); size = 0.45 + Math.random() * 0.85;
      } else if (r < 0.90) { // 螺旋光带
        const t = Math.random();
        const a = t * Math.PI * 2 * 5.5;
        const rad = TREE_R * (1 - t) * 1.02 + 0.06;
        tree = new THREE.Vector3(Math.cos(a) * rad, TREE_Y0 + t * TREE_H, Math.sin(a) * rad);
        def = pickWeighted(th.garland, Math.random()); size = 0.45 + Math.random() * 0.5;
        if (th.garlandGradient) { // 粉白渐变：沿着光带在两个颜色之间来回过渡
          const g = th.garlandGradient, f = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 3.5);
          def = { shape: def.shape, color: '#' + tmp.set(g[0]).lerp(new THREE.Color(g[1]), f).getHexString() };
        }
      } else if (r < 0.97) { // 挂饰
        const o = ornaments[Math.floor(Math.random() * ornaments.length)];
        const v = new THREE.Vector3().randomDirection().multiplyScalar(Math.random() * 0.22);
        tree = o.clone().add(v);
        def = pickWeighted(th.ornament, Math.random()); size = 0.8 + Math.random() * 0.9;
      } else { // 树干
        const a = Math.random() * Math.PI * 2, rad = Math.random() * 0.45;
        tree = new THREE.Vector3(Math.cos(a) * rad, TREE_Y0 - Math.random() * 1.2, Math.sin(a) * rad);
        def = pickWeighted(th.trunk, Math.random()); size = 0.5 + Math.random() * 0.6;
      }
      set(i, tree, def, size);
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(aTree, 3)); // 仅用于包围盒
    g.setAttribute('aTree', new THREE.BufferAttribute(aTree, 3));
    g.setAttribute('aScatter', new THREE.BufferAttribute(aScatter, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
    g.setAttribute('aShape', new THREE.BufferAttribute(aShape, 1));
    g.setAttribute('aTop', new THREE.BufferAttribute(aTop, 1));
    g.setDrawRange(0, this.count);
    this.treeGeo = g;
    const flash = this.theme.gatherFlash;
    this.treeMat = new THREE.ShaderMaterial({
      vertexShader: TREE_VERT, fragmentShader: TREE_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uPhase: { value: 0 }, uMix: { value: 0 }, uPixelRatio: { value: this.pixelRatio },
        uSizeScale: { value: th.sizeScale }, uWind: { value: this.theme.scatter.wind || 0 },
        uFlash: { value: 0 }, uSpin: { value: th.spin ? 1 : 0 }, uAlpha: { value: th.alpha },
        uLevel: { value: 0 }, uBass: { value: 0 }, uBeat: { value: 0 }, uTw: { value: 0 },
        uFlashColor: { value: hexToVec3(flash ? flash.color : '#ffffff') }, uCharm: { value: 0 },
      },
    });
    this.points = new THREE.Points(g, this.treeMat);
    this.points.frustumCulled = false;
    this.group.add(this.points);
    this.stats.particles = this.count;
  }

  // 粉色小挂饰（小球 / 爱心 / 蝴蝶结）：单独一组，用普通混合画在树的上面，粉色不会被白色粒子冲淡。
  // 和树共用同一个 shader 和 uniform，所以散开 / 聚拢 / 律动完全同步。数量很少，不参与自动减粒子。
  _buildCharms() {
    const ch = this.theme.particles.charms;
    if (!ch || !ch.count) return;
    const N = ch.count;
    const aTree = new Float32Array(N * 3), aScatter = new Float32Array(N * 3), aColor = new Float32Array(N * 3);
    const aSize = new Float32Array(N), aSeed = new Float32Array(N), aShape = new Float32Array(N), aTop = new Float32Array(N);
    const tmp = new THREE.Color();
    for (let i = 0; i < N; i++) {
      // 均匀撒在树的外表面（黄金角螺旋，避免扎堆）
      const t = 0.04 + 0.84 * (1 - Math.sqrt((i + 0.5) / N));
      const tier = (t * 7) % 1;
      const rad = TREE_R * (1 - t) * (0.72 + 0.28 * (1 - tier)) * 0.98;
      const a = i * 2.39996 + Math.random() * 0.3;
      aTree.set([Math.cos(a) * rad, TREE_Y0 + t * TREE_H - tier * 0.35, Math.sin(a) * rad], i * 3);
      const def = pickWeighted(ch.items, Math.random());
      tmp.set(def.color);
      aColor.set([tmp.r, tmp.g, tmp.b], i * 3);
      aShape[i] = SHAPE_IDS[def.shape] ?? 0;
      aSize[i] = (def.size || 2.5) * (0.85 + Math.random() * 0.3) * (1 - t * 0.3);
      aSeed[i] = Math.random();
      const s = this._scatterPoint();
      aScatter.set([s.x, s.y, s.z], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(aTree, 3));
    for (const [k, arr, n] of [['aTree', aTree, 3], ['aScatter', aScatter, 3], ['aColor', aColor, 3], ['aSize', aSize, 1], ['aSeed', aSeed, 1], ['aShape', aShape, 1], ['aTop', aTop, 1]]) {
      g.setAttribute(k, new THREE.BufferAttribute(arr, n));
    }
    // uniform 对象直接共用树的，只换掉 uCharm / uAlpha
    this.charmMat = new THREE.ShaderMaterial({
      vertexShader: TREE_VERT, fragmentShader: TREE_FRAG,
      transparent: true, depthWrite: false, blending: THREE.NormalBlending,
      uniforms: { ...this.treeMat.uniforms, uCharm: { value: 1 }, uAlpha: { value: 0.92 } },
    });
    this.charms = new THREE.Points(g, this.charmMat);
    this.charms.frustumCulled = false;
    this.charms.renderOrder = 2;
    this.group.add(this.charms);
  }

  // 测试用：粒子颜色统计（树身 / 光带 / 挂饰里粉色粒子的比例，粉色 = 红明显多于绿）
  colorStats() {
    const col = this.treeGeo.getAttribute('aColor').array;
    let pink = 0, n = 0;
    for (let i = this.fixedCount; i < this.count; i++) {
      const r = col[i * 3], g = col[i * 3 + 1], b = col[i * 3 + 2];
      n++;
      if (r > 0.9 && r - g > 0.12 && b > g) pink++;
    }
    return { pinkFraction: n ? pink / n : 0, total: n, charms: this.charms ? this.charms.geometry.getAttribute('aColor').count : 0 };
  }

  _buildSnow() {
    const sn = this.theme.snow;
    const n = Math.round(1400 * sn.amount);
    const pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 44; pos[i * 3 + 1] = (Math.random() - 0.5) * 30; pos[i * 3 + 2] = (Math.random() - 0.5) * 24;
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aPos', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.snowCount = n;
    this.snowGeo = g;
    this.snowMat = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERT, fragmentShader: SNOW_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uPixelRatio: { value: this.pixelRatio }, uSpeed: { value: sn.speed }, uWind: { value: 0 },
        uLevel: { value: 0 }, uBeat: { value: 0 },
        uColor: { value: hexToVec3(sn.color) }, uShape: { value: SHAPE_IDS[sn.shape] ?? 0 },
      },
    });
    const snow = new THREE.Points(g, this.snowMat);
    snow.frustumCulled = false;
    this.scene.add(snow);
  }

  // ---------- 对外接口 ----------
  setScattered(on) {
    const target = on ? 1 : 0;
    if (target === this.mixTarget) return false;
    this.mixTarget = target;
    if (!on && this.theme.gatherFlash) this._pendingFlash = true;
    return true;
  }
  get scattered() { return this.mixTarget === 1; }
  addSpin(v) { this.rotVel = THREE.MathUtils.clamp(this.rotVel + v, -6, 6); }
  setSpin(v) { this.rotVel = THREE.MathUtils.clamp(v, -6, 6); }

  // 照片卡片：image 是已经画好的 canvas。
  // 终点按屏幕位置挑：避开聚拢的树、按钮/标题等界面（this.uiAvoid 返回的屏幕矩形，0–1 比例），也不和另一张卡片重叠。
  spawnCard(canvas) {
    if (this.cards.length >= 2) return;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const aspect = canvas.width / canvas.height;
    const h = 4.2, w = h * aspect;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    const other = this.cards[0];
    const side = other ? -other.side : (Math.random() < 0.5 ? -1 : 1);
    const spot = this._pickCardSpot(w, h, side);
    const startY = TREE_Y0 + 2 + Math.random() * 5;
    mesh.position.set(spot.side * 0.6, startY, 0.5);
    mesh.scale.setScalar(0.05);
    mesh.renderOrder = 5;
    this.scene.add(mesh);
    this.cards.push({ mesh, tex, t: 0, dur: 7.5, side: spot.side, from: mesh.position.clone(), to: spot.pos, tilt: spot.tilt, rect: spot.rect });
  }

  // 卡片落点：在树两侧的空地上随机试一些位置，挑第一个不挡树、不压按钮的；放不下就把卡片缩小一点再试。
  _pickCardSpot(w, h, side) {
    const cam = this.camera, aspect = cam.aspect;
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const tree = this.treeScreenBox();
    const m = 0.012; // 留一点边
    const avoid = [{ l: tree.left - m, r: tree.right + m, t: tree.top - m, b: tree.bottom + m }];
    for (const r of (this.uiAvoid ? this.uiAvoid() : [])) avoid.push({ l: r.l - m, r: r.r + m, t: r.t - m, b: r.b + m });
    for (const c of this.cards) if (c.rect) avoid.push(c.rect);
    if (this.bunnies) for (const r of this.bunnies.avoidRects()) avoid.push({ l: r.l - m, r: r.r + m, t: r.t - m, b: r.b + m });
    const overlap = (a) => avoid.reduce((sum, o) => sum + Math.max(0, Math.min(a.r, o.r) - Math.max(a.l, o.l)) * Math.max(0, Math.min(a.b, o.b) - Math.max(a.t, o.t)), 0);
    const bob = 0.18; // 上下飘动的幅度（世界单位）
    let best = null;
    for (const frac of [0.34, 0.3, 0.26, 0.22]) {           // 卡片高度占屏幕高度的比例
      const D = h / (2 * tanH * frac);
      for (let i = 0; i < 40; i++) {
        const sd = i < 30 ? side : -side;
        const tilt = (Math.random() - 0.5) * 0.3;
        // 旋转后的外接框（屏幕比例）
        const wFrac = (w * Math.abs(Math.cos(tilt)) + h * Math.abs(Math.sin(tilt))) / (2 * D * tanH * aspect);
        const hFrac = (w * Math.abs(Math.sin(tilt)) + (h + 2 * bob) * Math.abs(Math.cos(tilt))) / (2 * D * tanH);
        const cx = sd < 0 ? 0.01 + wFrac / 2 + Math.random() * Math.max(0, tree.left - 0.02 - wFrac)
                          : 0.99 - wFrac / 2 - Math.random() * Math.max(0, 0.98 - tree.right - wFrac);
        const cy = 0.01 + hFrac / 2 + Math.random() * Math.max(0, 0.98 - hFrac);
        const rect = { l: cx - wFrac / 2, r: cx + wFrac / 2, t: cy - hFrac / 2, b: cy + hFrac / 2 };
        const ov = overlap(rect);
        if (!best || ov < best.ov) best = { ov, rect, tilt, side: sd, D, cx, cy };
        if (ov === 0) break;
      }
      if (best.ov === 0) break;
    }
    const { D, cx, cy } = best;
    const pos = new THREE.Vector3((cx * 2 - 1) * D * tanH * aspect, cam.position.y + (1 - cy * 2) * D * tanH, cam.position.z - D);
    return { pos, tilt: best.tilt, side: best.side, rect: best.rect };
  }

  // ---------- 内部 ----------
  _resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this._fitCamera(w, h);
    this.skyMat.uniforms.uRes.value.set(w, h);
    if (this.bunnies) this.bunnies.layout();
  }

  // 让聚拢的树占屏幕高度约 78%（横屏），竖屏时还要保证左右放得下。
  // 移动相机远近（而不是改视角），这样粒子的像素大小跟着树一起变大，疏密不变。
  _fitCamera(w, h) {
    const aspect = w / h, portrait = aspect < 1;
    const cam = this.camera;
    cam.aspect = aspect;
    cam.fov = portrait ? 60 : 50;
    const target = portrait ? 0.6 : 0.78;          // 树高 / 屏幕高
    const centerNdc = portrait ? 0.1 : 0.0;         // 竖屏稍微往上放，给底部按钮留地方
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    let d = 21, cy = 0;
    for (let it = 0; it < 40; it++) {
      let top = -Infinity, bot = Infinity, xs = 0;
      for (const p of this._fitPts) {
        const dz = d - p.z;
        const ny = (p.y - cy) / (dz * tanH);
        top = Math.max(top, ny); bot = Math.min(bot, ny);
        xs = Math.max(xs, Math.abs(p.x) / (dz * tanH * aspect));
      }
      const hFrac = (top - bot) / 2;
      d *= Math.max(hFrac / target, xs / 0.92);
      cy += ((top + bot) / 2 - centerNdc) * d * tanH;
    }
    cam.position.set(0, cy, d);
    cam.lookAt(0, cy, 0);
    cam.updateProjectionMatrix();
    this.fit = { distance: +d.toFixed(2), centerY: +cy.toFixed(2), target };
  }

  // 测试用：把聚拢树的轮廓投影到屏幕，返回占屏幕的比例（0 = 顶，1 = 底）
  treeScreenBox() {
    const v = new THREE.Vector3();
    let top = 1, bot = 0, left = 1, right = 0;
    this.scene.updateMatrixWorld();
    for (const p of this._fitPts) {
      v.copy(p).applyMatrix4(this.group.matrixWorld).project(this.camera);
      const sx = (v.x + 1) / 2, sy = (1 - v.y) / 2;
      top = Math.min(top, sy); bot = Math.max(bot, sy); left = Math.min(left, sx); right = Math.max(right, sx);
    }
    return { top, bottom: bot, left, right, height: bot - top };
  }

  // 树身在屏幕上的大致轮廓：从树尖到最下面一层两边的三角形（0–1 比例）
  treeBodyTriangle() {
    const v = new THREE.Vector3();
    this.scene.updateMatrixWorld();
    const proj = (x, y, z) => { v.set(x, y, z).applyMatrix4(this.group.matrixWorld).project(this.camera); return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 }; };
    const apex = proj(0, TREE_Y0 + TREE_H, 0);
    let l = 1, r = 0, bot = 0;
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2, R = TREE_R * 1.02 + 0.1;
      const p = proj(Math.cos(a) * R, TREE_Y0 - 0.35, Math.sin(a) * R);
      l = Math.min(l, p.x); r = Math.max(r, p.x); bot = Math.max(bot, p.y);
    }
    return { apex, left: { x: l, y: bot }, right: { x: r, y: bot } };
  }

  // 一个屏幕矩形（0–1 比例）有没有压到树身
  rectHitsTreeBody(rect, tri = this.treeBodyTriangle()) {
    const { apex: A, left: B, right: C } = tri;
    const sign = (p, a, b) => (p.x - b.x) * (a.y - b.y) - (a.x - b.x) * (p.y - b.y);
    const inside = (p) => {
      const d1 = sign(p, A, B), d2 = sign(p, B, C), d3 = sign(p, C, A);
      return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
    };
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
      if (inside({ x: rect.l + (rect.r - rect.l) * i / 6, y: rect.t + (rect.b - rect.t) * j / 6 })) return true;
    }
    return [A, B, C].some((p) => p.x > rect.l && p.x < rect.r && p.y > rect.t && p.y < rect.b);
  }

  // 测试用：渲染一帧，统计画面里粉色像素的比例（红 ≥ 蓝 > 绿，且红比绿明显多；紫色极光蓝多于红，不算）。
  // rect 可选，只统计屏幕上这一块（0–1 比例）；同时返回这一块里偏白的像素比例（看兔子有没有画出来）
  measurePink(rect = { l: 0, t: 0, r: 1, b: 1 }) {
    this.renderer.render(this.scene, this.camera);
    const gl = this.renderer.getContext();
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const x0 = Math.max(0, Math.floor(rect.l * W)), x1 = Math.min(W, Math.ceil(rect.r * W));
    const y0 = Math.max(0, Math.floor((1 - rect.b) * H)), y1 = Math.min(H, Math.ceil((1 - rect.t) * H));
    const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
    const buf = new Uint8Array(w * h * 4);
    gl.readPixels(x0, y0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let pink = 0, white = 0, n = 0;
    for (let i = 0; i < buf.length; i += 4 * 3) {
      const r = buf[i], g = buf[i + 1], b = buf[i + 2];
      n++;
      if (r >= b && b > g && r - g > 40 && r > 120) pink++;
      if (r > 200 && g > 200 && b > 200) white++;
    }
    return { pink: pink / n, white: white / n };
  }

  // 测试用：渲染一帧并读回像素，返回平均亮度（0–255）
  measureBrightness() {
    this.renderer.render(this.scene, this.camera);
    const gl = this.renderer.getContext();
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const buf = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let s = 0, n = 0;
    for (let i = 0; i < buf.length; i += 4 * 7) { s += buf[i] * 0.2126 + buf[i + 1] * 0.7152 + buf[i + 2] * 0.0722; n++; }
    return s / n;
  }

  _setPixelRatio(pr) {
    this.pixelRatio = pr;
    this.renderer.setPixelRatio(pr);
    this._resize();
    this.treeMat.uniforms.uPixelRatio.value = pr;
    this.snowMat.uniforms.uPixelRatio.value = pr;
    this.stats.pixelRatio = pr;
  }

  _adapt(fps) {
    const cfg = this.config;
    const f = this._fpsAcc;
    if (fps < cfg.targetFps) {
      f.goodSecs = 0;
      if (this.count > cfg.minParticles) {
        this.count = Math.max(cfg.minParticles, Math.round(this.count * (fps < cfg.targetFps * 0.6 ? 0.6 : 0.78)));
        this.treeGeo.setDrawRange(0, this.count);
        this.snowGeo.setDrawRange(0, Math.round(this.snowCount * Math.max(0.35, this.count / this.maxCount)));
        this.stats.adjustments++;
      } else if (this.pixelRatio > 1) {
        this._setPixelRatio(Math.max(1, this.pixelRatio - 0.25));
        this.stats.adjustments++;
      }
    } else if (fps > 57) {
      f.goodSecs++;
      if (f.goodSecs >= 4) {
        f.goodSecs = 0;
        if (this.pixelRatio < this.maxPixelRatio && this.count >= this.maxCount * 0.5) {
          this._setPixelRatio(Math.min(this.maxPixelRatio, this.pixelRatio + 0.25));
        } else if (this.count < this.maxCount) {
          this.count = Math.min(this.maxCount, Math.round(this.count * 1.15));
          this.treeGeo.setDrawRange(0, this.count);
          this.snowGeo.setDrawRange(0, Math.round(this.snowCount * Math.max(0.35, this.count / this.maxCount)));
        }
      }
    } else f.goodSecs = 0;
    this.stats.particles = this.count;
  }

  _loop(now) {
    requestAnimationFrame(this._loop);
    let dt = (now - this._last) / 1000;
    this._last = now;
    if (dt > 0.25) { dt = 0.016; } // 切到后台回来时不要跳
    this.time += dt;

    // 帧率统计 & 自适应（每秒一次，开头 2 秒不算）
    const f = this._fpsAcc;
    f.frames++; f.time += dt;
    if (f.time >= 1) {
      const fps = f.frames / f.time;
      this.stats.fps = Math.round(fps);
      if (this.time > 2.5 && !document.hidden) this._adapt(fps);
      f.frames = 0; f.time = 0;
    }

    // 散开/聚拢动画
    const speed = this.mixTarget > this.mix ? 0.9 : 0.6;
    this.mix += THREE.MathUtils.clamp(this.mixTarget - this.mix, -speed * dt, speed * dt);
    if (this._pendingFlash && this.mix < 0.25) { this._pendingFlash = false; this.flash = 1; this.onFlash && this.onFlash(); }
    this.flash = Math.max(0, this.flash - dt * 1.3);

    // 旋转：手势转速慢慢衰减，叠加自转
    this.rotVel *= Math.exp(-dt * 1.4);
    this.group.rotation.y += (this.autoRotate * (1 - this.mix * 0.7) + this.rotVel) * dt;

    const u = this.treeMat.uniforms;
    this.phase = (this.phase || 0) + dt;
    u.uTime.value = this.time; u.uPhase.value = this.phase; u.uMix.value = this.mix; u.uFlash.value = this.flash;
    // 音乐律动
    const au = this.audioSource ? this.audioSource.update() : null;
    const lv = au ? au.level : 0, bt = au ? au.beat : 0;
    u.uLevel.value = lv; u.uBass.value = au ? au.bass : 0; u.uBeat.value = bt;
    this.twPhase = (this.twPhase || 0) + dt * (1 + lv * 2.2);
    u.uTw.value = this.twPhase;
    this.snowMat.uniforms.uLevel.value = lv; this.snowMat.uniforms.uBeat.value = bt;
    this.music = { level: lv, beat: bt };
    this.snowMat.uniforms.uTime.value = this.time;
    if (this.theme.scatter.style === 'blizzard') this.snowMat.uniforms.uWind.value += this.mix * 2.0 * dt;
    this.skyMat.uniforms.uTime.value = this.time;
    if (this.bunnies) this.bunnies.update(dt, this.time, this.mixTarget, bt, lv);

    // 照片卡片动画
    for (let k = this.cards.length - 1; k >= 0; k--) {
      const c = this.cards[k];
      c.t += dt;
      const p = Math.min(1, c.t / c.dur);
      const e = 1 - Math.pow(1 - Math.min(1, p / 0.35), 3);
      c.mesh.position.lerpVectors(c.from, c.to, e);
      c.mesh.position.y += Math.sin(c.t * 1.2) * 0.15 * e;
      c.mesh.scale.setScalar(0.05 + 0.95 * e);
      c.mesh.rotation.set(0, -c.side * 0.35 * (1 - e) + Math.sin(c.t * 0.8) * 0.08, c.tilt * (0.5 + e * 0.5));
      c.mesh.material.opacity = Math.min(1, p / 0.12) * (p > 0.8 ? (1 - p) / 0.2 : 1);
      if (p >= 1) {
        this.scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); c.tex.dispose();
        this.cards.splice(k, 1);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
