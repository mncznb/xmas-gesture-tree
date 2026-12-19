"""生成测试用"假摄像头"视频：握拳 → 张开 → 握拳 → 张开并左右挥手。
用法：python3 tests/make_gesture_video.py   （需要 Pillow 和 ffmpeg）
输出：tests/media/gestures.mp4（提交到仓库）和 /tmp/xmas-gestures.y4m（给 Chrome 假摄像头用）
"""
import math, subprocess, sys, os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
W, H, FPS = 640, 480, 15
palm = Image.open(os.path.join(HERE, 'media/open_palm.jpg')).convert('RGB')
fist = Image.open(os.path.join(HERE, 'media/fist.jpg')).convert('RGB')

def fit(img, h):
    return img.resize((round(img.width * h / img.height), h), Image.LANCZOS)
palm, fist = fit(palm, 330), fit(fist, 330)

# (秒数, 图片, 是否挥手)
SEGMENTS = [(4, fist, False), (4, palm, False), (4, fist, False), (6, palm, True)]

def frames():
    for dur, img, wave in SEGMENTS:
        n = dur * FPS
        for i in range(n):
            t = i / FPS
            bg = Image.new('RGB', (W, H), (238, 236, 232))
            cx = W / 2
            if wave:
                cx = W / 2 + math.sin(t * 2 * math.pi / 1.4) * 150
            x = int(cx - img.width / 2)
            y = int(H / 2 - img.height / 2)
            bg.paste(img, (x, y))
            yield bg.tobytes()

def encode(args):
    p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
                          '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-'] + args, stdin=subprocess.PIPE)
    for f in frames():
        p.stdin.write(f)
    p.stdin.close()
    if p.wait() != 0:
        sys.exit('ffmpeg failed')

encode(['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '28', os.path.join(HERE, 'media/gestures.mp4')])
encode(['-pix_fmt', 'yuv420p', '/tmp/xmas-gestures.y4m'])
print('ok', sum(s[0] for s in SEGMENTS), 'seconds')
