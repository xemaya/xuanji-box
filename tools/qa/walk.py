"""八关连玩回归。使用本地构建和独立、静音的 Chromium 上下文。

在工程根目录运行 npm run test:play。需要 Python 3.10+、Playwright 和 Chrome。
脚本用投影找屏幕坐标，发指针和键盘事件。时钟加速，不改存档、不调用解题函数，也不跳转机位（只有 --reload 刷新以后回到原来那一处用了一次跳转）。
默认一镜到底。--reload 会在每一关的半路刷新网页，核对旗标和物品一样不少再接着走：第一、三、五、六关在 REOPEN 列的几处，第二关七处，
第四关吸正了还没挂上时，第七关勾着背板、举臂到一半和取心以前，第八关齿轮转到一半、星图转到一半、满屋一起动过以后。每次运行的截图和存档都写到独立临时目录。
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
            const L=s.grade.uniforms.uLens.value,far=Math.hypot(A,1)/2,fit=1+L*(.06*far*far+.0025*(.4+far*2));
            q.x*=fit;q.y*=fit;
            let f=1;
            for(let i=0;i<5;i++) f=1+.015*L*(A*A*q.x*q.x+q.y*q.y)/(f*f);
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


# --reload 时，走到这几处就刷新网页，核对旗标和物品一样不少，回到原来的机位接着走。
# 第二、四、七、八关要停在特定的机位上，各自在关里刷新
REOPEN = "niche tiger jade four parts3 pian3 sluice3 lid5 sides5 drawers5 turned5 spin5 parts6 cords6 rang6 star6".split()


def checkpoint(g, key):
    (g.out / (key + ".json")).write_text(g.js('localStorage.getItem("xuanji-box-save-v1")||JSON.stringify({v:3,flags:C.state.flags,items:C.state.items})'))
    if "--reload" in sys.argv and key in REOPEN:
        reopen(g, key)


def reopen(g, key):
    have = "JSON.stringify([Object.entries(C.state.flags).sort((a,b)=>a[0]<b[0]?-1:1),C.state.items])"
    was, at = g.js(have), g.js("C.rig.current.id")
    g.pg.reload()
    g.pg.wait_for_function("window.__xj && !__xj.ctx.input.locked && !__xj.ctx.rig.busy", timeout=90000)
    g.ready()
    now = g.js(have)
    assert now == was, (key, "刷新以后存档变了", was, now)
    home = g.js("C.rig.current.id")
    if home != at:
        g.js("id=>{__xj.go(id)}", at)
        g.tick(2.5)
        view(g, at)
    print("刷新", key, home, "→", at, flush=True)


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
    """浑仪：灌水调平、装璇玑和曲柄、摇出火珠、拧开龙嘴拿铜钩、拔银销、松外环、抽玉衡，最后让月光穿过三道环"""
    m = g.pg.mouse

    def at(name, x=0, y=0, z=0):
        return g.js("a=>project(apps().find(o=>o.userData.ia.name===a[0]).localToWorld(new T.Vector3(a[1],a[2],a[3])))", [name, x, y, z])

    def fit(part, gap, t=5):
        g.slot(part)
        named(g, gap, t)
        g.flag("l2_on_" + part)

    def circle(x, y, r, deg, a=0, sec=0.04):
        # 绕着 (x,y) 画圈，逆时针为正
        pt = lambda d: (x + r * math.cos(math.radians(d)), y - r * math.sin(math.radians(d)))
        m.move(*pt(a))
        m.down()
        n = max(2, int(abs(deg) / 5))
        for i in range(1, n + 1):
            m.move(*pt(a + deg * i / n))
            g.tick(sec)
        m.up()
        g.tick(1)

    def rings():
        return g.js("C.state.get('l2_rings3')||[-12,-8,-16]")

    def crank(cells):
        # 按住内环，绕着它的正中拖；走过了要紧的地方会吸住一下，差的再补
        goal = rings()[0] + cells
        for _ in range(4):
            left = goal - rings()[0]
            if not left or g.js("C.state.has('l2_rings')"):
                return
            x, y, r = g.js("""()=>{
              const cam=C.stage.camera,c=C.rig.current.target,up=new T.Vector3(0,1.58,0).applyQuaternion(cam.quaternion).add(c);
              const [x,y]=project(c.clone()),[,t]=project(up);return [x,y,y-t]
            }""")
            circle(x, y, r, left * 15 + (4 if left > 0 else -4), a=20)

    def again(id=None):
        # --reload：半路关掉再打开，接着往下走
        if "--reload" not in sys.argv:
            return
        g.pg.reload()
        g.pg.wait_for_function("window.__xj && !__xj.ctx.input.locked && !__xj.ctx.rig.busy", timeout=90000)
        g.ready()
        g.tick(1)
        if id:
            zone(g, id)

    # 扶正它
    named(g, "水壶")
    g.flag("got_ewer")
    zone(g, "armilBase")
    g.slot("ewer")
    named(g, "十字水槽", 5)
    g.flag("l2_water")
    g.look("water2")
    again("armilBase")
    for name, n in [("「子」头的螺柱", -3), ("「卯」头的螺柱", -2)]:
        circle(*at(name, 0, 0.35, 0), 60, n * 90)
        g.look("screw2-" + name[1])
    g.tick(4)
    g.flag("l2_level")
    view(g, "armilDoor")
    named(g, "曲柄")
    g.flag("got_bing2")
    g.look("door2")
    # 环心、轴头
    top(g)
    again()
    zone(g, "armilCore")
    fit("xuanji", "内环当中空着一只圆座")
    zone(g, "armilRings")
    fit("bing2", "极轴外头露着一截方头")
    view(g, "armilRings")
    g.look("crank2")
    crank(5)
    named(g, "火珠")
    g.flag("got_zhu2")
    checkpoint(g, "pearl")
    # 闭嘴的龙
    top(g)
    again()
    zone(g, "armilShut")
    circle(*at("青珠"), 55, -280)
    g.tick(2)
    g.flag("l2_jaw")
    g.look("jaw2")
    named(g, "铜钩")
    g.flag("got_gou2")
    # 银销
    top(g)
    again()
    zone(g, "armilRings")
    fit("gou2", "银销头上有个小环", 3)
    view(g, "armilPin")
    a, b = at("铜钩"), at("铜钩", 0, 0.9, 0)
    g.drag(*a, *b, 4, steps=14)
    g.flag("l2_pin")
    g.look("pin2")
    checkpoint(g, "pin")
    # 第四条龙
    top(g)
    again()
    zone(g, "armilFour")
    fit("zhu2", "第四条龙手里空着", 7)
    view(g, "armilRings")
    # 铜舌、玉衡
    crank(-8)
    g.tick(4)
    g.flag("l2_tongue")
    view(g, "armilTray")
    again("armilTray")
    g.look("tongue2")
    a, b = at("玉衡"), at("玉衡", 0, 1.3, 0)
    g.drag(*a, *b, 2, steps=14)
    g.flag("got_heng2")
    zone(g, "armilRings")
    fit("heng2", "内环上一对空卡口", 6)
    checkpoint(g, "tube")
    again("armilRings")
    # 月光穿环
    for i, cells in enumerate([-15, 9, -3]):
        crank(cells)
        g.look("rings2-" + str(i + 1))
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
    def at(name):
        # 从这样东西的正中往外找，找到一处鼠标真能点着它的地方
        pt = g.js(
            """name=>{
            const P=C.input,hit=(x,y)=>{
                if(document.elementFromPoint(x,y)!==C.stage.canvas)return false;
                P.setRay({clientX:x,clientY:y},C.stage.camera);
                return P.pick()?.ia.name===name
            };
            for(const o of apps().filter(o=>o.userData.ia.name===name)){
                const [X,Y]=project(new T.Box3().setFromObject(o).getCenter(new T.Vector3()));
                for(let r=0;r<260;r+=7)for(let a=0;a<24;a++){
                    const x=Math.round(X+r*Math.cos(a*.262)),y=Math.round(Y+r*Math.sin(a*.262));
                    if(Number.isFinite(x+y)&&hit(x,y)&&hit(x+3,y)&&hit(x,y+3))return [x,y]
                }
            }
            return null
        }""",
            name,
        )
        if not pt:
            g.look("no-" + name)
            raise ValueError("摸不到 " + name)
        return pt

    def tap(name, t=1.2):
        g.click(*at(name), t)

    def pull(name, dx, dy=0, t=2.5):
        x, y = at(name)
        g.drag(x, y, x + dx, y + dy, t, steps=18)

    def crank(turns):
        # 捏着柄头，绕着摇柄的轴画圈
        cx, cy = g.js("()=>project(new T.Box3().setFromObject(apps().find(o=>o.userData.ia.name==='摇柄')).getCenter(new T.Vector3()))")
        a0, r = -math.pi / 2, 34
        g.pg.mouse.move(cx, cy - r)
        g.pg.mouse.down()
        for i in range(1, round(turns * 24) + 1):
            a = a0 + i * math.pi / 12
            g.pg.mouse.move(cx + r * math.cos(a), cy + r * math.sin(a))
            g.tick(0.05)
        g.pg.mouse.up()

    def rolls():
        # 鼓车贴着手走：每个推得着车的机位，各往左、右拖 200 像素。车身比着地面要同向，走手的 0.5 到 1.5 倍，松手不回弹
        # （看车尾的时候，松了手镜头会跟过去，所以走了多远量的是车和它原来停的那块地在屏幕上隔开多远，回不回弹量的是车在场景里挪没挪）
        body = "C.input.targets.find(o=>o.userData.ia?.name==='摇柄').parent"
        mid = "p=>{const w=%s.localToWorld(new T.Vector3(0,1.7,0));return p?project(w)[0]-project(new T.Vector3(...p))[0]:w.toArray()}" % body
        where = "%s.getWorldPosition(new T.Vector3()).x" % body
        # 开局停的地方。挂车处往后 0.718 格
        home = -0.718

        def put():
            for _ in range(8):
                s = g.js("C.state.get('l4_gun')")
                if abs(s - home) < 0.02:
                    return
                dx, dy = g.js(
                    "d=>{const b=%s,w=b.getWorldPosition(new T.Vector3()),a=project(w.clone()),e=project(w.add(new T.Vector3(d*.4,0,0)));return [e[0]-a[0],e[1]-a[1]]}" % body,
                    home - s,
                )
                # 太短的一下会当成点：先出去一截，再回到该停的地方
                x, y = at("鼓车")
                g.pg.mouse.move(x, y)
                g.pg.mouse.down()
                g.pg.mouse.move(x + 24, y, steps=3)
                g.pg.mouse.move(x + dx, y + dy, steps=12)
                g.tick(0.5)
                g.pg.mouse.up()
                g.tick(0.8)

        for id in ("yard4", "gu4", "jing4", "wei4", "gou4"):
            for hand in (-200, 200):
                g.js("()=>C.rig.snap('yard4')")
                g.tick(0.4)
                put()
                if id != "yard4":
                    g.js("id=>C.rig.go(id,.01)&&0", id)
                    g.tick(0.6)
                x, y = at("鼓车")
                p = g.js(mid, None)
                g.pg.mouse.move(x, y)
                g.pg.mouse.down()
                g.pg.mouse.move(x + hand, y, steps=24)
                g.tick(0.5)
                b = g.js(mid, p)
                seen = g.js("n=>{const o=apps().find(o=>o.userData.ia.name===n);const q=project(new T.Box3().setFromObject(o).getCenter(new T.Vector3()));return q[0]>60&&q[0]<innerWidth-60}", "铜圆盘")
                assert id != "wei4" or seen, "推着推着圆盘出了画面"
                was = g.js(where)
                g.pg.mouse.up()
                g.tick(0.1)
                back = abs(g.js(where) - was)
                k = b / hand
                g.tick(1.2)
                # 推到头了（后头是石沿，前头是沟里的石坎）就停在那儿：只要求同向
                at_s = g.js("C.state.get('l4_gun')")
                end = at_s < -1.97 or at_s > 0.54
                print("  推车 %s 手 %d 车 %.0f 倍 %.2f 停在 %.2f%s" % (id, hand, b, k, at_s, " 到头" if end else ""))
                assert (0.1 if end else 0.5) <= k <= 1.5 and back < 0.01, (id, hand, k, back)
        g.js("()=>C.rig.snap('yard4')")
        g.tick(0.4)

    # 从第三关连着走进来：等开场的镜头走完，手松开了再动
    for _ in range(40):
        if g.js("!C.input.locked && !C.rig.busy"):
            break
        g.tick(0.5)
    # 鼓车那条线：门里的鼓槌给小木偶，往后一滚，鼓响、箱开；再滚，尾箱也开
    tap("车厢后门", 3)
    view(g, "men4")
    g.look("men4")
    tap("鼓槌", 1.2)
    g.back(1.6)
    g.slot("chui4")
    tap("小木偶的空拳头", 3.5)
    g.flag("l4_on_chui4")
    # 装槌时已经凑近了。一把推过去：鼓响、豁口从横木跟前经过，车一直跟着手；松了手，镜头看一眼铜珠和底箱、看一眼小门，自己回到原来这儿
    view(g, "gu4")
    pull("鼓车", -150, 0, 9)
    g.flag("l4_zhu")
    g.flag("l4_wei")
    view(g, "gu4")
    g.back(1.6)
    tap("铜圆盘", 1.8)
    checkpoint(g, "wei4")
    view(g, "wei4")
    tap("车辖", 1.2)
    g.back(1.6)
    rolls()
    # 右轮三步：滚到轴头跟前；按住往里推到底；车辖插进眼口，往下按到底
    tap("卸下来的轮子", 3)
    view(g, "lun4")
    assert g.js("C.state.get('l4_lunzi')") == "near"
    pull("卸下来的轮子", -190, 10, 2)
    g.flag("l4_lun")
    g.look("lun4")
    g.slot("xia4")
    tap("轴头上的销眼", 1.6)
    if "--reload" in sys.argv:
        g.pg.reload()
        g.pg.wait_for_function("window.__xj && !__xj.ctx.input.locked", timeout=90000)
        g.ready()
        assert g.js("C.state.get('l4_kou')") is True
        g.js("()=>C.rig.go('lun4',.01)&&0")
        g.tick(0.6)
    pull("眼口上的车辖", 0, 120, 4)
    g.flag("l4_on_xia4")
    tap("木楔", 1.2)
    g.back(1.6)
    # 没塞木楔先摇：车溜了，锤落回去
    tap("摇柄", 1.8)
    view(g, "jing4")
    crank(1.2)
    g.tick(3.5)
    g.look("slip4")
    assert not g.js("C.state.get('l4_lift',0)")
    g.slot("xie4")
    tap("鼓车", 2)
    crank(2.7)
    g.tick(1)
    g.look("wound4")
    assert g.js("C.state.get('l4_lift',0)") >= 1
    checkpoint(g, "wound4")
    if "--reload" in sys.argv:
        g.pg.reload()
        g.pg.wait_for_function("window.__xj && !__xj.ctx.input.locked", timeout=90000)
        g.ready()
        assert g.js("C.state.get('l4_lift',0)") >= 1 and g.js("C.state.get('l4_xie')") == "drum"
        tap("摇柄", 1.8)
    tap("木手", 1.2)
    g.back(1.6)
    # 总览里拿着木手直接点袖口：先凑近，再装上
    g.slot("shou4")
    tap("木人的袖口", 4)
    view(g, "ren4")
    g.flag("l4_on_shou4")
    g.back(1.6)
    # 中号齿轮装到木人的轴上，取下一只小齿轮，手就始终指着窗
    tap("车厢后门", 1.8)
    view(g, "men4")
    tap("中号齿轮", 1.2)
    g.slot("chi4")
    tap("木人的六角轴", 7)
    # 装好了抬头看木人转身，看完自己回到车厢（刚停稳的 0.4 秒里点齿轮不当真）；小齿轮拿下来，落在底箱的红布上
    if g.js("C.rig.current.id") != "men4":
        g.back(1.6)
        tap("车厢后门", 1.8)
    tap("左边的轴", 2)
    assert g.js("C.state.get('l4_chi').xiao4") == "box"
    g.back(1.6)
    checkpoint(g, "chi4")
    # 都修好了：抓着车尾的铜钩往鼓车那边拖，镜头自己到两车当中；吸正以后停在那儿等，牵杆要人放下来
    def side():
        return g.js("(()=>{const d=Math.PI/2-C.state.get('l4_turn',0);return Math.atan2(Math.sin(d),Math.cos(d))})()")

    for _ in range(8):
        if abs(side()) < 0.002:
            break
        pull("车尾的铜钩", -330, -40, 3)
    g.flag("l4_ren")
    view(g, "gou4")
    g.look("dock4")
    if "--reload" in sys.argv:
        # 吸正了、还没挂的时候刷新：还停在对正的地方，牵杆照样放得下来
        g.pg.reload()
        g.pg.wait_for_function("window.__xj && !__xj.ctx.input.locked", timeout=90000)
        g.ready()
    assert abs(side()) < 0.002 and not g.js("C.state.has('l4_gua')")
    g.tick(2)
    assert not g.js("C.state.has('l4_gua')"), "没人动手，牵杆自己落了"
    tap("牵杆", 6)
    g.flag("l4_gua")
    view(g, "gou4")
    checkpoint(g, "gua4")
    tap("木楔", 8)
    g.look("road4")
    g.tick(45)
    g.flag("l4_finale")
    checkpoint(g, "04")
    leave(g, 5)


def fifth(g):
    def at(name):
        return g.js("n=>project(new T.Box3().setFromObject(apps().find(o=>o.userData.ia.name===n)).getCenter(new T.Vector3()))", name)

    def slide(name, dx, dy, t=1.6):
        # 顺着拖，多拖一点：到头自己停
        x, y = at(name)
        g.drag(x, y, x + dx, y + dy, t, steps=12)

    def fit(part, gap, t=2.6):
        g.slot(part)
        named(g, gap, t)
        g.flag("l5_on_" + part)

    def side(yaw):
        # 在上头的空处横着拖，绕到奁的某一侧（奁自己的方位）
        top(g)
        turn(g, round(g.js("q=>{const e=new T.Euler().setFromRotationMatrix(C.rig.views&&C.stage.scene.getObjectByName('奁').matrixWorld,'YXZ');const w=e.y+q;return Math.atan2(Math.sin(C.rig.yaw-w),Math.cos(C.rig.yaw-w))/.0055}", yaw)))

    # 盖顶：透光镜的镜背合进圆窝 → 花瓣翻开 → 掀盖
    # 站在总览就伸手来掀：让一线、合回去，镜头不转；点一下照旧凑近
    said = lambda: g.js("info()")[4] or ""
    yaw = g.js("C.rig.yaw")
    slide("镜奁的盖子", 0, -90, 1)
    assert "扣着盖沿" in said() and abs(g.js("C.rig.yaw") - yaw) < 0.02, "总览里往上拖盖子，盖子该有反应"
    named(g, "镜奁的盖子", 1.5)
    view(g, "ding5")
    g.look("ding5")
    slide("盖子的前沿", 0, -90, 0.8)
    assert not g.js("C.state.has('l5_lid')"), "花瓣扣着，盖子不该掀得动"
    g.slot("lens")
    named(g, "盖顶的圆窝", 4)
    g.flag("l5_petals")
    slide("盖子的前沿", 0, -330, 3.4)
    g.flag("l5_lid")
    g.look("lid5")
    top(g)
    zone(g, "pan5")
    named(g, "圆玉")
    g.flag("got_yu5")
    checkpoint(g, "lid5")
    # 右侧板：铜珠顺着沟走到头 → 铜提环
    side(1.2)
    zone(g, "you5")
    pts = g.js(
        """()=>{const b=apps().find(o=>o.userData.ia.name==='沟里的铜珠');
        const way=[[0,2],[0,4],[3,4],[3,1],[5,1],[5,3],[7,3],[7,0],[6,0]];
        return way.map(([x,y])=>project(b.parent.localToWorld(new T.Vector3(b.position.x+x*.226,b.position.y+(y-2)*.226,0))))}"""
    )
    m = g.pg.mouse
    m.move(*pts[0])
    m.down()
    for i, (x, y) in enumerate(pts[1:]):
        m.move(x, y, steps=8)
        if i == 3:
            g.tick(0.3)
            g.look("bead5")
    m.up()
    g.tick(2.4)
    g.flag("l5_right")
    g.look("right5")
    named(g, "铜提环")
    g.flag("got_huan5")
    # 左侧板：提环齐了，一提放平 → 铜钮
    side(-1.2)
    zone(g, "zuo5")
    slide("提环", 0, -60, 1)
    assert not g.js("C.state.has('l5_left')"), "只有一只环，板子不该下来"
    fit("huan5", "左侧板上空着的环座")
    slide("提环", 0, -260, 2.4)
    g.flag("l5_left")
    g.look("left5")
    named(g, "铜钮")
    g.flag("got_niu5")
    checkpoint(g, "sides5")
    # 两扇门：圆玉转半圈 → 三只抽屉
    side(0.1)
    zone(g, "zheng5")
    fit("yu5", "两扇门当中的空窝")
    x, y = at("圆玉")
    # 反着转也算数：头一段松手停在半路，铜舌退一截；接着转到头，门开
    for lo, hi in [(0, 7), (7, 17)]:
        for i in range(lo, hi + 1):
            a = -math.radians(i * 10)
            m.move(x + 46 * math.cos(a), y + 46 * math.sin(a))
            if i == lo:
                m.down()
        m.up()
        if lo == 0:
            g.tick(0.6)
            assert -0.6 < g.js("C.state.get('l5_jade',0)") < -0.2 and "铜舌" in said(), "圆玉反着转，该停在半路"
            g.look("jade5")
    g.tick(3.6)
    g.flag("l5_doors")
    g.look("doors5")
    g.click(*at("最下面的抽屉"), 1)
    assert not g.js("C.state.has('l5_lower')"), "挡条别着，下屉不该开"
    slide("铜挡条", 0, 60)
    assert "铜耳" in said(), "扳挡条，该说它让什么托着"
    slide("最上面的抽屉", 0, 110)
    g.flag("l5_upper")
    g.look("upper5")
    named(g, "撑杆", 2)
    g.flag("got_cheng5")
    fit("niu5", "当中那只抽屉的方眼")
    slide("当中的抽屉", 0, 130, 2.6)
    g.flag("l5_middle")
    g.look("middle5")
    # 当中那只开着，挡着最下面那只；整块面板都是抓手，推得回去
    g.click(*at("最下面的抽屉"), 1)
    assert not g.js("C.state.has('l5_lower')"), "上头那只还开着，下屉不该接点"
    slide("当中的抽屉", 0, -100, 2)
    slide("最下面的抽屉", 0, 130, 2)
    g.flag("l5_lower")
    g.look("lower5")
    named(g, "荷叶托", 2)
    g.flag("got_heye5")
    checkpoint(g, "drawers5")
    # 镜架：撑杆 → 立起来，荷叶托 → 张开
    top(g)
    # 没立起来以前，圆座推了又晃回来
    seat = lambda: g.js("()=>{const o=apps().find(o=>o.userData.ia.name==='奁底下的矮圆座');for(let i=0;i<64;i++){const a=i*.0982,p=project(o.parent.localToWorld(new T.Vector3(Math.cos(a)*2.96,.3,Math.sin(a)*2.96)));C.input.setRay({clientX:p[0],clientY:p[1]},C.stage.camera);const q=C.input.pick();if(q&&q.ia.name==='奁底下的矮圆座'&&document.elementFromPoint(...p)===C.stage.canvas)return p}return null}")
    g.click(*seat(), 2)
    assert g.js("C.state.get('l5_turn',0)") == 0, "镜架没立好，圆座不该走"
    zone(g, "pan5")
    g.look("pan5")
    slide("镜架的上沿", 0, -70)
    assert "少一根撑杆" in said(), "扳躺着的架子，该说缺什么"
    fit("cheng5", "镜架边上的空榫窝", 3)
    g.look("rack5")
    slide("镜架的上沿", 0, 70)
    assert "空着" in said(), "扳立着的架子，该让一点、弹回来"
    fit("heye5", "镜架下沿的空槽", 3)
    g.look("lotus5")
    # 五格：推两格，再点三下
    top(g)
    for i in range(5):
        g.click(*seat(), 2.6 if i == 4 else 1.4)
        assert g.js("C.state.get('l5_turn',0)") == i + 1, "圆座没走到第%d格" % (i + 1)
        if i == 2:
            g.look("turn5")
    g.tick(2)
    g.look("facing5")
    checkpoint(g, "turned5")
    # 搁镜 → 影子打在房梁上 → 按着镜架往下拖，影子一路滑进圆盘 → 转镜子，鸟转正 → 奁自己全开
    view(g, "pan5")
    g.slot("lens")
    named(g, "镜架", 2.4)
    assert g.js("C.state.has('l5_lens')"), "镜子没搁上"
    g.tick(3.5)
    assert g.js("C.rig.current.id") == "ying5", "搁上镜子该退开去看光"
    g.look("beam5")
    tilt = lambda: g.js("C.state.get('l5_tilt',0)")
    slide("镜架", 0, 45, 1.4)
    g.look("beamside5")
    assert 0 < tilt() < 5, "拖一小段，影子该走一小段"
    # 拖过头，再拖回来。影子进了圆盘以后，抓镜子是转，抓架子的边框才是倾
    def press(dy):
        x, y = g.js("()=>project(apps().find(o=>o.userData.ia.name==='镜架的上沿').children[1].getWorldPosition(new T.Vector3()))")
        g.drag(x, y, x, y + dy, 1.4, steps=12)

    for i in range(8):
        if tilt() < 6:
            press(110)
    assert tilt() > 5, "拖得过头"
    for i in range(8):
        if tilt() == 5:
            break
        press(34 if tilt() < 5 else -34)
    assert tilt() == 5, "影子没进圆盘"
    g.look("tooth5")
    rim = lambda deg: g.js("d=>{const o=apps().find(o=>o.userData.ia.name==='镜架'),a=d*Math.PI/180;return project(o.localToWorld(new T.Vector3(Math.cos(a)*.5,0,-Math.sin(a)*.5)))}", deg)
    def spin(a, by):
        # 半路上爪子踩上枝就当场吸住，镜子也就不接手了：落点先算好
        way = [rim(a + 5 * i * (1 if by > 0 else -1)) for i in range(abs(by) // 5 + 1)]
        m.move(*way[0])
        m.down()
        for p in way[1:]:
            m.move(*p)
        m.up()
        g.tick(0.8)
    spin(10, 90)
    assert 40 < g.js("C.state.get('l5_spin',0)") < 110, "手转多少，鸟转多少"
    g.look("spin5")
    checkpoint(g, "spin5")
    spin(20, 80)
    g.flag("l5_bloom")
    g.tick(2.6)
    g.look("bloom5")
    g.tick(3)
    g.look("opening5")
    g.tick(6)
    g.look("open5")
    named(g, "师父的字条")
    g.look("note5")
    g.keys("Escape", 11)
    g.flag("l5_finale")
    assert g.js("C.state.items.join()") == "lens", "出关手里只该有透光镜"
    checkpoint(g, "05")
    leave(g, 6)


def sixth(g):
    def at(name):
        # 画面上真点得着它的一处：从它当中往外找，被别的东西挡着就换一点
        pt = g.js(
            """n=>{
            const P=C.input,o=apps().find(o=>o.userData.ia.name===n);
            if(!o)return null
            const [X,Y]=project(new T.Box3().setFromObject(o).getCenter(new T.Vector3()))
            for(let r=0;r<700;r+=8)for(let a=0;a<(r?24:1);a++){
                const x=Math.round(X+r*Math.cos(a*.262)),y=Math.round(Y+r*Math.sin(a*.262))
                if(document.elementFromPoint(x,y)!==C.stage.canvas)continue
                P.setRay({clientX:x,clientY:y},C.stage.camera)
                if(P.pick()?.ia.name===n)return [x,y]
            }
            return null
        }""",
            name,
        )
        if not pt:
            g.look("no-target")
            raise ValueError("点不着 " + name)
        return pt

    def named(g, name, t=1):
        g.click(*at(name), t)

    def slide(name, dx, dy, t=1.6):
        x, y = at(name)
        g.drag(x, y, x + dx, y + dy, t, steps=12)

    def fit(part, gap, t=4):
        g.slot(part)
        named(g, gap, t)
        g.flag("l6_on_" + part)

    def rim(deg, y=3.6):
        # 鼓身正面、偏右 deg 度的那一点
        return g.js("([d,y])=>{const o=apps().find(o=>o.userData.ia.name==='鼓身').getWorldPosition(new T.Vector3()),a=d*Math.PI/180;return project(new T.Vector3(o.x+3.6*Math.sin(a),y-9,o.z+3.6*Math.cos(a)))}", [deg, y])

    def push(deg, t=0.5):
        # 一把推过 deg 度：按住、拖、松手
        a, b = -deg / 2, deg / 2
        g.pg.mouse.move(*rim(a))
        g.pg.mouse.down()
        for k in range(1, 13):
            g.pg.mouse.move(*rim(a + (b - a) * k / 12))
            g.tick(0.06)
        g.tick(0.25)
        g.pg.mouse.up()
        g.tick(t)

    turned = lambda: g.js("C.state.get('l6_turn', 0)")
    row = "一二三四五六七"

    # 哑钟：敲一下是闷的，跟着凑到跟前；红布往下拽，铜叶跟着落下来
    g.look("open6")
    named(g, "第一口钟", 2.5)
    view(g, "kou6")
    g.look("cloth6")
    slide("红布的一角", 0, 150, 3)
    g.flag("l6_cloth")
    g.look("blade6")
    named(g, "铜叶")
    g.flag("got_ye6")
    g.back()
    # 叶轮歪着推不动 → 装上
    zone(g, "lu6")
    push(60, 1)
    g.look("scrape6")
    fit("ye6", "叶轮少一片铜叶", 5)
    g.look("wheel6")
    g.back()
    # 兽头：两只角往外扳，拿玉磬
    zone(g, "shou6")
    named(g, "兽嘴里的玉磬", 0.6)
    g.look("jaw6")
    for name in ["近处那只角", "靠墙那只角"]:
        named(g, name, 2)
    g.flag("l6_horn_l")
    g.flag("l6_horn_r")
    g.look("horns6")
    named(g, "兽嘴里的玉磬", 1.5)
    g.flag("got_qing6")
    g.look("jade6")
    g.keys("Escape", 0.6)
    zone(g, "gou6")
    # 挂上，灰冲空，露出金钉
    fit("qing6", "架尾空着一只钩", 6)
    view(g, "an6")
    g.look("pin6")
    named(g, "金钉")
    g.flag("got_ding6")
    zone(g, "gu6")
    fit("ding6", "鼓身上空着一个方眼", 3)
    checkpoint(g, "parts6")
    # 绳没理：推不多远就顶住
    push(80, 1.5)
    g.look("jam6")
    assert abs(turned()) < 40, turned()
    push(-80, 1.5)
    assert abs(turned()) < 40, turned()
    # 理绳：一次一次对调
    zone(g, "sheng6")
    g.look("cords6")
    for _ in range(3):
        h = g.js("C.state.get('l6_hooks')") or [0, 3, 1, 5, 4, 2, 6]
        k = next(k for k in range(7) if h[k] != k)
        drag_object(g, at("第%s根杆的绳头" % row[h.index(k)]), at("第%s根杆的绳头" % row[k]))
        g.tick(1.6)
    assert g.js("C.state.get('l6_hooks')") == list(range(7))
    g.look("cords6b")
    checkpoint(g, "cords6")
    # 鼓身转起来：背面的小门、木槌
    named(g, "案面", 1.5)
    named(g, "鼓身", 1.5)
    view(g, "gu6")
    for _ in range(9):
        if abs((34 + turned() - 180 + 180) % 360 - 180) < 25:
            break
        push(50, 1.5)
    g.look("door6")
    named(g, "小门", 2)
    g.flag("l6_door")
    g.look("mallet6")
    named(g, "木槌")
    g.flag("got_chui6")
    # 物品栏的格子按真实时间滑进来，等它停稳再找落点
    g.pg.wait_for_timeout(700)
    zone(g, "sheng6")
    fit("chui6", "第三口钟前没有槌", 3)
    # 一路推过去，七口都响。先就在这儿按着案面拖，看钉、杆、绳、槌一串动
    x, y = at("案面")
    was = turned()
    g.drag(x, y, x - 260, y, 1.5, steps=12)
    assert abs(turned() - was) > 15, (was, turned())
    named(g, "案面", 1.5)
    named(g, "鼓身", 1.5)
    view(g, "gu6")
    for _ in range(12):
        if g.js("C.state.get('l6_rang', 0)") == 127:
            break
        push(75, 1.2)
    assert g.js("C.state.get('l6_rang')") == 127
    g.tick(3)
    checkpoint(g, "rang6")
    # 往左一路推过一圈多：奏曲从负的角度起，灰星照样连得成（存档里的角度收在正负半圈以内，这里要看机器自己转过多少）
    whole = lambda: g.js("()=>{let o=apps().find(o=>o.userData.ia.name==='鼓身');while(o&&!o.rotation.y)o=o.parent;return o.rotation.y*180/Math.PI}")
    for _ in range(40):
        if whole() < -400:
            break
        push(-75, 0.8)
    assert whole() < -400, whole()
    zone(g, "an6")
    g.look("mirror6")
    named(g, "铜钮底下的圆镜", 2)
    g.flag("got_sui6")
    named(g, "鼓身", 1.5)
    zone(g, "lu6")
    fit("sui6", "炉边的小铜架空着", 3)
    g.look("beam6")
    # 推过头，再拉回来，光缩成一点
    x, y = at("小铜架")
    along = g.js("p=>{const a=new T.Vector3(-3.7,.98,4.9),b=new T.Vector3(-1.75,.98,3.15),o=apps().find(o=>o.userData.ia.name==='叶轮').parent.getWorldPosition(new T.Vector3()),q=k=>project(a.clone().lerp(b,k).add(o));return [q(0),q(p)]}", 0.9)
    m = g.pg.mouse
    m.move(x, y)
    m.down()
    for k in [0.3, 0.6, 0.9, 1.1] + [1.1 - 0.02 * n for n in range(1, 30)]:
        if g.js("C.state.has('l6_fire')"):
            break
        m.move(x + (along[1][0] - along[0][0]) * k, y + (along[1][1] - along[0][1]) * k)
        g.tick(0.12)
    g.look("spot6")
    m.up()
    g.flag("l6_fire")
    g.tick(5)
    g.look("fire6")
    g.tick(9)
    g.look("play6")
    for _ in range(40):
        if g.js("C.state.has('l6_star') && !C.input.locked"):
            break
        g.tick(1)
    g.flag("l6_star")
    view(g, "star6")
    g.look("star6")
    # 灰星一直亮着，等人动手。缺的那一笔从管脚往对面描：描一小截就松手，不算；描过一半，散了，案心的铜钮才往上顶
    g.tick(20)
    g.look("star6-wait")
    assert not g.js("C.state.has('l6_loose')||C.state.has('l6_finale')")
    checkpoint(g, "star6")
    feet = g.js("()=>{const o=apps().find(o=>o.userData.ia.name==='星上缺的一笔');return [1,3].map(i=>project(o.children[i].getWorldPosition(new T.Vector3())))}")

    def trace(a, b, k, t):
        (ax, ay), (bx, by) = feet[a], feet[b]
        g.drag(ax, ay, ax + (bx - ax) * k, ay + (by - ay) * k, t, steps=14)

    trace(0, 1, 0.2, 2.5)
    assert not g.js("C.state.has('l6_loose')")
    trace(0, 1, 1, 3)
    g.flag("l6_loose")
    trace(1, 0, 1, 3)
    g.look("traced6")
    slide("松开的铜钮", 0, -14, 1)
    g.look("lift6")
    slide("松开的铜钮", 0, -120, 1.5)
    g.tick(4)
    g.look("jade-star6")
    g.tick(7)
    g.look("tube-note")
    g.keys("Escape", 8)
    g.flag("l6_finale")
    checkpoint(g, "06")
    leave(g, 7)


def seventh(g):
    def ix(name, k=0):
        # 同名的有几个（两只帽翅、六片甲）时取第 k 个
        i = g.js("([n,k])=>apps().map((o,i)=>[o.userData.ia.name,i]).filter(a=>a[0]===n)[k]?.[1]??-1", [name, k])
        assert i >= 0, name
        return i

    def at(name, k=0):
        return g.js("i=>pts()[i]", ix(name, k))

    def go(id):
        # 近处之间直接走；这会儿不挨着的，先退回总览转过去
        if g.js("id=>C.rig.current.id===id", id):
            return
        try:
            zone(g, id)
        except ValueError:
            top(g)
            for _ in range(8):
                try:
                    return zone(g, id)
                except ValueError:
                    turn(g, 200)
            raise

    def again(id):
        # --reload：刷新，回来时停在该停的机位
        if "--reload" not in sys.argv:
            return
        g.pg.reload()
        g.pg.wait_for_function("window.__xj && !__xj.ctx.input.locked && !__xj.ctx.rig.busy && __xj.ctx.rig.current?.id === '%s'" % id, timeout=90000)
        g.ready()
        print("刷新，停在", id, flush=True)

    def settle(id):
        # 等它演完，停在这个机位上
        for _ in range(40):
            if g.js("id=>C.rig.current.id===id&&!C.input.locked&&!C.rig.busy", id):
                return
            g.tick(1)
        raise ValueError("没停在 " + id)

    def pull(name, dx, dy, t=1.6, k=0):
        x, y = at(name, k)
        g.drag(x, y, x + dx, y + dy, t, steps=14)

    def fit(part, gap, t):
        # 从右侧选中，放进空位；它演完再走
        g.slot(part)
        g.hit(ix(gap), 0.5)
        g.flag("l7_on_" + part)
        g.tick(t)

    def arc(name, cells):
        # 捏住一圈绕着盒心转几格（顺着钟表为正）
        cx, cy, r = g.js("""n=>{const o=apps().find(o=>o.userData.ia.name===n),c=o.getWorldPosition(new T.Vector3()),b=new T.Box3().setFromObject(o),[x,y]=project(c);
          const e=project(new T.Vector3(c.x,b.max.y,c.z));return [x,y,Math.abs(e[1]-y)*.9]}""", name)
        n = max(2, abs(cells) * 4)
        pt = lambda i: (cx + r * math.sin(math.radians(30 * cells * i / n)), cy - r * math.cos(math.radians(30 * cells * i / n)))
        g.pg.mouse.move(*pt(0))
        g.pg.mouse.down()
        for i in range(1, n + 1):
            g.pg.mouse.move(*pt(i))
        g.pg.mouse.up()
        g.tick(0.6)

    g.look("open7")
    # 空着的槽：手里没东西，说一句；扣着的裙甲、被压着的甲片都有回应
    go("xiong7")
    named(g, "正中的八角槽")
    go("yao7")
    named(g, "裙甲")
    assert not g.js("C.state.has('l7_qun')")
    pull("玉环", 0, 110, 2.4)
    g.flag("l7_qun")
    g.look("skirt7")
    named(g, "木肾")
    g.flag("got_shen7")
    go("xiong7")
    fit("shen7", "一对并排的小圆槽", 6)
    g.look("foot7")
    go("jiao7")
    named(g, "折扇", 3.4)
    g.flag("got_shan7")
    go("shou7")
    fit("shan7", "空着的右手", 5)
    g.look("fan7")
    # 左臂：先点一片被压着的，再从最上面一片掀起
    go("bi7")
    # 后腰的铜条、帽翅、帽盖
    checkpoint(g, "half7")
    plates(g)
    g.look("plates7")
    named(g, "木脾")
    g.flag("got_pi7")
    go("xiong7")
    fit("pi7", "弯月样的槽", 12)
    # 手在背后勾着板边，背板让腰带勒着：搭一把，多开一条缝又弹回去
    go("bei7")
    g.look("hook7")
    # 勾着板边的时候刷新，手还勾着
    again("hall7")
    go("bei7")
    pull("它的右手", -60, 10, 4)
    g.flag("l7_feng")
    go("houyao7")
    pull("铜条", 420, 0, 2.4)
    g.flag("got_chi7")
    g.look("belt7")
    go("bei7")
    named(g, "背板", 8)
    g.flag("l7_bei")
    g.look("back7")
    named(g, "木肺", 6)
    g.flag("got_fei7")
    go("tou7")
    fit("chi7", "帽子右边的插孔", 4)
    pull("帽翅", 0, -170, 3)
    g.flag("l7_mao")
    g.look("cap7")
    named(g, "木肝")
    g.flag("got_gan7")
    go("xiong7")
    fit("gan7", "一头圆一头尖的槽", 9)
    g.look("eyes7")
    checkpoint(g, "eyes7")
    go("jing7")
    arc("护心镜的外圈", 2)
    assert not g.js("C.state.has('l7_jing')")
    go("xiong7")
    fit("fei7", "两瓣的槽", 6)
    go("jing7")
    j = g.js("C.state.get('l7_jing')||[4,9]")
    arc("护心镜的外圈", -j[0])
    j = g.js("C.state.get('l7_jing')")
    assert j[0] == 0, j
    g.look("ring7")
    arc("护心镜的里圈", 12 - j[1] if j[1] > 6 else -j[1])
    g.tick(3)
    g.flag("l7_he")
    g.look("mirror7")
    named(g, "木心")
    g.flag("got_xin7")
    go("xiong7")
    g.slot("xin7")
    g.hit(ix("正中的八角槽"), 8)
    g.tick(16)
    g.look("dance7")
    # 舞到只差一臂停住：拿扇的手由人往上托。托到一半松手、刷新，接着托
    settle("wu7")
    lift(g, 75)
    assert not g.js("C.state.has('l7_wu')")
    half = g.js("C.state.get('l7_ju')")
    pose = g.js("()=>{const a=C.l7.figure().fig.arms.R;return [...project(a.hum.getWorldPosition(new T.Vector3())),...project(a.hand.getWorldPosition(new T.Vector3()))]}")
    assert 0.1 < half < 0.9, half
    g.look("half7wu")
    checkpoint(g, "arm7")
    again("wu7")
    g.tick(0.5)
    assert abs(g.js("C.state.get('l7_ju')") - half) < 1e-6
    back = g.js("()=>{const a=C.l7.figure().fig.arms.R;return [...project(a.hum.getWorldPosition(new T.Vector3())),...project(a.hand.getWorldPosition(new T.Vector3()))]}")
    assert math.hypot(back[2] - pose[2], back[3] - pose[3]) < 12, (pose, back)
    lift(g, 175)
    g.tick(2)
    g.flag("l7_wu")
    g.look("arm7")
    settle("kou7")
    g.look("heart7")
    checkpoint(g, "heart7")
    again("kou7")
    named(g, "木心", 25)
    g.flag("l7_finale")
    checkpoint(g, "07")
    leave(g, 8)


def lift(g, deg):
    # 捏住拿扇的手，绕着右肩往上托：托到离垂着的地方 deg 度
    sx, sy, hx, hy = g.js("""()=>{const a=C.l7.figure().fig.arms.R;return [...project(a.hum.getWorldPosition(new T.Vector3())),...project(a.hand.getWorldPosition(new T.Vector3()))]}""")
    r = math.hypot(hx - sx, hy - sy)
    a0 = math.atan2(sx - hx, hy - sy)
    a1 = math.radians(deg)
    g.pg.mouse.move(hx, hy)
    g.pg.mouse.down()
    for i in range(1, 25):
        a = a0 + (a1 - a0) * i / 24
        g.pg.mouse.move(sx - r * math.sin(a), sy + r * math.cos(a))
        g.tick(0.05)
    g.pg.mouse.up()
    g.tick(0.6)


def plates(g):
    # 护臂：第 i 片得没被压着才掀得动。压着的那片点了只跳一下。四下掀完，后两下各带着边上那片
    first_hit = """i=>{const all=apps().filter(o=>o.userData.ia.name==='甲片'),o=all[i],b=new T.Box3().setFromObject(o),[X,Y]=project(b.getCenter(new T.Vector3()));
      for(let r=0;r<260;r+=5)for(let a=0;a<16;a++){const x=Math.round(X+r*Math.cos(a*.393)),y=Math.round(Y+r*Math.sin(a*.393));
        if(document.elementFromPoint(x,y)!==C.stage.canvas)continue;C.input.setRay({clientX:x,clientY:y},C.stage.camera);if(C.input.pick()?.obj===o)return [x,y]}
      return null}"""
    for i, n in ((0, 1), (1, 2), (2, 4), (4, 6)):
        for _ in range(9):
            pt = g.js(first_hit, i)
            if pt:
                break
            turn(g, -160)
        assert pt, "甲片%d 够不着" % i
        g.click(*pt, 1.2)
        assert g.js("C.state.get('l7_jia',0)") == n, i


def eighth(g):
    def at(name):
        return g.js("n=>project(new T.Box3().setFromObject(apps().find(o=>o.userData.ia.name===n)).getCenter(new T.Vector3()))", name)

    def rest(most=40):
        # 演完了、能动手了再往下走
        for _ in range(int(most * 2)):
            g.tick(0.5)
            if g.js("!C.input.locked && !C.rig.busy"):
                return
        raise ValueError("还锁着")

    def tap(name, most=40):
        named(g, name, 0.3)
        rest(most)

    def hold(name, sec):
        # 按住不放，把它推到底
        x, y = at(name)
        m = g.pg.mouse
        m.move(x, y)
        m.down()
        g.tick(sec)
        m.up()
        rest()

    def arc(name, deg, r):
        # 绕着它的轴心转，顺着钟表为正
        cx, cy = at(name)
        n = max(2, round(abs(deg) / 7))
        pt = lambda i: (cx + r * math.sin(math.radians(20 + deg * i / n)), cy - r * math.cos(math.radians(20 + deg * i / n)))
        m = g.pg.mouse
        m.move(*pt(0))
        m.down()
        for i in range(1, n + 1):
            m.move(*pt(i))
        m.up()
        rest()

    def face(id):
        if g.js("id=>C.rig.current.id===id", id):
            return
        if g.js("C.rig.current.id!=='xia8'"):
            g.back(1.4)
            view(g, "xia8")
        want = {"zuo_s": 0, "zuo_w": math.pi / 2, "zuo_n": math.pi, "zuo_e": -math.pi / 2}[id]
        turn(g, round(g.js("q=>Math.atan2(Math.sin(C.rig.yaw-q),Math.cos(C.rig.yaw-q))/.0055", want + 0.3)))
        zone(g, id)

    def spot(name, x, y, z, nth=0):
        # 这样东西自己身上的一点落在屏幕哪儿
        return g.js("([n,x,y,z,k])=>{const o=apps().filter(o=>o.userData.ia.name===n)[k];o.updateWorldMatrix(true,false);return project(o.localToWorld(new T.Vector3(x,y,z)))}", [name, x, y, z, nth])

    def fetch(part, seat, id, home, wrong, right, name):
        # 点空座：先只说缺口，镜头不转；再点一次才转过去。到了跟前先试一手不对的，再用对的那一手；拿了就回到座前
        face(seat)
        tap(id)
        view(g, seat)
        g.tick(1)
        view(g, seat)
        g.look("gap-" + part)
        tap(id)
        view(g, "an8")
        g.look("ask-" + part)
        zone(g, home)
        g.look("at-" + part)
        if wrong:
            wrong()
            rest()
            assert not g.js("p=>C.state.has('l8_act_'+p)", part)
        for _ in range(3):
            right()
            rest()
            if g.js("p=>C.state.has('l8_act_'+p)", part):
                break
        g.flag("l8_act_" + part)
        g.look("give-" + part)
        named(g, name, 0.3)
        rest()
        g.flag("got_" + part)
        view(g, seat)

    def fit(part, gap, sec):
        # 拿到手的已经选中：点一下搁在口上，再按住推进去
        assert g.js("C.inv.held") == part
        tap(gap)
        g.look("rest-" + part)
        assert not g.js("p=>C.state.has('l8_on_'+p)", part)
        hold(gap, sec)
        g.flag("l8_on_" + part)
        rest()
        g.look("on-" + part)

    g.look("open8")
    named(g, "师父的信")
    g.keys("Escape")
    g.tick(1)
    zone(g, "xia8")
    zone(g, "suo8")
    # 只转一点，弹回去
    arc("钥匙", 60, 40)
    assert not g.js("C.state.has('l8_key')")
    arc("钥匙", 190, 40)
    g.flag("l8_key")
    g.look("rise8")
    checkpoint(g, "key8")
    # 齿轮：三只都抓得住，往哪边转都走
    fetch("chi8", "zuo_s", "空着的圆轴", "che8", lambda: named(g, "车尾的底箱"), lambda: named(g, "指南车"), "齿轮")
    fit("chi8", "空着的圆轴", 1)
    gear = lambda: g.js("C.state.get('l8_gear_at')")
    arc("空着的圆轴", 70, 40)
    assert 0.1 < gear() < 0.3, gear()
    arc("空着的圆轴", -250, 40)
    assert -0.7 < gear() < -0.3, gear()
    g.look("half-gear8")
    checkpoint(g, "gear8")
    if "--reload" in sys.argv:
        # 齿轮转到一半刷新，接着转
        was = gear()
        g.pg.reload()
        g.pg.wait_for_function("window.__xj && __xj.ctx.rig.current?.id === 'xia8' && !__xj.ctx.rig.busy && !__xj.ctx.input.locked", timeout=90000)
        g.ready()
        assert gear() == was < -0.3
        face("zuo_s")
    # 改抓左边那只：它顺着转，当中那只就逆着走
    for _ in range(6):
        was = gear()
        m = g.pg.mouse
        path = [spot("空着的圆轴", -0.395 + 0.12 * math.cos(math.radians(a)), -0.12 * math.sin(math.radians(a)), -0.16) for a in range(0, 151, 10)]
        m.move(*path[0])
        m.down()
        for p in path[1:]:
            m.move(*p)
        m.up()
        rest()
        if g.js("C.state.has('l8_gear')"):
            break
        assert gear() < was - 0.1, gear()
    g.flag("l8_gear")
    g.look("gear8")
    # 金钉
    bell = lambda k: g.click(*spot("编钟", 0, 0, 0, 5 * k), 0.4)
    fetch("ding8", "zuo_s", "小方眼", "zhong8", lambda: bell(3), lambda: bell(0), "金钉")
    fit("ding8", "小方眼", 1.2)
    # 火珠、玉鸟
    fetch("zhu8", "zuo_e", "空着的小圆窝", "yi8", None, lambda: g.click(*spot("内环", 1.58, 0, 0), 0.4), "火珠")
    fit("zhu8", "空着的小圆窝", 1)
    view(g, "zuo_n")
    fetch("niao8", "zuo_n", "一只鸟的凹印", "jing8", None, lambda: named(g, "镜奁的盖子"), "玉鸟")
    fit("niao8", "一只鸟的凹印", 1)
    checkpoint(g, "four8")
    # 护心镜先拿到手，它的座还盖着
    top(g)
    zone(g, "ren8")
    assert g.js("C.inv.held") == "muxin"
    g.look("heart8")
    named(g, "胸口的木心", 0.3)
    rest()
    g.flag("l8_heart")
    g.look("give-jing8")
    named(g, "护心镜", 0.3)
    rest()
    tap("空着的大圆座")
    assert not g.js("C.state.has('l8_on_jing8')")
    g.look("shut8")
    # 退到头，再退一下就是把手里的放下
    top(g)
    g.keys("Escape")
    assert not g.js("C.inv.held")
    zone(g, "xia8")
    # 画片：插进盘底的缺口，转到顶上的小窗
    fetch("yue8", "zuo_w", "圆盘边上的缺口", "xy8", lambda: named(g, "木人的空牌"), lambda: g.click(*spot("画轮", -0.5, 0, 0), 0.4), "满月画片")
    fit("yue8", "圆盘边上的缺口", 1)
    arc("圆盘边上的缺口", 80, 80)
    g.look("half-moon8")
    arc("圆盘边上的缺口", 95, 80)
    g.flag("l8_moon")
    g.look("moon8")
    view(g, "zuo_s")
    g.slot("jing8")
    fit("jing8", "空着的大圆座", 1)
    arc("空着的大圆座", -170, 60)
    g.flag("l8_lock")
    view(g, "tian8")
    g.look("stand8")
    checkpoint(g, "stand8")
    g.slot("lens")
    named(g, "镜托", 0.3)
    rest(60)
    # 顶上的星歪着：转镜托的环，把光点落到铜钉上
    view(g, "wang8")
    sky = lambda: g.js("C.state.get('l8_sky_at')")
    assert sky() == 112
    g.look("tilt8")

    def ring(deg):
        # 沿着环真的转过这么多度（从上往下看，逆着钟表为正），手一直按在环上
        n = max(4, round(abs(deg) / 5))
        a = [math.radians(-90 + deg * i / n) for i in range(n + 1)]
        path = [spot("镜托的环", 0.6 * math.cos(x), 0.6 * math.sin(x), 0) for x in a]
        m = g.pg.mouse
        m.move(*path[0])
        m.down()
        for p in path[1:]:
            m.move(*p)
        m.up()
        rest()

    ring(-50)
    was = sky()
    assert abs(was - 62) < 4, was
    g.look("half-sky8")
    if "--reload" in sys.argv:
        # 星图转到一半刷新，接着转
        g.pg.reload()
        g.pg.wait_for_function("window.__xj && __xj.ctx.rig.current?.id === 'wang8' && !__xj.ctx.rig.busy && !__xj.ctx.input.locked", timeout=90000)
        g.ready()
        assert abs(sky() - was) < 1e-6
        g.look("half-reloaded8")
    # 从对得上的地方扫过去：不算
    ring(-90)
    assert not g.js("C.state.has('l8_star')") and abs(sky() - was + 90) < 4, sky()
    # 转回来，停在差几度的地方，松手就吸住
    for _ in range(4):
        ring(4 - sky())
        if g.js("C.state.has('l8_star')"):
            break
    g.flag("l8_star")
    for i in range(16):
        g.tick(3)
        g.look("show8-%d" % i)
        if g.js("!C.input.locked && !C.rig.busy && C.state.has('l8_show')"):
            break
    rest()
    g.flag("l8_show")
    view(g, "xing8")
    g.look("still8")
    checkpoint(g, "still8")
    if "--reload" in sys.argv:
        g.pg.reload()
        g.pg.wait_for_function("window.__xj && __xj.ctx.rig.current?.id === 'xing8' && !__xj.ctx.rig.busy && !__xj.ctx.input.locked", timeout=90000)
        g.ready()
        g.look("still-reloaded8")
    named(g, "那颗星", 0.3)
    rest(60)
    g.flag("l8_feng")
    view(g, "xia8")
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
