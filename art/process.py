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
# 第二关（G3）：水趺云水纹、龙鳞、九宫盘天盘、铜牌
def bronzed(name, size, keep=0.25, gain=1.25):
    """AI 出的锈铜偏青灰：按明暗套一条暖铜色阶（暗处褐、亮处金），保留一点原图的锈色，和第一关的铜件同一个调子"""
    im = Image.open(os.path.join(raw, name + '.png')).convert('RGB').resize(size, Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255.0
    lum = np.clip((0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]) * gain, 0, 1)
    stops = np.array([0.0, 0.35, 0.7, 1.0])
    cols = np.array([[22, 14, 8], [96, 62, 32], [176, 128, 66], [240, 200, 128]], np.float32) / 255.0
    tint = np.stack([np.interp(lum, stops, cols[:, c]) for c in range(3)], axis=-1)
    out = tint * (1 - keep) + a * keep
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(os.path.join(out_dir, name + '.webp'), quality=88)
    print(name, 'bronzed', size)

out_dir = out
bronzed('l2_shuifu', (1024, 1024), gain=1.6)
bronzed('l2_dragon', (1024, 1024), gain=2.1)
medallion('l2_jiugong', 1024)
plain('l2_plaque', (512, 512))

def seamless_h(name, size, overlap=0.12, q=88, gain=None):
    # 左右接成一圈：把右端一截渐变叠到左端，再裁掉右端（环面绕一周要无缝）
    from PIL import Image as _I
    im = Image.open(os.path.join(raw, name + '.png')).convert('RGB')
    w, h = im.size
    o = int(w * overlap)
    base = im.crop((0, 0, w - o, h))
    tail = im.crop((w - o, 0, w, h))
    mask = _I.linear_gradient('L').rotate(90, expand=True).resize((o, h))
    head = base.crop((0, 0, o, h))
    base.paste(_I.composite(head, tail, mask), (0, 0))
    base = base.resize(size, Image.LANCZOS)
    if gain:
        # 和 bronzed() 同一条暖铜色阶
        a = np.asarray(base).astype(np.float32) / 255.0
        lum = np.clip((0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]) * gain, 0, 1)
        stops = np.array([0.0, 0.35, 0.7, 1.0])
        cols = np.array([[22, 14, 8], [96, 62, 32], [176, 128, 66], [240, 200, 128]], np.float32) / 255.0
        tint = np.stack([np.interp(lum, stops, cols[:, c]) for c in range(3)], axis=-1)
        base = Image.fromarray((np.clip(tint * 0.75 + a * 0.25, 0, 1) * 255).astype(np.uint8))
    base.save(os.path.join(out, name + '.webp'), quality=q)
    print(name, base.size)

seamless_h('l2_band', (1024, 256), gain=2.0)
plain('l2_jade', (1024, 1024))
# 第三关（G3）：木阁楹柱、枢轮水斗、庖羲砚屏、卦轮雷纹带
plain('l3_pillar', (1024, 1024))
plain('l3_bucket', (1024, 1024))
plain('l3_inkscreen', (1024, 1024))
bronzed('l3_drum', (1024, 1024), gain=1.7)

# 联络图，方便肉眼过一遍
names = ['zhuque', 'qinglong', 'baihu', 'xuanwu', 'wood', 'bronze', 'table', 'paper', 'carving']
sheet = Image.new('RGB', (5 * 400, 2 * 400 + 500), (20, 20, 20))
for i, n in enumerate(names):
    im = Image.open(os.path.join(out, n + '.webp')).resize((400, 400))
    sheet.paste(im, ((i % 5) * 400, (i // 5) * 400))
room = Image.open(os.path.join(out, 'room.webp')).resize((1000, 500))
sheet.paste(room, (0, 800))
sheet.save(sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, 'sheet.jpg'), quality=85)
