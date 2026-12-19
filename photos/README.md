# 照片

家人照片**不要以明文放在这里**——仓库是公开的。`.gitignore` 会忽略这个文件夹下的 jpg / png / webp / heic 等图片。

加密后的照片在 `photos/enc/`（`*.bin` 密文 + `manifest.json`），网页上点左上角 **🔒 照片** 输入密码才能看到。

加照片、换密码的方法见仓库根目录 README 的“🔒 加密的全家福照片”一节，简单说：

```bash
# 原图放在仓库外面，在仓库根目录运行；会提示输入密码
node tools/encrypt-photos.mjs --append "/路径/新照片.jpg=说明文字"
```
