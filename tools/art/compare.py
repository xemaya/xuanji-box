#!/usr/bin/env python3
"""画面基准对比：新关卡的截图和第一关的基准截图放在一起量、放在一起看。

    python3 tools/art/compare.py L5                 # L5 对 L1：逐张统计 + 越界项 + 对照图
    python3 tools/art/compare.py L5 --against L1 L2 # 基准换成几关合起来
    python3 tools/art/compare.py --all              # 所有已截的关卡并排（看整体有没有走样）

截图来自 ?play 下的 __xj.shot(set, name)，在 docs/art/shots/<set>/ 里（见 docs/ART.md）。
对照图写到 docs/art/shots/_sheet-<set>.webp，给人和代理看。

数字只能抓「明显走样」（整片过曝、调子忽冷忽暖、灰蒙蒙没有暗部、颜色突然艳起来），
抓不到「好不好看」——那一半要靠对照图上的眼睛，见 ART.md 的美术关口。
"""
import argparse
import glob
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'docs', 'art', 'shots')

# 量哪些数、越界时怎么解释
METRICS = [
    ('lum', '平均亮度', '整体太亮/太暗：第一关是暗室里的局部光'),
    ('p05', '暗部(5%)', '暗部被抬起来＝灰蒙蒙；本作的暗部要沉'),
    # 两头意思相反的写成 (偏低时, 偏高时)（第八关 G3 美术评审：p95 偏低也打「过曝」，方向反了）
    ('p95', '亮部(95%)', ('亮部太低＝画面里没有高光，主角器物上没有一处亮', '亮部太高＝大片过曝')),
    ('clip', '过曝占比', '接近纯白的像素比例；白纸、强光、泛光叠在一起时会爆'),
    ('sat', '饱和度', '饱和度跳了＝换了画风：太艳像卡通，太淡像褪了色的白纸'),
    ('warm', '冷暖(R-B)', '本作是暖色烛光 + 少量冷色月光；整屏偏冷或偏粉都不对'),
    ('contrast', '对比(标准差)', '太平＝没有主次'),
]


def stats(path):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32) / 255.0
    lum = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    mx = a.max(axis=2)
    mn = a.min(axis=2)
    sat = np.where(mx > 1e-3, (mx - mn) / np.maximum(mx, 1e-3), 0)
    return {
        'lum': float(lum.mean()),
        'p05': float(np.percentile(lum, 5)),
        'p95': float(np.percentile(lum, 95)),
        'clip': float((lum > 0.93).mean()),
        'sat': float(sat[lum > 0.08].mean()) if (lum > 0.08).any() else 0.0,
        'warm': float((a[..., 0] - a[..., 2]).mean()),
        'contrast': float(lum.std()),
    }


def shots(set_name):
    return sorted(glob.glob(os.path.join(ROOT, set_name, '*.webp')))


def font(size):
    for f in ['/System/Library/Fonts/PingFang.ttc', '/System/Library/Fonts/STHeiti Medium.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc']:
        if os.path.exists(f):
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()


def sheet(rows, out, thumb=256):
    """rows: [(标题, [路径...])]，每关一行"""
    cols = max(len(p) for _, p in rows)
    th = int(thumb * 0.75)
    pad, head = 8, 28
    W = 120 + cols * (thumb + pad)
    H = len(rows) * (th + head + pad) + pad
    img = Image.new('RGB', (W, H), (18, 16, 14))
    d = ImageDraw.Draw(img)
    f, fs = font(18), font(12)
    y = pad
    for title, paths in rows:
        d.text((8, y + head + th // 2 - 10), title, fill=(230, 210, 170), font=f)
        for i, p in enumerate(paths):
            x = 120 + i * (thumb + pad)
            im = Image.open(p).convert('RGB').resize((thumb, th), Image.LANCZOS)
            img.paste(im, (x, y + head))
            d.text((x, y + 6), os.path.splitext(os.path.basename(p))[0], fill=(170, 160, 140), font=fs)
        y += th + head + pad
    img.save(out, quality=85)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('set', nargs='?')
    ap.add_argument('--against', nargs='+', default=['L1'])
    ap.add_argument('--all', action='store_true')
    args = ap.parse_args()

    if args.all:
        sets = sorted(d for d in os.listdir(ROOT) if os.path.isdir(os.path.join(ROOT, d)))
        out = sheet([(s, shots(s)) for s in sets], os.path.join(ROOT, '_sheet-all.webp'))
        print('对照图：', os.path.relpath(out))
        for s in sets:
            st = [stats(p) for p in shots(s)]
            print(f'{s:8s}', '  '.join(f'{k}={np.mean([x[k] for x in st]):.3f}' for k, _, _ in METRICS))
        return 0

    if not args.set:
        ap.print_help()
        return 2
    base = [p for s in args.against for p in shots(s)]
    new = shots(args.set)
    if not base or not new:
        print('没有截图：先在 ?play 下用 __xj.shot() 截', file=sys.stderr)
        return 2
    bs = [stats(p) for p in base]
    # 基准范围：各指标在基准截图里的最小～最大，两头各放 15% 的余量
    rng = {}
    for k, _, _ in METRICS:
        v = [x[k] for x in bs]
        lo, hi = min(v), max(v)
        m = (hi - lo) * 0.15 + 0.01
        rng[k] = (max(0.0, lo - m), hi + m)

    print(f'基准：{" + ".join(args.against)}（{len(base)} 张）')
    print('  ' + '  '.join(f'{n} {rng[k][0]:.3f}~{rng[k][1]:.3f}' for k, n, _ in METRICS))
    bad = 0
    for p in new:
        st = stats(p)
        out = [k for k, _, _ in METRICS if not rng[k][0] <= st[k] <= rng[k][1]]
        bad += bool(out)
        name = os.path.splitext(os.path.basename(p))[0]
        print(f'\n{name:14s}', '  '.join(f'{k}={st[k]:.3f}' for k, _, _ in METRICS))
        for k, n, why in METRICS:
            if k in out:
                low = st[k] < rng[k][0]
                hint = why[0 if low else 1] if isinstance(why, tuple) else why
                print(f'   ✗ {n} {st[k]:.3f} {"低于" if low else "高于"}基准范围 {rng[k][0]:.3f}~{rng[k][1]:.3f}：{hint}')
    out = sheet([(' + '.join(args.against), base), (args.set, new)], os.path.join(ROOT, f'_sheet-{args.set}.webp'))
    print(f'\n{len(new)} 张里 {bad} 张有越界项。对照图：{os.path.relpath(out)}（必须打开看，数字只抓明显走样）')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
