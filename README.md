# 手势粒子圣诞树

这是一个用手势控制的粒子圣诞树网页，可以在特斯拉车载浏览器（用车内摄像头）或电脑浏览器（用电脑摄像头）里打开。
默认主题“冰雪极光”：深蓝夜空里流动着绿紫色的极光，圣诞树由半透明的冰晶和六角雪花组成，树顶是一颗发冷光的雪花，“Merry Christmas” 像用手指写在起雾的车窗上。张开手掌，雪花会被风吹散成暴风雪；握拳，冰晶会重新冻结成树，同时闪一下霜光。偶尔还会飘出带结霜边框的照片卡片。

> 🔒 隐私：摄像头画面只在本机浏览器里做手势识别，不录制、不保存，也不上传到任何地方。页面上也写了这句说明。

## 文件结构

```
index.html                 页面入口（放在仓库根目录，可以直接当 GitHub Pages 站点）
css/style.css              界面样式：大按钮、大字、发光标题
js/config.js               ★ 主人可改的配置：主题、照片列表、照片卡片出现的间隔、粒子数量上限
js/themes.js               视觉主题（默认“冰雪极光”，另有“中性”主题），决定颜色、粒子形状、文字、背景
js/main.js                 启动流程、按钮、提示、鼠标/触摸退化控制
js/scene.js                Three.js 粒子圣诞树、雪花、照片卡片、自动调整粒子数量
js/gesture.js              摄像头和 MediaPipe 手势识别（全部在本地运行）
photos/                    ★ 主人自己的照片放这里（然后在 js/config.js 里登记文件名）
assets/placeholders/       内置的圣诞装饰占位图（还没放照片时显示这些）
assets/fonts/              Sacramento 细手写体（OFL 开源授权），离线时用系统手写体后备
vendor/three/              Three.js r170（固定版本，已放进仓库，不依赖 CDN）
vendor/mediapipe/          MediaPipe Tasks Vision 0.10.21 的 JS 和 WASM（固定版本）
models/                    手势识别模型 gesture_recognizer.task
tests/                     自动化验收脚本、测试用手势图片和视频、截图
.nojekyll                  让 GitHub Pages 原样提供所有文件
```

不需要构建步骤。所有路径都是相对路径，所以放在 `https://<用户名>.github.io/xmas-gesture-tree/` 这样的子路径下也能用。

## 手势与状态对应表

| 手势 / 操作 | 识别方式 | 效果 |
|---|---|---|
| ✋ 张开手掌 | MediaPipe 识别为 `Open_Palm`（连续 3 次识别一致才算数） | 粒子**炸开**（冰雪极光主题：被风吹散成暴风雪），状态：散开 |
| ✊ 握拳 | MediaPipe 识别为 `Closed_Fist` | 粒子**聚拢**回圣诞树（冰雪极光主题：重新冻结，闪一下霜光），状态：聚拢 |
| 👋 左右挥手 | 跟踪手掌中心的水平移动速度（画面已做镜像，手往右挥树就往右转） | 树**跟着手旋转**，挥得越快转得越快，松手后慢慢减速；散开和聚拢状态下都可以转 |
| 没有手 | — | 保持当前状态，树缓慢自转 |
| 🖱️ 点击 / 轻触屏幕 | 退化模式，有摄像头时也能用 | 在散开和聚拢之间切换 |
| 🖱️ 拖动 / 手指滑动 | 退化模式，有摄像头时也能用 | 旋转圣诞树 |
| 键盘 空格 / ← → | 电脑上调试用 | 空格切换散开/聚拢，方向键旋转 |

屏幕上的按钮：**全屏**、**散开/聚拢**、**摄像头 开/关**、**小窗预览 开/关**（小窗只在本机显示，帮你确认手有没有被识别到）。


## 本地运行

摄像头只能在 **HTTPS** 或 **localhost** 页面上使用，所以不要直接双击 `index.html`，要起一个本地服务器：

```bash
cd xmas-gesture-tree        # 进入仓库目录
python3 -m http.server 8000
```

然后用 Chrome / Edge / Safari 打开 <http://localhost:8000/>，浏览器问是否允许摄像头时点 **允许**。

- 想不开摄像头，只用鼠标试：<http://localhost:8000/?nocam=1>
- 显示帧率、粒子数和识别调试信息：<http://localhost:8000/?debug=1>
- 用一段视频代替摄像头（测试用）：<http://localhost:8000/?video=tests/media/gestures.mp4>
- 临时换主题：<http://localhost:8000/?theme=neutral>

手机、平板或别的电脑通过局域网 `http://192.168.x.x:8000` 打开时，不算安全地址，摄像头用不了，页面会提示并自动换成触摸控制。要在别的设备上用摄像头，请部署到 GitHub Pages（自带 HTTPS）。

## 换成自己的照片

1. 把照片放进 `photos/` 文件夹，例如 `photos/family.jpg`。
2. 打开 `js/config.js`，在 `photos` 里登记：
   ```js
   photos: [
     'photos/family.jpg',
     { src: 'photos/2024-christmas.jpg', caption: '2024 圣诞' },
   ],
   ```
3. 刷新页面。卡片每 7–13 秒飘出一张（`photoIntervalSec` 可调）。列表为空时显示内置占位图。

照片宽度建议不超过 1600 像素。⚠️ 部署到公开的 GitHub Pages 后，照片任何人都能看到。

## 换主题

在 `js/config.js` 里改 `theme: 'aurora'`（冰雪极光，默认）或 `'neutral'`（中性灰白）。
每个主题在 `js/themes.js` 里是一个对象，可以调整背景和极光颜色、各部分粒子的颜色和形状（圆点 / 六角雪花 / 冰晶 / 方块 / 四芒星）、散开方式（暴风雪 / 星云）、标题文字和字体、照片卡片边框（结霜 / 白色相框）。复制一个主题改个 id，就是新主题。

## 在车里怎么用（2025 款 Model Y，系统 2026.26 及以上）

1. **挂 P 挡**停好车再打开。为了安全只在停车时玩；特斯拉的摄像头和视频类功能一般也只在 P 挡可用。
2. 打开车机浏览器，输入部署好的地址（例如 `https://<用户名>.github.io/xmas-gesture-tree/`）。必须是 **https** 地址。
3. 弹出摄像头权限提示时点 **允许**。如果之前点过拒绝，到浏览器的网站设置里把摄像头改回允许，然后刷新。
4. 点右下角 **⛶ 全屏**。
5. 车内摄像头在后视镜上方。坐在驾驶座或副驾，把手抬到胸前、正对后视镜方向，离摄像头大约 50–80 厘米。右上角小窗能看到识别到的手部骨架（只在本机显示）。晚上请打开车内灯，否则识别不到手。
6. 识别不灵的时候，可以直接点屏幕切换散开/聚拢，拖动旋转。

性能：页面会按屏幕大小和 CPU 核数估一个初始粒子数（最多 24000），之后每秒看一次帧率。低于 45 fps 就减少粒子，还不够就降低渲染分辨率；一直稳定 60 fps 时会慢慢加回去。网址加 `?debug=1` 时左上角会显示当前帧率、粒子数和识别信息，平时不显示。

## 部署到 GitHub Pages

仓库根目录就是站点，没有构建步骤，所有路径都是相对路径，放在 `/xmas-gesture-tree/` 这样的子路径下也能用。仓库里有 `.nojekyll`，GitHub 会原样提供所有文件。

1. 在 GitHub 上新建一个仓库，例如 `xmas-gesture-tree`（免费账号的 Pages 需要公开仓库）。
2. 把这个分支推上去：
   ```bash
   git remote add origin git@github.com:<用户名>/xmas-gesture-tree.git
   git push -u origin <分支名>:main
   ```
3. 在仓库的 **Settings → Pages** 里，Source 选 **Deploy from a branch**，Branch 选 `main`，目录选 `/ (root)`，保存。
4. 等一两分钟，打开 `https://<用户名>.github.io/xmas-gesture-tree/`。

单个文件都小于 GitHub 的 100 MB 限制（最大的是 MediaPipe 的 wasm，约 9.5 MB），整个站点约 30 MB。第一次打开要下载这些文件，之后浏览器会缓存。

## 自动化验收测试

`tests/e2e.mjs` 用 Playwright 驱动本机 Chrome，检查以下几项：

- Chrome 的“假摄像头”播放 `tests/media/gestures.mp4` 合成的手势视频（握拳 → 张开 → 握拳 → 张开挥手），检查三种手势是否都能切换状态；
- 用 `?video=` 把同一段视频直接喂给识别模块，再检查一遍；
- 拒绝摄像头权限后进入退化模式：点击散开/聚拢、拖动旋转、触屏轻触、大按钮；
- 用局域网 http 地址打开时，提示需要 HTTPS；
- 切换主题，以及低帧率时自动减少粒子；
- 控制台没有报错。

```bash
python3 tests/make_gesture_video.py              # 需要 Pillow 和 ffmpeg，生成 /tmp/xmas-gestures.y4m
python3 -m http.server 8765 &                     # 在仓库根目录
mkdir -p /tmp/pw && (cd /tmp/pw && npm i playwright)
LAN_IP=$(ipconfig getifaddr en0) NODE_PATH=/tmp/pw/node_modules node tests/e2e.mjs
```

截图和日志会写到 `tests/screenshots/`。`tests/preview.mjs` 可以快速给某个主题截散开和聚拢两张图。

## 隐私

- 摄像头画面只交给本机浏览器里的 MediaPipe（WebAssembly）识别手部关键点，不录制、不保存，也不发到任何服务器。
- 页面不加载任何第三方统计或 CDN，所有依赖都在仓库里。
- 右上角的小窗预览只在本机屏幕上显示，可以用 **🪟 小窗** 按钮关掉。

## 第三方组件

- [Three.js](https://threejs.org/) r170，MIT 许可（`vendor/three/LICENSE`）
- [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 0.10.21 和 Gesture Recognizer 模型，Apache 2.0 许可（`vendor/mediapipe/NOTICE.md`）
- [Sacramento](https://fonts.google.com/specimen/Sacramento) 字体，SIL Open Font License（`assets/fonts/OFL-Sacramento.txt`）
- 测试图片来自 MediaPipe 官方测试素材（`tests/media/NOTICE.md`）
