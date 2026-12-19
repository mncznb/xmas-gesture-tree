// 自动化验收：用 Chrome 的"假摄像头"把手势视频喂给页面，检查三种手势、退化模式、控制台报错，并截图。
// 还检查：大树布局（16:9 下树高约 78%，不被标题和按钮挡住）、音乐律动（假麦克风 / 内置音乐让粒子变亮）、
// 樱粉主题（粉色粒子比例、粉色挂饰、小白兔渲染和摆放、?theme=ice 切回纯冰雪）。
//
// 准备：
//   python3 tests/make_gesture_video.py          # 生成 /tmp/xmas-gestures.y4m
//   python3 -m http.server 8765                  # 在仓库根目录启动本地服务器
//   npm i playwright（装在仓库外任意目录），然后：
//   NODE_PATH=<那个目录>/node_modules node tests/e2e.mjs
//
// 截图和日志输出到 tests/screenshots/
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { encryptBytes } from '../tools/encrypt-photos.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'screenshots');
const BASE = process.env.BASE_URL || 'http://localhost:8765/';
const Y4M = process.env.Y4M || '/tmp/xmas-gestures.y4m';
const BEAT_WAV = '/tmp/xmas-beat.wav';
fs.mkdirSync(OUT, { recursive: true });

// 生成一段 120 BPM 的测试节拍（底鼓 + 铃声），给 Chrome 的假麦克风用。自己合成，没有版权问题。
function makeBeatWav(file, secs = 30, rate = 48000) {
  const n = secs * rate, data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / rate, beatT = t % 0.5, bar = Math.floor(t / 0.5);
    // 底鼓：55Hz 往下扫的衰减正弦
    let v = Math.sin(2 * Math.PI * (50 * beatT + 60 * (1 - Math.exp(-beatT * 30)) / 30)) * Math.exp(-beatT * 9) * 0.8;
    // 铃声：反拍上的高音
    const offT = (t + 0.25) % 0.5;
    v += Math.sin(2 * Math.PI * [1568, 1760, 1976, 2093][bar % 4] * offT) * Math.exp(-offT * 14) * 0.18;
    data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}
makeBeatWav(BEAT_WAV);

// 加密照片测试用的密码和图片（不是真实密码，也不是真实照片）
const TEST_PHOTO_PASSWORD = 'snow-test-2468';
const TEST_PHOTO = path.join(HERE, 'media/fist.jpg');

// 后备麦克风：有的 macOS 环境里（宿主程序没有系统麦克风权限）Chrome 的假麦克风 getUserMedia 会一直卡住不返回。
// 这时等 3 秒后改用页面里合成的同款节拍 MediaStream（或者按 mode='deny' 模拟用户拒绝），
// 让后面的 Web Audio 分析链路照样被完整测到。实际用了哪种会写进日志（window.__fakeMicUsed）。
function micFallbackScript(mode) {
  return `(() => {
    const md = navigator.mediaDevices; if (!md) return;
    const real = md.getUserMedia.bind(md);
    function synth(ctx) {
      const rate = ctx.sampleRate, n = rate * 8;
      const buf = ctx.createBuffer(1, n, rate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) {
        const t = i / rate, bt = t % 0.5, bar = Math.floor(t / 0.5), ot = (t + 0.25) % 0.5;
        d[i] = Math.sin(2 * Math.PI * (50 * bt + 60 * (1 - Math.exp(-bt * 30)) / 30)) * Math.exp(-bt * 9) * 0.8
             + Math.sin(2 * Math.PI * [1568, 1760, 1976, 2093][bar % 4] * ot) * Math.exp(-ot * 14) * 0.18;
      }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const dst = ctx.createMediaStreamDestination(); src.connect(dst); src.start(); ctx.resume();
      return dst.stream;
    }
    md.getUserMedia = (c) => {
      if (!c || !c.audio || c.video) return real(c);
      // 在点击的同一时刻建好 AudioContext，不然 3 秒后再建可能因为没有用户手势而一直是暂停状态
      const ctx = '${mode}' === 'deny' ? null : new AudioContext();
      return Promise.race([
        real(c).then((s) => { window.__fakeMicUsed = 'chrome-fake-device'; return s; }),
        new Promise((res, rej) => setTimeout(() => {
          window.__fakeMicUsed = '${mode}';
          if ('${mode}' === 'deny') rej(new DOMException('Permission denied', 'NotAllowedError')); else res(synth(ctx));
        }, 3000)),
      ]);
    };
  })();`;
}

const log = [];
const results = [];
function note(s) { console.log(s); log.push(s); }
function check(name, ok, extra = '') { results.push({ name, ok }); note(`${ok ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`); }

async function launch(args) {
  return chromium.launch({
    channel: process.env.PW_CHANNEL || 'chrome',
    headless: process.env.HEADED ? false : true,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', ...args],
  });
}

function attachConsole(page, tag) {
  const errs = [];
  page.on('console', (m) => {
    const line = `[${tag}] console.${m.type()}: ${m.text()}`;
    log.push(line);
    // MediaPipe 的 WASM 会把一条普通 INFO 日志用 console.error 打出来，这条是正常的，不算报错
    if (m.type() === 'error' && !/^INFO: Created TensorFlow Lite XNNPACK delegate/.test(m.text())) errs.push(m.text());
  });
  page.on('pageerror', (e) => { log.push(`[${tag}] pageerror: ${e.message}`); errs.push(e.message); });
  page.on('requestfailed', (r) => { log.push(`[${tag}] requestfailed: ${r.url()} ${r.failure()?.errorText}`); errs.push('requestfailed ' + r.url()); });
  page.on('response', (r) => { if (r.status() >= 400) { log.push(`[${tag}] HTTP ${r.status()}: ${r.url()}`); errs.push(`HTTP ${r.status()} ${r.url()}`); } });
  return errs;
}

const getApp = (page) => page.evaluate(() => {
  const a = window.__xmas;
  return { mode: a.mode, state: a.state, mix: a.scene.mix, rot: a.scene.group.rotation.y, events: a.events, stats: a.stats, lastFrame: a.lastFrame, errors: a.errors, fallbackReason: a.fallbackReason, theme: a.theme, audio: { ...a.audio } };
});

// 律动采样：一段时间内的平均画面亮度、uLevel / uBeat 的最大值、节拍数
async function sampleMusic(page, ms = 2500) {
  return page.evaluate(async (ms) => {
    const sc = window.__xmas.scene, u = sc.treeMat.uniforms;
    // 照片卡片会改变画面亮度，采样期间先关掉
    sc.spawnCard = () => {};
    for (const c of sc.cards) c.t = c.dur;
    await new Promise((r) => setTimeout(r, 300));
    let bright = 0, n = 0, maxLevel = 0, maxBeat = 0, sumLevel = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      await new Promise((r) => requestAnimationFrame(r));
      bright += sc.measureBrightness(); n++;
      maxLevel = Math.max(maxLevel, u.uLevel.value); maxBeat = Math.max(maxBeat, u.uBeat.value); sumLevel += u.uLevel.value;
      await new Promise((r) => setTimeout(r, 60));
    }
    return { brightness: +(bright / n).toFixed(2), maxLevel: +maxLevel.toFixed(2), avgLevel: +(sumLevel / n).toFixed(2), maxBeat: +maxBeat.toFixed(2), samples: n, beats: window.__xmas.audio.beats };
  }, ms);
}

async function waitFor(page, pred, timeout, step = 200) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const a = await getApp(page);
    if (pred(a)) return a;
    await page.waitForTimeout(step);
  }
  return null;
}

// ---------- 1. 假摄像头 + 手势视频 ----------
async function testCamera(label, url, browserArgs) {
  note(`\n=== ${label} ===`);
  const browser = await launch(browserArgs);
  const withMic = browserArgs.some((a) => a.startsWith('--use-file-for-fake-audio-capture'));
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, permissions: withMic ? ['camera', 'microphone'] : ['camera'] });
  if (withMic) await ctx.addInitScript(micFallbackScript('synthetic'));
  const page = await ctx.newPage();
  const errs = attachConsole(page, label);
  await page.goto(url);
  const started = await waitFor(page, (a) => a.mode === 'camera' || a.mode === 'fallback', 30000);
  check(`${label}: 摄像头/视频输入启动`, started && started.mode === 'camera', started ? `mode=${started.mode} ${started.fallbackReason || ''}` : 'timeout');
  if (!started || started.mode !== 'camera') { await browser.close(); return; }
  if (withMic) { // 手势识别和麦克风律动同时开
    await page.click('#btnMic');
    const m = await waitFor(page, (a) => a.audio.mic, 8000);
    check(`${label}: 摄像头开着时也能打开麦克风律动`, !!m, '麦克风来源：' + await page.evaluate(() => window.__fakeMicUsed));
  }

  await page.waitForTimeout(1200);
  const statsText = await page.evaluate(() => { const el = document.getElementById('stats'); return getComputedStyle(el).display !== 'none' ? el.textContent : ''; });
  check(`${label}: ?debug=1 时显示帧率/粒子数`, /fps · \d+ 粒子/.test(statsText), statsText.split('\n')[0]);
  const tag = label.includes('视频文件') ? 'video' : 'cam';
  const seen = { open: false, fist: false, wave: false };
  const shots = {};
  const t0 = Date.now();
  let rot0 = null;
  while (Date.now() - t0 < 45000 && !(seen.open && seen.fist && seen.wave && shots.scattered && shots.gathered)) {
    await page.waitForTimeout(300);
    const a = await getApp(page);
    for (const e of a.events) {
      if (e.type === 'gesture') seen[e.gesture] = true;
      if (e.type === 'wave') seen.wave = true;
    }
    // 动画完全到位后截图
    if (a.state === 'scattered' && a.mix >= 0.999 && seen.open && !shots.scattered) {
      await page.waitForTimeout(600);
      shots.scattered = path.join(OUT, `${tag}-scattered-open-palm.jpg`);
      await page.screenshot({ quality: 85, path: shots.scattered });
      note(`  截图（张开手掌 → 散开）：${path.relative(process.cwd(), shots.scattered)}`);
    }
    if (a.state === 'gathered' && a.mix <= 0.001 && seen.fist && !shots.gathered) {
      await page.waitForTimeout(400);
      shots.gathered = path.join(OUT, `${tag}-gathered-fist.jpg`);
      await page.screenshot({ quality: 85, path: shots.gathered });
      note(`  截图（握拳 → 聚拢）：${path.relative(process.cwd(), shots.gathered)}`);
    }
    if (seen.wave && !shots.wave) {
      rot0 = a.rot;
      shots.wave = path.join(OUT, `${tag}-wave-rotating.jpg`);
      await page.screenshot({ quality: 85, path: shots.wave });
      note(`  截图（挥手 → 旋转）：${path.relative(process.cwd(), shots.wave)}`);
    }
  }
  const a = await getApp(page);
  const gestureEvents = a.events.filter((e) => ['gesture', 'wave', 'state'].includes(e.type));
  note('  手势事件：' + JSON.stringify(gestureEvents.slice(0, 40)));
  note(`  性能：${JSON.stringify(a.stats)}`);
  check(`${label}: 张开手掌 → 散开`, seen.open && a.events.some((e) => e.type === 'state' && e.state === 'scattered' && e.source === 'gesture'));
  check(`${label}: 握拳 → 聚拢`, seen.fist && a.events.some((e) => e.type === 'state' && e.state === 'gathered' && e.source === 'gesture'));
  check(`${label}: 左右挥手 → 旋转`, seen.wave, a.events.filter((e) => e.type === 'wave').map((e) => e.direction).join(','));
  if (withMic) {
    const m = await sampleMusic(page, 2000);
    check(`${label}: 手势识别期间麦克风律动仍在工作`, a.audio.mic && m.beats > 3 && m.maxLevel > 0.3, JSON.stringify(m));
  }
  check(`${label}: 无控制台报错`, errs.length === 0 && a.errors.length === 0, [...errs, ...a.errors].join(' | '));
  await browser.close();
}

// ---------- 2. 拒绝摄像头权限 → 鼠标/触摸退化 ----------
async function testFallback() {
  const label = '拒绝权限退化模式';
  note(`\n=== ${label} ===`);
  const browser = await launch(['--deny-permission-prompts']);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, hasTouch: false });
  await ctx.addInitScript(micFallbackScript('deny'));
  const page = await ctx.newPage();
  const errs = attachConsole(page, label);
  await page.goto(BASE);
  const a0 = await waitFor(page, (a) => a.mode === 'fallback' || a.mode === 'camera', 20000);
  const toastText = await page.textContent('#toast');
  const statsHidden = await page.evaluate(() => getComputedStyle(document.getElementById('stats')).display === 'none');
  check(`${label}: 默认不显示左上角帧率/粒子数`, statsHidden);
  check(`${label}: 摄像头被拒后进入退化模式并显示中文提示`, a0 && a0.mode === 'fallback', toastText);
  await page.waitForTimeout(800);
  await page.screenshot({ quality: 85, path: path.join(OUT, 'fallback-denied-toast.jpg') });

  // 点击 → 散开
  await page.mouse.click(800, 450);
  const s1 = await waitFor(page, (a) => a.state === 'scattered' && a.mix >= 0.999, 6000);
  check(`${label}: 点击 → 散开`, !!s1);
  await page.waitForTimeout(500);
  await page.screenshot({ quality: 85, path: path.join(OUT, 'fallback-click-scattered.jpg') });
  // 再点击 → 聚拢
  await page.mouse.click(800, 450);
  const s2 = await waitFor(page, (a) => a.state === 'gathered' && a.mix <= 0.001, 6000);
  check(`${label}: 再点击 → 聚拢`, !!s2);
  await page.waitForTimeout(300);
  // 拖动 → 旋转
  const r0 = (await getApp(page)).rot;
  await page.mouse.move(500, 500); await page.mouse.down();
  for (let i = 1; i <= 20; i++) { await page.mouse.move(500 + i * 25, 500); await page.waitForTimeout(16); }
  await page.mouse.up();
  const r1 = (await getApp(page)).rot;
  check(`${label}: 拖动 → 旋转`, r1 - r0 > 1.0, `rotation ${r0.toFixed(2)} → ${r1.toFixed(2)}`);
  const a2 = await getApp(page);
  check(`${label}: 拖动不会误触发切换`, a2.state === 'gathered');
  await page.screenshot({ quality: 85, path: path.join(OUT, 'fallback-drag-gathered.jpg') });

  // 触摸（模拟手机/车机触屏）
  const tctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, hasTouch: true });
  const tpage = await tctx.newPage();
  attachConsole(tpage, label + '-touch');
  await tpage.goto(BASE + '?nocam=1');
  await waitFor(tpage, (a) => a.mode === 'fallback', 10000);
  await tpage.touchscreen.tap(800, 450);
  const t1 = await waitFor(tpage, (a) => a.state === 'scattered', 4000);
  check(`${label}: 触屏轻触 → 散开`, !!t1);

  // 麦克风被拒绝：中文提示，其他功能不受影响
  await page.click('#btnMic');
  await waitFor(page, (a) => a.events.some((e) => e.type === 'mic'), 8000);
  const micToast = await page.textContent('#toast');
  const am = await getApp(page);
  check(`${label}: 麦克风被拒绝时显示中文提示`, !am.audio.mic && /麦克风/.test(micToast), micToast + '（拒绝来源：' + await page.evaluate(() => window.__fakeMicUsed || 'chrome') + '）');
  await page.screenshot({ quality: 85, path: path.join(OUT, 'mic-denied-toast.jpg') });

  // 按钮
  await page.click('#btnToggle');
  const b1 = await waitFor(page, (a) => a.state === 'scattered', 3000);
  check(`${label}: 大按钮切换（麦克风被拒后仍可用）`, !!b1);
  check(`${label}: 无控制台报错`, errs.length === 0, errs.join(' | '));
  await browser.close();
}

// ---------- 3. 主题切换 ----------
async function testThemeNeutral() {
  const label = '主题切换 neutral';
  note(`\n=== ${label} ===`);
  const browser = await launch([]);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await ctx.newPage();
  const errs = attachConsole(page, label);
  await page.goto(BASE + '?theme=neutral&nocam=1');
  const a = await waitFor(page, (x) => x.mode === 'fallback', 10000);
  await page.waitForTimeout(1500);
  check(`${label}: 主题生效`, a && a.theme === 'neutral');
  // 自适应粒子：模拟连续两秒只有 20fps，粒子数应该下降
  const adapt = await page.evaluate(() => {
    const sc = window.__xmas.scene; const before = sc.count;
    sc._adapt(20); sc._adapt(20);
    return { before, after: sc.count, drawCount: sc.treeGeo.drawRange.count };
  });
  check('低帧率自动减粒子（模拟 20fps 两次）', adapt.after < adapt.before && adapt.drawCount === adapt.after, `${adapt.before} → ${adapt.after}`);
  await page.screenshot({ quality: 85, path: path.join(OUT, 'theme-neutral.jpg') });
  check(`${label}: 无控制台报错`, errs.length === 0, errs.join(' | '));
  await browser.close();
}

// ---------- 4. 非安全地址（局域网 http://IP） ----------
async function testInsecure() {
  const label = '非 HTTPS 地址';
  note(`\n=== ${label} ===`);
  const ip = process.env.LAN_IP;
  if (!ip) { note('  跳过：没有设置 LAN_IP'); return; }
  const browser = await launch([]);
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  attachConsole(page, label);
  await page.goto(`http://${ip}:8765/`);
  const a = await waitFor(page, (x) => x.mode === 'fallback' || x.mode === 'camera', 10000);
  const t = await page.textContent('#toast');
  check(`${label}: 提示需要 HTTPS 并退化为触摸控制`, a && a.mode === 'fallback' && t.includes('HTTPS'), t);
  await page.screenshot({ quality: 85, path: path.join(OUT, 'fallback-insecure-http.jpg') });
  await browser.close();
}

// ---------- 5. 大树布局：16:9 下树高约 75–80%，不被标题和按钮挡住 ----------
async function testLayout() {
  const label = '大树布局';
  note(`\n=== ${label} ===`);
  const browser = await launch([]);
  for (const [w, h] of [[1920, 1200], [1920, 1080], [1600, 900], [1280, 720], [1440, 900]]) {
    const page = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage();
    const errs = attachConsole(page, label);
    await page.goto(BASE + '?nocam=1');
    await waitFor(page, (a) => a.mode === 'fallback', 10000);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2500);
    const r = await page.evaluate(() => {
      const b = window.__xmas.scene.treeScreenBox();
      const rect = (sel) => { const e = document.querySelector(sel).getBoundingClientRect(); return { l: e.left / innerWidth, t: e.top / innerHeight, r: e.right / innerWidth, b: e.bottom / innerHeight }; };
      return { box: b, title: rect('#titleText'), left: rect('.left'), buttons: rect('.buttons'), privacy: rect('.privacy') };
    });
    const f = (x) => (x * 100).toFixed(1) + '%';
    const { box } = r;
    check(`${label} ${w}×${h}: 聚拢时树高占屏幕 75–80%`, box.height >= 0.75 && box.height <= 0.80, `树 ${f(box.top)} → ${f(box.bottom)}，高 ${f(box.height)}`);
    const clear = r.title.b <= box.top + 0.005 && r.left.r <= box.left && r.buttons.l >= box.right && r.privacy.t >= box.bottom;
    check(`${label} ${w}×${h}: 标题、按钮、说明文字不挡树`, clear,
      `标题底 ${f(r.title.b)}，左列右沿 ${f(r.left.r)}，右列左沿 ${f(r.buttons.l)}，树左右 ${f(box.left)}–${f(box.right)}，底部说明顶 ${f(r.privacy.t)}`);
    const btnH = await page.evaluate(() => [...document.querySelectorAll('.btn')].map((b) => Math.round(b.getBoundingClientRect().height)));
    check(`${label} ${w}×${h}: 按钮是小胶囊，点击区域 ≥ 44px`, btnH.every((x) => x >= 44 && x <= 52), btnH.join(','));
    // 照片卡片的落点避开树、按钮、标题，两张卡片也不互相重叠
    const cardOv = await page.evaluate(() => {
      const s = window.__xmas.scene; let worst = 0;
      const ov = (a, o) => Math.max(0, Math.min(a.r, o.r) - Math.max(a.l, o.l)) * Math.max(0, Math.min(a.b, o.b) - Math.max(a.t, o.t));
      const T = s.treeScreenBox(), tree = { l: T.left, r: T.right, t: T.top, b: T.bottom };
      for (let i = 0; i < 20; i++) {
        const spots = [];
        for (const side of [-1, 1]) {
          const sp = s._pickCardSpot(3.6, 4.2, side); spots.push(sp.rect);
          s.cards.push({ side, rect: sp.rect }); // 临时占位，让第二张避开第一张
        }
        s.cards.splice(-2, 2);
        for (const r of spots) for (const o of [tree, ...s.uiAvoid()]) worst = Math.max(worst, ov(r, o));
        worst = Math.max(worst, ov(spots[0], spots[1]));
      }
      return worst;
    });
    check(`${label} ${w}×${h}: 照片卡片不压树、不压按钮`, cardOv === 0, `最大重叠面积 ${cardOv.toFixed(4)}`);
    // 小白兔：至少 2 只在屏幕里，不挡树身、不压按钮/标题，照片卡片落点也绕开兔子（家和躲藏处都算）
    const bun = await page.evaluate(() => {
      const s = window.__xmas.scene, B = s.bunnies;
      const ov = (a, o) => Math.max(0, Math.min(a.r, o.r) - Math.max(a.l, o.l)) * Math.max(0, Math.min(a.b, o.b) - Math.max(a.t, o.t));
      const rects = B.list.filter((b) => b.visible).flatMap((b) => [b.homeRect, b.hideRect]);
      let ui = 0, body = 0, onScreen = true, card = 0;
      for (const r of rects) {
        for (const o of s.uiAvoid()) ui = Math.max(ui, ov(r, o));
        if (s.rectHitsTreeBody(r)) body++;
        if (r.l < 0 || r.r > 1 || r.t < 0 || r.b > 1) onScreen = false;
      }
      for (let i = 0; i < 20; i++) for (const side of [-1, 1]) {
        const sp = s._pickCardSpot(3.6, 4.2, side);
        for (const r of rects) card = Math.max(card, ov(sp.rect, r));
      }
      // 家的位置不能压树身（躲起来时树已经散开了，不用管）
      body = B.list.filter((b) => b.visible && s.rectHitsTreeBody(b.homeRect)).length;
      return { visible: B.list.filter((b) => b.visible).length, ui, body, onScreen, card };
    });
    check(`${label} ${w}×${h}: 小白兔在画面里、不挡树身、不压按钮`, bun.visible >= 2 && bun.ui === 0 && bun.body === 0 && bun.onScreen, JSON.stringify(bun));
    check(`${label} ${w}×${h}: 照片卡片不压小白兔`, bun.card === 0, `最大重叠面积 ${bun.card.toFixed(4)}`);
    if (w === 1920) {
      await page.evaluate(() => document.getElementById('toast').classList.add('hidden'));
      const shot = path.join(OUT, 'big-tree-gathered-16x9.jpg');
      await page.screenshot({ quality: 90, path: shot });
      note(`  截图（16:9 聚拢大树）：${path.relative(process.cwd(), shot)}`);
    }
    check(`${label} ${w}×${h}: 无控制台报错`, errs.length === 0, errs.join(' | '));
    await page.close();
  }
  await browser.close();
}

// ---------- 6. 音乐律动：假麦克风播放测试节拍 ----------
async function testMicReactive() {
  const label = '音乐律动（假麦克风）';
  note(`\n=== ${label} ===`);
  const browser = await launch(['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${BEAT_WAV}`]);
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, permissions: ['microphone'] });
  await ctx.addInitScript(micFallbackScript('synthetic'));
  const page = await ctx.newPage();
  const errs = attachConsole(page, label);
  await page.goto(BASE + '?nocam=1');
  await waitFor(page, (a) => a.mode === 'fallback', 10000);
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.getElementById('toast').classList.add('hidden'));
  const off = await sampleMusic(page);
  await page.click('#btnMic');
  const m = await waitFor(page, (a) => a.audio.mic, 8000);
  check(`${label}: 点“🎵 跟着音乐动”后麦克风打开`, !!m, (await page.textContent('#btnMic')) + '，麦克风来源：' + await page.evaluate(() => window.__fakeMicUsed));
  await page.waitForTimeout(1500);
  const on = await sampleMusic(page);
  note(`  不开律动：${JSON.stringify(off)}\n  开律动：  ${JSON.stringify(on)}`);
  check(`${label}: 检测到低音重拍`, on.beats >= 3 && on.maxBeat > 0.8, `beats=${on.beats}`);
  check(`${label}: 粒子随音乐变亮`, on.brightness > off.brightness * 1.08 && on.avgLevel > 0.2, `平均亮度 ${off.brightness} → ${on.brightness}（+${((on.brightness / off.brightness - 1) * 100).toFixed(1)}%）`);
  // 等一个重拍截图：树顶雪花闪一下
  await page.evaluate(() => new Promise((r) => { const t0 = performance.now(); const f = () => (window.__xmas.scene.music.beat > 0.85 || performance.now() - t0 > 5000 ? r() : requestAnimationFrame(f)); f(); }));
  const shot = path.join(OUT, 'music-mic-beat.jpg');
  await page.screenshot({ quality: 85, path: shot });
  note(`  截图（重拍瞬间）：${path.relative(process.cwd(), shot)}`);
  await page.click('#btnMic');
  const stopped = await waitFor(page, (a) => !a.audio.mic, 3000);
  check(`${label}: 再点一次关闭麦克风`, !!stopped);
  check(`${label}: 无控制台报错`, errs.length === 0, errs.join(' | '));
  await browser.close();
}

// ---------- 7. 内置音乐：点按钮才播放，律动跟着音乐 ----------
async function testBuiltinMusic() {
  const label = '内置音乐';
  note(`\n=== ${label} ===`);
  const browser = await launch([]);
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage();
  const errs = attachConsole(page, label);
  await page.goto(BASE + '?nocam=1');
  await waitFor(page, (a) => a.mode === 'fallback', 10000);
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.getElementById('toast').classList.add('hidden'));
  const pre = await page.evaluate(() => ({ paused: document.getElementById('bgm').paused, autoplay: document.getElementById('bgm').autoplay }));
  check(`${label}: 默认不自动播放`, pre.paused && !pre.autoplay);
  const off = await sampleMusic(page);
  await page.click('#btnMusic');
  const p = await waitFor(page, (a) => a.audio.music, 8000);
  await page.waitForTimeout(2500);
  const st = await page.evaluate(() => { const a = document.getElementById('bgm'); return { t: +a.currentTime.toFixed(1), volume: a.volume, paused: a.paused, mic: window.__xmas.audio.mic, btn: document.getElementById('btnMusic').textContent }; });
  check(`${label}: 点“🔔 播放音乐”后开始播放、音量适中`, !!p && !st.paused && st.t > 1 && st.volume <= 0.6, JSON.stringify(st));
  check(`${label}: 律动不需要麦克风`, !st.mic);
  const on = await sampleMusic(page, 4000);
  note(`  不放音乐：${JSON.stringify(off)}\n  放音乐：  ${JSON.stringify(on)}`);
  check(`${label}: 粒子随内置音乐变亮`, on.brightness > off.brightness * 1.08 && on.avgLevel > 0.2, `平均亮度 ${off.brightness} → ${on.brightness}（+${((on.brightness / off.brightness - 1) * 100).toFixed(1)}%）`);
  check(`${label}: 检测到节拍`, on.beats >= 2, `beats=${on.beats}`);
  const shot = path.join(OUT, 'music-builtin-playing.jpg');
  await page.screenshot({ quality: 85, path: shot });
  note(`  截图（内置音乐播放中）：${path.relative(process.cwd(), shot)}`);
  await page.click('#btnMusic');
  await page.waitForTimeout(300);
  const paused = await page.evaluate(() => document.getElementById('bgm').paused);
  check(`${label}: 可以暂停`, paused);
  check(`${label}: 无控制台报错`, errs.length === 0, errs.join(' | '));
  await browser.close();
}

// ---------- 8. 加密照片：输错提示、输对显示、刷新自动解锁、锁上 ----------
async function testEncryptedPhotos() {
  const label = '加密照片';
  note(`\n=== ${label} ===`);
  const plain = fs.readFileSync(TEST_PHOTO);
  const enc = encryptBytes(plain, TEST_PHOTO_PASSWORD);
  const manifest = { version: 1, cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA256',
    photos: [{ file: 'test-01.bin', salt: enc.salt, iv: enc.iv, iterations: enc.iterations, caption: '测试照片' }] };
  check(`${label}: 密文里没有明文 JPEG`, !enc.data.includes(plain.subarray(0, 64)) && !(enc.data[0] === 0xff && enc.data[1] === 0xd8));
  const browser = await launch([]);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  // 用测试清单和测试密文替换仓库里的 photos/enc/（不碰真实照片）
  await ctx.route('**/photos/enc/manifest.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(manifest) }));
  await ctx.route('**/photos/enc/test-01.bin', (r) => r.fulfill({ contentType: 'application/octet-stream', body: enc.data }));
  const page = await ctx.newPage();
  const errs = attachConsole(page, label);
  const lockState = () => page.evaluate(() => ({ ...window.__xmas.photoLock }));
  await page.goto(BASE + '?nocam=1');
  await waitFor(page, (a) => a.mode === 'fallback', 10000);
  await page.waitForFunction(() => window.__xmas.photoLock.ready, null, { timeout: 10000 });
  check(`${label}: 有清单时显示“🔒 照片”按钮`, await page.isVisible('#btnLock'), await page.textContent('#btnLock'));
  check(`${label}: 没解锁时用占位图`, await page.evaluate(() => !window.__xmas.photoLock.unlocked));
  // 按钮小巧、不挡树
  const r = await page.evaluate(() => {
    const b = window.__xmas.scene.treeScreenBox(), e = document.getElementById('btnLock').getBoundingClientRect();
    return { right: e.right / innerWidth, bottom: e.bottom / innerHeight, w: e.width, h: e.height, treeLeft: b.left, treeTop: b.top };
  });
  check(`${label}: 按钮小巧且不挡树`, r.w < 200 && r.h < 60 && (r.right <= r.treeLeft || r.bottom <= r.treeTop), JSON.stringify(r));

  // 输错
  await page.click('#btnLock');
  await page.fill('#lockPw', 'wrong-password');
  await page.click('#lockGo');
  await page.waitForFunction(() => window.__xmas.photoLock.lastResult, null, { timeout: 20000 });
  const msg = await page.textContent('#lockMsg');
  const s1 = await lockState();
  check(`${label}: 输错密码温和提示、仍是锁着的`, s1.lastResult === 'wrong' && !s1.unlocked && /不太对/.test(msg), msg);
  const stored0 = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('xmas-photo')).length);
  check(`${label}: 输错不保存任何东西`, stored0 === 0);
  await page.screenshot({ quality: 85, path: path.join(OUT, 'photo-lock-wrong.jpg') });

  // 输对
  await page.fill('#lockPw', TEST_PHOTO_PASSWORD);
  await page.click('#lockGo');
  await page.waitForFunction(() => window.__xmas.photoLock.unlocked, null, { timeout: 20000 });
  // 解出来的字节和原图一样，并且确实画成了卡片
  const shown = await page.evaluate(async () => {
    const src = window.__xmas.photoLock.srcs[0];
    const buf = await (await fetch(src)).arrayBuffer();
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((x) => x.toString(16).padStart(2, '0')).join('');
    await window.__xmas.spawnPhoto();
    const ev = window.__xmas.events.filter((e) => e.type === 'photo').pop();
    return { src, hash, size: buf.byteLength, lastPhoto: ev && ev.src, cards: window.__xmas.scene.cards.length };
  });
  const want = crypto.createHash('sha256').update(plain).digest('hex');
  check(`${label}: 输对密码后解密出原图并显示成卡片`, shown.src.startsWith('blob:') && shown.hash === want && shown.lastPhoto === shown.src && shown.cards > 0,
    `size=${shown.size} cards=${shown.cards}`);
  check(`${label}: 解锁后按钮变成 🔓`, (await page.textContent('#btnLock')).includes('🔓'));
  const stored = await page.evaluate(() => localStorage.getItem('xmas-photo-keys-v1') || '');
  check(`${label}: 本机只保存派生密钥，不保存密码`, stored.length > 0 && !stored.includes(TEST_PHOTO_PASSWORD));
  await page.waitForTimeout(1500);
  await page.screenshot({ quality: 85, path: path.join(OUT, 'photo-lock-unlocked.jpg') });

  // 刷新 → 自动解锁
  await page.reload();
  await page.waitForFunction(() => window.__xmas.photoLock.ready, null, { timeout: 20000 });
  const s2 = await lockState();
  check(`${label}: 刷新后自动解锁`, s2.unlocked && s2.auto && s2.count === 1);

  // 锁上（忘记密码）
  await page.click('#btnLock');
  await page.click('#lockForget');
  const s3 = await lockState();
  const left = await page.evaluate(() => localStorage.getItem('xmas-photo-keys-v1'));
  check(`${label}: 锁上后清掉密钥、换回占位图`, !s3.unlocked && left === null && (await page.textContent('#btnLock')).includes('🔒'));
  await page.reload();
  await page.waitForFunction(() => window.__xmas.photoLock.ready, null, { timeout: 20000 });
  check(`${label}: 锁上后刷新不会自动解锁`, !(await lockState()).unlocked);
  // 在密码框里打空格不会切换散开/聚拢
  await page.click('#btnLock');
  await page.focus('#lockPw');
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  check(`${label}: 在密码框打字不触发快捷键`, (await getApp(page)).state === 'gathered');
  check(`${label}: 无控制台报错`, errs.length === 0, errs.join(' | '));
  await browser.close();
}

// ---------- 9. 樱粉主题：粉色粒子、粉色挂饰、小白兔、?theme=ice 回到纯冰雪 ----------
// 另外在 1920×1200 下截四张图：聚拢、散开、音乐律动、兔子特写（SHOT_DIR 可改输出目录）
async function testBlossom() {
  const label = '樱粉主题';
  note(`\n=== ${label} ===`);
  const SHOT = process.env.SHOT_DIR || OUT;
  fs.mkdirSync(SHOT, { recursive: true });
  const browser = await launch([]);
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1200 } });
  const page = await ctx.newPage();
  const errs = attachConsole(page, label);
  await page.goto(BASE + '?nocam=1');
  await waitFor(page, (a) => a.mode === 'fallback', 10000);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2500);
  await page.evaluate(() => { document.getElementById('toast').classList.add('hidden'); const s = window.__xmas.scene; s.spawnCard = () => {}; for (const c of s.cards) c.t = c.dur; });
  await page.waitForTimeout(300);
  const a = await getApp(page);
  check(`${label}: 默认主题是樱粉冰雪`, a.theme === 'blossom', a.theme);
  const st = await page.evaluate(() => ({ ...window.__xmas.scene.colorStats(), px: window.__xmas.scene.measurePink() }));
  check(`${label}: 粉色粒子约占 25–35%`, st.pinkFraction >= 0.25 && st.pinkFraction <= 0.35, `粉色 ${(st.pinkFraction * 100).toFixed(1)}%（共 ${st.total} 粒）`);
  check(`${label}: 有粉色小挂饰（小球 / 爱心 / 蝴蝶结）`, st.charms >= 30, `${st.charms} 个`);
  check(`${label}: 画面里看得到粉色`, st.px.pink > 0.004, `粉色像素 ${(st.px.pink * 100).toFixed(2)}%`);
  const bun = await page.evaluate(() => {
    const s = window.__xmas.scene, B = s.bunnies;
    const rects = B.screenRects();
    return { n: rects.length, meshes: B.root.children.reduce((k, c) => k + (c.isGroup ? 1 : 0), 0), px: rects.map((r) => s.measurePink(r)), rects };
  });
  check(`${label}: 小白兔渲染出来了`, bun.n >= 2 && bun.px.every((p) => p.white > 0.08), bun.px.map((p) => `白 ${(p.white * 100).toFixed(0)}% 粉 ${(p.pink * 100).toFixed(1)}%`).join('；'));
  await page.screenshot({ quality: 90, path: path.join(SHOT, 'xmas-pink-gathered-1920x1200.jpg') });
  // 散开：兔子蹦去躲起来；聚拢：回来
  const home = await page.evaluate(() => window.__xmas.scene.bunnies.list.map((b) => b.holder.position.toArray()));
  await page.click('#btnToggle');
  await waitFor(page, (x) => x.state === 'scattered' && x.mix >= 0.999, 6000);
  await page.waitForTimeout(800);
  const away = await page.evaluate(() => window.__xmas.scene.bunnies.list.map((b) => ({ p: b.holder.position.toArray(), q: b.q, d: b.home.distanceTo(b.hide) })));
  const moved = away.filter((b, i) => b.q > 0.99 && (b.d < 0.1 || Math.hypot(b.p[0] - home[i][0], b.p[2] - home[i][2]) > 0.5)).length;
  check(`${label}: 散开时小白兔蹦开躲起来`, moved === away.length, JSON.stringify(away.map((b) => +b.q.toFixed(2))));
  await page.screenshot({ quality: 90, path: path.join(SHOT, 'xmas-pink-scattered-1920x1200.jpg') });
  await page.click('#btnToggle');
  await waitFor(page, (x) => x.state === 'gathered' && x.mix <= 0.001, 6000);
  await page.waitForTimeout(800);
  const back = await page.evaluate(() => window.__xmas.scene.bunnies.list.map((b) => ({ q: b.q, d: Math.hypot(b.holder.position.x - b.home.x, b.holder.position.z - b.home.z) })));
  check(`${label}: 聚拢时小白兔回到树下`, back.every((b) => b.q < 0.01 && b.d < 0.05), JSON.stringify(back.map((b) => +b.q.toFixed(2))));

  // 音乐律动：粉色挂饰跟着重拍变大变亮
  await page.click('#btnMusic');
  await waitFor(page, (x) => x.audio.music, 8000);
  await page.waitForTimeout(1500);
  // 截图尽量等到一个重拍（最多等 8 秒）
  const beat = await page.evaluate(() => new Promise((r) => {
    const t0 = performance.now(), n0 = window.__xmas.audio.beats; let max = 0;
    const f = () => {
      const b = window.__xmas.scene.music.beat; max = Math.max(max, b);
      if (b > 0.6 || performance.now() - t0 > 8000) r({ now: b, max, beats: window.__xmas.audio.beats - n0, level: window.__xmas.scene.music.level });
      else requestAnimationFrame(f);
    };
    f();
  }));
  await page.screenshot({ quality: 90, path: path.join(SHOT, 'xmas-pink-music-1920x1200.jpg') });
  // 粉色挂饰跟着音乐闪：内置歌曲什么时候有重拍不好控制，这里临时换成固定的“安静 / 重拍”音源，比较画面里粉色的面积
  const charmBeat = await page.evaluate(async () => {
    const s = window.__xmas.scene, real = s.audioSource;
    const frames = (n) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
    const avg = async (src) => { s.audioSource = { update: () => src }; let t = 0; for (let i = 0; i < 6; i++) { await frames(2); t += s.measurePink().pink; } return t / 6; };
    const quiet = await avg({ level: 0, bass: 0, beat: 0 });
    const loud = await avg({ level: 0.9, bass: 0.9, beat: 1 });
    s.audioSource = real;
    return { shared: s.charmMat.uniforms.uBeat === s.treeMat.uniforms.uBeat, quiet, loud };
  });
  check(`${label}: 粉色挂饰跟着音乐闪`, charmBeat.shared && charmBeat.loud > charmBeat.quiet * 1.15 && beat.level > 0.1,
    `粉色像素 安静 ${(charmBeat.quiet * 100).toFixed(2)}% → 重拍 ${(charmBeat.loud * 100).toFixed(2)}%；内置音乐音量 ${beat.level.toFixed(2)}，截图时重拍 ${beat.now.toFixed(2)}`);
  await page.click('#btnMusic');
  check(`${label}: 无控制台报错`, errs.length === 0, errs.join(' | '));
  note(`  截图：${['gathered-1920x1200', 'scattered-1920x1200', 'music-1920x1200', 'bunny-closeup'].map((x) => path.join(SHOT, `xmas-pink-${x}.jpg`)).join('  ')}`);

  // ?theme=ice：原来的纯冰雪配色，没有粉色挂饰和兔子
  const ice = await ctx.newPage();
  const errs2 = attachConsole(ice, label + '-ice');
  await ice.goto(BASE + '?nocam=1&theme=ice');
  await waitFor(ice, (x) => x.mode === 'fallback', 10000);
  await ice.waitForTimeout(1500);
  const is = await ice.evaluate(() => { const s = window.__xmas.scene; return { theme: window.__xmas.theme, cs: s.colorStats(), bunnies: !!s.bunnies, charms: !!s.charms }; });
  check(`${label}: ?theme=ice 回到纯冰雪配色`, is.theme === 'aurora' && is.cs.pinkFraction === 0 && !is.bunnies && !is.charms, JSON.stringify(is));
  check(`${label}: ?theme=ice 无控制台报错`, errs2.length === 0, errs2.join(' | '));

  // 兔子特写：2 倍像素密度，截右边两只兔子
  const zctx = await browser.newContext({ viewport: { width: 1920, height: 1200 }, deviceScaleFactor: 2 });
  const zp = await zctx.newPage();
  await zp.goto(BASE + '?nocam=1');
  await waitFor(zp, (x) => x.mode === 'fallback', 10000);
  await zp.waitForTimeout(2500);
  const rs = await zp.evaluate(() => { const s = window.__xmas.scene; s.spawnCard = () => {}; for (const c of s.cards) c.t = c.dur; return s.bunnies.screenRects(); });
  const pick = rs.length > 2 ? rs.slice(1) : rs;
  const u = { l: Math.min(...pick.map((r) => r.l)), r: Math.max(...pick.map((r) => r.r)), t: Math.min(...pick.map((r) => r.t)), b: Math.max(...pick.map((r) => r.b)) };
  const cw = (u.r - u.l + 0.06) * 1920, ch = (u.b - u.t + 0.07) * 1200;
  const clip = { x: Math.max(0, (u.l - 0.03) * 1920), y: Math.max(0, (u.t - 0.04) * 1200), width: cw, height: ch };
  clip.width = Math.min(clip.width, 1920 - clip.x); clip.height = Math.min(clip.height, 1200 - clip.y);
  await zp.waitForTimeout(400);
  await zp.screenshot({ quality: 92, path: path.join(SHOT, 'xmas-pink-bunny-closeup.jpg'), clip });
  await browser.close();
}

// ONLY=testBlossom,testLayout 只跑其中几项（调试用）
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const run = (name, fn) => (!ONLY || ONLY.includes(name) ? fn() : null);
if (!fs.existsSync(Y4M)) { console.error(`缺少 ${Y4M}，先运行 python3 tests/make_gesture_video.py`); process.exit(1); }
await run('testCamera', () => testCamera('假摄像头（Chrome fake device 播放手势视频）', BASE + '?debug=1',
  ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${Y4M}`, `--use-file-for-fake-audio-capture=${BEAT_WAV}`]));
await run('testCamera', () => testCamera('视频文件直接喂给识别模块（?video=）', BASE + '?debug=1&video=tests/media/gestures.mp4', ['--autoplay-policy=no-user-gesture-required']));
await run('testFallback', testFallback);
await run('testThemeNeutral', testThemeNeutral);
await run('testInsecure', testInsecure);
await run('testLayout', testLayout);
await run('testMicReactive', testMicReactive);
await run('testBuiltinMusic', testBuiltinMusic);
await run('testEncryptedPhotos', testEncryptedPhotos);
await run('testBlossom', testBlossom);

const failed = results.filter((r) => !r.ok);
note(`\n结果：${results.length - failed.length}/${results.length} 通过`);
let text = log.join('\n') + '\n';
if (process.env.LAN_IP) text = text.split(process.env.LAN_IP).join('<局域网IP>');
fs.writeFileSync(path.join(OUT, 'e2e-log.txt'), text);
process.exit(failed.length ? 1 : 0);
