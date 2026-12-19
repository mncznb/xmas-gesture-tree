#!/usr/bin/env node
// 把照片加密后放进 photos/enc/，仓库里只保存密文，网页上输入密码才能看到。
//
// 用法（在仓库根目录）：
//   node tools/encrypt-photos.mjs "<原图路径>=<说明>" ["<原图路径>=<说明>" ...]
//   node tools/encrypt-photos.mjs --append "<原图路径>=<说明>"      # 在已有照片后面追加（密码必须和原来一样）
//
// 密码：运行时会提示输入（不回显）；也可以用环境变量 PHOTO_PASSWORD 传入。
// 不要把密码写在命令行参数里，那样会留在 shell 历史里。
//
// 每张图会先用 macOS 自带的 sips 缩到长边约 1600px 的 JPEG（压到 400KB 以内，去掉 EXIF/GPS 等元数据），
// 再用 PBKDF2-SHA256（1,000,000 次迭代，每张随机 salt）派生 AES-256-GCM 密钥（每张随机 iv）加密。
// 缩放用的中间文件放在系统临时目录，用完立刻删掉，不会出现在仓库里。
//
// 输出：
//   photos/enc/photo-01.bin ...          密文（AES-GCM 输出：密文 + 16 字节认证标签）
//   photos/enc/manifest.json             只有文件名、salt、iv、迭代次数、说明，没有密码也没有密钥
//
// 只用 Node 自带模块，不需要 npm 依赖。
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ITERATIONS = 1_000_000;
export const MAX_SIDE = 1600;
export const MAX_BYTES = 400 * 1024;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function deriveKey(password, salt, iterations = ITERATIONS) {
  return crypto.pbkdf2Sync(Buffer.from(password, 'utf8'), salt, iterations, 32, 'sha256');
}

// 加密一段字节。输出格式和 WebCrypto 的 AES-GCM 一致：密文后面接 16 字节标签。
export function encryptBytes(bytes, password, iterations = ITERATIONS) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const key = deriveKey(password, salt, iterations);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(bytes), c.final(), c.getAuthTag()]);
  return { data, salt: salt.toString('base64'), iv: iv.toString('base64'), iterations };
}

export function decryptBytes(data, password, entry) {
  const key = deriveKey(password, Buffer.from(entry.salt, 'base64'), entry.iterations);
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(entry.iv, 'base64'));
  d.setAuthTag(data.subarray(data.length - 16));
  return Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]);
}

// 去掉 JPEG 里的 APP1–APP15 段（EXIF、GPS、XMP 等），保留 APP0(JFIF) 和 APP2(ICC 色彩)
export function stripJpegMetadata(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const parts = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) break;
    const m = buf[i + 1];
    if (m === 0xda) break; // SOS 之后是图像数据，原样保留
    const len = buf.readUInt16BE(i + 2);
    const seg = buf.subarray(i, i + 2 + len);
    const isApp = m >= 0xe1 && m <= 0xef && m !== 0xe2;
    if (!isApp && m !== 0xfe) parts.push(seg); // 0xFE 是注释，也去掉
    i += 2 + len;
  }
  parts.push(buf.subarray(i));
  return Buffer.concat(parts);
}

// 用 sips 缩放并压缩：长边 ≤ 1600，质量从 85 往下试，直到 ≤ 400KB
export function resizeToJpeg(src, tmpDir) {
  const out = path.join(tmpDir, 'resized.jpg');
  const info = execFileSync('sips', ['-g', 'orientation', '-g', 'pixelWidth', '-g', 'pixelHeight', src], { encoding: 'utf8' });
  const num = (k) => +((info.match(new RegExp(k + ':\\s*(\\d+)')) || [])[1] || 0);
  const rot = { 3: 180, 6: 90, 8: 270 }[num('orientation')];
  let side = Math.min(MAX_SIDE, Math.max(num('pixelWidth'), num('pixelHeight')) || MAX_SIDE); // 小图不放大
  for (;;) {
    for (const q of [85, 80, 75, 70, 65, 60, 55, 50]) {
      const args = ['-s', 'format', 'jpeg', '-s', 'formatOptions', String(q), '-Z', String(side)];
      if (rot) args.push('-r', String(rot)); // EXIF 方向会被去掉，所以先把像素转正
      execFileSync('sips', [...args, src, '--out', out], { stdio: 'ignore' });
      const buf = stripJpegMetadata(fs.readFileSync(out));
      if (buf.length <= MAX_BYTES) { fs.rmSync(out); return { buf, quality: q, side }; }
    }
    side = Math.round(side * 0.85); // 质量 50 还太大，就再缩小一点
  }
}

function readPassword(prompt) {
  if (process.env.PHOTO_PASSWORD) return Promise.resolve(process.env.PHOTO_PASSWORD);
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) return reject(new Error('没有终端可以输入密码，请设置环境变量 PHOTO_PASSWORD'));
    process.stdout.write(prompt);
    const stdin = process.stdin; let pw = '';
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    const onData = (ch) => {
      if (ch === '\u0003') { process.stdout.write('\n'); process.exit(130); }
      if (ch === '\r' || ch === '\n') {
        stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData); process.stdout.write('\n'); resolve(pw); return;
      }
      if (ch === '\u007f') pw = pw.slice(0, -1); else pw += ch;
    };
    stdin.on('data', onData);
  });
}

async function main() {
  const argv = process.argv.slice(2);
  const append = argv.includes('--append');
  const outIdx = argv.indexOf('--out');
  const outDir = path.resolve(outIdx >= 0 ? argv[outIdx + 1] : path.join(ROOT, 'photos/enc'));
  const inputs = argv.filter((a, i) => !a.startsWith('--') && !(outIdx >= 0 && i === outIdx + 1));
  if (!inputs.length) {
    console.log('用法：node tools/encrypt-photos.mjs [--append] [--out 目录] "<原图路径>=<说明>" ...');
    process.exit(1);
  }
  const items = inputs.map((s) => {
    const k = s.lastIndexOf('=');
    const file = k > 0 ? s.slice(0, k) : s, caption = k > 0 ? s.slice(k + 1) : '';
    if (!fs.existsSync(file)) throw new Error('找不到原图：' + file);
    return { file, caption };
  });

  const manifestPath = path.join(outDir, 'manifest.json');
  let old = { photos: [] };
  if (append) {
    if (!fs.existsSync(manifestPath)) throw new Error('--append 需要已有的 ' + manifestPath);
    old = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  }

  const password = await readPassword('照片密码：');
  if (!password) throw new Error('密码不能为空');
  if (!append && !process.env.PHOTO_PASSWORD) {
    const again = await readPassword('再输一次：');
    if (again !== password) throw new Error('两次输入的密码不一样');
  }
  if (append && old.photos.length) { // 追加时先确认密码和原来的一样，不然网页上一个密码解不开所有照片
    const e = old.photos[0];
    try { decryptBytes(fs.readFileSync(path.join(outDir, e.file)), password, e); }
    catch { throw new Error('密码和已有照片的不一样。要换密码，请不加 --append，把所有照片重新加密一遍。'); }
  }

  fs.mkdirSync(outDir, { recursive: true });
  if (!append) for (const f of fs.readdirSync(outDir)) if (/\.bin$/.test(f)) fs.rmSync(path.join(outDir, f));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xmas-enc-'));
  const photos = [...old.photos];
  try {
    for (const it of items) {
      const { buf, quality, side } = resizeToJpeg(it.file, tmpDir);
      const enc = encryptBytes(buf, password);
      let n = photos.length + 1, name;
      do { name = `photo-${String(n++).padStart(2, '0')}.bin`; } while (fs.existsSync(path.join(outDir, name)));
      fs.writeFileSync(path.join(outDir, name), enc.data);
      // 自检：能解回来
      if (!decryptBytes(enc.data, password, enc).equals(buf)) throw new Error('自检失败：' + name);
      photos.push({ file: name, salt: enc.salt, iv: enc.iv, iterations: enc.iterations, caption: it.caption });
      console.log(`${name}  ${(enc.data.length / 1024).toFixed(0)} KB  （长边 ≤${side}px，JPEG 质量 ${quality}）  说明：${it.caption || '（无）'}`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  const manifest = { version: 1, cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', photos };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`已写入 ${path.relative(process.cwd(), manifestPath)}，共 ${photos.length} 张。`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((e) => { console.error('❌ ' + e.message); process.exit(1); });
}
