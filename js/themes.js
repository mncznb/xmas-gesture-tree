// 视觉主题。一个主题决定：背景、颜色、粒子形状、散开方式、文字、照片卡片样式。
// 在 js/config.js 里改 theme: '主题id' 切换默认主题，也可以用网址参数 ?theme=neutral 临时切换。
//
// 粒子形状可选：'circle' 圆点 | 'hexflake' 六角雪花 | 'crystal' 冰晶 | 'square' 方块 | 'sparkle' 四芒星
// 散开方式 scatter.style：'blizzard' 被风吹散成暴风雪 | 'nebula' 散成缓慢旋转的星云

export const THEMES = {
  // ❄️ 冰雪极光（默认）
  aurora: {
    id: 'aurora',
    name: '冰雪极光',
    background: {
      css: 'radial-gradient(ellipse at 50% 120%, #0d2347 0%, #050d22 55%, #02050f 100%)',
      sky: ['#02050f', '#06122b', '#0c2148'], // 夜空：顶部 → 中间 → 地平线
      aurora: { colorA: '#3dffb0', colorB: '#a45cff', intensity: 0.85, speed: 0.06 },
      stars: 700,
    },
    particles: {
      // 树身：半透明冰晶和六角雪花
      body: [
        { color: '#eaf8ff', weight: 4, shape: 'crystal' },
        { color: '#a9e6ff', weight: 3, shape: 'crystal' },
        { color: '#6fc3ff', weight: 2, shape: 'hexflake' },
        { color: '#ffffff', weight: 2, shape: 'hexflake' },
        { color: '#c7b8ff', weight: 1, shape: 'crystal' },
      ],
      // 螺旋光带
      garland: [{ color: '#9ffff0', weight: 1, shape: 'sparkle' }],
      // 挂饰（小团的亮点）
      ornament: [
        { color: '#7ef9d0', weight: 1, shape: 'hexflake' },
        { color: '#b892ff', weight: 1, shape: 'hexflake' },
        { color: '#e8fbff', weight: 1, shape: 'crystal' },
      ],
      trunk: [{ color: '#5d8fc4', weight: 1, shape: 'crystal' }],
      topStar: { color: '#e9fbff', glow: '#7fd8ff', shape: 'hexflake', size: 9 },
      sizeScale: 1.0,
      alpha: 0.5,
      spin: true, // 雪花缓慢自转
    },
    snow: { color: '#dff4ff', shape: 'hexflake', amount: 1.0, speed: 1.0 },
    scatter: { style: 'blizzard', wind: 3.2 },
    gatherFlash: { color: '#e6fbff', cssClass: 'frost-flash' }, // 握拳时结霜闪光
    title: {
      text: 'Merry Christmas',
      fontFamily: '"Sacramento", "Segoe Script", "Snell Roundhand", "Brush Script MT", cursive',
      fontUrl: 'assets/fonts/Sacramento-Regular.ttf',
      cssClass: 'title-fog', // 像写在车窗雾气上
    },
    card: { style: 'frost' },
  },

  // ◻️ 中性临时主题（灰白圆点，不带装饰）
  neutral: {
    id: 'neutral',
    name: '中性',
    background: {
      css: '#15171c',
      sky: ['#121418', '#15171c', '#1b1e24'],
      aurora: null,
      stars: 0,
    },
    particles: {
      body: [
        { color: '#f2f2f2', weight: 3, shape: 'circle' },
        { color: '#c9ced6', weight: 2, shape: 'circle' },
      ],
      garland: [{ color: '#ffffff', weight: 1, shape: 'circle' }],
      ornament: [{ color: '#9fb3c8', weight: 1, shape: 'circle' }],
      trunk: [{ color: '#8a8f98', weight: 1, shape: 'circle' }],
      topStar: { color: '#ffffff', glow: '#cccccc', shape: 'sparkle', size: 7 },
      sizeScale: 0.9,
      alpha: 0.8,
      spin: false,
    },
    snow: { color: '#d0d4da', shape: 'circle', amount: 0.6, speed: 0.7 },
    scatter: { style: 'nebula', wind: 0 },
    gatherFlash: null,
    title: {
      text: 'Happy Holidays',
      fontFamily: 'system-ui, -apple-system, "PingFang SC", "Noto Sans CJK SC", sans-serif',
      fontUrl: null,
      cssClass: 'title-plain',
    },
    card: { style: 'plain' },
  },
};

export const SHAPE_IDS = { circle: 0, hexflake: 1, crystal: 2, square: 3, sparkle: 4 };

export function getTheme(id) {
  return THEMES[id] || THEMES.aurora;
}
