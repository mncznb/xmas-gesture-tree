// 🔒 加密照片：仓库里只有密文（photos/enc/*.bin），输入密码后在本机浏览器里用 WebCrypto 解密。
// 密钥派生：PBKDF2-SHA256（迭代次数、salt 见 manifest.json）→ AES-256-GCM。
// 解开后把派生出的密钥（不是密码）存进 localStorage，下次打开自动解密；“锁上”会清掉。
// 加密脚本：tools/encrypt-photos.mjs

const STORE_KEY = 'xmas-photo-keys-v1';
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const keyId = (e) => `${e.iterations}:${e.salt}`;

async function deriveKey(password, entry) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: b64(entry.salt), iterations: entry.iterations },
    base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
}
const importRaw = (raw) => crypto.subtle.importKey('raw', b64(raw), { name: 'AES-GCM' }, true, ['decrypt']);

export class PhotoLock {
  constructor(manifestUrl) {
    this.manifestUrl = manifestUrl;
    this.base = new URL('.', new URL(manifestUrl, location.href));
    this.manifest = null;
    this.urls = [];
    this.photos = null; // 解开后：[{ src: blob:URL, caption }]
    this.onChange = () => {};
  }

  async load() {
    try {
      const r = await fetch(this.manifestUrl, { cache: 'no-cache' });
      if (!r.ok) return false;
      const m = await r.json();
      if (!m || !Array.isArray(m.photos) || !m.photos.length) return false;
      this.manifest = m;
      this.cipher = new Map();
      return true;
    } catch { return false; }
  }

  async _cipherBytes(e) {
    if (!this.cipher.has(e.file)) {
      this.cipher.set(e.file, fetch(new URL(e.file, this.base)).then((r) => {
        if (!r.ok) throw new Error('照片文件下载失败：' + e.file);
        return r.arrayBuffer();
      }));
    }
    return this.cipher.get(e.file);
  }

  // keys: Map(keyId → CryptoKey)。任何一张解不开（GCM 认证失败）都会抛 OperationError
  async _decryptAll(keys) {
    const out = [];
    for (const e of this.manifest.photos) {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(e.iv) }, keys.get(keyId(e)), await this._cipherBytes(e));
      out.push({ src: URL.createObjectURL(new Blob([plain], { type: 'image/jpeg' })), caption: e.caption || '' });
    }
    return out;
  }

  _setPhotos(list) {
    this._revoke();
    this.photos = list;
    this.urls = list.map((p) => p.src);
    this.onChange(list);
  }
  _revoke() { for (const u of this.urls) URL.revokeObjectURL(u); this.urls = []; }

  // 用上次存下的密钥自动解锁。成功返回 true；密钥过期（换过密码）就清掉
  async tryStored() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch { saved = null; }
    if (!saved || !saved.keys) return false;
    try {
      const keys = new Map();
      for (const e of this.manifest.photos) {
        const raw = saved.keys[keyId(e)];
        if (!raw) throw new Error('missing key');
        keys.set(keyId(e), await importRaw(raw));
      }
      this._setPhotos(await this._decryptAll(keys));
      return true;
    } catch {
      localStorage.removeItem(STORE_KEY);
      return false;
    }
  }

  // 用密码解锁。返回 'ok' | 'wrong' | 'error'
  async unlock(password) {
    try {
      const keys = new Map();
      // 先只派生第一张的密钥试一下，密码错就能早点告诉用户
      const first = this.manifest.photos[0];
      keys.set(keyId(first), await deriveKey(password, first));
      try {
        await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(first.iv) }, keys.get(keyId(first)), await this._cipherBytes(first));
      } catch (e) {
        if (e && e.name === 'OperationError') return 'wrong';
        throw e;
      }
      for (const e of this.manifest.photos) if (!keys.has(keyId(e))) keys.set(keyId(e), await deriveKey(password, e));
      const list = await this._decryptAll(keys);
      const store = {};
      for (const [id, k] of keys) store[id] = toB64(await crypto.subtle.exportKey('raw', k));
      try { localStorage.setItem(STORE_KEY, JSON.stringify({ keys: store })); } catch { /* 隐私模式存不了，就只在本次有效 */ }
      this._setPhotos(list);
      return 'ok';
    } catch (e) {
      if (e && e.name === 'OperationError') return 'wrong';
      console.warn('照片解密失败：', e);
      return 'error';
    }
  }

  lock() {
    localStorage.removeItem(STORE_KEY);
    this._revoke();
    this.photos = null;
    this.onChange(null);
  }
}
