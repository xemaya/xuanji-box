import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import type { DragCtx } from '../../engine/interact';
import type { Ctx } from '../ctx';
import { type CarParts, type DrumCart, footprintGhost, TIP, WHEEL_R } from './car4';
import { endPose, type Field, figureDir, forward, isArc, isPivot, type Move, onSand, pivotPoint, type Placed, type Pose, poseAt, tryMove } from './logic';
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
  views: string[];
  field(): Field;
  fieldName(): 'yard' | 'dock';
  /** 现在能不能开：null 能；否则是一句为什么不能 */
  can(): string | null;
  /** 走完一步（动画播完） */
  onStep(m: Move, from: Pose, to: Pose): void;
  /** 鼓车挂着（跟在车后） */
  hitched(): boolean;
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
        this.hoverHint(on);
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
    this.render(this.placed(start), this.figOf(start));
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
      mm.color.set(sand ? 0xffb050 : 0xcfe6ff);
      mm.opacity = sand ? 0.5 : 0.32;
    } else mm.opacity = 0;
  }

  // ------------------------------------------------------------------ 拖车辕
  private groundPoint(ray: THREE.Ray): [number, number] | null {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TOP + TIP.y * CELL));
    const v = new THREE.Vector3();
    if (!ray.intersectPlane(plane, v)) return null;
    return toLogic(v);
  }

  /** 鼠标停在辕上：地上淡淡画出这一步能走的几条路（直进、直退、左弧、右弧），让「斜着拖走弧线」自己显出来 */
  private hints: THREE.Group | null = null;
  private hoverHint(on: boolean): void {
    const scene = this.cfg.ctx.stage.scene;
    if (this.hints) {
      scene.remove(this.hints);
      this.hints.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      this.hints = null;
    }
    if (!on || this.busy || this.drag || this.cfg.can()) return;
    const g = new THREE.Group();
    const moves: Move[] = this.chock ? (this.chock === 'R' ? ['右折', '右折退'] : ['左折', '左折退']) : ['进', '退', '左弧', '右弧', '左弧退', '右弧退'];
    for (const m of moves) {
      const r = tryMove(this.cfg.field(), this.pose, m);
      // 走不通的也画（淡、偏橙），画到会撞上的地方——让玩家知道这种走法存在
      const tEnd = r.ok ? 1 : r.why === 'hit' ? r.t : 0;
      if (tEnd < 0.08) continue;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) {
        const q = poseAt(this.pose, m, (i / 24) * tEnd);
        pts.push(toWorld(q.x, q.y, 0.09));
      }
      const arc = isArc(m) || isPivot(m);
      const col = !r.ok ? 0xd87a4a : arc ? 0xffd28a : 0xe8d8b8;
      const op = !r.ok ? 0.4 : arc ? 0.8 : 0.5;
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.022, 6, false);
      const line = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, toneMapped: false }));
      line.renderOrder = 6;
      g.add(line);
      // 终点一个小圈
      const end = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.075, 20), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide }));
      end.rotation.x = -Math.PI / 2;
      end.position.copy(pts[pts.length - 1]);
      end.renderOrder = 6;
      g.add(end);
    }
    this.hints = g;
    scene.add(g);
  }

  private dragStart(d: DragCtx): void {
    this.hoverHint(false);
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
            : '拖车辕：往前推、往后拉，一次一格，拖得远走得多；往斜里拖，车画个弧。点一只轮子垫上轫，再推就是原地折。'
          : '拖得太短，车没动——顺着车辕多拖一段。',
        6,
      );
      return;
    }
    if ((isArc(dg.m) || isPivot(dg.m)) && dg.prog < 0.5) {
      ctx.sfx.tick(0.4);
      this.told.half++;
      tell('拖得不够——折、弧都得走满一个直角（虚影亮起来才算），半截会弹回来。', 4);
      return;
    }
    void this.perform(dg.m, dg.n);
  }

  // ------------------------------------------------------------------ 走
  async perform(m: Move, n: number): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.hoverHint(false);
    const { ctx, yard } = this.cfg;
    try {
      for (let i = 0; i < n; i++) {
        const from = this.pose;
        const r = tryMove(this.cfg.field(), from, m);
        if (r.ok) {
          const to = r.to;
          const f0 = this.figOf(from);
          const f1 = this.figOf(to);
          const df = wrapPi(f1 - f0);
          const dur = isArc(m) ? 1.0 : isPivot(m) ? 0.85 : 0.34;
          if (isArc(m)) ctx.sfx.gear(0.6);
          else if (isPivot(m)) ctx.sfx.slide(0.6, 0.5);
          await tween(dur, (k) => this.render(poseAt(from, m, k), f0 + df * k), isArc(m) || isPivot(m) ? ease.inOutSine : ease.inOutSine);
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
            ctx.hud.say(r.rim ? '撞到车场边上了，车退回原处。' : first ? '撞上了——亮起来的那一处挡着，车退回原处。' : '撞上了。', first ? 4 : 2);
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
  reset(): void {
    if (this.busy) return;
    this.chock = null;
    this.showChock();
    this.setPose(this.start);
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
