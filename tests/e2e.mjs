// 自动化验收：用 Chrome 的"假摄像头"把手势视频喂给页面，检查三种手势、退化模式、控制台报错，并截图。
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

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'screenshots');
const BASE = process.env.BASE_URL || 'http://localhost:8765/';
const Y4M = process.env.Y4M || '/tmp/xmas-gestures.y4m';
fs.mkdirSync(OUT, { recursive: true });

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
  return { mode: a.mode, state: a.state, mix: a.scene.mix, rot: a.scene.group.rotation.y, events: a.events, stats: a.stats, lastFrame: a.lastFrame, errors: a.errors, fallbackReason: a.fallbackReason, theme: a.theme };
});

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
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, permissions: ['camera'] });
  const page = await ctx.newPage();
  const errs = attachConsole(page, label);
  await page.goto(url);
  const started = await waitFor(page, (a) => a.mode === 'camera' || a.mode === 'fallback', 30000);
  check(`${label}: 摄像头/视频输入启动`, started && started.mode === 'camera', started ? `mode=${started.mode} ${started.fallbackReason || ''}` : 'timeout');
  if (!started || started.mode !== 'camera') { await browser.close(); return; }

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
  check(`${label}: 无控制台报错`, errs.length === 0 && a.errors.length === 0, [...errs, ...a.errors].join(' | '));
  await browser.close();
}

// ---------- 2. 拒绝摄像头权限 → 鼠标/触摸退化 ----------
async function testFallback() {
  const label = '拒绝权限退化模式';
  note(`\n=== ${label} ===`);
  const browser = await launch(['--deny-permission-prompts']);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, hasTouch: false });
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

  // 按钮
  await page.click('#btnToggle');
  const b1 = await waitFor(page, (a) => a.state === 'scattered', 3000);
  check(`${label}: 大按钮切换`, !!b1);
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

if (!fs.existsSync(Y4M)) { console.error(`缺少 ${Y4M}，先运行 python3 tests/make_gesture_video.py`); process.exit(1); }
await testCamera('假摄像头（Chrome fake device 播放手势视频）', BASE + '?debug=1',
  ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${Y4M}`]);
await testCamera('视频文件直接喂给识别模块（?video=）', BASE + '?debug=1&video=tests/media/gestures.mp4', ['--autoplay-policy=no-user-gesture-required']);
await testFallback();
await testThemeNeutral();
await testInsecure();

const failed = results.filter((r) => !r.ok);
note(`\n结果：${results.length - failed.length}/${results.length} 通过`);
let text = log.join('\n') + '\n';
if (process.env.LAN_IP) text = text.split(process.env.LAN_IP).join('<局域网IP>');
fs.writeFileSync(path.join(OUT, 'e2e-log.txt'), text);
process.exit(failed.length ? 1 : 0);
