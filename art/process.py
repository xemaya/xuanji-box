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

def strip(name, size, overlap=0.13, q=88):
    """横条：先裁掉上下的白边和画框外沿，再左右接成一圈（右端多出的一截渐变叠到左端）"""
    im = Image.open(os.path.join(raw, name + '.png')).convert('RGB')
    a = np.asarray(im)[:, ::3]
    dark = np.where((a.min(axis=2) > 232).mean(axis=1) < 0.06)[0]
    y0, y1 = int(dark[0]), int(dark[-1])
    if y0 > 2 or y1 < im.height - 3:
        y0, y1 = y0 + 5, y1 - 5
    w, h = size
    o = round(w * overlap)
    b = np.asarray(im.crop((0, y0, im.width, y1 + 1)).resize((w + o, h), Image.LANCZOS)).astype(np.float32)
    k = (np.arange(o) / o)[None, :, None]
    c = b[:, :w].copy()
    c[:, :o] = b[:, :o] * k + b[:, w:w + o] * (1 - k)
    Image.fromarray(c.clip(0, 255).astype(np.uint8)).save(os.path.join(out, name + '.webp'), quality=q)
    print(name, 'strip', size)


out_dir = out

def trim_rows(im):
    """裁掉上下的白边：一行里近白的点不到 6% 才算画面，再往里收 5 行"""
    a = np.asarray(im)
    ok = np.where((a[:, ::3].min(axis=2) > 232).mean(axis=1) < 0.06)[0]
    y0, y1 = int(ok[0]), int(ok[-1])
    if y0 > 2 or y1 < im.size[1] - 3:
        y0, y1 = y0 + 5, y1 - 5
    return im.crop((0, y0, im.size[0], y1 + 1))

def level_rows(im, sigma=0.07):
    """把上亮下暗的打光找平：每一行除以附近几行的平均亮度。环带转起来，亮处不能跟着转"""
    a = np.asarray(im).astype(np.float32)
    row = (a @ np.array([0.2126, 0.7152, 0.0722], np.float32)).mean(axis=1)
    y = np.arange(len(row))
    k = np.exp(-(((y[:, None] - y[None, :]) / (len(row) * sigma)) ** 2) / 2)
    smooth = (k @ row) / k.sum(axis=1)
    return Image.fromarray(np.clip(a * (smooth.mean() / smooth)[:, None, None], 0, 255).astype(np.uint8))

def jade(im):
    """AI 出的玉偏白、镂空处是死黑：按明暗套一条深绿到浅青的色阶，保留两成原图"""
    a = np.asarray(im).astype(np.float32) / 255.0
    lum = a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    stops = np.array([0.0, 0.3, 0.62, 0.85, 1.0])
    cols = np.array([[16, 46, 36], [44, 96, 74], [112, 168, 138], [172, 212, 184], [222, 240, 220]], np.float32) / 255.0
    tint = np.stack([np.interp(lum, stops, cols[:, c]) for c in range(3)], axis=-1)
    return Image.fromarray((np.clip(tint * 0.8 + a * 0.2, 0, 1) * 255).astype(np.uint8))

def seamless_h(name, size, overlap=0.12, q=88, gain=None, trim=False, level=False, tone=None):
    # 左右接成一圈：把右端一截渐变叠到左端，再裁掉右端（环面绕一周要无缝）
    from PIL import Image as _I
    im = Image.open(os.path.join(raw, name + '.png')).convert('RGB')
    if trim:
        im = trim_rows(im)
    if level:
        im = level_rows(im)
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
    if tone:
        base = tone(base)
    base.save(os.path.join(out, name + '.webp'), quality=q)
    print(name, base.size)

def mirror_lower(name):
    """成品的下半张换成上半张的倒影（第八关窗棂：AI 图下三分之一画坏了，月光投在地上放得很大，坏笔画看得见）"""
    path = os.path.join(out, name + '.webp')
    im = Image.open(path).convert('RGB')
    w, h = im.size
    top = im.crop((0, 0, w, h // 2))
    im.paste(top.transpose(Image.FLIP_TOP_BOTTOM), (0, h - h // 2))
    im.save(path, quality=90)
    print(name, 'mirror_lower')

# 每张贴图怎么处理。新贴图加在这里
JOBS = {
    'zhuque': lambda: medallion('zhuque'),
    'qinglong': lambda: medallion('qinglong'),
    'baihu': lambda: medallion('baihu'),
    'xuanwu': lambda: medallion('xuanwu'),
    'wood': lambda: plain('wood', (1024, 1024)),
    'bronze': lambda: plain('bronze', (1024, 1024)),
    'table': lambda: plain('table', (2048, 2048), 84),
    'carving': lambda: plain('carving', (1024, 1024)),
    # 第二关：水趺云水纹、龙鳞、环带
    'l2_shuifu': lambda: bronzed('l2_shuifu', (1024, 1024), gain=1.6),
    'l2_dragon': lambda: bronzed('l2_dragon', (1024, 1024), gain=2.1),
    'l2_band': lambda: seamless_h('l2_band', (1024, 256), gain=2.0),
    # 外环外壁的星宿带、玉衡管身的螭龙、火珠
    'l2_huandai': lambda: seamless_h('l2_huandai', (1024, 256), gain=1.45, level=True),
    'l2_yuheng': lambda: seamless_h('l2_yuheng', (1024, 256), trim=True, tone=jade),
    'l2_huozhu': lambda: cropped('l2_huozhu', (512, 512), 0.06),
    # 第三关（G3）：木阁楹柱、枢轮水斗、闸架雷纹带
    'l3_pillar': lambda: plain('l3_pillar', (1024, 1024)),
    'l3_bucket': lambda: plain('l3_bucket', (1024, 1024)),
    'l3_drum': lambda: bronzed('l3_drum', (1024, 1024), gain=1.7),
    # 第四关（G3）：赤质旧漆、车厢云纹板、车场石板、轮毂
    'l4_lacquer': lambda: cropped('l4_lacquer', (1024, 1024)),
    'l4_panel': lambda: plain('l4_panel', (1024, 1024)),
    'l4_stone': lambda: plain('l4_stone', (1024, 1024)),
    'l4_wheel': lambda: medallion('l4_wheel', 1024),
    'l4_oldlac': lambda: cropped('l4_oldlac', (1024, 1024)),
    'l4_plinth': lambda: seamless_h('l4_plinth', (1024, 256)),
    'l4_bronze': lambda: cropped('l4_bronze', (1024, 1024), 0.08),
    # 2026-12-24：鼓面、小木偶的锦袍、两辆车的榆木地板
    'l4_gumian': lambda: medallion('l4_gumian', 512),
    'l4_jin': lambda: cropped('l4_jin', (512, 512), 0.06),
    'l4_yumu': lambda: cropped('l4_yumu', (1024, 1024), 0.06),
    # 第六关（G3）：甬钟铜面、簨的黑漆朱绘、特磬青白玉
    'l6_bell': lambda: bronzed('l6_bell', (1024, 1024), gain=1.1),
    'l6_lacquer': lambda: seamless_h('l6_lacquer', (1024, 256)),
    'l6_qing': lambda: cropped('l6_qing', (1024, 1024), 0.08),
    # 第六关：鼓身一圈黑漆朱绘、炉身的博山远山、凹铜镜背的龙虎
    'l6_gushen': lambda: seamless_h('l6_gushen', (1024, 256), trim=True),
    'l6_lu': lambda: bronzed('l6_lu', (1024, 1024), gain=1.3),
    'l6_yangsui': lambda: medallion('l6_yangsui', 512),
    # 第七关（G3）：铜人甲片錾花、黄杨木五脏、黑漆螺钿屏（中间的银片程序生成）、朱漆盘
    'l7_bronze': lambda: bronzed('l7_bronze', (1024, 1024), gain=1.15),
    'l7_boxwood': lambda: cropped('l7_boxwood', (1024, 1024), 0.06),
    'l7_screen': lambda: plain('l7_screen', (1024, 1024)),
    # 第七关：护心镜的铜镜背浮雕
    'l7_mirror': lambda: medallion('l7_mirror', 1024),
    'l7_long': lambda: medallion('l7_long', 1024),
    'l7_shan': lambda: cropped('l7_shan', (1024, 512), 0.035),
    'l7_qunjia': lambda: bronzed('l7_qunjia', (1024, 1024), gain=1.35),
    # 胸甲：双龙拱镜的龙（黑底，按亮度抠出来贴在胸扇上）、鱼子地缠枝錾花（胸甲、背甲的底纹）；铜袍八片的纹样板（鹤、云、莲）
    'l7_dragon': lambda: plain('l7_dragon', (512, 896)),
    'l7_chanzhi': lambda: bronzed('l7_chanzhi', (1024, 1024), gain=1.15),
    'l7_robe': lambda: bronzed('l7_robe', (512, 1216), gain=1.1),
    # 第五关：镜奁的描金（奁背山水、左板夜泊、盖坡云鹤、口沿缠枝、屉面折枝）、盖里银片花枝、朱漆里子
    'l5_shanshui': lambda: plain('l5_shanshui', (1024, 1024)),
    'l5_yebo': lambda: plain('l5_yebo', (1024, 592)),
    'l5_yunhe': lambda: strip('l5_yunhe', (1536, 384)),
    'l5_chanzhi': lambda: strip('l5_chanzhi', (1024, 256)),
    'l5_zhezhi': lambda: strip('l5_zhezhi', (1536, 384)),
    'l5_yinpian': lambda: plain('l5_yinpian', (1216, 816)),
    'l5_zhuli': lambda: cropped('l5_zhuli', (1024, 1024), 0.06),
    # 第八关：藻顶平棊彩画、月洞窗窗棂（月光聚光灯的 map，裁圆、圆外纯黑）、铜烛台、匣底的错金铜板和海水江崖木座
    'l8_zaojing': lambda: plain('l8_zaojing', (1024, 1024)),
    'l8_yuechuang': lambda: (medallion('l8_yuechuang', 512), mirror_lower('l8_yuechuang')),
    'l8_zhutai': lambda: cropped('l8_zhutai', (1024, 1024), 0.04),
    'l8_cuojin': lambda: cropped('l8_cuojin', (1024, 1024), 0.06),
    'l8_haishui': lambda: strip('l8_haishui', (1024, 256)),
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
sheet = Image.new('RGB', (5 * 400, 2 * 400), (20, 20, 20))
for i, n in enumerate(names):
    im = Image.open(os.path.join(out, n + '.webp')).resize((400, 400))
    sheet.paste(im, ((i % 5) * 400, (i // 5) * 400))
sheet.save(sheet_path, quality=85)
print('sheet', sheet_path)
