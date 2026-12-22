"""WebGL 实际出帧回归。先 npm run build，再 python3 tools/qa/perf.py。

使用本地 dist、独立的无头 Chrome 和模拟指针。以设备像素比 2 的桌面为默认。
可传 --levels 1 2 7、--seconds 6、--economy、--night 或 --dist 指向保留的构建。
"""

import argparse
import asyncio
import json
import statistics
import sys
from pathlib import Path
from playwright.async_api import async_playwright


def report(level, data):
    rows = data["rows"]
    times = sorted(r["ms"] for r in rows)
    calls = int(statistics.median(r["calls"] for r in rows))
    fps = 1000 / statistics.mean(times)
    p95 = times[int(0.95 * len(times))]
    stalls = sum(t > 50 for t in times)
    print(
        f"{level} {data['action']:6s} {data['view']:12s} {fps:5.1f} FPS  P95 {p95:6.1f} ms  "
        f"最慢 {max(times):6.1f} ms  >50ms {stalls:3d}/{len(times)}  绘制 {calls:4d}  "
        f"{rows[-1]['pixels'] / 1e6:.2f} MP  新程序 {rows[-1]['programs'] - data['programs']:2d}  用时 {sum(times) / 1000:.2f} s",
        flush=True,
    )


async def run(p, opt):
    root = opt.dist.resolve()
    assert (root / "index.html").is_file(), "请先执行 npm run build"

    async def asset(route):
        name = route.request.url.split("localhost:5183/")[-1].split("?")[0] or "index.html"
        f = (root / name).resolve()
        if not f.is_relative_to(root) or not f.is_file():
            return await route.abort()
        return await route.fulfill(path=str(f))

    measure = "(" + Path(__file__).with_name("motion.js").read_text() + ")"
    extra = {1: "bolt", 2: "screw", 5: "mirror", 7: "organ"}
    if opt.night:
        extra[8] = "moon"
    browser = await p.chromium.launch(channel="chrome", headless=True)
    view = {"width": opt.width, "height": opt.height}
    page = await browser.new_page(viewport=view, device_scale_factor=opt.dpr)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text[:400]) if msg.type == "error" else None)
    await page.route("**/*", asset)
    if opt.economy:
        await page.add_init_script("""localStorage.setItem('xuanji-comfort','{"economy":true}')""")
    results = {}
    for level in opt.levels:
        await page.goto(f"http://localhost:5183/?play&mute&level={level}")
        await page.wait_for_function("window.__xj && !__xj.ctx.input.locked && !__xj.ctx.rig.busy", timeout=120000)
        if opt.original_pixels:
            # 对照组单独锁定旧版像素数，排除分辨率上限变化带来的收益。
            await page.evaluate("""() => {
              const s = __xj.ctx.stage;
              const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(4194304 / (innerWidth * innerHeight)));
              if (s.quality) s.quality.sample = () => false;
              if (s.composer.readBuffer.samples !== 4) s.resize();
              if (s.composer.readBuffer.samples !== 4) throw Error('需要四倍抗锯齿');
              s.renderer.setDrawingBufferSize(innerWidth, innerHeight, ratio);
              s.composer.setPixelRatio(ratio);
            }""")
        if not results:
            gpu = await page.evaluate("""() => {
              const gl = __xj.ctx.stage.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
              return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
            }""")
            print(f"Chrome {browser.version} {view} DPR {opt.dpr} {gpu}", flush=True)
        results[level] = []
        for action in (["orbit", extra[level]] if level in extra else ["orbit"]):
            data = await page.evaluate(measure, {"action": action, "seconds": opt.seconds})
            report(level, data)
            results[level].append(data)
            if errors:
                raise RuntimeError(errors)
        if opt.out:
            opt.out.write_text(json.dumps(results, ensure_ascii=False))
    await page.close()
    return browser


async def main(opt):
    async with async_playwright() as pw:
        browser = await run(pw, opt)
        # Chrome 偶尔先退出，驱动却迟迟不返回。让外层上下文结束连接，保留关闭任务以收取结果。
        close = asyncio.create_task(browser.close())
        _, pending = await asyncio.wait([close], timeout=15)
        if pending:
            print("等待 Chrome 退出超时，由 Playwright 结束会话。", file=sys.stderr)
    await asyncio.wait_for(close, timeout=5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=Path("dist"))
    parser.add_argument("--levels", type=int, choices=range(1, 9), nargs="+", default=list(range(1, 9)))
    parser.add_argument("--seconds", type=float, default=4)
    parser.add_argument("--width", type=int, default=1440)
    parser.add_argument("--height", type=int, default=900)
    parser.add_argument("--dpr", type=float, default=2)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--economy", action="store_true")
    mode.add_argument("--original-pixels", action="store_true", help="锁定改造前的高分屏像素上限与四倍抗锯齿")
    parser.add_argument("--night", action="store_true", help="第八关另测从放水到回到书案的全部六个时辰")
    parser.add_argument("--out", type=Path)
    options = parser.parse_args()
    if options.seconds < 1 or min(options.width, options.height, options.dpr) <= 0:
        parser.error("采样至少一秒，宽、高和像素比都要为正数")
    asyncio.run(main(options))
