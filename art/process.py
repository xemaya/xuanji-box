"""raw/*.png → ../public/tex/*.webp。圆形浮雕按非黑区域裁成正方并把圆外抹成纯黑。

用法：
  python3 art/process.py                  处理 raw/ 里有原图、且原图比成品新的那几张
  python3 art/process.py l3_pillar l3_drum  只处理点名的几张（原图必须在）
  python3 art/process.py --force          有原图的全部重做（会覆盖 public/tex/ 里已入库的成品）
  python3 art/process.py --sheet out.jpg  联络图写到别处（默认 art/sheet.jpg）

raw/ 不入库：干净的仓库里一张原图都没有，什么也不会被覆盖。
朱雀（zhuque）的原图当初是单独出的，prompts.tsv 里没有它这一行，重出要自己补提示词。
需要 Pillow 和 numpy（pip install pillow numpy）。
"""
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

# paper.webp 不走这里：由 paper.py 程序化生成（帘纹 + 短纤维），见该文件
# 第二关（G3）：水趺云水纹、龙鳞、九宫盘天盘、铜牌
def cropped(name, size, m=0.14, q=88):
    # AI 图四边常带一道框：裁掉边再缩放，平铺时才不见框线
    im = Image.open(os.path.join(raw, name + '.png')).convert('RGB')
    w, h = im.size
    im = im.crop((int(w * m), int(h * m), int(w * (1 - m)), int(h * (1 - m)))).resize(size, Image.LANCZOS)
    im.save(os.path.join(out, name + '.webp'), 'WEBP', quality=q)
    print(name, 'cropped', size)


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

# 每张贴图怎么处理。新贴图加在这里
JOBS = {
    'zhuque': lambda: medallion('zhuque'),
    'qinglong': lambda: medallion('qinglong'),
    'baihu': lambda: medallion('baihu'),
    'xuanwu': lambda: medallion('xuanwu'),
    'wood': lambda: plain('wood', (1024, 1024)),
    'bronze': lambda: plain('bronze', (1024, 1024)),
    'table': lambda: plain('table', (2048, 2048), 84),
    'room': lambda: plain('room', (2048, 1024), 82),
    'carving': lambda: plain('carving', (1024, 1024)),
    # 第二关（G3）：水趺云水纹、龙鳞、九宫盘天盘、铜牌、环带、玉
    'l2_shuifu': lambda: bronzed('l2_shuifu', (1024, 1024), gain=1.6),
    'l2_dragon': lambda: bronzed('l2_dragon', (1024, 1024), gain=2.1),
    'l2_jiugong': lambda: medallion('l2_jiugong', 1024),
    'l2_plaque': lambda: plain('l2_plaque', (512, 512)),
    'l2_band': lambda: seamless_h('l2_band', (1024, 256), gain=2.0),
    'l2_jade': lambda: plain('l2_jade', (1024, 1024)),
    # 第三关（G3）：木阁楹柱、枢轮水斗、庖羲砚屏、卦轮雷纹带
    'l3_pillar': lambda: plain('l3_pillar', (1024, 1024)),
    'l3_bucket': lambda: plain('l3_bucket', (1024, 1024)),
    'l3_inkscreen': lambda: plain('l3_inkscreen', (1024, 1024)),
    'l3_drum': lambda: bronzed('l3_drum', (1024, 1024), gain=1.7),
    # 第四关（G3）：赤质旧漆、车厢云纹板、车场石板、轮毂
    'l4_lacquer': lambda: cropped('l4_lacquer', (1024, 1024)),
    'l4_panel': lambda: plain('l4_panel', (1024, 1024)),
    'l4_stone': lambda: plain('l4_stone', (1024, 1024)),
    'l4_wheel': lambda: medallion('l4_wheel', 1024),
    'l4_oldlac': lambda: cropped('l4_oldlac', (1024, 1024)),
    'l4_sand': lambda: cropped('l4_sand', (1024, 1024), 0.08),
    'l4_plinth': lambda: seamless_h('l4_plinth', (1024, 256)),
    'l4_bronze': lambda: cropped('l4_bronze', (1024, 1024), 0.08),
}

args = sys.argv[1:]
force = '--force' in args
sheet_path = os.path.join(here, 'sheet.jpg')
if '--sheet' in args:
    i = args.index('--sheet')
    sheet_path = args[i + 1]
    del args[i:i + 2]
named = [a for a in args if not a.startswith('--')]
unknown = [n for n in named if n not in JOBS]
if unknown:
    sys.exit(f'不认识：{" ".join(unknown)}。能处理的：{" ".join(JOBS)}')

for name in named or JOBS:
    src = os.path.join(raw, name + '.png')
    dst = os.path.join(out, name + '.webp')
    if not os.path.exists(src):
        if named:
            sys.exit(f'{name}：没有原图 {os.path.relpath(src)}（先跑 art/gen.sh）')
        print(f'skip {name}：没有原图，保留 public/tex 里的成品')
        continue
    if not named and not force and os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
        print(f'skip {name}：成品比原图新（--force 强制重做）')
        continue
    JOBS[name]()

# 联络图，方便肉眼过一遍
names = ['zhuque', 'qinglong', 'baihu', 'xuanwu', 'wood', 'bronze', 'table', 'paper', 'carving']
sheet = Image.new('RGB', (5 * 400, 2 * 400 + 500), (20, 20, 20))
for i, n in enumerate(names):
    im = Image.open(os.path.join(out, n + '.webp')).resize((400, 400))
    sheet.paste(im, ((i % 5) * 400, (i // 5) * 400))
room = Image.open(os.path.join(out, 'room.webp')).resize((1000, 500))
sheet.paste(room, (0, 800))
sheet.save(sheet_path, quality=85)
print('sheet', sheet_path)
