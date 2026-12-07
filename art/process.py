"""raw/*.png → ../public/tex/*.webp。圆形浮雕按非黑区域裁成正方并把圆外抹成纯黑。"""
import sys, os
import numpy as np
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
raw = os.path.join(here, 'raw')
out = os.path.join(here, '..', 'public', 'tex')
os.makedirs(out, exist_ok=True)

def medallion(name, size=768):
    im = Image.open(os.path.join(raw, name + '.png')).convert('RGB')
    a = np.asarray(im).astype(np.float32)
    lum = a.max(axis=2)
    ys, xs = np.where(lum > 28)
    x0, x1 = np.percentile(xs, [0.2, 99.8])
    y0, y1 = np.percentile(ys, [0.2, 99.8])
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    r = max(x1 - x0, y1 - y0) / 2 * 0.985
    box = [int(cx - r), int(cy - r), int(cx + r), int(cy + r)]
    im = im.crop(box).resize((size, size), Image.LANCZOS)
    im.save(os.path.join(out, name + '.webp'), quality=90)
    print(name, 'disc', box)

def plain(name, size, q=88):
    im = Image.open(os.path.join(raw, name + '.png')).convert('RGB')
    if size:
        im = im.resize(size, Image.LANCZOS)
    im.save(os.path.join(out, name + '.webp'), quality=q)
    print(name, im.size)

for n in ['zhuque', 'qinglong', 'baihu', 'xuanwu']:
    medallion(n)
plain('wood', (1024, 1024))
plain('bronze', (1024, 1024))
plain('table', (2048, 2048), 84)
plain('room', (2048, 1024), 82)
# paper.webp 不走这里：由 paper.py 程序化生成（帘纹 + 短纤维），见该文件
plain('carving', (1024, 1024))

# 联络图，方便肉眼过一遍
names = ['zhuque', 'qinglong', 'baihu', 'xuanwu', 'wood', 'bronze', 'table', 'paper', 'carving']
sheet = Image.new('RGB', (5 * 400, 2 * 400 + 500), (20, 20, 20))
for i, n in enumerate(names):
    im = Image.open(os.path.join(out, n + '.webp')).resize((400, 400))
    sheet.paste(im, ((i % 5) * 400, (i // 5) * 400))
room = Image.open(os.path.join(out, 'room.webp')).resize((1000, 500))
sheet.paste(room, (0, 800))
sheet.save(sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, 'sheet.jpg'), quality=85)
