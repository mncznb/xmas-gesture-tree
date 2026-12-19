// ★ 主人可修改的配置 ★
// 改完保存，刷新网页即可生效。

export const CONFIG = {
  // 视觉主题：'blossom' 樱粉冰雪 + 小白兔（默认） | 'ice' 原来的纯冰雪极光 | 'neutral' 中性。
  // 主题内容在 js/themes.js 里。也可以在网址后面加 ?theme=ice 临时切换。
  theme: 'blossom',

  // 照片卡片：把自己的照片放进 photos/ 文件夹，然后在这里写上文件名。
  // 可以只写路径字符串，也可以写成 { src: '路径', caption: '卡片下方的文字' }。
  // 支持 jpg / png / webp。建议每张不超过 1600 像素宽，打开更快。
  // 这个列表为空时，会显示内置的圣诞装饰占位图。
  photos: [
    // 'photos/2024-christmas.jpg',
    // { src: 'photos/family.jpg', caption: '全家福 2025' },
  ],

  // 🔒 加密照片清单（由 tools/encrypt-photos.mjs 生成）。文件存在时左上角会出现“🔒 照片”，
  // 输入密码才能看到；没解锁时照常显示上面的 photos 或内置占位图。详见 README“加密的全家福照片”。
  encryptedPhotos: 'photos/enc/manifest.json',

  // 内置占位图（photos 为空时使用）
  placeholderPhotos: [
    { src: 'assets/placeholders/ornament.svg', caption: 'Merry Christmas' },
    { src: 'assets/placeholders/gift.svg', caption: 'Happy Holidays' },
    { src: 'assets/placeholders/snowman.svg', caption: 'Let it snow' },
    { src: 'assets/placeholders/candy-cane.svg', caption: 'Sweet Christmas' },
    { src: 'assets/placeholders/star.svg', caption: 'Make a wish' },
  ],

  // 照片卡片飘出的间隔（秒），会在这个范围内随机
  photoIntervalSec: [7, 13],

  // 粒子数量上限（会根据设备性能自动调低）。车机 / 电脑一般保持默认就行。
  maxParticles: 24000,
  minParticles: 3000,

  // 低于这个帧率就自动减少粒子
  targetFps: 45,

  // 内置背景音乐的音量（0–1）。点“🔔 播放音乐”才会播放，不会自动播放。
  musicVolume: 0.5,

  // 手势识别：连续多少次识别结果一致才切换状态（越大越稳，越小越灵敏）
  gestureStableFrames: 3,
};
