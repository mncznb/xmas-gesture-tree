// 视觉主题。一个主题决定：背景、颜色、粒子形状、散开方式、文字、照片卡片样式。
// 在 js/config.js 里改 theme: '主题id' 切换默认主题，也可以用网址参数 ?theme=neutral 临时切换。
//
// 粒子形状可选：'circle' 圆点 | 'hexflake' 六角雪花 | 'crystal' 冰晶 | 'square' 方块 | 'sparkle' 四芒星
//              'heart' 小爱心 | 'bow' 蝴蝶结 | 'bauble' 小圆球（带高光）
// 散开方式 scatter.style：'blizzard' 被风吹散成暴风雪 | 'nebula' 散成缓慢旋转的星云

export const THEMES = {
  // ❄️ 冰雪极光（原来的纯冰雪配色）。网址加 ?theme=ice 或 ?theme=aurora 切回来。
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

// 🌸 樱粉冰雪（默认）：在冰雪极光的基础上加粉色点缀、粉白光带、粉紫极光和树下的小白兔。
// 只改颜色和点缀，散开 / 聚拢 / 律动的手感和冰雪极光完全一样。
const A = THEMES.aurora;
THEMES.blossom = {
  ...A,
  id: 'blossom',
  name: '樱粉冰雪',
  background: {
    ...A.background,
    // 第二条极光带换成粉紫色，和绿色极光叠在一起，画面暖一点
    aurora: { colorA: '#3dffb0', colorB: '#a45cff', colorC: '#ff8fc8', intensity: 0.85, speed: 0.06 },
  },
  particles: {
    ...A.particles,
    // 树身：冰雪白 / 淡蓝为主，约 30% 换成柔和的粉色（樱花粉、玫瑰粉、淡粉），不用荧光粉
    body: [
      { color: '#e2f4ff', weight: 3.6, shape: 'crystal' },
      { color: '#a9e6ff', weight: 3, shape: 'crystal' },
      { color: '#6fc3ff', weight: 1.6, shape: 'hexflake' },
      { color: '#f4fbff', weight: 1.6, shape: 'hexflake' },
      { color: '#c7b8ff', weight: 0.6, shape: 'crystal' },
      { color: '#ff9fc3', weight: 1.9, shape: 'crystal' },  // 樱花粉
      { color: '#ee6f9f', weight: 1.2, shape: 'hexflake' }, // 玫瑰粉
      { color: '#ffc3da', weight: 1.5, shape: 'crystal' },  // 淡粉
    ],
    // 螺旋光带：沿着光带粉白渐变（gradient 两个颜色之间来回过渡）
    garland: [{ color: '#f4fbff', weight: 1, shape: 'sparkle' }],
    garlandGradient: ['#f4fbff', '#ff9cc4'],
    ornament: [
      { color: '#7ef9d0', weight: 1, shape: 'hexflake' },
      { color: '#ffb0d0', weight: 1, shape: 'hexflake' },
      { color: '#e8fbff', weight: 1, shape: 'crystal' },
    ],
    // 粉色小挂饰：会呼吸、跟着音乐闪。count 是数量，大小单位和树身粒子一样
    charms: {
      count: 60,
      items: [
        { color: '#ffa6c9', weight: 3, shape: 'bauble', size: 2.3 }, // 粉色小球
        { color: '#ffc4dc', weight: 2, shape: 'heart', size: 2.4 },  // 小爱心
        { color: '#f58db4', weight: 1.5, shape: 'bow', size: 2.8 },  // 小蝴蝶结
      ],
    },
    topStar: { ...A.particles.topStar, halo: '#ff9ccb' }, // 树顶雪花带一点粉色光晕
  },
  // 树下的小白兔（原创造型）。count 0 = 不要兔子
  bunnies: { count: 3, fur: '#f7f9ff', pink: '#ffa9c8', nose: '#ff7fa8', eye: '#2a2440' },
};

// 别名：?theme=ice 回到原来的纯冰雪配色
const ALIASES = { ice: 'aurora', pink: 'blossom' };

export const SHAPE_IDS = { circle: 0, hexflake: 1, crystal: 2, square: 3, sparkle: 4, heart: 5, bow: 6, bauble: 7 };

export function getTheme(id) {
  return THEMES[ALIASES[id] || id] || THEMES.blossom;
}
