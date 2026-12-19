# 把你的照片放在这里

1. 把照片（jpg / png / webp）复制到这个 `photos/` 文件夹，比如 `photos/family.jpg`。
2. 打开 `js/config.js`，在 `photos: [ ... ]` 里加一行：
   ```js
   photos: [
     'photos/family.jpg',
     { src: 'photos/2024-christmas.jpg', caption: '2024 圣诞' },
   ],
   ```
3. 保存后刷新网页。列表为空时会显示内置的圣诞装饰占位图（在 `assets/placeholders/`）。

提示：照片宽度建议不超过 1600 像素，车机打开更快。文件名尽量用英文和数字，不要有空格。
⚠️ 如果仓库是公开的（GitHub Pages 免费版需要公开仓库），放进来的照片任何人都能看到。
