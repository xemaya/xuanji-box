import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import type { DragCtx } from '../../engine/interact';
import type { Ctx } from '../ctx';
import { type CarParts, type DrumCart, footprintGhost, TIP, WHEEL_R } from './car4';
import { CAR, endPose, type Field, figureDir, forward, isArc, isPivot, type Move, onSand, pivotPoint, type Placed, type Pose, poseAt, tryMove } from './logic';
import { CELL, place, toLogic, toWorld, TOP } from './station4';
import type { Yard } from './yard4';

/**
 * 开车：拖车辕（进、退、斜拖是弧），点足轮垫轫（再拖就是绕这只轮原地折）。
 * 每一步都先用 logic.ts 的 tryMove 判完（连续扫掠），再播动画（诚实条件 1）；
 * 拖的时候只摆虚影：能走就是停下来的姿态，撞了就停在接触点、接触处亮（诚实条件 6）。
 * 折、弧一次走满 90°，拖不到一半就弹回（诚实条件 2）。
 */

export interface DriveCfg {
  ctx: Ctx;
  car: CarParts;
  yard: Yard;
  drum: DrumCart;
  /** 能拖车的机位 */
  /** 要紧的字幕（读完前不让小字幕顶掉）；不给就直接 hud.say */
  say?: (text: string, dur: number) => void;
  views: string[];
  field(): Field;
  fieldName(): 'yard' | 'dock';
  /** 现在能不能开：null 能；否则是一句为什么不能 */
  can(): string | null;
  /** 走完一步（动画播完） */
  onStep(m: Move, from: Pose, to: Pose): void;
  /** 鼓车挂着（跟在车后） */
  hitched(): boolean;
  /** 这一步走不成（离合的绳绞住）：非 null 就只顶一下、弹回 */
  veto?(m: Move): string | null;
  onVeto?(m: Move): void;
}

const ANG = (h: number) => (h * Math.PI) / 2;
const FIG = (d24: number) => (d24 * Math.PI) / 12;
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Driver {
  pose: Pose;
  hist: Pose[] = [];
  start: Pose;
  chock: 'L' | 'R' | null = null;
  busy = false;
  /** 木人松着时手拨到的二十四向（null = 按偏差算） */
  dial: number | null = null;
  /** 正在播的那一步的木人绝对角 */
  private figAbs = 0;
  private ghost: THREE.Group;
  private ghostMat: THREE.MeshBasicMaterial[];
  private drag: { p0: [number, number]; m: Move | null; n: number; prog: number } | null = null;
  private lastWheel: [THREE.Vector3, THREE.Vector3] | null = null;
  private told = { sand: 0, click: 0, half: 0, hit: 0 };
  private lastSay = 0;
  /** 弧走过几次（头一回木人多转的那一程放慢） */
  private figTurns = 0;
  /** 没走成以后留一会儿的东西（撞上的虚影、接触点、几条路）；再拖就收掉 */
  private linger = 0;
  private lingerShow(ghostAt: Placed | null, fig: number): void {
    const id = ++this.linger;
    const { yard } = this.cfg;
    if (ghostAt) {
      // 撞上的那个姿势：细轮廓、很淡，留一下就收（用户试玩：原来是一大块平涂的橙色剪影，像 bug）
      this.softGhost(ghostAt, fig, true);
      (yard.hitMark.material as THREE.MeshBasicMaterial).opacity = 0.9;
    }
    void wait(ghostAt ? 1.4 : 0).then(() => {
      if (id !== this.linger) return;
      this.ghost.visible = false;
      (yard.hitMark.material as THREE.MeshBasicMaterial).opacity = 0;
    });
  }

  constructor(private cfg: DriveCfg, start: Pose) {
    this.pose = start;
    this.start = start;
    const { ctx, car } = cfg;
    this.ghost = footprintGhost(car);
    this.ghost.visible = false;
    ctx.stage.scene.add(this.ghost);
    const seen = new Set<THREE.Material>();
    this.ghostMat = [];
    this.ghost.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
      if (m && m.colorWrite !== false && !seen.has(m)) {
        seen.add(m);
        this.ghostMat.push(m);
      }
    });

    const enabled = () => !this.busy && this.cfg.can() !== 'off';
    const gripMat = car.grip.material as THREE.MeshPhysicalMaterial;
    const handleIa = {
      views: cfg.views,
      enabled,
      cursor: 'grab',
      onDragStart: (d: DragCtx) => this.dragStart(d),
      onDrag: (d: DragCtx) => this.dragMove(d),
      onDragEnd: (d: DragCtx) => this.dragEnd(d),
      onHover: (on: boolean) => {
        gripMat.emissive.setRGB(on ? 0.5 : 0, on ? 0.3 : 0, on ? 0.12 : 0);
      },
    };
    // 辕头一个小球是正经的抓点；整根辕一圈粗管是兜底的大抓取面（射线上有车撑、轮子、车盖时让给它们）
    car.handle.scale.setScalar(0.6);
    ctx.input.add(car.handle, handleIa);
    ctx.input.add(car.handleShaft, { ...handleIa, fallback: true });
    car.wheelHits.forEach((h, i) =>
      ctx.input.add(h, {
        views: cfg.views,
        enabled,
        onClick: () => this.toggleChock(i === 0 ? 'L' : 'R'),
      }),
    );
    this.initPaths();
    this.render(this.placed(start), this.figOf(start));
  }

  // ------------------------------------------------------------------ 路：这一步能走的几条，常显、点了就走
  // G5 评审：四轮冷玩都卡在「拖拽开车」上 → 车能动时常画这一步的几条路，点一条走一步。路只画不写字（诚实条件 6）。
  // 用户试玩（G5 之后）：路要「画在地上」——开深度测试，车、轮、鼓车挡得住；细、柔的淡金虚线（原来的三分之一宽）；
  // 往前的路从辕头外起、往后的从鼓车（或车尾）外起，左右的路往两边让开，彼此不交、不穿车身。
  // 悬停 / 点过的那条加亮加粗，并画一个细轮廓的车影：走完停在哪、车头朝哪。
  private slots: {
    g: THREE.Group; move: Move | null; ok: boolean; at: Placed | null; fig: number; pts: THREE.Vector3[];
    line: THREE.Mesh; under: THREE.Mesh; glow: THREE.Mesh; ring: THREE.Mesh; arrow: THREE.Mesh; hit: THREE.Mesh; hitEnd: THREE.Mesh;
    mat: THREE.MeshBasicMaterial; endMat: THREE.MeshBasicMaterial; glowMat: THREE.MeshBasicMaterial; base: number;
  }[] = [];
  private pathKey = '';
  private hovered: (typeof this.slots)[number] | null = null;
  private initPaths(): void {
    const { ctx } = this.cfg;
    const inv = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
    const dashCv = document.createElement('canvas');
    dashCv.width = 64;
    dashCv.height = 4;
    const dg = dashCv.getContext('2d')!;
    dg.fillStyle = '#fff';
    dg.fillRect(0, 0, 38, 4);
    const ground = (extra: THREE.MeshBasicMaterialParameters = {}) =>
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, ...extra });
    // 车头朝向：一道细的人字纹
    const chev = new THREE.Shape([
      new THREE.Vector2(0, 0.075), new THREE.Vector2(-0.05, 0.02), new THREE.Vector2(-0.038, 0.012),
      new THREE.Vector2(0, 0.05), new THREE.Vector2(0.038, 0.012), new THREE.Vector2(0.05, 0.02),
    ]);
    const chevGeo = new THREE.ShapeGeometry(chev);
    chevGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const map = new THREE.CanvasTexture(dashCv);
      map.wrapS = THREE.RepeatWrapping;
      const mat = ground({ map });
      const endMat = ground();
      const glowMat = ground({ blending: THREE.AdditiveBlending });
      const line = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      // 线下一道暗边：石板纹理上也找得到（主 session 评审：第一批改细以后，1024×768 上右边几条淡得快看不见）
      const under = new THREE.Mesh(new THREE.BufferGeometry(), ground({ color: 0x140c06, opacity: 0 }));
      under.renderOrder = 5;
      const glow = new THREE.Mesh(new THREE.BufferGeometry(), glowMat);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.034, 0.048, 24), endMat);
      ring.rotation.x = -Math.PI / 2;
      const arrow = new THREE.Mesh(chevGeo, endMat);
      line.renderOrder = glow.renderOrder = ring.renderOrder = arrow.renderOrder = 6;
      const hit = new THREE.Mesh(new THREE.BufferGeometry(), inv);
      const hitEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.12, 16), inv);
      const g = new THREE.Group();
      g.add(under, line, glow, ring, arrow, hit, hitEnd);
      g.visible = false;
      ctx.stage.scene.add(g);
      const slot = { g, move: null as Move | null, ok: false, at: null as Placed | null, fig: 0, pts: [] as THREE.Vector3[], line, under, glow, ring, arrow, hit, hitEnd, mat, endMat, glowMat, base: 0 };
      const light = (on: boolean) => {
        mat.opacity = endMat.opacity = on ? 1 : slot.base;
        glowMat.opacity = on ? 0.3 : 0;
        glow.visible = on;
        if (on && slot.at) this.softGhost(slot.at, slot.fig, !slot.ok);
        else if (!on && this.hovered === slot) this.ghost.visible = false;
        this.hovered = on ? slot : this.hovered === slot ? null : this.hovered;
      };
      const ia = {
        views: this.cfg.views,
        enabled: () => g.visible && !this.busy && !this.drag,
        cursor: 'pointer',
        onHover: light,
        onClick: () => {
          if (!slot.move || this.busy) return;
          this.linger++;
          light(false);
          void this.perform(slot.move, 1);
        },
      };
      ctx.input.add(hit, ia);
      ctx.input.add(hitEnd, ia);
      this.slots.push(slot);
    }
  }

  /** 细轮廓、很淡的车影（悬停路、撞了以后）：不是一大块平涂 */
  private softGhost(at: Placed, fig: number, bad: boolean): void {
    place(this.ghost, at);
    (this.ghost.getObjectByName('arm') as THREE.Object3D).rotation.y = at.ang - fig;
    for (const m of this.ghostMat) {
      m.color.set(bad ? 0xe08a5e : 0xe6c98e);
      m.opacity = m.type === 'LineBasicMaterial' ? 0.6 : m.depthFunc === THREE.LessEqualDepth ? 0.05 : 0.3;
    }
    this.ghost.visible = true;
  }

  /** 看得见的路的终点（世界坐标）：关卡拿去躲开屏幕上的按钮、把路框进画面 */
  ringPoints(): THREE.Vector3[] {
    return this.slots.filter((s) => s.g.visible).map((s) => s.hitEnd.position);
  }

  /** 看得见的路上的几个点（每条取 5 个，含终点）：关卡拿去把所有的路框进画面 */
  framePoints(): THREE.Vector3[] {
    return this.slots.filter((s) => s.g.visible).flatMap((s) => s.pts.filter((_, k) => k % 8 === 0));
  }

  /** 每帧：姿态、轫、机位一变就重画路；车在动、在拖、锁着、不在开车机位就收起 */
  update(): void {
    const { ctx } = this.cfg;
    const show = !this.busy && !this.drag && !ctx.input.locked && this.cfg.views.includes(ctx.rig.current.id) && this.cfg.can() === null;
    const key = show ? `${this.pose.join()}|${this.chock}|${this.cfg.fieldName()}|${this.cfg.hitched()}` : '';
    if (key === this.pathKey) return;
    this.pathKey = key;
    if (show && !ctx.state.get('l4_told_paths', 0)) {
      ctx.state.set('l4_told_paths', 1);
      (this.cfg.say ?? ((t: string, d: number) => ctx.hud.say(t, d)))('车能走了。地上画着的几条，是车这一步能走的路——点一条，车就照着走一步。点一只轮子垫上轫，路就换成绕那只轮原地折的两条。', 8);
    }
    for (const sl of this.slots) {
      sl.g.visible = false;
      sl.move = null;
    }
    if (this.hovered) {
      this.hovered = null;
      this.ghost.visible = false;
    }
    if (!show) return;
    const moves: Move[] = this.chock ? (this.chock === 'R' ? ['右折', '右折退'] : ['左折', '左折退']) : ['进', '退', '左弧', '右弧', '左弧退', '右弧退'];
    // 往前的从辕头外起，往后的从鼓车尾（挂着时）或车尾外起
    const FRONT = CAR.front + CAR.shaftLen + 0.2;
    const REAR = -(this.cfg.hitched() ? 3.95 : CAR.back + 0.2); // 鼓车中心在车后 3 格、车身 1.5 格长
    moves.forEach((m, i) => {
      const sl = this.slots[i];
      const r = tryMove(this.cfg.field(), this.pose, m);
      // 走不通的也画（淡橙、没有终点圈）：撞的画到撞上处，沙上垫轫折的整条画出来（点了说打滑）
      const tEnd = r.ok ? 1 : r.why === 'hit' ? Math.max(0.15, r.t) : 1;
      const off = forward(m) ? FRONT : REAR;
      const lat = m.includes('左') ? -0.28 : m.includes('右') ? 0.28 : 0;
      const straight = !isArc(m) && !isPivot(m);
      const pts: THREE.Vector3[] = [];
      // 原地折（第二批）：画外侧那只轮绕着垫轫那只轮走的一小段四分之一圆，和弧（从辕头 / 车尾外起的大弧）一眼分开
      const piv = isPivot(m) ? pivotPoint(this.pose, m) : null;
      for (let k = 0; k <= 32; k++) {
        const t = (k / 32) * tEnd;
        const q = poseAt(this.pose, m, t);
        if (piv) {
          pts.push(toWorld(2 * q.x - piv[0] + (q.x - piv[0]) * 0.12, 2 * q.y - piv[1] + (q.y - piv[1]) * 0.12, 0.035));
          continue;
        }
        // 直路只走一格：画长到一格半，伸出车的轮廓
        const o = straight ? off + Math.sign(off) * 0.5 * t : off;
        pts.push(toWorld(q.x + Math.sin(q.ang) * o + Math.cos(q.ang) * lat, q.y + Math.cos(q.ang) * o - Math.sin(q.ang) * lat, 0.035));
      }
      sl.pts = pts;
      const curve = new THREE.CatmullRomCurve3(pts);
      const len = curve.getLength();
      sl.line.geometry.dispose();
      sl.line.geometry = new THREE.TubeGeometry(curve, 48, 0.015, 5, false);
      sl.under.geometry.dispose();
      sl.under.geometry = new THREE.TubeGeometry(curve, 48, 0.026, 5, false);
      sl.glow.geometry.dispose();
      sl.glow.geometry = new THREE.TubeGeometry(curve, 48, 0.026, 6, false);
      sl.glow.visible = false;
      (sl.mat.map as THREE.Texture).repeat.set(Math.max(1, len / 0.09), 1);
      // 点区只取后大半截和终点一圈
      const tail = pts.slice(Math.round(pts.length * 0.35));
      sl.hit.geometry.dispose();
      sl.hit.geometry = tail.length > 1 ? new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tail), 16, 0.13, 6, false) : new THREE.BufferGeometry();
      const end = pts[pts.length - 1];
      sl.ring.position.copy(end);
      sl.ring.visible = r.ok;
      sl.hitEnd.position.copy(end).y += 0.04;
      const turns = r.ok && (isArc(m) || isPivot(m));
      sl.arrow.visible = turns;
      if (turns) {
        const a = ANG(endPose(this.pose, m)[2]);
        sl.arrow.position.copy(end).add(new THREE.Vector3(Math.sin(a) * 0.07, 0.002, -Math.cos(a) * 0.07));
        sl.arrow.rotation.y = -a;
      }
      const col = !r.ok ? 0xd8875a : straight ? 0xf3e0b4 : 0xeccb86;
      sl.mat.color.set(col);
      sl.endMat.color.set(col);
      sl.glowMat.color.set(col);
      sl.base = !r.ok ? 0.38 : 0.78;
      sl.mat.opacity = sl.endMat.opacity = sl.base;
      (sl.under.material as THREE.MeshBasicMaterial).opacity = r.ok ? 0.42 : 0.22;
      sl.glowMat.opacity = 0;
      sl.ok = r.ok;
      sl.at = poseAt(this.pose, m, tEnd);
      sl.fig = this.figOf(r.ok ? r.to : this.pose);
      sl.move = m;
      sl.g.visible = true;
    });
  }

  // ------------------------------------------------------------------ 姿态、木人
  placed(s: Pose): Placed {
    return poseAt(s, '进', 0);
  }
  figOf(s: Pose): number {
    return FIG(this.dial ?? figureDir(s[2], s[3]));
  }

  /** 摆车（和挂着的鼓车）；木人按绝对角摆 */
  render(p: Placed, figAbs: number): void {
    const { car, drum } = this.cfg;
    place(car.root, p);
    this.figAbs = figAbs;
    const rel = figAbs - p.ang;
    car.figure.rotation.y = rel;
    car.inner.big.rotation.y = rel;
    // 足轮：按两只轮各自走过的路转（外轮转得多）
    const w = [-1, 1].map((sx) => toWorld(p.x + Math.cos(p.ang) * sx, p.y - Math.sin(p.ang) * sx));
    if (this.cfg.fieldName() === 'dock') w.forEach((q, i) => this.cfg.yard.rut(i, q));
    const fwd = new THREE.Vector3(Math.sin(p.ang), 0, -Math.cos(p.ang));
    if (this.lastWheel)
      for (const i of [0, 1]) {
        const d = w[i].clone().sub(this.lastWheel[i]).dot(fwd) / CELL;
        car.wheels[i].rotation.x += d / WHEEL_R;
        car.inner.lizi[i].rotation.x = car.wheels[i].rotation.x;
      }
    this.lastWheel = [w[0], w[1]];
    if (this.cfg.hitched()) {
      // 鼓车跟在车尾，硬挂（只是样子：碰撞不算它）
      const back = 3.0;
      place(drum.root, { x: p.x - Math.sin(p.ang) * back, y: p.y - Math.cos(p.ang) * back, ang: p.ang });
      for (const wl of drum.wheels) wl.rotation.x = car.wheels[0].rotation.x * 1.6;
    }
  }

  setPose(s: Pose, keepHist = false): void {
    this.pose = s;
    if (!keepHist) this.hist = [];
    this.lastWheel = null;
    this.render(this.placed(s), this.figOf(s));
  }

  // ------------------------------------------------------------------ 轫
  wheelCell(side: 'L' | 'R', s = this.pose): [number, number] {
    const w = pivotPoint(s, side === 'R' ? '右折' : '左折')!;
    return [Math.round(w[0]), Math.round(w[1])];
  }

  toggleChock(side: 'L' | 'R'): void {
    const { ctx } = this.cfg;
    const why = this.cfg.can();
    if (why) return void ctx.hud.say(why, 4);
    this.chock = this.chock === side ? null : side;
    this.showChock();
    if (this.chock) {
      const [x, y] = this.wheelCell(this.chock);
      const sand = onSand(this.cfg.field(), x, y);
      ctx.sfx.click(sand ? 0.4 : 1);
      if (sand && this.told.sand < 2) {
        this.told.sand++;
        ctx.hud.say('轫垫在沙上，软的——一推只怕要打滑。', 4);
      } else if (!sand && ctx.state.get('l4_told_chock', 0) === 0) {
        ctx.state.set('l4_told_chock', 1);
        ctx.hud.say('「笃」，轫垫实了。这会儿推车辕，车就绕着这只轮子原地折。', 5);
      }
    } else ctx.sfx.tick();
  }

  /** 轫摆到轮下（或挂回车边）；轮下那一格亮：沙暖黄、石冷白 */
  showChock(sink = 0): void {
    const { car, yard } = this.cfg;
    car.chocks.forEach((c, i) => {
      const side = i === 0 ? 'L' : 'R';
      if (this.chock === side) {
        // 楔在轮子前下方的地上（本地坐标以格计：轮在 ±1）
        c.position.set(i === 0 ? -1 : 1, -0.06 - sink, 0.95);
        c.rotation.set(0, Math.PI, 0);
      } else {
        c.position.copy(c.userData.home);
        c.rotation.copy(c.userData.homeRot);
      }
    });
    const mark = yard.cellMark;
    const mm = mark.material as THREE.MeshBasicMaterial;
    if (this.chock) {
      const [x, y] = this.wheelCell(this.chock);
      const sand = onSand(this.cfg.field(), x, y);
      mark.position.copy(toWorld(x, y, 0.075));
      // 石上那格原来是 40% 的冷白，平平一块，远看像一块白板（第二批自己走时看见）：压淡、偏暖
      mm.color.set(sand ? 0xffb050 : 0xe8d6b0);
      mm.opacity = sand ? 0.45 : 0.22;
      // 隔着车身也看得见（G5 第二轮：轫垫在背向镜头那只轮下，冷玩代理看不见，以为自己在拖弧）
      mm.depthTest = false;
    } else mm.opacity = 0;
  }

  // ------------------------------------------------------------------ 拖车辕
  private groundPoint(ray: THREE.Ray): [number, number] | null {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TOP + TIP.y * CELL));
    const v = new THREE.Vector3();
    if (!ray.intersectPlane(plane, v)) return null;
    return toLogic(v);
  }

  private dragStart(d: DragCtx): void {
    this.linger++;
    const why = this.cfg.can();
    if (why) {
      this.cfg.ctx.hud.say(why, 5);
      this.drag = null;
      return;
    }
    const p0 = this.groundPoint(d.ray);
    if (!p0) return;
    this.drag = { p0, m: null, n: 0, prog: 0 };
    this.cfg.ctx.sfx.tick(0.5);
  }

  /** 拖的向量（logic）→ 哪一种走法、走到哪 */
  private classify(dx: number, dy: number): { m: Move | null; n: number; prog: number } {
    const a = ANG(this.pose[2]);
    const f = dx * Math.sin(a) + dy * Math.cos(a);
    const r = dx * Math.cos(a) - dy * Math.sin(a);
    const len = Math.hypot(f, r);
    if (len < 0.35) return { m: null, n: 0, prog: 0 };
    if (this.chock) {
      const back = f < 0;
      const m: Move = this.chock === 'R' ? (back ? '右折退' : '右折') : back ? '左折退' : '左折';
      return { m, n: 1, prog: Math.min(1, Math.abs(f) / 2.6) };
    }
    if (Math.abs(r) > 0.5 * Math.abs(f) && len > 0.6) {
      const right = r > 0;
      const back = f < -0.05;
      const m: Move = right ? (back ? '右弧退' : '右弧') : back ? '左弧退' : '左弧';
      return { m, n: 1, prog: Math.min(1, len / 3.2) };
    }
    const n = Math.max(-6, Math.min(6, Math.round(f)));
    return { m: n === 0 ? null : n > 0 ? '进' : '退', n: Math.abs(n), prog: Math.min(1, Math.abs(f)) };
  }

  /** 照一种走法往前试：直走连走 n 格，转一次 90° */
  private simulate(m: Move, n: number): { ok: Pose[]; fail: ReturnType<typeof tryMove> | null; failFrom: Pose } {
    const out: Pose[] = [];
    let s = this.pose;
    for (let i = 0; i < n; i++) {
      const r = tryMove(this.cfg.field(), s, m);
      if (!r.ok) return { ok: out, fail: r, failFrom: s };
      out.push(r.to);
      s = r.to;
    }
    return { ok: out, fail: null, failFrom: s };
  }

  private dragMove(d: DragCtx): void {
    if (!this.drag) return;
    const p = this.groundPoint(d.ray);
    if (!p) return;
    const c = this.classify(p[0] - this.drag.p0[0], p[1] - this.drag.p0[1]);
    Object.assign(this.drag, c);
    this.preview();
  }

  private preview(): void {
    const dg = this.drag;
    const { yard } = this.cfg;
    if (!dg || !dg.m) {
      this.ghost.visible = false;
      return;
    }
    const sim = this.simulate(dg.m, dg.n);
    let at: Placed;
    let fig: number;
    let bad = false;
    if (sim.fail && !sim.fail.ok && sim.fail.why === 'hit') {
      at = poseAt(sim.failFrom, dg.m, sim.fail.t);
      fig = this.figOf(sim.failFrom);
      bad = true;
      yard.hitMark.position.copy(toWorld(sim.fail.at[0], sim.fail.at[1], 0.25));
      (yard.hitMark.material as THREE.MeshBasicMaterial).opacity = 0.9;
    } else if (sim.fail && !sim.fail.ok && sim.fail.why === 'sand') {
      at = this.placed(sim.failFrom);
      fig = this.figOf(sim.failFrom);
      bad = true;
    } else {
      const end = sim.ok[sim.ok.length - 1] ?? this.pose;
      at = this.placed(end);
      fig = this.figOf(end);
      (yard.hitMark.material as THREE.MeshBasicMaterial).opacity = 0;
    }
    place(this.ghost, at);
    (this.ghost.getObjectByName('arm') as THREE.Object3D).rotation.y = at.ang - fig; // 指向线没镜像，转向和车身里相反
    for (const n of ['ghostFig', 'ghostFig2']) {
      const f = this.ghost.getObjectByName(n);
      if (f) f.rotation.y = fig - at.ang;
    }
    // G5：虚影是暗底上的淡金线框，不是一块奶白（面压到很淡，线留着）
    for (const m of this.ghostMat) m.color.set(bad ? 0xff8a5a : 0xe0a650);
    // 转：拖不到一半，虚影淡一点（松手会弹回）
    const weak = (isArc(dg.m) || isPivot(dg.m)) && dg.prog < 0.5;
    for (const m of this.ghostMat) m.opacity = (m.type === 'LineBasicMaterial' ? 0.85 : m.depthFunc === THREE.LessEqualDepth ? 0.18 : 0.6) * (weak ? 0.4 : 1);
    this.ghost.visible = true;
  }

  private dragEnd(d: DragCtx): void {
    const dg = this.drag;
    this.drag = null;
    this.ghost.visible = false;
    (this.cfg.yard.hitMark.material as THREE.MeshBasicMaterial).opacity = 0;
    const { ctx } = this.cfg;
    if (!dg) return;
    // 抓住了却没走成，每次都给一句话（冷玩代理：「抓到了车却没动，大多没有文字」）；同一句十秒内不重复
    const now = performance.now();
    const tell = (t: string, sec: number) => {
      if (now - this.lastSay < 2500) return;
      this.lastSay = now;
      ctx.hud.say(t, sec);
    };
    if (!dg.m) {
      this.told.click++;
      tell(
        this.told.click <= 2 || d.click
          ? this.chock
            ? '轫垫着：拖车辕往前推、往后拉，车就绕垫轫的那只轮子原地折。再点那只轮子取下轫。'
            : '地上亮着的几条是车这一步能走的路：点一条，车就照着走。（也可以顺着车辕拖。）'
          : '拖得太短，车没动。点地上亮着的路也行。',
        6,
      );
      this.lingerShow(null, 0);
      return;
    }
    if ((isArc(dg.m) || isPivot(dg.m)) && dg.prog < 0.5) {
      ctx.sfx.tick(0.4);
      this.told.half++;
      tell('拖得不够——折、弧都得走满一个直角（虚影亮起来才算），半截会弹回来。', 4);
      this.lingerShow(null, 0);
      return;
    }
    void this.perform(dg.m, dg.n);
  }

  // ------------------------------------------------------------------ 走
  async perform(m: Move, n: number): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const { ctx, yard } = this.cfg;
    try {
      for (let i = 0; i < n; i++) {
        const from = this.pose;
        if (this.cfg.veto?.(m)) {
          // 绳绞住：车转了一点就顶住、弹回；木仙人跟着车身偏（交叉时大平轮不动）
          const f0 = this.figOf(from);
          const a0 = this.placed(from).ang;
          const q = (k: number) => poseAt(from, m, 0.12 * k);
          await tween(0.28, (k) => this.render(q(k), f0 + (q(k).ang - a0)), ease.out);
          ctx.sfx.clunk(0.9);
          await wait(0.15);
          await tween(0.45, (k) => this.render(q(1 - k), f0 + (q(1 - k).ang - a0)), ease.inOutSine);
          this.render(this.placed(from), f0);
          this.cfg.onVeto?.(m);
          break;
        }
        const r = tryMove(this.cfg.field(), from, m);
        if (r.ok) {
          const to = r.to;
          const f0 = this.figOf(from);
          const f1 = this.figOf(to);
          const df = wrapPi(f1 - f0);
          const dur = isArc(m) ? 1.0 : isPivot(m) ? 0.85 : 0.34;
          if (isArc(m)) ctx.sfx.gear(0.6);
          else if (isPivot(m)) ctx.sfx.slide(0.6, 0.5);
          // 弧：车先走完，木人多转的那一程单独慢慢转、带齿轮声（G5 评审：第五轮没注意到弧让木人偏——那是入台规划的前提）。
          // 头一回（出棚）最慢；之后快一些，但仍是车停了它才转
          const sep = isArc(m) && Math.abs(df) > 1e-3;
          await tween(dur, (k) => this.render(poseAt(from, m, k), sep ? f0 : f0 + df * k), ease.inOutSine);
          if (sep) {
            const slow = this.figTurns++ === 0;
            await wait(slow ? 0.35 : 0.1);
            ctx.sfx.gear(slow ? 0.45 : 0.3);
            const end = poseAt(from, m, 1);
            await tween(slow ? 1.8 : 0.7, (k) => this.render(end, f0 + df * k), ease.inOutSine);
          }
          this.hist.push(from);
          this.pose = to;
          if (isArc(m)) ctx.sfx.clunk(0.6); // 外侧小平轮咬上、多走一程
          if (isPivot(m)) {
            this.chock = null;
            this.showChock();
          }
          this.cfg.onStep(m, from, to);
        } else if (r.why === 'sand') {
          // 轫陷进沙里、被推走：车不动
          ctx.sfx.deny();
          await tween(0.5, (k) => this.showChock(0.12 * k));
          await wait(0.2);
          this.chock = null;
          this.showChock();
          ctx.hud.say('轫陷进沙里，一推就滑走了——车没折过去。沙上垫不住轫。', 5);
          break;
        } else {
          // 撞：走到接触点、顿一下、退回原处；接触处亮
          const t = r.t;
          const f0 = this.figOf(from);
          const df = wrapPi(this.figOf(endPose(from, m)) - f0);
          await tween(0.18 + 0.4 * t, (k) => this.render(poseAt(from, m, t * k), f0 + df * t * k), ease.out);
          ctx.sfx.clunk(1);
          yard.hitMark.position.copy(toWorld(r.at[0], r.at[1], 0.25));
          yard.flashCell(r.cell ? `${this.cfg.fieldName()}:${r.cell.join(',')}` : null, r.rim ? { field: this.cfg.fieldName(), side: r.rim } : null);
          await tween(0.35, (k) => this.render(poseAt(from, m, t * (1 - k)), f0 + df * t * (1 - k)), ease.inOutSine);
          this.render(this.placed(from), f0);
          if (i === 0) {
            const first = this.told.hit++ < 3;
            const side = this.chock === 'L' ? '左' : '右';
            ctx.hud.say(
              isPivot(m)
                ? `轫垫在${side}轮下，车绕着它原地折——撞上了。点那只轮子取下轫，再拖就是走直、走弧。`
                : r.rim ? '撞到车场边上了，车退回原处。' : first ? '撞上了——亮起来的那一处挡着，车退回原处。' : '撞上了。',
              isPivot(m) ? 6 : first ? 4 : 2,
            );
            this.lingerShow(poseAt(from, m, t), f0 + df * t);
          }
          break;
        }
      }
    } finally {
      this.busy = false;
    }
  }

  /** 悔一步：连木人偏差一起复原（诚实条件 6） */
  undo(): void {
    if (this.busy || !this.hist.length) return;
    const s = this.hist.pop()!;
    this.pose = s;
    this.chock = null;
    this.showChock();
    this.lastWheel = null;
    this.render(this.placed(s), this.figOf(s));
    this.cfg.ctx.sfx.tick();
  }

  /** 复：回到这一程的起点 */
  reset(undoable = false): void {
    if (this.busy) return;
    this.chock = null;
    this.showChock();
    // 回起点也记一笔：按错了「悔一步」还救得回来（G5 第四轮：代理把「复」当成重做，一整程没了）
    // 拔辖那一下（入台途中）不留：那一程不作数（诚实条件 4）
    const back = undoable && this.pose.join() !== this.start.join() ? this.pose : null;
    this.setPose(this.start);
    if (back) this.hist = [back];
    this.cfg.ctx.sfx.slide(0.5, 0.5);
  }

  /** 木人现在的绝对角（弧度，0 北、顺时针） */
  get figure(): number {
    return this.figAbs;
  }

  /** 正在走的那一步不算：车停稳时用 */
  get moving(): boolean {
    return this.busy;
  }

  /** 平滑地开一段（不判碰撞，过场用：开进台门） */
  async glide(from: Pose, to: Pose, dur: number): Promise<void> {
    const a = this.placed(from);
    const b = this.placed(to);
    const f = this.figOf(from);
    await tween(dur, (k) => this.render({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, ang: a.ang }, f), ease.inOutSine);
    this.pose = to;
  }

  /** 拖的方向：前进还是后退（鼓声用） */
  static forward(m: Move): boolean {
    return forward(m);
  }
}
