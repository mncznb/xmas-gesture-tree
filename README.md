# 手势粒子圣诞树

这是一个用手势控制的粒子圣诞树网页，可以在特斯拉车载浏览器（用车内摄像头）或电脑浏览器（用电脑摄像头）里打开。
默认主题“冰雪极光”：深蓝夜空里流动着绿紫色的极光，圣诞树由半透明的冰晶和六角雪花组成，树顶是一颗发冷光的雪花，“Merry Christmas” 像用手指写在起雾的车窗上。张开手掌，雪花会被风吹散成暴风雪；握拳，冰晶会重新冻结成树，同时闪一下霜光。偶尔还会飘出带结霜边框的照片卡片。

聚拢时圣诞树占屏幕高度约 78%（16:9 横屏的车机和电脑上），标题放在最上面，按钮是左下、右下角的半透明小胶囊（手指点击区域不小于 44px），都不挡树。照片卡片会自动挑树两侧的空地出现，不压树、不压按钮，两张卡片也不互相重叠。

还可以**跟着音乐动**：点 🎵 用麦克风听车里正在放的歌（比如在 Spotify 里放 *All I Want for Christmas Is You*），或者点 🔔 放内置的 *Jingle Bells*。雪花会跟着音量变亮、闪得更快，树跟着低音轻轻脉动，低音重拍时树顶雪花闪一下。

> 🔒 隐私：摄像头画面和麦克风声音都只在本机浏览器里实时分析，不录制、不录音、不保存，也不上传到任何地方。页面底部也写了这句说明（几秒后淡出，点左下角 ❔ 再显示）。

## 文件结构

```
index.html                 页面入口（放在仓库根目录，可以直接当 GitHub Pages 站点）
css/style.css              界面样式：半透明小胶囊按钮、发光标题
js/config.js               ★ 主人可改的配置：主题、照片列表、照片卡片出现的间隔、粒子数量上限
js/themes.js               视觉主题（默认“樱粉冰雪”，另有纯“冰雪极光”和“中性”），决定颜色、粒子形状、文字、背景
js/bunnies.js              树下的小白兔（原创造型，用 Three.js 小球拼成）：蹦跳、抖耳朵、散开时躲起来
js/main.js                 启动流程、按钮、提示、鼠标/触摸退化控制
js/scene.js                Three.js 粒子圣诞树、雪花、照片卡片、自动调整粒子数量
js/gesture.js              摄像头和 MediaPipe 手势识别（全部在本地运行）
js/audio.js                音乐律动：Web Audio AnalyserNode 分析麦克风或内置音乐的音量和低音节拍
js/photo-lock.js           🔒 加密照片：用密码在本机解密 photos/enc/ 里的照片（WebCrypto）
tools/encrypt-photos.mjs   本地加密照片的脚本（只用 Node 自带模块）
assets/music/              内置背景音乐 jingle-bells.mp3（公有领域，来源见下文“内置音乐的来源和许可”）
photos/enc/                🔒 加密后的全家福（*.bin 密文 + manifest.json），仓库里只有这些，没有明文照片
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

屏幕上的按钮：
- 左下角：**🎵 跟着音乐动**（麦克风律动 开/关）、**🔔 播放音乐 / ⏸ 暂停音乐**（内置音乐）、**❔**（再显示一会儿操作提示和隐私说明，它们开头显示约 10 秒后自动淡出），下面是当前状态和手势提示；
- 右下角（2×2 小胶囊）：**散开/聚拢**、**摄像头 开/关**、**小窗预览 开/关**（小窗只在本机显示，帮你确认手有没有被识别到）、**全屏**。

## 跟着音乐动

| 按钮 | 声音从哪来 | 说明 |
|---|---|---|
| 🎵 跟着音乐动 | 麦克风 | 用车机或电脑的麦克风听车里正在放的音乐。第一次点会请求麦克风权限，点**允许**。只在本机内存里做频谱分析（音量和 40–160 Hz 低音），**不录音、不保存、不上传**，也不会从喇叭放出来。再点一次关闭。和摄像头手势识别可以同时开。 |
| 🔔 播放音乐 | 内置的 `assets/music/jingle-bells.mp3` | 浏览器要求点了才能播放，所以默认不自动播放；音量 50%（`js/config.js` 的 `musicVolume` 可改），循环播放，再点一次暂停。律动直接分析这首音乐，不需要麦克风。 |

两个可以同时开。效果：音量越大雪花越亮、闪得越快，树随低音轻微胀缩，检测到低音重拍时树顶雪花闪一下，飘落的雪也跟着变亮。音量是自动归一化的，车里开大声或小声都能动起来。

为什么不直接内置 Mariah Carey 的 *All I Want for Christmas Is You*：这首歌有版权，不能放进公开的 GitHub 仓库，所以用麦克风去“听”车里 Spotify 等正在放的这首歌。

麦克风被拒绝、找不到麦克风或者不是 HTTPS 地址时，页面会给出中文提示，手势、触摸和内置音乐都不受影响。想重新允许，到浏览器的网站设置里把麦克风改回允许，然后刷新。车机浏览器如果不提供麦克风，就用 🔔 内置音乐。

### 内置音乐的来源和许可

- 曲目：**Jingle Bells**（James Lord Pierpont 作曲，1857 年，作者 1893 年去世，早已进入公有领域）
- 录音：美国空军中美洲乐队（United States Air Force Band of Mid-America）的 Starlifter 和 Roots in Blue 乐团演奏，2020 年专辑 *The Spirit of the Season* 第 3 首；编曲 SSgt Tim Davis、SrA David Duneman，混音母带 SSgt Tim Davis
- 许可：**公有领域**。编曲、演奏、录音、混音都是美国空军军人的职务作品（美国联邦政府作品不受版权保护），Wikimedia Commons 标注为 `PD-USGov-Military-Air Force`，作曲标注为 `PD-old-auto-expired`
- 来源：Wikimedia Commons <https://commons.wikimedia.org/wiki/File:Jingle_Bells_(2020)_-_Starlifter_and_Roots_in_Blue_-_United_States_Air_Force_Band_of_Mid-America.mp3>，原始出处是美国空军乐队公有领域音乐页面 <https://www.music.af.mil/Multimedia/Music/Public-Domain-Music/>
- 处理：原文件 3.3 MB（192 kbps），去掉封面图和元数据后重新编码成 128 kbps MP3，现在 2.1 MB，时长 2 分 13 秒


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
- 回到原来的纯冰雪配色（没有粉色和兔子）：<http://localhost:8000/?theme=ice>
- 临时换主题：<http://localhost:8000/?theme=neutral>

手机、平板或别的电脑通过局域网 `http://192.168.x.x:8000` 打开时，不算安全地址，摄像头用不了，页面会提示并自动换成触摸控制。要在别的设备上用摄像头，请部署到 GitHub Pages（自带 HTTPS）。

## 换成自己的照片

照片有家人正脸，仓库又是公开的，所以请用下面的 **🔒 加密的全家福照片**。没解锁或没有加密照片时，卡片显示内置的圣诞装饰占位图（`assets/placeholders/`）。卡片每 7–13 秒飘出一张（`js/config.js` 的 `photoIntervalSec` 可调），同一时间最多两张。

## 🔒 加密的全家福照片

仓库是公开的，所以照片**只以加密后的形式**放进仓库（`photos/enc/*.bin`），网页上输入密码才能看到：

- 左上角有一个小小的 **🔒 照片**。点开输入密码 → 照片在本机浏览器里用 WebCrypto 解密，变成照片卡片飘出来。
- 密码对了，这台设备会记住（在 localStorage 里存的是由密码算出来的解密密钥，不是密码本身），下次打开自动解锁，按钮变成 **🔓 照片**。
- 想让这台设备忘掉：点 **🔓 照片 → 🔒 锁上（忘记密码）**，就换回内置占位图。
- 密码错了会温和地提示再试一次。没解锁时照常显示占位图。
- 加密方式：每张照片随机 salt，PBKDF2-SHA256 迭代 1,000,000 次派生 AES-256-GCM 密钥，每张随机 iv。`manifest.json` 里只有文件名、salt、iv、迭代次数和图片说明。
- 解密需要 HTTPS 或 localhost（GitHub Pages 是 HTTPS，没问题）。

> ⚠️ 明文照片绝对不要放进仓库。`.gitignore` 已经忽略了 `photos/` 下的 jpg/png/webp/heic 等图片；原图请放在仓库外面（比如桌面上的文件夹）。
> 密码也不要写进任何文件、提交信息或截图里。提交前可以用 `git grep <密码>` 和 `git log -p | grep <密码>` 检查一下。

### 加照片

照片放在仓库外，在仓库根目录运行（需要 macOS，用自带的 `sips` 缩图；Node 18 以上，不用装任何 npm 包）：

```bash
node tools/encrypt-photos.mjs --append "/路径/新照片.jpg=说明文字"
```

运行时会提示输入密码（不显示），**必须和现在的密码一样**，脚本会先拿已有照片验证一下，不一样就停下来。
`=` 后面是卡片下方的说明文字，可以不写。脚本会把照片缩到长边约 1600 像素、压到 400 KB 以内、去掉 EXIF/GPS 等信息，然后加密成 `photos/enc/photo-NN.bin`，并更新 `manifest.json`。缩图的中间文件放在系统临时目录，用完就删。

然后提交 `photos/enc/` 下的新文件，推上去即可。

### 换密码 / 重新整理照片

不加 `--append`，把**所有**要显示的照片一起重新加密一遍（会删掉 `photos/enc/` 里旧的 `.bin`，重写 `manifest.json`）：

```bash
node tools/encrypt-photos.mjs "/路径/照片1.jpg=说明1" "/路径/照片2.jpg=说明2" "/路径/照片3.jpg=说明3"
```

会让你输两遍新密码。也可以用环境变量 `PHOTO_PASSWORD` 传密码（适合脚本里用），但不要把密码直接写在命令行参数里。
换密码后，之前记住旧密码的设备打开时会发现密钥不对，自动回到锁着的状态，输入新密码即可。

### 不加密的照片（不推荐公开仓库用）

`js/config.js` 的 `photos` 列表仍然可以登记普通图片，但它们会被所有人看到，而且 `.gitignore` 会挡住 `photos/` 下的图片文件。家人照片请用上面的加密方式。

## 换主题

在 `js/config.js` 里改 `theme`：

- `'blossom'` 樱粉冰雪（默认）：冰雪白和淡蓝为主，约 30% 的粒子是樱花粉 / 玫瑰粉 / 淡粉，树上挂着会呼吸、跟着音乐闪的粉色小球、小爱心和小蝴蝶结，光带粉白渐变，树顶雪花带粉色光晕，天上多一条粉紫色极光，树脚下有 3 只小白兔。
- `'ice'`（或 `'aurora'`）：原来的纯冰雪极光配色，没有粉色点缀和兔子。
- `'neutral'`：中性灰白。

也可以不改文件，在网址后面加 `?theme=ice` 临时切换。

每个主题在 `js/themes.js` 里是一个对象，可以调整背景和极光颜色、各部分粒子的颜色和形状（圆点 / 六角雪花 / 冰晶 / 方块 / 四芒星 / 爱心 / 蝴蝶结 / 小圆球）、粉色挂饰（`particles.charms`）、光带渐变（`particles.garlandGradient`）、小白兔（`bunnies.count`，0 = 不要兔子）、散开方式（暴风雪 / 星云）、标题文字和字体、照片卡片边框（结霜 / 白色相框）。复制一个主题改个 id，就是新主题。

小白兔会自动找地方坐：不挡树身、不压按钮和标题，照片卡片也会绕开它们；竖屏放不下 3 只时会少放一只。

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

单个文件都小于 GitHub 的 100 MB 限制（最大的是 MediaPipe 的 wasm，约 9.5 MB），整个站点约 32 MB。内置音乐 2.1 MB，只有点 🔔 才会下载（`preload="none"`）。第一次打开要下载这些文件，之后浏览器会缓存。

## 自动化验收测试

`tests/e2e.mjs` 用 Playwright 驱动本机 Chrome，检查以下几项：

- Chrome 的“假摄像头”播放 `tests/media/gestures.mp4` 合成的手势视频（握拳 → 张开 → 握拳 → 张开挥手），检查三种手势是否都能切换状态；
- 用 `?video=` 把同一段视频直接喂给识别模块，再检查一遍；
- 拒绝摄像头权限后进入退化模式：点击散开/聚拢、拖动旋转、触屏轻触、大按钮；
- 用局域网 http 地址打开时，提示需要 HTTPS；
- 切换主题，以及低帧率时自动减少粒子；
- 大树布局：1920×1080、1600×900、1280×720、1440×900 下聚拢的树高占屏幕 75–80%，标题、左右按钮列和底部说明都不和树重叠，并截图 `big-tree-gathered-16x9.jpg`；
- 音乐律动：假麦克风播放测试节拍（120 BPM 底鼓 + 铃声，脚本自己合成），检查检测到重拍、画面平均亮度明显变高；摄像头手势识别时同时开麦克风；麦克风被拒绝时有中文提示；
- 内置音乐：默认不自动播放，点按钮后播放、音量 0.5、律动跟着音乐变亮、可以暂停；
- 加密照片：用**测试密码**把测试图片 `tests/media/fist.jpg` 加密，拦截请求替换掉 `photos/enc/`（不碰真实照片），检查：输错密码有温和提示、输对能解出和原图一模一样的字节并显示成卡片、localStorage 里没有密码、刷新后自动解锁、锁上后清掉密钥、在密码框打字不触发快捷键；
- 小白兔：每种屏幕下至少 2 只在画面里，不挡树身、不压按钮和标题，照片卡片的落点也不压兔子（家和躲藏处都算）；
- 樱粉主题：粉色粒子约占 25–35%，有粉色挂饰，画面里看得到粉色，兔子画出来了，散开时兔子蹦开躲起来、聚拢时回来，粉色挂饰跟着音乐闪；`?theme=ice` 回到纯冰雪（没有粉色和兔子）。在 1920×1200 下截聚拢、散开、音乐律动、兔子特写四张图（`SHOT_DIR=/tmp` 可以改输出目录）；
- 控制台没有报错。

只想跑其中几项时：`ONLY=testBlossom,testLayout`（函数名，逗号分隔）。

说明：有的 macOS 环境里（运行测试的程序没有系统麦克风权限），Chrome 的假麦克风 `getUserMedia` 会一直卡住不返回。测试脚本这时会等 3 秒，然后改用页面里合成的同款节拍音频流（拒绝测试则模拟 `NotAllowedError`），后面的 Web Audio 分析链路照样完整测到。日志里会写明用的是 `chrome-fake-device` 还是 `synthetic`。

```bash
python3 tests/make_gesture_video.py              # 需要 Pillow 和 ffmpeg，生成 /tmp/xmas-gestures.y4m
python3 -m http.server 8765 &                     # 在仓库根目录
mkdir -p /tmp/pw && (cd /tmp/pw && npm i playwright)
LAN_IP=$(ipconfig getifaddr en0) NODE_PATH=/tmp/pw/node_modules node tests/e2e.mjs
```

截图和日志会写到 `tests/screenshots/`。`tests/preview.mjs` 可以快速给某个主题截散开和聚拢两张图。

## 隐私

- 摄像头画面只交给本机浏览器里的 MediaPipe（WebAssembly）识别手部关键点，不录制、不保存，也不发到任何服务器。
- 麦克风（只有点了 🎵 才会打开）的声音只交给本机浏览器的 Web Audio 分析器算音量和低音，不录音、不保存、不上传，也不会从喇叭放出来。
- 页面不加载任何第三方统计或 CDN，所有依赖都在仓库里。
- 全家福照片只以加密形式放在仓库里，解密只在本机浏览器里进行；密码和照片都不会发到任何服务器。
- 右上角的小窗预览只在本机屏幕上显示，可以用 **🪟 小窗** 按钮关掉。

## 第三方组件

- [Three.js](https://threejs.org/) r170，MIT 许可（`vendor/three/LICENSE`）
- [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 0.10.21 和 Gesture Recognizer 模型，Apache 2.0 许可（`vendor/mediapipe/NOTICE.md`）
- [Sacramento](https://fonts.google.com/specimen/Sacramento) 字体，SIL Open Font License（`assets/fonts/OFL-Sacramento.txt`）
- 测试图片来自 MediaPipe 官方测试素材（`tests/media/NOTICE.md`）
- 内置音乐 *Jingle Bells*，美国空军中美洲乐队演奏，公有领域（见上文“内置音乐的来源和许可”）
