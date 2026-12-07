"""程序化生成信笺用的宣纸底纹 → ../public/tex/paper.webp。
手工纸的三样特征：帘纹（细密横纹 + 稀疏竖向帘线）、短纤维、匀净的絮状深浅。不依赖出图服务器。"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

N = 1024
rng = np.random.default_rng(7)
here = os.path.dirname(os.path.abspath(__file__))


fx = np.fft.fftfreq(N)[None, :]
fy = np.fft.fftfreq(N)[:, None]


def blurred_noise(sigma, amp):
    """浮点高斯模糊（走频域）。用 8 位图模糊再归一化会放大量化台阶，出一块块的色斑。"""
    a = rng.normal(0, 1, (N, N))
    k = np.exp(-2 * (np.pi * sigma) ** 2 * (fx ** 2 + fy ** 2))
    b = np.fft.ifft2(np.fft.fft2(a) * k).real.astype(np.float32)
    b = (b - b.mean()) / (b.std() + 1e-6)
    return b * amp


lum = np.zeros((N, N), np.float32)
lum += blurred_noise(90, 3.2)   # 大块的深浅
lum += blurred_noise(22, 2.2)   # 絮
lum += blurred_noise(5, 1.3)
lum += rng.normal(0, 1.6, (N, N))  # 纸面的细颗粒

# 帘纹：每 5px 一道极淡的横纹，再加每 ~118px 一道竖向帘线
yy, xx = np.mgrid[0:N, 0:N]
lum += np.sin(yy / 5.0 * 2 * np.pi + blurred_noise(40, 0.6)) * 1.25
chain = np.exp(-(((xx + 31) % 118) - 59.0) ** 2 / 5.0)
lum -= chain * 2.4

# 纤维：短而细，深浅各半，方向略偏横
fib = Image.new('L', (N, N), 128)
d = ImageDraw.Draw(fib)
for _ in range(5200):
    x, y = rng.uniform(0, N, 2)
    ang = rng.normal(0, 0.9)
    ln = rng.uniform(8, 46)
    bend = rng.normal(0, 0.35)
    pts = []
    for t in np.linspace(0, 1, 6):
        a = ang + bend * t
        pts.append((x + np.cos(a) * ln * t, y + np.sin(a) * ln * t))
    v = 128 + int(rng.choice([-1, 1]) * rng.uniform(10, 34))
    d.line(pts, fill=v, width=1)
fib = np.asarray(fib.filter(ImageFilter.GaussianBlur(0.6))).astype(np.float32) - 128
lum += fib * 0.2

# 四边略深，像被手摩挲过
ex = np.minimum(xx, N - 1 - xx) / N
ey = np.minimum(yy, N - 1 - yy) / N
edge = np.clip(1 - np.minimum(ex, ey) / 0.09, 0, 1) ** 2
lum -= edge * 7

base = np.array([233, 221, 194], np.float32)
img = base[None, None, :] + lum[:, :, None] * np.array([1.0, 1.0, 1.15], np.float32)
# 深处偏暖
warm = np.clip(-lum / 12, 0, 1)[:, :, None]
img += warm * np.array([2, -1, -6], np.float32)

# 零星的霉点
for _ in range(26):
    x, y = rng.uniform(0, N, 2)
    r = rng.uniform(1.2, 3.6)
    m = np.exp(-((xx - x) ** 2 + (yy - y) ** 2) / (2 * r * r))[:, :, None]
    img -= m * np.array([26, 34, 46], np.float32) * rng.uniform(0.35, 1)

out = os.path.join(here, '..', 'public', 'tex', 'paper.webp')
Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(out, quality=92)
print('paper', out)
