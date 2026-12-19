// 摄像头 + MediaPipe 手势识别。所有画面只在本机浏览器内存里处理，不保存、不上传。
//
// 事件（EventTarget）：
//   'state'  detail: { gesture: 'open' | 'fist' }   —— 连续几帧一致后才触发
//   'wave'   detail: { vx, direction: 'left'|'right' } —— 手掌快速横向移动
//   'move'   detail: { x, vx }                       —— 每次识别都触发，x 已镜像（0 左 1 右）
//   'frame'  detail: { raw, score, present, landmarks }
//   'hand'   detail: { present }

const WASM_PATH = new URL('../vendor/mediapipe/wasm', import.meta.url).href;
const MODEL_PATH = new URL('../models/gesture_recognizer.task', import.meta.url).href;

export class CameraError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// 把各种失败原因翻译成一句中文
export function describeError(err) {
  const code = err && (err.code || err.name);
  switch (code) {
    case 'insecure': return '摄像头需要 HTTPS 或 localhost 才能使用';
    case 'nomedia': return '这个浏览器不支持调用摄像头';
    case 'NotAllowedError': case 'PermissionDeniedError': case 'SecurityError': return '摄像头权限被拒绝';
    case 'NotFoundError': case 'DevicesNotFoundError': case 'OverconstrainedError': return '没有找到可用的摄像头';
    case 'NotReadableError': case 'TrackStartError': case 'AbortError': return '摄像头被其他程序占用或无法打开';
    case 'model': return '手势识别模型加载失败';
    case 'video': return '测试视频无法播放';
    default: return '摄像头无法使用';
  }
}

export class GestureController extends EventTarget {
  constructor(config) {
    super();
    this.config = config;
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.setAttribute('playsinline', '');
    this.video.autoplay = true;
    this.running = false;
    this.recognizer = null;
    this.lastGesture = null;     // 当前已确认的手势
    this._candidate = null;
    this._candidateCount = 0;
    this._lastX = null;
    this._lastT = 0;
    this._vx = 0;
    this._lastWaveT = 0;
    this._present = false;
    this._interval = 1000 / 20;  // 识别频率：默认 20 次/秒，太慢的设备自动降到 10 次/秒
    this._lastRun = 0;
    this._lastVideoTime = -1;
    this.stats = { detectMs: 0, raw: 'None', score: 0, delegate: '' };
  }

  // source: undefined = 摄像头；字符串 = 视频文件地址（测试用）
  async start(source) {
    if (!source) await this._openCamera();
    else await this._openVideoFile(source);
    if (!this.recognizer) await this._loadModel();
    this.running = true;
    this._tick = this._tick.bind(this);
    requestAnimationFrame(this._tick);
  }

  stop() {
    this.running = false;
    const s = this.video.srcObject;
    if (s && s.getTracks) s.getTracks().forEach((t) => t.stop());
    this.video.srcObject = null;
    this.video.removeAttribute('src');
    this._setPresent(false);
  }

  async _openCamera() {
    if (!window.isSecureContext) throw new CameraError('insecure', 'insecure context');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new CameraError('nomedia', 'no mediaDevices');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } },
    });
    this.video.srcObject = stream;
    await this.video.play();
  }

  async _openVideoFile(url) {
    this.video.src = url;
    this.video.loop = true;
    try { await this.video.play(); } catch (e) { throw new CameraError('video', String(e)); }
  }

  async _loadModel() {
    let vision;
    try {
      vision = await import('../vendor/mediapipe/vision_bundle.mjs');
    } catch (e) { throw new CameraError('model', String(e)); }
    const { FilesetResolver, GestureRecognizer } = vision;
    const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL_PATH, delegate },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      this.recognizer = await GestureRecognizer.createFromOptions(fileset, opts('GPU'));
      this.stats.delegate = 'GPU';
    } catch (e) {
      console.warn('[gesture] GPU 模式失败，改用 CPU：', e);
      try {
        this.recognizer = await GestureRecognizer.createFromOptions(fileset, opts('CPU'));
        this.stats.delegate = 'CPU';
      } catch (e2) { throw new CameraError('model', String(e2)); }
    }
  }

  _tick(now) {
    if (!this.running) return;
    requestAnimationFrame(this._tick);
    const v = this.video;
    if (v.readyState < 2 || now - this._lastRun < this._interval) return;
    if (v.currentTime === this._lastVideoTime) return;
    this._lastVideoTime = v.currentTime;
    this._lastRun = now;
    let res;
    const t0 = performance.now();
    try { res = this.recognizer.recognizeForVideo(v, now); } catch (e) { console.warn('[gesture]', e); return; }
    const ms = performance.now() - t0;
    this.stats.detectMs = this.stats.detectMs * 0.9 + ms * 0.1;
    this._interval = this.stats.detectMs > 40 ? 100 : 50;
    this._handle(res, now);
  }

  _handle(res, now) {
    const lm = res.landmarks && res.landmarks[0];
    if (!lm) {
      this._setPresent(false);
      this._candidate = null; this._candidateCount = 0; this._lastX = null;
      this.stats.raw = 'None'; this.stats.score = 0;
      this.dispatchEvent(new CustomEvent('frame', { detail: { raw: 'None', present: false } }));
      return;
    }
    this._setPresent(true);
    const top = res.gestures && res.gestures[0] && res.gestures[0][0];
    let raw = top ? top.categoryName : 'None';
    const score = top ? top.score : 0;
    // 模型没给出明确结果时，用数伸直的手指做后备判断
    let g = raw === 'Open_Palm' ? 'open' : raw === 'Closed_Fist' ? 'fist' : null;
    if (!g && (raw === 'None' || score < 0.5)) {
      const n = countExtended(lm);
      if (n >= 4) g = 'open'; else if (n === 0) g = 'fist';
    }
    this.stats.raw = raw; this.stats.score = score;

    // 防抖：连续 N 次一致才确认
    if (g && g === this._candidate) this._candidateCount++;
    else { this._candidate = g; this._candidateCount = g ? 1 : 0; }
    if (g && this._candidateCount >= this.config.gestureStableFrames && g !== this.lastGesture) {
      this.lastGesture = g;
      this.dispatchEvent(new CustomEvent('state', { detail: { gesture: g } }));
    }

    // 挥手：手掌中心横向速度（镜像后，手往右移 = 屏幕上往右）
    const cx = 1 - (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5;
    if (this._lastX !== null) {
      const dt = Math.max(0.016, (now - this._lastT) / 1000);
      const vx = (cx - this._lastX) / dt;
      this._vx = this._vx * 0.5 + vx * 0.5;
      this.dispatchEvent(new CustomEvent('move', { detail: { x: cx, vx: this._vx } }));
      if (Math.abs(this._vx) > 0.9 && now - this._lastWaveT > 350) {
        this._lastWaveT = now;
        this.dispatchEvent(new CustomEvent('wave', { detail: { vx: this._vx, direction: this._vx > 0 ? 'right' : 'left' } }));
      }
    }
    this._lastX = cx; this._lastT = now;
    this.dispatchEvent(new CustomEvent('frame', { detail: { raw, score, present: true, landmarks: lm, gesture: g } }));
  }

  _setPresent(p) {
    if (p === this._present) return;
    this._present = p;
    if (!p) this._vx = 0;
    this.dispatchEvent(new CustomEvent('hand', { detail: { present: p } }));
  }
}

function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function countExtended(lm) {
  const w = lm[0];
  let n = 0;
  for (const [tip, pip] of [[8, 6], [12, 10], [16, 14], [20, 18]]) if (dist(lm[tip], w) > dist(lm[pip], w) * 1.15) n++;
  return n;
}

// 手部骨架连线（小窗预览用）
export const HAND_LINKS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
