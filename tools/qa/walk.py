"""八关连玩回归。使用本地构建和独立、静音的 Chromium 上下文。

在工程根目录运行 npm run test:play。需要 Python 3.10+、Playwright 和 Chrome。
脚本用投影找屏幕坐标，发指针和键盘事件。时钟加速，不改存档、不调用解题函数或跳转机位。
默认一镜到底，--reload 会在第四关挂上鼓车以后和第八关辨星时刷新。每次运行的截图和存档都写到独立临时目录。
"""

from pathlib import Path
import math
import sys
import tempfile

from playwright.sync_api import sync_playwright


class Test:
    def __init__(self, p):
        self.b = p.chromium.launch(channel="chrome", headless=True)
        self.pg = self.b.new_page(viewport={"width": 1100, "height": 740})
        self.err = []
        self.pg.on("pageerror", lambda e: self.err.append(str(e)))
        self.pg.on("console", lambda e: self.err.append(e.text[:200]) if e.type == "error" else None)
        self.out = Path(tempfile.mkdtemp(prefix="xj-walk-"))
        print("验收输出", self.out, flush=True)
        self.pg.set_default_timeout(30000)
        self.root = Path("dist").resolve()
        assert (self.root / "index.html").is_file(), "请先 npm run build"

        def asset(r):
            name = r.request.url.split("localhost:5183")[-1].split("?")[0].strip("/") or "index.html"
            f = (self.root / name).resolve()
            if not f.is_relative_to(self.root) or not f.is_file():
                return r.abort()
            return r.fulfill(path=str(f))

        self.pg.route("**/*", asset)

    def js(self, *args):
        return self.pg.evaluate(*args)

    def init(self):
        self.pg.goto("http://localhost:5183/?play&mute&bg")
        self.pg.wait_for_function(
            "window.__xj && !__xj.ctx.input.locked && !__xj.ctx.rig.busy", timeout=90000
        )
        self.ready()

    def ready(self):
        self.js("""() => {
          const {ctx,THREE:T}=__xj; window.C=ctx; window.T=T;
          const {rig:r,input:p,stage:s}=C;
          window.info = () => [r.current.id,r.busy,p.locked,C.inv.held,document.querySelector('.caption')?.textContent,C.state.items];
          window.project = (pt,cam=s.camera) => {
            const q=pt.clone().project(cam);
            const A=innerWidth/innerHeight;
            let f=1;
            for(let i=0;i<5;i++) f=1+.015*s.grade.uniforms.uLens.value*(A*A*q.x*q.x+q.y*q.y)/(f*f);
            return [Math.round(innerWidth*(1+q.x/f)/2),Math.round(innerHeight*(1-q.y/f)/2)]
          };
          window.apps=()=>p.targets.filter(t=> {
            for(let o=t;o;o=o.parent)if(!o.visible)return false;
            return t.userData.ia && p.viewActive(t.userData.ia);
          });
          window.pts=()=>apps().map(o=>project(new T.Box3().setFromObject(o).getCenter(new T.Vector3())));
          window.face=(f,x=0,y=0,z=.15)=>project(C.faces[f].localToWorld(new T.Vector3(x,y,z)));
          window.tick=async sec=>{for(let i=0;i<Math.ceil(sec*30);i++){s.tick(1/30);await Promise.resolve()}s.camera.updateMatrixWorld();s.scene.updateMatrixWorld();s.overlay.updateMatrixWorld()};
        }""")
        self.tick(1)
        print("start", self.js("info()"), flush=True)

    def tick(self, sec=0.5):
        self.js("x=>tick(x)", sec)

    def click(self, x, y, t=0.7):
        self.pg.mouse.click(x, y)
        self.tick(t)

    def drag(self, x, y, x1, y1, t=0.8, steps=9):
        m = self.pg.mouse
        m.move(x, y)
        m.down()
        m.move(x1, y1, steps=steps)
        m.up()
        self.tick(t)

    def button(self, selector, t=0.3):
        self.pg.locator(selector).first.click(timeout=45000)
        self.tick(t)

    def slot(self, id, t=0.3):
        self.button('.slot[data-id="' + id + '"]', t)

    def flag(self, id):
        if not self.js("id=>C.state.has(id)", id):
            self.look("fail-" + id)
            raise ValueError("missing " + id)

    def look(self, name):
        self.pg.wait_for_timeout(500)
        print(name, self.js("info()"), flush=True)

        self.pg.screenshot(path=str(self.out / (name + ".jpg")), quality=92)

    def back(self, t=1.1):
        self.button(".back", t)

    def hit(self, i, t=0.7):
        x, y = self.js("i=>pts()[i]", i)
        self.click(x, y, t)

    def face(self, f, x=0, y=0, z=0.18, t=0.7):
        self.click(*self.js("a=>face(...a)", [f, x, y, z]), t)

    def keys(self, code, t=0.2):
        self.pg.keyboard.press(code)
        self.tick(t)

    def check(self):
        assert not self.err, self.err

    def close(self):
        self.b.close()
        self.check()


def view(g, id):
    if not g.js("id=>C.rig.current.id===id", id):
        g.look("want-" + id)
        raise ValueError("expected " + id)


def turn(g, px):
    while abs(px) > 0:
        step = max(-610, min(610, px))
        g.drag(220 if step > 0 else 820, 101, (220 if step > 0 else 820) + step, 101, t=1.15, steps=4)
        px -= step


def top(g):
    while g.js("!!C.rig.current.parent"):
        g.back()


def reach(g, f):
    top(g)
    dy = g.js(
        "q=>Math.atan2(Math.sin(C.rig.yaw-q),Math.cos(C.rig.yaw-q))/.0055",
        {"front": 0, "left": -math.pi / 2, "right": math.pi / 2, "back": math.pi}[f],
    )
    turn(g, round(dy))
    g.face(f, t=1.4)
    view(g, f)


def grab(g, i):
    x, y = g.js("i=>pts()[i]", i)
    return [x, y]


def drag_object(g, a, b):
    g.drag(*a, *b, t=0.7, steps=7)


def peg(g, x, y):
    return g.js('a=>face("right",...a)', [x, y, 0.27])


def checkpoint(g, key):
    (g.out / (key + ".json")).write_text(g.js('localStorage.getItem("xuanji-box-save-v1")||JSON.stringify({v:3,flags:C.state.flags,items:C.state.items})'))


def first(g):
    g.init()
    g.click(799, 545)
    g.flag("got_letter")
    g.keys("Escape")
    g.keys("j")
    g.keys("Escape")
    g.face("front", t=1.4)
    view(g, "front")
    g.hit(0)
    g.hit(1)
    g.hit(2, 4)
    view(g, "drawer")
    g.hit(0)
    g.hit(0)
    g.keys("Escape")
    g.flag("got_lens")
    g.keys("Space", 1)
    g.slot("letter")
    g.look("letter-shine")
    g.keys("Escape")
    g.keys("Space", 0.8)
    reach(g, "left")
    for i in range(4):
        for j in range(3):
            g.hit(i, 0.35)
    g.tick(3.2)
    g.flag("seal_left")
    g.look("openleft")
    for id in ["got_crank", "got_gear"]:
        g.hit(0)
        g.flag(id)
    checkpoint(g, "niche")
    reach(g, "right")
    g.look("gears")
    for a, b in [
        ((-0.567, -0.82), (-1.1, 0.05)),
        ((0.108, -0.619), (-0.436, -0.365)),
        ((-1.1, 0.05), (0.403, -0.215)),
    ]:
        drag_object(g, peg(g, *a), peg(g, *b))
    g.slot("gear")
    g.face("right", 0.108, -0.619, 0.1)
    g.slot("crank")
    g.face("right", -1.0, -0.57, 0.25)
    g.look("crank")
    g.flag("crank_in")
    cx, cy = peg(g, -1, -0.57)
    g.js(
        """async ([x,y])=>{
        const o=C.stage.canvas
        const fire=(name,a)=>o.dispatchEvent(new PointerEvent(name,{clientX:x+62*Math.cos(a),clientY:y+62*Math.sin(a),pointerId:19,pointerType:'mouse',button:0,bubbles:true}))
        fire('pointerdown',0)
        for(let i=1;i<=68;i++){fire('pointermove',i*.15);await tick(.02)}
        fire('pointerup',10.2)
    }""",
        [cx, cy],
    )
    g.tick(1.4)
    g.flag("seal_right")
    g.look("openright")
    for name in ["got_key", "got_jadeA"]:
        g.hit(0)
        g.flag(name)
    checkpoint(g, "tiger")
    reach(g, "back")
    g.look("shell")
    for i, k in enumerate([1, 3, 2, 0, 2, 1, 0]):
        for _ in range(k):
            if not g.js('C.state.has("seal_back")'):
                g.hit(i, 0.42)
    g.tick(3)
    g.flag("seal_back")
    g.hit(0)
    g.flag("got_jadeB")
    g.slot("jadeA")
    g.slot("jadeB")
    g.flag("got_jade")
    checkpoint(g, "jade")
    reach(g, "front")
    g.keys("Space", 0.8)
    g.hit(0, 1.8)
    g.flag("key_pattern")
    g.look("keyhole")
    g.slot("key")
    g.slot("key", 0.7)
    g.look("imprint")
    for i, n in enumerate([2, 0, 3, 1]):
        for j in range(n):
            g.click(
                *g.js(
                    "i=>project(C.inv.examining.model.userData.teeth[i].getWorldPosition(new T.Vector3()),C.stage.overlayCamera)",
                    i,
                )
            )
    g.keys("Escape")
    g.hit(0, 5)
    g.flag("seal_front")
    g.look("front-open")
    g.hit(0)
    g.keys("Escape", 4)
    g.flag("got_note3")
    checkpoint(g, "four")
    g.look("plate")
    view(g, "top")
    g.face("top", 0, -0.81, 0.11, 1.3)
    view(g, "rings")
    for r, n in [(0.54, 4), (1.06, 5), (0.8, 6)]:
        for _ in range(n):
            g.face("top", 0, -r, 0.12, 0.25)
    g.tick(3)
    g.flag("rings_top")
    g.look("rings")
    g.slot("jade")
    g.face("top", 0, 0, 0.13, 26)
    g.flag("finale")
    checkpoint(g, "01")
    g.look("end1")


def leave(g, i):
    if g.pg.locator(".read-all").count():
        g.button(".read-all")
    g.button(".ending-row .primary" if g.pg.locator(".ending-row .primary").count() else ".again .next", 4)
    g.flag("l%d_start" % i)
    g.look("start%d" % i)


def second(g):
    g.hit(0)
    g.flag("got_ewer")
    g.click(619, 514, 1.3)
    view(g, "armilBase")
    g.slot("ewer")
    g.hit(0, 4)
    g.flag("l2_water")
    g.look("water2")
    for index, n in [(0, 3), (3, 2)]:
        g.hit(index, 0.3)
        g.look("adjust" + str(index))
        for _ in range(n):
            g.button('.screw-trim button:has-text("降")')
    g.flag("l2_level")
    g.back()
    g.hit(0, 1.4)
    view(g, "armilBoard")
    a = list(range(1, 10))
    for i, v in enumerate([4, 9, 2, 3, 5, 7, 8, 1, 6]):
        if a[i] == v:
            continue
        j = a.index(v)
        g.hit(v - 1, 0.35)
        g.hit(a[i] - 1, 1.2)
        a[i], a[j] = a[j], a[i]
    g.tick(6)
    g.flag("l2_luoshu")
    g.look("drawer2")
    for _ in range(2):
        g.hit(0, 0.8)
        if g.js("C.hud.noteOpen"):
            g.keys("Escape")
    g.flag("got_yuheng")
    g.flag("got_page")
    checkpoint(g, "luoshu")
    top(g)
    g.click(535, 281, 1.3)
    view(g, "armilCore")
    g.slot("xuanji")
    g.click(549, 367, 1.5)
    g.flag("l2_core")
    g.slot("yuheng")
    g.click(550, 369, 1.7)
    g.flag("l2_tube")
    checkpoint(g, "tube")


def moon(g):
    """月光穿环：按住外环绕着圈拖。先顺 14 格把内环送到，逆 13 格送中环，顺 3 格送外环"""
    zone(g, "armilRings")
    g.look("rings2")
    cx, cy, r = g.js("""()=>{
      const cam=C.stage.camera,c=C.rig.current.target,up=new T.Vector3(0,1.94,0).applyQuaternion(cam.quaternion).add(c);
      const [x,y]=project(c.clone()),[,t]=project(up);return [x,y,y-t]
    }""")
    m = g.pg.mouse
    a = -60
    for n, cells in enumerate([-14, 13, -3]):
        at = lambda d: (cx + r * math.cos(math.radians(d)), cy - r * math.sin(math.radians(d)))
        m.move(*at(a))
        m.down()
        steps = abs(cells) * 3
        for i in range(1, steps + 1):
            m.move(*at(a + cells * 15 * i / steps))
            g.tick(0.04)
        m.up()
        a += cells * 15
        g.tick(1)
        g.look("rings2-" + str(n + 1))
        if n == 1:
            checkpoint(g, "rings")
    g.flag("l2_rings")
    g.tick(40)
    g.flag("l2_finale")
    checkpoint(g, "02")
    leave(g, 3)


def zone(g, id):
    pt = g.js(
        """id=>{
        const P=C.input
        const z=P.zones.find(z=>z.view===id && z.from===C.rig.current.id);
        if(!z)return null
        const [X,Y]=project(new T.Box3().setFromObject(z.mesh).getCenter(new T.Vector3()))
        for(let r=0;r<800;r+=9){
            for(let a=0;a<32;a++){
                const x=Math.round(X+r*Math.cos(a*.196)),y=Math.round(Y+r*Math.sin(a*.196))
                if(!Number.isFinite(x+y)||document.elementFromPoint(x,y)!==C.stage.canvas)continue
                P.setRay({clientX:x,clientY:y},C.stage.camera)
                if(!P.pick() && P.pickZone()?.view===id)return [x,y]
            }
        }
        return null
    }""",
        id,
    )
    if not pt:
        g.look("no-" + id)
        raise ValueError("no view " + id)
    g.click(*pt, 1.5)
    view(g, id)


def around(g, side):
    # 绕着水钟转到某一侧：在上头的空处横着拖
    top(g)
    want = {"front": 0.1, "left": -1.45, "right": 1.5, "back": 3.6}[side]
    turn(g, round(g.js("q=>Math.atan2(Math.sin(C.rig.yaw-q),Math.cos(C.rig.yaw-q))/.0055", want - 0.32)))


def third(g):
    def at(name):
        return g.js("n=>project(new T.Box3().setFromObject(apps().find(o=>o.userData.ia.name===n)).getCenter(new T.Vector3()))", name)

    def grip(name):
        # 闩露在框外的那一头
        return g.js("n=>project(apps().find(o=>o.userData.ia.name===n).children.at(-1).getWorldPosition(new T.Vector3()))", name)

    def slide(name, dx, dy, pt=at):
        # 顺着拖，多拖一点：到头自己停
        x, y = pt(name)
        g.drag(x, y, x + dx, y + dy, 1.4, steps=12)

    def fit(part, gap, t=3.2):
        g.slot(part)
        named(g, gap, t)
        g.flag("l3_on_" + part)

    def rim(right):
        return g.js("k=>{const w=apps().find(o=>o.userData.ia.name==='水轮');return project(w.localToWorld(new T.Vector3(k*.8,-.25,0)))}", 1 if right else -1)

    def turned():
        return g.js("C.state.get('l3_turn')||[1,0]")

    def hold(sec, right=True):
        # 按住轮圈不动，它自己走
        g.pg.mouse.move(*rim(right))
        g.pg.mouse.down()
        for _ in range(int(sec / 0.1)):
            g.tick(0.1)
        g.pg.mouse.up()
        g.tick(0.8)

    def step(n):
        # 点右半边顺着走一格，点左半边逆着走一格
        for _ in range(abs(n)):
            g.click(*rim(n > 0), 0.35)

    named(g, "短笺", 0.6)
    g.look("note3")
    g.keys("Escape")
    # 座子：抽屉别着 → 右侧面的挡板、木栓 → 抽屉、弯铜管
    zone(g, "chou")
    slide("拉不开的抽屉", 0, 40)
    g.flag("l3_tug")
    around(g, "right")
    zone(g, "ce")
    slide("铜挡板", 90, 0)
    g.flag("l3_cover")
    slide("木栓", 0, 130)
    g.flag("l3_peg")
    # 镜头自己带回正面的抽屉
    g.tick(3)
    g.look("peg3")
    slide("长抽屉", 0, 150)
    g.flag("l3_drawer")
    named(g, "弯铜管")
    g.flag("got_guan3")
    # 侧门：四根闩 → 红水斗
    around(g, "left")
    zone(g, "men")
    g.look("men3")
    d = g.js("innerHeight*0.24")
    slide("下面那根横闩", d, 0, grip)
    slide("左边那根竖闩", 0, -d, grip)
    for _ in range(2):
        g.click(*grip("上面那根横闩"))
    g.click(*grip("下面那根横闩"))
    slide("金头的竖闩", 0, -d, grip)
    g.flag("l3_door")
    g.tick(2)
    named(g, "红水斗")
    g.flag("got_dou3")
    g.look("door3")
    checkpoint(g, "parts3")
    # 三壶：弯管搭四趟 → 铜链扣
    around(g, "front")
    zone(g, "pots")
    g.slot("guan3")
    g.click(*g.js("project(apps().find(o=>o.userData.ia.name==='三只壶之间少一根弯管').children[0].getWorldPosition(new T.Vector3()))"), 5)
    g.flag("l3_on_guan3")
    for pot in ["低壶", "高壶"]:
        g.tick(1)
        named(g, pot, 5)
    g.tick(1)
    # 点弓起来的那一段弯管，也是搬
    g.click(*g.js("project(apps().find(o=>o.userData.ia.name==='搭着的弯管').children[0].getWorldPosition(new T.Vector3()))"), 5)
    g.look("pots3")
    named(g, "铜链扣")
    g.flag("got_kou3")
    # 水轮：红水斗 → 龙头 → 链子 → 画片 → 木人
    g.back()
    zone(g, "esc")
    fit("dou3", "水轮少一只斗", 4)
    hold(2.4)
    k = turned()[0]
    assert k > 5, k
    step(19 - k)
    g.look("head3")
    named(g, "轮肚里的龙头", 1.2)
    g.flag("got_long3")
    fit("long3", "水管还没有龙头", 5)
    # 镜头绕到背后看链子接上，再转回来
    fit("kou3", "链子断着", 7)
    g.look("chain3")
    c = turned()[1]
    step((9 - c + 6) % 12 - 6)
    named(g, "画轮上少一幅画", 1.6)
    g.flag("got_pian3")
    fit("pian3", "画轮上少一幅画")
    checkpoint(g, "pian3")
    step(-6)
    g.tick(4)
    view(g, "muren")
    g.look("man3")
    named(g, "闸柄")
    g.flag("got_bing3")
    # 水箱：装柄、摇闸 → 三壶蓄满
    g.back()
    g.back()
    zone(g, "gate")
    fit("bing3", "水箱的闸还没有柄")
    x, y = at("辘轳的柄")
    r = 60
    g.pg.mouse.move(x + r, y)
    g.pg.mouse.down()
    for k in range(1, 40):
        a = k * 0.15
        # 顺着摇：两个方向都提得起闸板
        g.pg.mouse.move(x + r * math.cos(a), y + r * math.sin(a))
        g.tick(0.05)
    g.pg.mouse.up()
    g.flag("l3_sluice")
    g.tick(9)
    view(g, "pots")
    g.look("full3")
    checkpoint(g, "sluice3")
    # 竹签往上抽
    slide("系红穗的竹签", 0, -120)
    g.tick(48)
    g.flag("l3_finale")
    checkpoint(g, "03")
    leave(g, 4)


def named(g, name, t=1):
    # 车在移动，每一帧的屏幕落点都不一样。
    ix = g.js("n=>apps().findIndex(o=>o.userData.ia.name===n)", name)
    assert ix >= 0, name
    g.hit(ix, t)


def fourth(g):
    def at(name, k=0):
        # 车会动，每次现找这个名字的第 k 个点区
        ix = g.js("([n,k])=>apps().map((o,i)=>[o.userData.ia.name,i]).filter(a=>a[0]===n)[k]?.[1]??-1", [name, k])
        assert ix >= 0, name
        return g.js("i=>pts()[i]", ix)

    def hold(name, sec):
        x, y = at(name)
        g.pg.mouse.move(x, y)
        g.pg.mouse.down()
        g.tick(sec)
        g.pg.mouse.up()
        g.tick(0.6)

    named(g, "木楔", 1)
    g.look("free4")
    named(g, "车厢后门", 2.2)
    view(g, "cabin4")
    g.look("cabin4")
    # 中号轮从中间换到木人的轴上，换下来的小轮装回中间
    named(g, "中间的轴", 1)
    named(g, "木人的轴", 1)
    named(g, "中间的轴", 1)
    for dx in (170, -170):
        x, y = at("车辕", 2)
        g.drag(x, y, x + dx, y, 2.4, steps=16)
    g.tick(4)
    g.flag("l4_ren")
    g.back(1.4)
    checkpoint(g, "ren4")
    named(g, "鼓车", 3.2)
    g.flag("l4_tow")
    if "--reload" in sys.argv:
        g.pg.reload()
        g.pg.wait_for_function("window.__xj && !__xj.ctx.input.locked", timeout=90000)
        g.ready()
        assert g.js("C.state.flags.l4_state.hitched")
    # 没塞木楔先摇：锤落回去，不算
    hold("摇柄", 1.2)
    g.look("slip4")
    assert not g.js("C.state.has('l4_top')")
    g.slot("muxie")
    x, y = at("鼓车的轮子", 1)
    g.click(x, y, 1.2)
    hold("摇柄", 4)
    g.flag("l4_top")
    checkpoint(g, "wound4")
    named(g, "木楔", 1)
    g.tick(8)
    g.look("road4")
    g.tick(45)
    g.flag("l4_finale")
    checkpoint(g, "04")
    leave(g, 5)


def fifth(g):
    def seat(i):
        return g.js(
            """i=>project(new T.Vector3(...[[.75,2.4,27],[-2.25,2.4,27.12],[-5.25,2.4,27.18],[-2.25,2.4,20.90],[-5.25,2.4,20.84],[.75,2.4,21],[3.75,2.4,27.14],[3.75,2.4,21]][i]))""",
            i,
        )

    def move(i, j):
        drag_object(g, seat(i), seat(j))

    def rotate(i, n):
        for _ in range(n):
            g.click(*seat(i), 0.65)

    g.slot("lens")
    g.click(*seat(0))
    g.flag("l5_tou")
    move(2, 5)
    rotate(5, 2)
    g.look("firstlight")
    move(5, 0)
    g.tick(7)
    g.flag("l5_men")
    g.look("drawer5")
    g.hit(8)
    g.flag("l5_zhao")
    g.tick(2)
    top(g)
    checkpoint(g, "screen")
    move(5, 0)
    move(5, 1)
    rotate(1, 1)
    g.slot("l5_zhaoming")
    g.click(*seat(3))
    rotate(3, 2)
    rotate(0, 1)
    g.tick(8)
    g.look("focus-start")
    g.flag("l5_light")

    # 盘边一枚玉钮：拖到半路，再点第五道刻痕
    def stop(k):
        return g.js(
            """k=>{const phi=(160-140/6*k)*Math.PI/180;return project(C.stage.scene.getObjectByName("合影").localToWorld(new T.Vector3(.97*Math.cos(phi),.97*Math.sin(phi),.12)))}""",
            k,
        )

    drag_object(g, stop(0), stop(2))
    assert g.js("C.state.get('l5_focus', null)") == 2, "玉钮没拖到第三道"
    g.look("focus-half")
    checkpoint(g, "focusmid")
    g.click(*stop(4))
    g.tick(17)
    g.flag("l5_bi")
    g.look("focus-done")
    g.hit(0)
    g.look("note5")
    g.keys("Escape", 11)
    g.flag("l5_note")
    g.click(*seat(0), 8)
    g.flag("l5_finale")
    checkpoint(g, "05")
    leave(g, 6)


def sixth(g):
    front = lambda i: "第%s口正面" % "一二三四五六"[i]
    bird = lambda i: "第%s口小鸟" % "一二三四五六"[i]
    zone(g, "play6")
    # 先敲错两声：矮了、高了都不罚
    named(g, front(3), 2.4)
    named(g, front(0), 1.4)
    named(g, front(0), 2.4)
    for name in [bird(2), front(1), bird(3)]:
        named(g, name, 1.6)
    g.look("six-half")
    checkpoint(g, "tune")
    assert g.js("C.state.get('l6_tune').got") == 4
    named(g, front(2), 1.6)
    named(g, bird(4), 6)
    g.flag("l6_shu")
    g.look("drawer6")
    named(g, "抽屉", 1.6)
    g.flag("l6_qing_got")
    g.look("qing6")
    g.keys("Escape", 0.6)
    named(g, "空钩", 2)
    g.flag("l6_qing")
    # 画错一笔，点铜盖扫掉；六笔里错在第三笔，前两笔留下
    named(g, front(1), 1.2)
    named(g, "铜盖", 1)
    assert g.js("C.state.get('l6_tune').laid.length") == 0
    for name in [front(3), bird(5), front(5), bird(0), front(4)]:
        named(g, name, 1.2)
    named(g, bird(1), 3.5)
    assert g.js("C.state.get('l6_tune').laid.join()") == "6,1"
    g.look("star6")
    for name in [front(4), bird(0), front(5)]:
        named(g, name, 1.2)
    named(g, bird(1), 2)
    g.flag("l6_sheng")
    g.tick(34)
    g.look("tube-note")
    g.keys("Escape", 8)
    g.flag("l6_finale")
    checkpoint(g, "06")
    leave(g, 7)


def open_chest(g):
    g.click(624, 298, 1.8)
    view(g, "ren7")
    g.click(680, 446, 1.5)
    view(g, "xiong7")
    # 朱漆盘升到腰前
    g.tick(1.2)
    g.look("chest")
    named(g, "盘里的肝")
    g.look("held")


def seventh(g):
    open_chest(g)
    # 形状不对的槽放不进
    named(g, "槽口心", 1)
    assert g.js("C.state.get('l7_organs',0)") == 0
    for o in "肝心脾肺肾":
        if o != "肝":
            named(g, "盘里的" + o, 1)
        # 回应自己演，不挡手：放完接着拿下一件
        named(g, "槽口" + o, 0.8)
    g.tick(36)
    g.flag("l7_hehui")
    g.look("ready7")
    checkpoint(g, "pose")
    pose = "C.state.get('l7_pose',null).join('')"
    start = g.js(pose)
    # 点脸：它再做一遍，姿态不变
    named(g, "脸", 12)
    assert g.js(pose) == start
    # 走一手，拉腰间的玉环退回来
    named(g, "左帽翅", 1.5)
    assert g.js(pose) != start
    named(g, "腰间玉环", 1.5)
    assert g.js(pose) == start
    ring = {"压": "左帽翅", "抬": "右帽翅", "息": "护心镜"}
    for j, m in enumerate("压息抬息压压息抬抬"):
        named(g, ring[m], 1.8)
        if j == 3:
            checkpoint(g, "dancemid")
    g.tick(40)
    g.flag("l7_liu")
    g.look("song7")
    ix = g.js("apps().findIndex(o=>o.userData.ia.name==='捧手')")
    x, y = grab(g, ix)
    g.drag(x, y, x, y - 100, 22)
    g.flag("l7_wu")
    g.look("heart7")
    g.hit(0, 25)
    g.flag("l7_finale")
    checkpoint(g, "07")
    leave(g, 8)


def eighth(g):
    def at(name):
        return g.js("n=>project(new T.Box3().setFromObject(apps().find(o=>o.userData.ia.name===n)).getCenter(new T.Vector3()))", name)

    g.look("twilight")
    named(g, "师父的信")
    g.keys("Escape")
    g.tick(1)
    g.look("goal8")
    # 走一夜：水钟在书案那头，点它就放水
    zone(g, "xy8")
    named(g, "水钟", 16)
    view(g, "xy8")
    g.look("night8")
    g.back()
    zone(g, "ren8")
    g.slot("muxin")
    named(g, "胸口", 2.6)
    g.flag("l8_xin")
    g.slot("lens")
    named(g, "左手", 2)
    assert g.js("__xj.ctx.state.get('l8_pose').join()") == "6,6,1"
    g.look("mirror8")
    # 走到夜半它停住，当场转铜人：一手拖过两格，先拖反了再拖回来
    named(g, "水钟", 9)
    g.look("noon8")
    x, y = at("转座")
    g.drag(x, y, x + 100, y, 0.6)
    assert g.js("__xj.ctx.state.get('l8_pose')[1]") == 7
    g.look("wrong8")
    g.drag(x, y, x - 290, y, 0.6)
    g.tick(10)
    g.flag("l8_plate")
    g.look("chart-start")
    checkpoint(g, "stars")
    if "--reload" in sys.argv:
        g.pg.reload()
        g.pg.wait_for_function(
            "window.__xj && __xj.ctx.rig.current?.id === 'compare8' && !__xj.ctx.rig.busy && !__xj.ctx.input.locked",
            timeout=90000,
        )
        g.ready()
        g.look("chart-reloaded")
    chart(g)


def chart(g):
    view(g, "compare8")
    W, H = g.js("[innerWidth, innerHeight]")
    turn = "()=>C.stage.scene.getObjectByName('辨星').children[0].rotation.z"

    def spin(deg):
        # 按着铜盘绕盘心走一段弧
        m, r = g.pg.mouse, min(W, H) * 0.3
        n = max(2, round(abs(deg) / 6))
        pt = lambda i: (W / 2 + r * math.cos(math.radians(20 + deg * i / n)), H / 2 - r * math.sin(math.radians(20 + deg * i / n)))
        m.move(*pt(0))
        m.down()
        for i in range(1, n + 1):
            m.move(*pt(i))
        m.up()
        g.tick(0.4)

    # 拖反了，图跟着手走，不算错
    was = g.js(turn)
    spin(30)
    assert abs(g.js(turn) - was) > 0.4 and not g.js('C.state.has("l8_zhao")')
    spin(-90)
    g.look("chart-near")
    spin(-80)
    g.tick(5)
    assert abs(g.js(turn)) < 1e-6
    g.look("chart-guest")
    named(g, "多出来的星", 48)
    g.flag("l8_zhao")
    g.look("return8")
    named(g, "左手", 3)
    g.flag("l8_di")
    checkpoint(g, "returned")
    g.back()
    zone(g, "xia8")
    g.look("desk8")
    g.slot("lens")
    named(g, "暗屉", 11)
    g.flag("l8_feng")
    g.look("candle8")
    named(g, "案头的烛", 15)
    g.flag("l8_finale")
    checkpoint(g, "08")
    if g.pg.locator(".read-all").count():
        g.button(".read-all")
    g.pg.wait_for_timeout(1350)
    g.look("final8")
    g.button(".ending-row button", 5)
    g.pg.wait_for_timeout(1500)
    g.look("end8")


def only(g, n):
    # 只走一关：从上一关通关的存档起（--only=3）
    g.pg.goto("http://localhost:5183/?play&mute&bg&level=%d" % n)
    g.pg.wait_for_function("window.__xj && !__xj.ctx.input.locked && !__xj.ctx.rig.busy", timeout=90000)
    g.ready()
    [None, first, second, third, fourth, fifth, sixth, seventh, eighth][n](g)
    g.check()


def walk():
    with sync_playwright() as p:
        g = Test(p)
        try:
            one = next((int(a[7:]) for a in sys.argv if a.startswith("--only=")), 0)
            if one:
                return only(g, one)
            first(g)
            leave(g, 2)
            second(g)
            moon(g)
            third(g)
            fourth(g)
            fifth(g)
            sixth(g)
            seventh(g)
            eighth(g)
            assert g.js("C.state.items.length") == 0
            for flag in ["finale"] + ["l%d_finale" % n for n in range(2, 9)]:
                g.flag(flag)
            assert g.pg.get_by_text("回到卷首", exact=True).count() == 1
            g.check()
            print("八关全部走通，手中物品已清空")
        except Exception:
            g.pg.screenshot(path=str(g.out / "failure.jpg"))
            raise
        finally:
            g.close()


if __name__ == "__main__":
    walk()
