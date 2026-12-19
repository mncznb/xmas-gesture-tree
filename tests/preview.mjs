// 快速截图预览（不用摄像头）：NODE_PATH=<playwright>/node_modules node tests/preview.mjs [theme] [输出前缀]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const theme = process.argv[2] || 'aurora', out = process.argv[3] || '/tmp/xmas-preview';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.goto(`${process.env.BASE_URL || 'http://localhost:8765/'}?nocam=1&theme=${theme}`);
await page.waitForTimeout(4500);
await page.evaluate(() => document.getElementById('toast').classList.add('hidden'));
await page.screenshot({ path: `${out}-gathered.png` });
await page.keyboard.press('Space');
await page.waitForTimeout(3500);
await page.screenshot({ path: `${out}-scattered.png` });
console.log(JSON.stringify(await page.evaluate(() => window.__xmas.stats)));
await browser.close();
