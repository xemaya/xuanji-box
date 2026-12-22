"""八关连玩回归。使用本地构建和独立、静音的 Chromium 上下文。

在工程根目录运行 npm run test:play。需要 Python 3.10+、Playwright 和 Chrome。
脚本用投影找屏幕坐标，发指针和键盘事件。时钟加速，不改存档、不调用解题函数或跳转机位。
默认一镜到底，--reload 会在第四关入台中途和第八关辨星时刷新。每次运行的截图和存档都写到独立临时目录。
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
    (g.out / (key + ".json")).write_text(g.js('localStorage.getItem("xuanji-box-save-v1")'))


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
    for r, n in [(0.54, 4), (0.8, 7), (1.06, 10)]:
        for _ in range(n):
            g.face("top", 0, -r, 0.12, 0.25)
    g.tick(2)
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


def stars(g):
    if g.js("C.rig.current.id") == "armil":
        g.click(572, 286, 2)
        if g.js("C.rig.current.id") == "sight":
            g.back()
    view(g, "armilCore")
    g.button('.scope-entry button:has-text("看刻字环")', 1.3)
    view(g, "armilTime")
    for i, r in enumerate([1.89, 1.62]):
        g.click(*g.js("([i,r])=>project(apps()[i].localToWorld(new T.Vector3(0,.056,r)))", [i, r]), 1.5)
    g.hit(2, 3)
    g.flag("l2_time")
    g.keys("Space", 1)
    g.look("seam")
    if g.js("C.rig.current.id") == "armilSeam":
        g.back()
    g.back()
    g.keys("Space", 0.8)
    g.look("return2")
    view(g, "armilCore")
    g.button('.scope-entry button:has-text("望入玉衡")', 2)

    def sky(name):
        g.button('.l2-bar button:has-text("星盘")', 0.3)
        g.pg.wait_for_timeout(500)
        x, y = g.js(
            """name=>{
           const b=document.querySelector('.finder').getBoundingClientRect(),d=Math.PI/180;
           const P=new T.Vector3(23.7,22.42,-26.64).normalize(),N=P.clone().setY(0).normalize();
           const axis=P.clone().cross(new T.Vector3(0,1,0)).normalize(),pole=P.clone().applyAxisAngle(axis,2.5*d)
           const J=new T.Vector3(-Math.sin(66*d)*Math.cos(9*d),Math.sin(9*d),-Math.cos(66*d)*Math.cos(9*d))
           const V=name=='pole'?P:J.applyAxisAngle(pole.clone().cross(J).normalize(),91*Math.PI/182.625-J.angleTo(pole))
           const R=(Math.PI/2-Math.asin(V.y))/(Math.PI*2/3)*168/Math.hypot(V.x,V.z);
           return [b.x+b.width*(.5+R*(-V.x*N.z+V.z*N.x)/400),b.y+b.height*(.5-R*(V.x*N.x+V.z*N.z)/400)]
        }""",
            name,
        )
        g.click(x, y, 2)

    sky("pole")
    g.button('.l2-bar button:has-text("定极")', 6)
    g.flag("l2_pole")
    sky("jiao")
    g.button('.l2-bar button:has-text("定始")', 1)
    g.look("measureStart")
    for i, n in enumerate([3, 10]):
        for j in range(n):
            g.pg.locator(".l2-dial").nth(i).locator("button").nth(1).click()
            g.tick(0.18)
    g.keys("Space", 2)
    g.look("guest")
    g.button('.l2-bar button:has-text("记")', 40)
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


def third(g):
    g.hit(0)
    g.slot("chaoben")
    g.button('.note-tab[data-i="1"]')
    g.button('.note-tab[data-i="2"]')
    g.keys("Space", 0.85)
    g.flag("l3_diary")
    g.keys("Escape")
    g.keys("Space", 0.8)
    zone(g, "xy")
    zone(g, "water")
    zone(g, "gate")
    g.look("gate")
    for i, n in enumerate([3, 2]):
        for _ in range(n):
            x, y = grab(g, i)
            g.click(x, y - 14, 0.4)
    g.hit(2, 8)
    g.flag("l3_gua")
    g.look("tank")
    g.hit(0)
    g.flag("got_guapai")
    g.back()
    view(g, "water")
    g.hit(0, 1.8)
    g.look("pots3")
    for a, b in [(3, None), (0, 2), (0, 1), (3, None), (1, 2), (0, 1), (3, None), (1, 2)]:
        g.hit(a, 3 if b is None else 0.25)
        if b is not None:
            g.hit(b, 4)
    g.flag("l3_pots")
    checkpoint(g, "pots")
    g.back()
    g.back()
    zone(g, "esc")
    g.hit(2)
    g.hit(3)
    for _ in range(3):
        g.hit(0, 1.3)
    g.look("esc3")
    g.hit(3)
    for _ in range(4):
        g.hit(0, 1.3)
    g.hit(3, 2)
    g.flag("l3_sync")
    g.back()
    zone(g, "ge")
    zone(g, "shipai")
    for _ in range(2):
        g.button('.date-adjust button:has-text("进十日")')
    for i, n in enumerate([3, 4]):
        for _ in range(n):
            x, y = grab(g, i)
            g.click(x, y + (-22 if i == 0 else 22), 0.45)
    g.hit(2, 2)
    g.look("date")
    g.flag("l3_date")
    checkpoint(g, "date")
    g.back()
    zone(g, "men")
    g.slot("guapai")
    g.hit(0, 3)
    g.look("tiles")
    for i in range(12):
        g.hit(i + 1, 0.4)
        g.hit(i + 13, 0.95)
    checkpoint(g, "tiles")
    g.look("alltiles")
    g.hit(28, 8)
    g.flag("l3_xiaoxi")
    g.back()
    g.back()
    zone(g, "esc")
    g.hit(4, 55)
    g.flag("l3_finale")
    checkpoint(g, "03")
    leave(g, 4)


def named(g, name, t=1):
    # 车在移动，每一帧的屏幕落点都不一样。
    ix = g.js("n=>apps().findIndex(o=>o.userData.ia.name===n)", name)
    assert ix >= 0, name
    g.hit(ix, t)


def fourth(g):
    named(g, "工具架")
    g.flag("l4_took10")
    named(g, "试车记")
    g.keys("Escape", 1)
    g.flag("l4_scroll")
    named(g, "车厢后门", 2)
    view(g, "cabin4")
    g.look("cabin")
    named(g, "备件槽")
    g.flag("l4_took3")
    g.hit(0, 2)
    g.hit(3, 7)
    g.flag("l4_hang")
    g.back()
    g.tick(1.4)
    g.look("outside")
    named(g, "鼓车", 1.8)
    view(g, "gu4")
    g.look("drum4")
    g.slot("xuanfeng")
    g.hit(0)
    g.slot("shichi")
    g.hit(1)
    g.hit(2, 2)
    g.flag("l4_gu")
    g.back()
    g.tick(1.2)
    checkpoint(g, "repaired")
    g.hit(11, 5)
    g.flag("l4_chu")
    g.keys("Space", 2)
    g.look("rose")
    for _ in range(6):
        named(g, "木仙人", 0.28)
    g.flag("l4_jiao")
    g.slot("xia")
    named(g, "木仙人", 4)
    g.flag("l4_pin")
    g.keys("Space", 2)
    named(g, "鼓车", 4)
    g.flag("l4_gua")
    checkpoint(g, "hitched")
    route(g)


def route(g):
    def pad():
        if not g.pg.locator(".drive-pad").is_visible():
            g.button('.drive-bar button:has-text("试走")')

    def step(m, t=0.9):
        pad()
        if "折" in m:
            g.button('.drive-pad button:has-text("垫' + m[0] + '轮")')
        sel = '.drive-pad [data-move="' + m + '"]'
        g.button(sel, 0.12)
        g.button(sel, t if m in ["进", "退"] else max(4.3, t))

    pad()
    g.look("planning")
    for m in ["进"] * 4 + ["左折"] + ["进"] * 4:
        step(m, 1.6)
    g.button('.drive-bar button:has-text("收起")')
    g.look("gate4")
    named(g, "车撑", 17)
    g.flag("l4_lu")
    view(g, "dock4")
    checkpoint(g, "gate4")
    pad()
    step("进")
    step("进")
    checkpoint(g, "dockmid")
    g.look("court")
    if "--reload" in sys.argv:
        g.pg.reload()
        g.pg.wait_for_function("window.__xj && !__xj.ctx.input.locked", timeout=90000)
        g.ready()
    assert g.js("C.state.flags.l4_dock_at[1]") == 3
    pad()
    g.button('.drive-bar button:has-text("悔一步")')
    assert g.js("C.state.flags.l4_dock_at[1]") == 2
    for m in ["进"] * 3 + ["右折退", "左折", "退", "右弧退", "退", "退", "右弧"] + ["退"] * 5:
        step(m, 1.65)
    g.tick(55)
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
    g.tick(4)
    g.look("focus-start")
    g.flag("l5_light")

    def adjust(i, j):
        x, y = g.js(
            """a=>{const phi=Math.PI/2+a[0]*2*Math.PI/3, r=1.15+.116*a[1];return project(C.stage.scene.getObjectByName("合影").localToWorld(new T.Vector3(r*Math.cos(phi),r*Math.sin(phi),.15)))}""",
            [i, j],
        )
        g.click(x, y)

    adjust(0, 4)
    adjust(1, 1)
    g.look("focus-half")
    checkpoint(g, "focusmid")
    adjust(2, 5)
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
    g.hit(0)
    g.slot("pudu", 0.4)
    g.button('.note-tab[data-i="1"]')
    g.keys("Escape")
    top(g)
    g.click(216, 351, 1.4)
    view(g, "play6")
    g.hit(5)
    g.hit(10)
    g.button('.tune button:has-text("撤一音")')
    g.button('.tune button:has-text("吹灰")')
    for index in [10, 11, 16]:
        g.hit(index)
    g.look("six-half")
    checkpoint(g, "phrase")
    for index in [11, 5, 0]:
        g.hit(index)
    g.tick(9)
    g.flag("l6_shu")
    g.look("qing6")
    g.click(550, 345, 1.7)
    g.flag("l6_qing_got")
    g.back()
    view(g, "play6")
    g.slot("qing")
    g.hit(30, 1.3)
    g.flag("l6_qing")
    g.look("sheng6")
    for i in [11, 5, 10, 21, 16, 30]:
        g.hit(i, 0.9)
    g.tick(75)
    g.flag("l6_sheng")
    g.look("bell-note")
    g.keys("Escape", 8)
    g.flag("l6_finale")
    checkpoint(g, "06")
    leave(g, 7)


def open_chest(g):
    g.click(624, 298, 1.8)
    view(g, "ren7")
    g.click(680, 446, 1.5)
    view(g, "xiong7")
    g.look("chest")
    g.hit(0, 1)
    g.look("held")


def seventh(g):
    open_chest(g)
    for i in range(5):
        if i:
            g.hit(0, 1.4)
        g.hit(1, 4.2)
        if g.js("C.rig.current.id") != "xiong7":
            break
    g.tick(30)
    g.flag("l7_hehui")
    g.look("ready7")
    checkpoint(g, "pose")
    g.button('.breath button:has-text("重看")', 12)
    g.hit(0, 1)
    g.button('.breath button:has-text("退一手")')
    for j, i in enumerate([0, 8, 4, 8, 0, 0, 8, 4, 4]):
        g.hit(i, 1.6)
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
    g.look("twilight")
    g.hit(0)
    g.keys("Escape")
    g.button('.watch8 button:has-text("放水观月")', 22)
    view(g, "an8")
    g.click(820, 338, 1.7)
    view(g, "ren8")
    g.slot("muxin")
    g.hit(2, 2.6)
    g.flag("l8_xin")
    g.slot("lens")
    g.hit(0, 2)
    g.look("mirror8")
    g.button('.watch8 button:has-text("再放水")', 10)
    g.look("noon8")
    for n in range(2):
        x, y = grab(g, 3)
        g.drag(x, y, x - 90, y, 1.65)
    g.tick(8)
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
        g.pg.locator('.comparison button:has-text("右转")').wait_for(state="visible")
        g.look("chart-reloaded")
    chart(g)


def chart(g):
    view(g, "compare8")
    g.button('.comparison button:has-text("留印")')
    g.look("bad8")
    assert not g.js('C.state.has("l8_zhao")')
    for _ in range(4):
        g.button('.comparison button:has-text("右转")', 0.45)
    g.look("chart-match")

    # 入角三度，去极百一度。先选一颗旧星作反例。
    def star(num):
        x, y = g.js(
            """n=>{
          const o=C.stage.scene.getObjectByName("辨星").children.find(m=>m.isInstancedMesh)
          const m=new T.Matrix4()
          const pts=Array.from({length:o.count},(_,i)=>{o.getMatrixAt(i,m);return new T.Vector3().setFromMatrixPosition(m)})
          const list=pts.filter(v=>v.x<-1 && Math.abs(v.y)<.2).sort((a,b)=>a.x-b.x)
          return project(o.localToWorld(list[n].clone()))
        }""",
            num,
        )
        g.click(x, y, 0.35)

    star(1)
    g.button('.comparison button:has-text("留印")')
    g.look("old8")
    star(0)
    g.look("chart-guest")
    g.button('.comparison button:has-text("留印")', 48)
    g.flag("l8_zhao")
    g.look("return8")
    g.hit(0, 3)
    g.flag("l8_di")
    checkpoint(g, "returned")
    g.back()
    zone(g, "xia8")
    g.look("desk8")
    g.slot("lens")
    g.hit(1, 11)
    g.flag("l8_feng")
    g.look("candle8")
    g.hit(1, 15)
    g.flag("l8_finale")
    checkpoint(g, "08")
    if g.pg.locator(".read-all").count():
        g.button(".read-all")
    g.pg.wait_for_timeout(1350)
    g.look("final8")
    g.button(".ending-row button", 5)
    g.pg.wait_for_timeout(1500)
    g.look("end8")


def walk():
    with sync_playwright() as p:
        g = Test(p)
        try:
            first(g)
            leave(g, 2)
            second(g)
            stars(g)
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
