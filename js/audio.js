// 音乐律动：用 Web Audio 的 AnalyserNode 实时分析声音的音量和低音节拍。
// 声音来源有两种，可以同时开：
//   1. 麦克风（听车里正在播放的音乐）—— 只在本机内存里做频谱分析，不录音、不保存、不上传，也不会从喇叭放出来
//   2. 内置背景音乐（<audio> 元素）—— 直接接到分析器，再接到喇叭
// 每帧调用 update() 得到 { level 0..1 音量, bass 0..1 低音, beat 0..1 重拍包络（重拍时跳到 1 再衰减）}。

export class AudioReactive extends EventTarget {
  constructor(audioEl) {
    super();
    this.audioEl = audioEl;
    this.ctx = null;
    this.analyser = null;
    this.micStream = null;
    this.micNode = null;
    this.elNode = null;
    this.out = { level: 0, bass: 0, beat: 0, active: false };
    this.beats = 0;
    this._peak = 0.02;      // 自动增益：最近一段时间的音量峰值
    this._bassAvg = 0;
    this._bassPeak = 0.05;
    this._lastBeat = 0;
    this._t = performance.now();
  }

  get micOn() { return !!this.micStream; }
  get musicOn() { return !!this.audioEl && !this.audioEl.paused; }

  _ensureCtx() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw Object.assign(new Error('no-webaudio'), { code: 'no-webaudio' });
      this.ctx = new AC();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.5;
      this._freq = new Uint8Array(this.analyser.frequencyBinCount);
      this._time = new Float32Array(this.analyser.fftSize);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  // 必须在用户点击里调用（浏览器要求）
  async startMic() {
    if (this.micStream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw Object.assign(new Error('insecure'), { code: window.isSecureContext ? 'unsupported' : 'insecure' });
    }
    const ctx = this._ensureCtx();
    // 关掉回声消除 / 降噪 / 自动增益，否则浏览器会把音乐当噪音压掉
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    });
    this.micStream = stream;
    this.micNode = ctx.createMediaStreamSource(stream);
    this.micNode.connect(this.analyser); // 只接分析器，不接喇叭，避免啸叫
    this._emit();
  }

  stopMic() {
    if (!this.micStream) return;
    this.micStream.getTracks().forEach((t) => t.stop());
    try { this.micNode.disconnect(); } catch (e) { /* 已断开 */ }
    this.micStream = null; this.micNode = null;
    this._emit();
  }

  async playMusic() {
    const ctx = this._ensureCtx();
    if (!this.elNode) {
      // 一个 audio 元素只能接一次
      this.elNode = ctx.createMediaElementSource(this.audioEl);
      this.elNode.connect(this.analyser);
      this.elNode.connect(ctx.destination);
    }
    await this.audioEl.play();
    this._emit();
  }

  pauseMusic() { this.audioEl.pause(); this._emit(); }

  _emit() { this.dispatchEvent(new CustomEvent('change', { detail: { mic: this.micOn, music: this.musicOn } })); }

  // 每帧调用
  update() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this._t) / 1000);
    this._t = now;
    const o = this.out;
    o.active = this.micOn || this.musicOn;
    if (!o.active || !this.analyser) {
      o.level *= Math.exp(-dt * 4); o.bass *= Math.exp(-dt * 4); o.beat *= Math.exp(-dt * 5);
      return o;
    }
    const an = this.analyser;
    an.getFloatTimeDomainData(this._time);
    let sum = 0;
    for (let i = 0; i < this._time.length; i++) sum += this._time[i] * this._time[i];
    const rms = Math.sqrt(sum / this._time.length);

    an.getByteFrequencyData(this._freq);
    const binHz = this.ctx.sampleRate / an.fftSize;
    const b0 = Math.max(1, Math.floor(40 / binHz)), b1 = Math.ceil(160 / binHz);
    let bs = 0;
    for (let i = b0; i <= b1; i++) bs += this._freq[i];
    const bass = bs / ((b1 - b0 + 1) * 255);

    // 自动增益：车里音量、麦克风灵敏度差别很大，按最近的峰值归一化
    this._peak = Math.max(rms, this._peak * Math.exp(-dt / 6), 0.01);
    const lvl = Math.min(1, rms / this._peak);
    const quiet = rms < 0.004 ? 0 : 1; // 几乎没声音时不动
    o.level += (lvl * quiet - o.level) * (1 - Math.exp(-dt * (lvl > o.level ? 18 : 5)));

    this._bassPeak = Math.max(bass, this._bassPeak * Math.exp(-dt / 6), 0.03);
    const bn = Math.min(1, bass / this._bassPeak) * quiet;
    o.bass += (bn - o.bass) * (1 - Math.exp(-dt * 20));

    // 重拍：低音明显高于最近的平均值，且离上一拍至少 0.28 秒
    const isBeat = quiet && bass > 0.12 && bass > this._bassAvg * 1.3 + 0.03 && now - this._lastBeat > 280;
    this._bassAvg += (bass - this._bassAvg) * (1 - Math.exp(-dt * 3));
    if (isBeat) { this._lastBeat = now; o.beat = 1; this.beats++; this.dispatchEvent(new Event('beat')); }
    else o.beat *= Math.exp(-dt * 5);
    return o;
  }
}

export function describeMicError(err) {
  const n = (err && (err.code || err.name)) || '';
  if (n === 'NotAllowedError' || n === 'PermissionDeniedError' || n === 'SecurityError') return '麦克风权限被拒绝了，音乐律动用不了（手势和其他功能不受影响）。想用的话，到浏览器网站设置里把麦克风改成允许再刷新';
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return '没有找到麦克风，音乐律动用不了（其他功能不受影响）';
  if (n === 'NotReadableError' || n === 'TrackStartError') return '麦克风被别的程序占用了，音乐律动暂时用不了';
  if (n === 'insecure') return '麦克风只能在 HTTPS 网址上使用，音乐律动用不了（可以点“🔔 播放音乐”用内置音乐律动）';
  if (n === 'no-webaudio' || n === 'unsupported') return '这个浏览器不支持音乐律动';
  return '麦克风打不开，音乐律动用不了（其他功能不受影响）';
}
