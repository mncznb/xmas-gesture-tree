import { CONFIG } from './config.js';
import { getTheme } from './themes.js';
import { XmasScene } from './scene.js';
import { GestureController, describeError, HAND_LINKS } from './gesture.js';
import { AudioReactive, describeMicError } from './audio.js';
import { PhotoLock } from './photo-lock.js';

// 网址参数：?theme=neutral  ?nocam=1（不用摄像头）  ?video=xxx.mp4（用视频代替摄像头，测试用）  ?debug=1
const params = new URLSearchParams(location.search);
const theme = getTheme(params.get('theme') || CONFIG.theme);
const $ = (id) => document.getElementById(id);

// 测试 / 调试用：自动化脚本通过 window.__xmas 读取状态
const app = (window.__xmas = { theme: theme.id, mode: 'starting', events: [], errors: [] });
window.addEventListener('error', (e) => app.errors.push(String(e.message || e)));
window.addEventListener('unhandledrejection', (e) => app.errors.push(String(e.reason)));
function logEvent(type, detail) {
  app.events.push({ t: Math.round(performance.now()), type, ...detail });
  if (app.events.length > 200) app.events.shift();
}

// ---------- 主题：背景、标题 ----------
document.body.style.background = theme.background.css;
const titleEl = $('title');
$('titleText').textContent = theme.title.text;
titleEl.classList.add(theme.title.cssClass);
titleEl.style.fontFamily = theme.title.fontFamily;
let fontReady = Promise.resolve();
if (theme.title.fontUrl && 'FontFace' in window) {
  const famName = theme.title.fontFamily.split(',')[0].replace(/["']/g, '').trim();
  const face = new FontFace(famName, `url(${theme.title.fontUrl})`);
  fontReady = face.load().then((f) => { document.fonts.add(f); }).catch((e) => console.warn('字体加载失败，使用系统字体：', e));
}

// ---------- 场景 ----------
const scene = new XmasScene($('scene'), theme, CONFIG);
// 照片卡片要避开的界面：按钮、状态、提示、标题、左上角照片锁、小窗预览（屏幕比例 0–1）
scene.uiAvoid = () => ['.left', '.buttons', '#titleText', '#lock', '#previewWrap'].flatMap((sel) => {
  const el = document.querySelector(sel);
  if (!el || el.classList.contains('hidden')) return [];
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return [];
  return [{ l: r.left / innerWidth, r: r.right / innerWidth, t: r.top / innerHeight, b: r.bottom / innerHeight }];
});
app.scene = scene;
scene.onFlash = () => {
  const fl = $('flash');
  if (!theme.gatherFlash) return;
  fl.classList.remove(theme.gatherFlash.cssClass);
  void fl.offsetWidth; // 重新触发动画
  fl.classList.add(theme.gatherFlash.cssClass);
};

// ---------- 状态显示 ----------
const statusEl = $('status'), hintEl = $('hint'), toastEl = $('toast');
let toastTimer = 0;
function toast(msg, ms = 6000) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => toastEl.classList.add('hidden'), ms);
}
function setScattered(on, source) {
  const changed = scene.setScattered(on);
  app.state = on ? 'scattered' : 'gathered';
  $('btnToggle').textContent = on ? '✊ 聚拢' : '✋ 散开';
  if (changed) logEvent('state', { state: app.state, source });
  showStatus();
}
let lastWave = null;
function showStatus() {
  let s = scene.scattered ? '✋ 散开' : '✊ 聚拢';
  if (lastWave && performance.now() - lastWave.t < 1200) s += lastWave.dir === 'right' ? ' · 👋 向右转' : ' · 👋 向左转';
  if (app.mode === 'camera' && !handPresent) s += ' · 把手放到摄像头前';
  if (app.audio && (app.audio.mic || app.audio.music)) s += ' · 🎵';
  statusEl.textContent = s;
}
setInterval(showStatus, 400);
function setHint() {
  hintEl.textContent = app.mode === 'camera'
    ? '✋ 张开手掌 = 散开\n✊ 握拳 = 聚拢\n👋 左右挥手 = 旋转'
    : '👆 点击屏幕 = 散开 / 聚拢\n↔️ 拖动 = 旋转';
  showHelp(8000);
}
app.state = 'gathered';

// 操作提示和隐私说明：开头显示几秒后淡出，点左下角 ❔ 再显示一会儿
const helpBtn = $('btnHelp'), fadeEls = [hintEl, $('privacy')];
let helpTimer = 0;
function showHelp(ms = 9000) {
  for (const el of fadeEls) el.classList.remove('faded');
  helpBtn.setAttribute('aria-expanded', 'true');
  clearTimeout(helpTimer);
  helpTimer = setTimeout(() => {
    for (const el of fadeEls) el.classList.add('faded');
    helpBtn.setAttribute('aria-expanded', 'false');
  }, ms);
}
helpBtn.addEventListener('click', () => showHelp());
showHelp(10000);

// ---------- 鼠标 / 触摸（退化模式，有摄像头时也能用） ----------
const canvas = $('scene');
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, t0: performance.now(), t: performance.now(), moved: false, v: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const now = performance.now();
  const dx = e.clientX - drag.x;
  if (Math.abs(e.clientX - drag.x0) + Math.abs(e.clientY - drag.y0) > 10) { drag.moved = true; canvas.classList.add('dragging'); }
  if (drag.moved) {
    const rad = (dx / window.innerWidth) * Math.PI * 2;
    scene.group.rotation.y += rad;
    const dt = Math.max(1, now - drag.t) / 1000;
    drag.v = drag.v * 0.6 + (rad / dt) * 0.4;
    scene.setSpin(0);
  }
  drag.x = e.clientX; drag.t = now;
});
function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  canvas.classList.remove('dragging');
  if (!drag.moved && performance.now() - drag.t0 < 500) {
    setScattered(!scene.scattered, 'tap');
  } else if (drag.moved) {
    scene.setSpin(drag.v * 0.5);
    logEvent('drag', { v: +drag.v.toFixed(2) });
  }
  drag = null;
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
window.addEventListener('keydown', (e) => {
  if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; // 在密码框里打字时不触发快捷键
  if (e.code === 'Space') { e.preventDefault(); setScattered(!scene.scattered, 'key'); }
  if (e.code === 'ArrowLeft') scene.addSpin(-1.5);
  if (e.code === 'ArrowRight') scene.addSpin(1.5);
});

// ---------- 按钮 ----------
$('btnToggle').addEventListener('click', () => setScattered(!scene.scattered, 'button'));
$('btnFull').addEventListener('click', toggleFullscreen);
function toggleFullscreen() {
  const d = document, el = d.documentElement;
  const isFull = d.fullscreenElement || d.webkitFullscreenElement;
  try {
    if (!isFull) (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
    else (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  } catch (e) { toast('这个浏览器不支持全屏'); }
}
document.addEventListener('fullscreenchange', () => {
  $('btnFull').textContent = document.fullscreenElement ? '⛶ 退出全屏' : '⛶ 全屏';
});

// ---------- 音乐律动 ----------
// 🎵 麦克风：听车里正在放的音乐（只做频谱分析，不录音、不上传）
// 🔔 内置音乐：assets/music/jingle-bells.mp3（公有领域，来源见 README），直接接分析器，不用麦克风
const bgm = $('bgm');
bgm.volume = CONFIG.musicVolume ?? 0.5;
const audio = new AudioReactive(bgm);
scene.audioSource = audio;
app.audio = { mic: false, music: false, beats: 0 };
audio.addEventListener('beat', () => { app.audio.beats = audio.beats; });
function syncAudioUi() {
  app.audio.mic = audio.micOn; app.audio.music = audio.musicOn;
  $('btnMic').textContent = audio.micOn ? '🎵 律动：开' : '🎵 跟着音乐动';
  $('btnMic').classList.toggle('on', audio.micOn);
  $('btnMusic').textContent = audio.musicOn ? '⏸ 暂停音乐' : '🔔 播放音乐';
  $('btnMusic').classList.toggle('on', audio.musicOn);
  showStatus();
}
audio.addEventListener('change', syncAudioUi);
bgm.addEventListener('pause', syncAudioUi);
bgm.addEventListener('play', syncAudioUi);
let micBusy = false;
$('btnMic').addEventListener('click', async () => {
  if (micBusy) return;
  if (audio.micOn) { audio.stopMic(); logEvent('mic', { on: false }); toast('音乐律动已关闭', 2500); return; }
  micBusy = true;
  $('btnMic').textContent = '🎵 正在打开麦克风…';
  const slow = setTimeout(() => toast('请在弹出的提示里允许使用麦克风（只用来分析音乐节拍，不录音）', 8000), 4000);
  try {
    await audio.startMic();
    logEvent('mic', { on: true });
    toast('🎵 正在听车里的音乐：放大声一点，雪花会跟着节拍闪（不录音、不上传）', 5000);
  } catch (err) {
    console.warn('[mic]', err);
    logEvent('mic', { on: false, error: err.code || err.name || String(err) });
    app.audio.micError = describeMicError(err);
    toast(app.audio.micError, 8000);
  }
  clearTimeout(slow);
  micBusy = false;
  syncAudioUi();
});
$('btnMusic').addEventListener('click', async () => {
  if (audio.musicOn) { audio.pauseMusic(); logEvent('music', { on: false }); return; }
  try {
    await audio.playMusic();
    logEvent('music', { on: true });
  } catch (err) {
    console.warn('[music]', err);
    logEvent('music', { on: false, error: err.name || String(err) });
    toast('内置音乐播放失败了（' + (err.name || '未知原因') + '）', 6000);
  }
  syncAudioUi();
});

// ---------- 手势 ----------
const gesture = new GestureController(CONFIG);
app.gesture = gesture;
let handPresent = false;
let previewOn = true;
const previewWrap = $('previewWrap'), pctx = $('preview').getContext('2d');

gesture.addEventListener('state', (e) => {
  logEvent('gesture', { gesture: e.detail.gesture });
  setScattered(e.detail.gesture === 'open', 'gesture');
});
gesture.addEventListener('move', (e) => {
  const vx = e.detail.vx;
  if (Math.abs(vx) > 0.25) scene.addSpin(vx * 0.45); // 树跟着手转
});
gesture.addEventListener('wave', (e) => {
  lastWave = { t: performance.now(), dir: e.detail.direction };
  logEvent('wave', { direction: e.detail.direction, vx: +e.detail.vx.toFixed(2) });
  showStatus();
});
gesture.addEventListener('hand', (e) => { handPresent = e.detail.present; showStatus(); });
gesture.addEventListener('frame', (e) => {
  app.lastFrame = { raw: e.detail.raw, score: e.detail.score, present: e.detail.present, gesture: e.detail.gesture || null };
  if (previewOn) drawPreview(e.detail.landmarks);
});

function drawPreview(lm) {
  const v = gesture.video, c = pctx.canvas;
  pctx.save();
  pctx.translate(c.width, 0); pctx.scale(-1, 1); // 镜像显示，像照镜子
  if (v.readyState >= 2) pctx.drawImage(v, 0, 0, c.width, c.height);
  if (lm) {
    pctx.strokeStyle = 'rgba(140, 240, 255, 0.95)'; pctx.lineWidth = 3;
    pctx.beginPath();
    for (const [a, b] of HAND_LINKS) { pctx.moveTo(lm[a].x * c.width, lm[a].y * c.height); pctx.lineTo(lm[b].x * c.width, lm[b].y * c.height); }
    pctx.stroke();
    pctx.fillStyle = '#ffffff';
    for (const p of lm) { pctx.beginPath(); pctx.arc(p.x * c.width, p.y * c.height, 3.5, 0, Math.PI * 2); pctx.fill(); }
  }
  pctx.restore();
}

async function startCamera() {
  const src = params.get('video');
  app.mode = 'starting';
  statusEl.textContent = src ? '正在载入测试视频…' : '正在打开摄像头…';
  try {
    await gesture.start(src || undefined);
    app.mode = 'camera';
    app.input = src ? 'video-file' : 'camera';
    $('btnCam').textContent = '📷 摄像头 开'; $('btnCam').classList.remove('off');
    previewWrap.classList.toggle('hidden', !previewOn);
    $('previewLabel').textContent = src ? '测试视频（本地）' : '本地预览，不上传';
    toast(src ? '正在用测试视频代替摄像头' : '摄像头已开启：张开手掌试试 ✋', 4000);
    logEvent('camera', { ok: true, delegate: gesture.stats.delegate });
  } catch (err) {
    console.warn('[camera]', err);
    gesture.stop();
    enterFallback(describeError(err));
    logEvent('camera', { ok: false, reason: err.code || err.name || String(err) });
  }
  setHint(); showStatus();
}

function enterFallback(reason) {
  app.mode = 'fallback';
  app.fallbackReason = reason;
  $('btnCam').textContent = '📷 摄像头 关'; $('btnCam').classList.add('off');
  previewWrap.classList.add('hidden');
  toast(`${reason}，已切换为触摸 / 鼠标控制：点击屏幕切换散开和聚拢，拖动旋转。`, 9000);
  setHint(); showStatus();
}

$('btnCam').addEventListener('click', () => {
  if (app.mode === 'camera') {
    gesture.stop();
    app.mode = 'fallback';
    $('btnCam').textContent = '📷 摄像头 关'; $('btnCam').classList.add('off');
    previewWrap.classList.add('hidden');
    toast('摄像头已关闭，可以点击和拖动屏幕控制。', 4000);
    setHint(); showStatus();
  } else if (app.mode !== 'starting') {
    startCamera();
  }
});
$('btnPreview').addEventListener('click', () => {
  previewOn = !previewOn;
  $('btnPreview').textContent = previewOn ? '🪟 小窗 开' : '🪟 小窗 关';
  $('btnPreview').classList.toggle('off', !previewOn);
  previewWrap.classList.toggle('hidden', !previewOn || app.mode !== 'camera');
});

if (params.get('nocam') === '1') enterFallback('已按设置不使用摄像头');
else startCamera();

// ---------- 照片卡片 ----------
const basePhotoList = (CONFIG.photos && CONFIG.photos.length ? CONFIG.photos : CONFIG.placeholderPhotos)
  .map((p) => (typeof p === 'string' ? { src: p, caption: '' } : p));
let photoList = basePhotoList; // 解锁加密照片后换成解密出来的 blob: 地址
const imageCache = new Map();
function loadImage(src) {
  if (!imageCache.has(src)) {
    imageCache.set(src, new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('图片加载失败：' + src));
      img.src = src;
    }));
  }
  return imageCache.get(src);
}
let photoIndex = Math.floor(Math.random() * photoList.length);
async function spawnPhoto() {
  if (!photoList.length) return;
  const item = photoList[photoIndex++ % photoList.length];
  try {
    const [img] = await Promise.all([loadImage(item.src), fontReady]);
    scene.spawnCard(drawCard(img, item.caption));
    logEvent('photo', { src: item.src });
  } catch (e) {
    console.warn(e.message);
  }
}
function scheduleNextPhoto() {
  const [a, b] = CONFIG.photoIntervalSec;
  setTimeout(() => { if (!document.hidden) spawnPhoto(); scheduleNextPhoto(); }, (a + Math.random() * (b - a)) * 1000);
}
setTimeout(() => { spawnPhoto(); scheduleNextPhoto(); }, 3500);
app.spawnPhoto = spawnPhoto;

// ---------- 🔒 加密照片 ----------
// photos/enc/manifest.json 存在时显示左上角的“🔒 照片”。密码对了就把卡片换成解密后的照片，
// 并把派生出的密钥记在本机 localStorage，下次自动解锁；“锁上”会忘掉密钥、换回占位图。
const lock = new PhotoLock(CONFIG.encryptedPhotos || 'photos/enc/manifest.json');
app.photoLock = { available: false, unlocked: false, count: 0 };
const lockEl = $('lock'), lockBtn = $('btnLock'), lockPanel = $('lockPanel'), lockPw = $('lockPw'), lockGo = $('lockGo'), lockMsg = $('lockMsg');
function setLockMsg(text, warn = false) { lockMsg.textContent = text; lockMsg.classList.toggle('warn', warn); }
function openLockPanel(open) {
  lockPanel.classList.toggle('hidden', !open);
  lockBtn.setAttribute('aria-expanded', String(open));
  if (open && !lock.photos) setTimeout(() => lockPw.focus(), 0);
  if (!open) setLockMsg('');
}
lock.onChange = (list) => {
  const on = !!list;
  photoList = on ? list : basePhotoList;
  photoIndex = 0;
  app.photoLock.unlocked = on; app.photoLock.count = on ? list.length : 0;
  app.photoLock.srcs = on ? list.map((p) => p.src) : [];
  for (const [k, v] of imageCache) if (k.startsWith('blob:')) imageCache.delete(k);
  lockBtn.textContent = on ? '🔓 照片' : '🔒 照片';
  lockBtn.classList.toggle('on', on);
  $('lockLocked').classList.toggle('hidden', on);
  $('lockUnlocked').classList.toggle('hidden', !on);
  logEvent('photoLock', { unlocked: on });
};
lockBtn.addEventListener('click', () => openLockPanel(lockPanel.classList.contains('hidden')));
lockPanel.addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = lockPw.value;
  if (!pw) { setLockMsg('先输入密码哦'); return; }
  if (!(window.crypto && crypto.subtle)) { setLockMsg('这个地址不能解密照片，请用 https 地址打开', true); return; }
  lockGo.disabled = true; lockPw.disabled = true;
  setLockMsg('❄️ 正在解冻照片…');
  const r = await lock.unlock(pw);
  lockGo.disabled = false; lockPw.disabled = false;
  if (r === 'ok') {
    lockPw.value = '';
    openLockPanel(false);
    toast(`🎄 照片已解锁，共 ${lock.photos.length} 张`, 3500);
    spawnPhoto();
  } else if (r === 'wrong') {
    setLockMsg('密码好像不太对，再试一次吧 ❄️', true);
    lockPw.select();
  } else {
    setLockMsg('照片暂时打不开，检查一下网络再试试', true);
  }
  app.photoLock.lastResult = r;
});
$('lockForget').addEventListener('click', () => {
  lock.lock();
  openLockPanel(false);
  toast('🔒 照片已锁上，这台设备不再记住密码', 3500);
});
lock.load().then(async (ok) => {
  app.photoLock.available = ok;
  if (!ok) return;
  lockEl.classList.remove('hidden');
  if (window.crypto && crypto.subtle && await lock.tryStored()) app.photoLock.auto = true;
  app.photoLock.ready = true;
});

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function frostBranch(ctx, x, y, ang, len, depth) {
  if (depth <= 0 || len < 3) return;
  const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
  ctx.moveTo(x, y); ctx.lineTo(x2, y2);
  frostBranch(ctx, x2, y2, ang + (Math.random() - 0.5) * 0.5, len * 0.72, depth - 1);
  if (Math.random() < 0.8) frostBranch(ctx, x + (x2 - x) * 0.5, y + (y2 - y) * 0.5, ang + 1.0 + Math.random() * 0.3, len * 0.45, depth - 1);
  if (Math.random() < 0.8) frostBranch(ctx, x + (x2 - x) * 0.5, y + (y2 - y) * 0.5, ang - 1.0 - Math.random() * 0.3, len * 0.45, depth - 1);
}
// 把照片画成卡片：frost = 结霜边框，plain = 白色相框
function drawCard(img, caption) {
  const W = 520, H = 620, pad = 34, photoH = 440;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const frost = theme.card.style === 'frost';
  rrect(ctx, 0, 0, W, H, frost ? 30 : 10);
  if (frost) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, 'rgba(235, 248, 255, 0.92)'); g.addColorStop(0.5, 'rgba(185, 220, 245, 0.85)'); g.addColorStop(1, 'rgba(220, 240, 255, 0.92)');
    ctx.fillStyle = g;
  } else ctx.fillStyle = '#f7f7f5';
  ctx.fill();
  ctx.save(); ctx.clip();
  if (frost) { // 霜花颗粒
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.6})`;
      const r = Math.random() * 2.2; ctx.fillRect(Math.random() * W, Math.random() * H, r, r);
    }
  }
  // 照片（裁剪填满）
  const pw = W - pad * 2, ph = photoH;
  const s = Math.max(pw / img.width, ph / img.height);
  const sw = pw / s, sh = ph / s;
  ctx.save();
  rrect(ctx, pad, pad, pw, ph, frost ? 16 : 4); ctx.clip();
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, pad, pad, pw, ph);
  if (frost) { // 照片四周一圈霜雾
    const v = ctx.createRadialGradient(W / 2, pad + ph / 2, ph * 0.35, W / 2, pad + ph / 2, ph * 0.8);
    v.addColorStop(0, 'rgba(230,245,255,0)'); v.addColorStop(1, 'rgba(230,245,255,0.55)');
    ctx.fillStyle = v; ctx.fillRect(pad, pad, pw, ph);
  }
  ctx.restore();
  if (frost) { // 从四角长出来的冰花
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.6; ctx.beginPath();
    for (const [x, y, a] of [[0, 0, 0.8], [W, 0, 2.35], [0, H, -0.8], [W, H, -2.35]]) {
      for (let k = 0; k < 4; k++) frostBranch(ctx, x, y, a + (Math.random() - 0.5) * 0.9, 60 + Math.random() * 50, 5);
    }
    ctx.stroke();
  }
  ctx.restore();
  // 边缘冷光描边
  rrect(ctx, 1.5, 1.5, W - 3, H - 3, frost ? 29 : 9);
  ctx.strokeStyle = frost ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.08)'; ctx.lineWidth = 3; ctx.stroke();
  if (caption) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = frost ? `64px ${theme.title.fontFamily}` : `500 40px ${theme.title.fontFamily}`;
    ctx.fillStyle = frost ? '#2a5a86' : '#333';
    if (frost) { ctx.shadowColor = 'rgba(255,255,255,0.9)'; ctx.shadowBlur = 8; }
    ctx.fillText(caption, W / 2, pad + ph + (H - pad - ph) / 2 + 2, W - 40);
  }
  return c;
}

// ---------- 帧率 / 粒子数显示 ----------
// 只在网址带 ?debug=1 时显示；自适应减粒子不受影响
const statsEl = $('stats');
const showStats = params.get('debug') === '1';
statsEl.classList.toggle('hidden', !showStats);
setInterval(() => {
  const st = scene.stats;
  app.stats = { ...st, detectMs: +gesture.stats.detectMs.toFixed(1), raw: gesture.stats.raw };
  app.audio.beats = audio.beats;
  if (!showStats) return;
  statsEl.textContent = `${st.fps} fps · ${st.particles} 粒子` + `\n识别 ${gesture.stats.detectMs.toFixed(0)}ms ${gesture.stats.raw} ${(gesture.stats.score || 0).toFixed(2)} ${gesture.stats.delegate}`;
}, 1000);
