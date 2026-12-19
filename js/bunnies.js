// 树下的小白兔：原创造型，全部用 Three.js 的小球拼出来（圆滚滚的身子、长耳朵、粉色耳朵里、粉鼻子、腮红、圆尾巴）。
// 动画：偶尔原地蹦一下、耳朵抖一抖、身子轻轻摇晃、跟着音乐重拍点点耳朵。
// 散开时兔子蹦到旁边躲起来（缩成一团、耳朵贴下来），聚拢时蹦回树脚下。
// 摆放位置按屏幕实时计算：不挡树身、不压按钮/标题；照片卡片也会绕开兔子。
import * as THREE from '../vendor/three/three.module.min.js';

// 每只兔子：相对树中心的位置（世界坐标，地面高度另算）、大小、朝向、躲的方向
const SPOTS = [
  { x: -5.5, z: 1.4, scale: 1.0, rotY: 0.55, side: -1, bow: true },  // 左边，耳朵上有粉色蝴蝶结
  { x: 5.0, z: 2.2, scale: 0.78, rotY: -0.7, side: 1 },               // 右边的小不点
  { x: 6.5, z: 0.6, scale: 0.95, rotY: -0.35, side: 1 },              // 右边稍后
];

const _v = new THREE.Vector3();

export class Bunnies {
  constructor(xmas, opts, geo) {
    this.xmas = xmas;
    this.opts = opts;
    this.ground = geo.groundY;
    this.tree = geo;
    this.root = new THREE.Group();
    this.root.name = 'bunnies';
    xmas.scene.add(this.root);

    // 灯光只照兔子（粒子用的是自己的 shader，不受影响）
    const hemi = new THREE.HemisphereLight('#e4f0ff', '#ffd9e8', 2.2);
    const key = new THREE.DirectionalLight('#ffffff', 2.4);
    key.position.set(-4, 8, 10);
    const rim = new THREE.DirectionalLight('#ffc4dc', 1.6); // 背后一点粉色轮廓光
    rim.position.set(3, 4, -8);
    this.root.add(hemi, key, rim);

    const sphere = new THREE.SphereGeometry(1, 18, 12); // 兔子小，18×12 就够圆了，三角形少一半
    this._shared = [sphere];
    const fur = new THREE.MeshLambertMaterial({ color: opts.fur, emissive: '#2a3148' });
    const pink = new THREE.MeshLambertMaterial({ color: opts.pink, emissive: '#4a2032' });
    const nose = new THREE.MeshLambertMaterial({ color: opts.nose, emissive: '#5a1f35' });
    const eye = new THREE.MeshBasicMaterial({ color: opts.eye });
    const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const blush = new THREE.MeshBasicMaterial({ color: opts.pink, transparent: true, opacity: 0.55, depthWrite: false });
    this._mats = [fur, pink, nose, eye, shine, blush];

    // 脚下一小片发光的雪（让兔子“站”在雪地上）
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(230,242,255,0.9)'); grad.addColorStop(0.5, 'rgba(200,225,255,0.35)'); grad.addColorStop(1, 'rgba(200,225,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    this._snowTex = new THREE.CanvasTexture(c);
    this._snowMat = new THREE.MeshBasicMaterial({ map: this._snowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 });
    this._snowGeo = new THREE.PlaneGeometry(1, 1);
    this._shared.push(this._snowGeo);

    const part = (parent, mat, sx, sy, sz, x, y, z) => {
      const m = new THREE.Mesh(sphere, mat);
      m.scale.set(sx, sy, sz); m.position.set(x, y, z);
      parent.add(m);
      return m;
    };

    this.list = [];
    const n = Math.min(opts.count, SPOTS.length);
    for (let k = 0; k < n; k++) {
      const sp = SPOTS[k];
      const holder = new THREE.Group();   // 在地面上的位置（蹦跳的高度也加在这里）
      const body = new THREE.Group();     // 摇晃 / 压扁 / 拉伸
      holder.add(body);
      // 身子：下面胖一点的梨形
      part(body, fur, 0.46, 0.40, 0.44, 0, 0.40, 0);
      part(body, fur, 0.36, 0.30, 0.34, 0, 0.62, 0.04);
      // 后腿（侧面鼓起）和前爪
      part(body, fur, 0.20, 0.16, 0.30, -0.30, 0.15, 0.02);
      part(body, fur, 0.20, 0.16, 0.30, 0.30, 0.15, 0.02);
      part(body, fur, 0.09, 0.07, 0.11, -0.13, 0.06, 0.36);
      part(body, fur, 0.09, 0.07, 0.11, 0.13, 0.06, 0.36);
      // 圆尾巴
      part(body, fur, 0.14, 0.14, 0.14, 0, 0.30, -0.44);
      // 头
      const head = new THREE.Group();
      head.position.set(0, 0.97, 0.10);
      body.add(head);
      part(head, fur, 0.33, 0.29, 0.30, 0, 0, 0);
      part(head, fur, 0.15, 0.11, 0.12, 0, -0.08, 0.22); // 鼓鼓的嘴巴
      part(head, nose, 0.045, 0.034, 0.03, 0, -0.03, 0.335);
      for (const sx of [-1, 1]) {
        part(head, eye, 0.045, 0.055, 0.03, sx * 0.13, 0.04, 0.265);
        part(head, shine, 0.014, 0.016, 0.01, sx * 0.13 - 0.012, 0.06, 0.29);
        const b = part(head, blush, 0.065, 0.035, 0.02, sx * 0.2, -0.06, 0.24);
        b.rotation.y = sx * 0.6;
      }
      // 耳朵：从头顶长出来，左耳竖着、右耳往外歪一点；耳朵里面是粉色
      const ears = [];
      for (const sx of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(sx * 0.11, 0.2, -0.02);
        const baseZ = sx < 0 ? 0.12 : -0.38;
        pivot.rotation.set(-0.12, 0, baseZ);
        head.add(pivot);
        part(pivot, fur, 0.085, 0.32, 0.055, 0, 0.30, 0);
        part(pivot, pink, 0.05, 0.24, 0.02, 0, 0.30, 0.042);
        ears.push({ pivot, baseZ, side: sx });
      }
      if (sp.bow) { // 小蝴蝶结，扎在左耳根
        const bowG = new THREE.Group();
        bowG.position.set(-0.13, 0.24, 0.1);
        bowG.rotation.z = 0.3;
        head.add(bowG);
        part(bowG, nose, 0.09, 0.055, 0.03, -0.08, 0, 0).rotation.z = 0.35;
        part(bowG, nose, 0.09, 0.055, 0.03, 0.08, 0, 0).rotation.z = -0.35;
        part(bowG, pink, 0.035, 0.035, 0.035, 0, 0, 0.01);
      }
      const snow = new THREE.Mesh(this._snowGeo, this._snowMat);
      snow.rotation.x = -Math.PI / 2;
      snow.renderOrder = 1;
      this.root.add(snow, holder);
      holder.scale.setScalar(sp.scale);
      this.list.push({
        sp, holder, body, head, ears, snow,
        home: new THREE.Vector3(sp.x, this.ground, sp.z), hide: new THREE.Vector3(sp.x + sp.side * 2.5, this.ground, sp.z - 1),
        q: 0, visible: true, phase: Math.random() * 10, yaw: sp.rotY,
        hopT: -1, nextHop: 1.5 + Math.random() * 4, twitchT: -1, twitchEar: 0, nextTwitch: 1 + Math.random() * 3,
      });
    }
    this.layout();
  }

  // ---------- 摆放 ----------
  // 兔子静止姿势下的包围盒（相对脚底中心），只算一次，之后摆放时平移就行
  _localBox(b) {
    if (!b.localBox) {
      const p = b.holder.position.clone(), ry = b.holder.rotation.y;
      b.holder.position.set(0, 0, 0); b.holder.rotation.y = b.sp.rotY;
      b.body.scale.set(1, 1, 1); b.body.rotation.set(0, 0, 0);
      b.holder.updateMatrixWorld(true);
      b.localBox = new THREE.Box3().setFromObject(b.holder);
      b.localBox.max.y += 0.45 * b.sp.scale; // 给蹦跳和耳朵晃动留空间
      b.holder.position.copy(p); b.holder.rotation.y = ry;
    }
    return b.localBox;
  }

  // 兔子放在 pos 时在屏幕上的外框（0–1 比例）
  _rectAt(b, pos) {
    const cam = this.xmas.camera, box = this._localBox(b);
    let l = Infinity, r = -Infinity, t = Infinity, bt = -Infinity;
    for (let i = 0; i < 8; i++) {
      _v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).add(pos).project(cam);
      const sx = (_v.x + 1) / 2, sy = (1 - _v.y) / 2;
      l = Math.min(l, sx); r = Math.max(r, sx); t = Math.min(t, sy); bt = Math.max(bt, sy);
    }
    return { l, r, t, b: bt };
  }

  _hits(rect, rects) {
    return rects.some((o) => Math.min(rect.r, o.r) > Math.max(rect.l, o.l) && Math.min(rect.b, o.b) > Math.max(rect.t, o.t));
  }

  // 窗口大小变化、界面变化时重新摆。在预设位置附近找一个最近的空位：整只在屏幕里、不压按钮/标题、
  // 不挡树身、兔子之间不重叠。竖屏时两边放不下，会自动挪到树前面的雪地上；实在没地方就不显示这只。
  // 躲藏位置：从家往外蹦，最远 3 个单位，同样不能出屏幕、压按钮。
  layout() {
    const xmas = this.xmas;
    if (!xmas._fitPts) return;
    const ui = (xmas.uiAvoid ? xmas.uiAvoid() : []).map((r) => ({ l: r.l - 0.01, r: r.r + 0.01, t: r.t - 0.01, b: r.b + 0.01 }));
    const tri = xmas.treeBodyTriangle();
    const onScreen = (r) => r.l >= 0.01 && r.r <= 0.99 && r.t >= 0.05 && r.b <= 0.975;
    const taken = [];
    const cands = [];
    for (let dx = -3; dx <= 3.01; dx += 0.25) for (let dz = 0; dz <= 7.01; dz += 0.5) cands.push([dx, dz, Math.abs(dx) + dz * 0.5]);
    cands.sort((a, b) => a[2] - b[2]);
    for (const b of this.list) {
      let home = null, rect = null;
      for (const [dx, dz] of cands) {
        const pos = new THREE.Vector3(b.sp.x + dx, this.ground, b.sp.z + dz);
        const r = this._rectAt(b, pos);
        if (onScreen(r) && !this._hits(r, ui) && !this._hits(r, taken) && !xmas.rectHitsTreeBody(r, tri)) { home = pos; rect = r; break; }
      }
      b.visible = !!home;
      b.holder.visible = b.snow.visible = b.visible;
      if (!home) { b.homeRect = b.hideRect = null; continue; }
      b.home.copy(home);
      b.homeRect = rect;
      taken.push(rect);
      // 先试往外 + 往后蹦，不行就只往后（往树后面的雪地）躲，取蹦得最远的那个
      let hide = home.clone(), best = 0;
      for (const [ox, oz] of [[1, -0.4], [0.6, -0.8], [0, -1]]) {
        for (let d = 0.25; d <= 3.0; d += 0.25) {
          const cand = new THREE.Vector3(home.x + b.sp.side * d * ox, this.ground, home.z + d * oz);
          const r = this._rectAt(b, cand);
          if (!onScreen(r) || this._hits(r, ui)) break;
          if (d > best) { best = d; hide = cand; }
        }
        if (best >= 2) break;
      }
      b.hide.copy(hide);
      b.hideRect = this._rectAt(b, hide);
    }
    this._layoutKey = this._uiKey();
  }

  _uiKey() {
    return (this.xmas.uiAvoid ? this.xmas.uiAvoid() : []).map((r) => [r.l, r.t, r.r, r.b].map((x) => x.toFixed(3)).join(',')).join('|');
  }

  // 照片卡片要绕开的地方：每只兔子家和躲藏处
  avoidRects() {
    const out = [];
    for (const b of this.list) if (b.visible) { out.push(b.homeRect, b.hideRect); }
    return out.filter(Boolean);
  }

  // 测试用：兔子现在在屏幕上的外框
  screenRects() {
    return this.list.filter((b) => b.visible).map((b) => this._rectAt(b, new THREE.Vector3(b.holder.position.x, this.ground, b.holder.position.z)));
  }

  // ---------- 动画 ----------
  update(dt, time, scatterTarget, beat, level = 0) {
    // 跟着音乐：毛色微微发亮
    this._mats[0].emissiveIntensity = 1 + 2.2 * level + 1.5 * beat;
    // 每秒检查一次界面有没有变（比如打开了小窗预览），变了就重新摆
    this._chk = (this._chk || 0) + dt;
    if (this._chk > 1) {
      this._chk = 0;
      if (this._uiKey() !== this._layoutKey) this.layout();
    }
    for (const b of this.list) {
      if (!b.visible) continue;
      // 散开 → 蹦去躲起来；聚拢 → 蹦回来。一路上蹦 3 下
      const goal = scatterTarget > 0.5 ? 1 : 0;
      const prevQ = b.q;
      b.q += THREE.MathUtils.clamp(goal - b.q, -dt / 1.3, dt / 1.1);
      const moving = b.q !== prevQ && b.q > 0 && b.q < 1;
      const e = b.q * b.q * (3 - 2 * b.q);
      b.holder.position.lerpVectors(b.home, b.hide, e);
      let hopY = moving ? Math.abs(Math.sin(b.q * Math.PI * 3)) * 0.55 : 0;
      let squash = moving ? 1 + 0.12 * Math.sin(b.q * Math.PI * 6) : 1;

      // 原地偶尔蹦一下（躲着的时候不蹦）
      if (!moving && b.q < 0.01) {
        b.nextHop -= dt;
        if (b.nextHop <= 0 && b.hopT < 0) { b.hopT = 0; b.nextHop = 3.5 + Math.random() * 5; }
      }
      if (b.hopT >= 0) {
        b.hopT += dt / 0.5;
        const u = Math.min(1, b.hopT);
        hopY = Math.max(hopY, Math.sin(u * Math.PI) * 0.38);
        squash = u < 0.15 ? 1 - u * 1.2 : u > 0.85 ? 1 - (1 - u) * 1.2 : 1 + 0.08 * Math.sin(u * Math.PI);
        if (u >= 1) b.hopT = -1;
      }
      b.holder.position.y = this.ground + hopY * b.sp.scale;

      // 朝向：移动时朝着前进方向（能看到圆尾巴），停下来转回去看着大家
      const mx = (b.hide.x - b.home.x) * (goal ? 1 : -1), mz = (b.hide.z - b.home.z) * (goal ? 1 : -1);
      const yawGoal = moving && Math.hypot(mx, mz) > 0.1 ? Math.atan2(mx, mz) : b.sp.rotY + (b.q > 0.99 ? -b.sp.side * 0.5 : 0);
      const dy = Math.atan2(Math.sin(yawGoal - b.yaw), Math.cos(yawGoal - b.yaw)); // 走最短的方向转身
      b.yaw += dy * Math.min(1, dt * 6);
      b.holder.rotation.y = b.yaw;

      // 躲起来时缩成一团，耳朵贴下来
      const crouch = b.q > 0.99 ? 1 : 0;
      b.crouch = (b.crouch || 0) + (crouch - (b.crouch || 0)) * Math.min(1, dt * 5);
      const breathe = Math.sin(time * 2.2 + b.phase) * 0.015;
      b.body.scale.set(1 + 0.04 * b.crouch + (1 - squash) * 0.5, (squash + breathe) * (1 - 0.14 * b.crouch) * (1 + 0.03 * beat), 1);
      b.body.rotation.z = Math.sin(time * 1.3 + b.phase) * 0.045;     // 轻轻摇晃
      b.head.rotation.z = Math.sin(time * 0.9 + b.phase * 2) * 0.07;  // 歪歪头
      b.head.rotation.x = 0.05 * Math.sin(time * 0.7 + b.phase);

      // 耳朵抖一抖
      b.nextTwitch -= dt;
      if (b.nextTwitch <= 0 && b.twitchT < 0) { b.twitchT = 0; b.twitchEar = Math.random() < 0.5 ? 0 : 1; b.nextTwitch = 1.8 + Math.random() * 3.5; }
      let tw = 0;
      if (b.twitchT >= 0) {
        b.twitchT += dt / 0.45;
        tw = Math.sin(b.twitchT * Math.PI * 4) * (1 - b.twitchT) * 0.35;
        if (b.twitchT >= 1) b.twitchT = -1;
      }
      b.ears.forEach((ear, i) => {
        ear.pivot.rotation.z = ear.baseZ + (i === b.twitchEar ? tw : 0) * ear.side + Math.sin(time * 1.1 + b.phase + i) * 0.03;
        ear.pivot.rotation.x = -0.12 - 1.1 * b.crouch - 0.18 * beat - (moving ? 0.4 : 0);
      });

      // 脚下的雪：跟着兔子走，蹦起来时变淡
      b.snow.position.set(b.holder.position.x, this.ground + 0.01, b.holder.position.z);
      const ss = 1.5 * b.sp.scale * (1 - hopY * 0.4);
      b.snow.scale.set(ss, ss * 0.9, 1);
    }
  }
}
