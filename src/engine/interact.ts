import * as THREE from 'three';
import type { Rig } from './rig';
import type { Stage } from './stage';

export interface DragCtx {
  ray: THREE.Ray;
  /** 按下时的命中点（世界坐标） */
  point: THREE.Vector3;
  object: THREE.Object3D;
  dx: number;
  dy: number;
  totalDx: number;
  totalDy: number;
  /** 松手时：这一下算单击（之后紧跟着 onClick）。onDragEnd 据此别起和 onClick 打架的回弹动画 */
  click?: boolean;
  /** 系统手势或第二根手指接管，不能当作一次点击。 */
  cancelled?: boolean;
}

export interface Interactable {
  /** 稳定的机关名。自动验收可从物件投影定位，不依赖压缩后的函数或世界坐标。 */
  name?: string;
  /** 在哪些机位下可操作（含其子机位）。缺省 = 任何近观机位 */
  views?: string[];
  enabled?: () => boolean;
  cursor?: string;
  /** 额外遮挡判定，例如案上的信不能透过匣身拿到。 */
  visibleAt?: (ray: THREE.Ray, distance: number) => boolean;
  onClick?: (ctx: DragCtx) => void;
  onDragStart?: (ctx: DragCtx) => void;
  onDrag?: (ctx: DragCtx) => void;
  onDragEnd?: (ctx: DragCtx) => void;
  /** 鼠标停上去 / 移开 */
  onHover?: (on: boolean) => void;
  /** 兜底点区：射线上没有别的可操作物时才轮到它（放大的抓取面，不挡别的东西） */
  fallback?: boolean;
}

interface Zone {
  mesh: THREE.Object3D;
  view: string;
  from: string;
  enabled?: () => boolean;
}

const _plane = new THREE.Plane();
const _v = new THREE.Vector3();

/** 射线与"过 origin、法线为 normal 的平面"的交点 */
export function rayOnPlane(ray: THREE.Ray, origin: THREE.Vector3, normal: THREE.Vector3, out: THREE.Vector3): boolean {
  _plane.setFromNormalAndCoplanarPoint(normal, origin);
  return ray.intersectPlane(_plane, out) !== null;
}

/**
 * 指针绕某物体轴的角度。axis/ref 都在物体父节点的局部系里给出，
 * 所以父节点怎么摆（哪一面、是否在动）都不影响结果。
 */
export function angleAround(ray: THREE.Ray, pivot: THREE.Object3D, axisLocal: THREE.Vector3, refLocal: THREE.Vector3): number | null {
  const parent = pivot.parent!;
  parent.updateWorldMatrix(true, false);
  const origin = pivot.getWorldPosition(new THREE.Vector3());
  const q = parent.getWorldQuaternion(new THREE.Quaternion());
  const axis = axisLocal.clone().applyQuaternion(q).normalize();
  const ref = refLocal.clone().applyQuaternion(q).normalize();
  const side = new THREE.Vector3().crossVectors(axis, ref);
  if (!rayOnPlane(ray, origin, axis, _v)) return null;
  _v.sub(origin);
  return Math.atan2(_v.dot(side), _v.dot(ref));
}

/** 指针在一条世界直线上的投影参数（最近点） */
export function paramAlong(ray: THREE.Ray, origin: THREE.Vector3, dir: THREE.Vector3): number {
  // 两直线最近点
  const w0 = _v.copy(origin).sub(ray.origin);
  const a = dir.dot(dir);
  const b = dir.dot(ray.direction);
  const c = ray.direction.dot(ray.direction);
  const d = dir.dot(w0);
  const e = ray.direction.dot(w0);
  const den = a * c - b * b;
  if (Math.abs(den) < 1e-6) return 0;
  return (b * e - c * d) / den;
}

/**
 * 画圈手势：不认圆心，只认笔迹拐了多少弯——圈画大画小、画歪、画在哪儿都算数。
 * feed 收每次的指针位移，返回这一小段新增的转角（屏幕上顺时针为正）；来回蹭不算转。
 */
export function twistTracker(minStep = 7): { reset(): void; feed(dx: number, dy: number): number } {
  let px = 0;
  let py = 0;
  let head: number | null = null;
  return {
    reset() {
      px = py = 0;
      head = null;
    },
    feed(dx: number, dy: number): number {
      // 攒够一小段位移再取一次走向，免得手抖成噪声
      px += dx;
      py += dy;
      if (Math.hypot(px, py) < minStep) return 0;
      const a = Math.atan2(py, px);
      px = py = 0;
      let out = 0;
      if (head !== null) {
        let d = (a - head + Math.PI) % (Math.PI * 2);
        if (d < 0) d += Math.PI * 2;
        d -= Math.PI;
        // 掉头不算。屏幕 y 朝下，走向增大 = 顺时针
        if (Math.abs(d) < 2.2) out = d;
      }
      head = a;
      return out;
    },
  };
}

export class Input {
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private targets: THREE.Object3D[] = [];
  private zones: Zone[] = [];
  private down: {
    id: number;
    x: number;
    y: number;
    lx: number;
    ly: number;
    t: number;
    ia: Interactable | null;
    ctx: DragCtx | null;
    moved: boolean;
  } | null = null;
  private pinch: { d: number; push: number; backed: boolean } | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  get dragging(): boolean {
    return !this.locked && !this.overlayHandler && (!!this.down?.moved || !!this.pinch);
  }
  /** 已经拉到最远之后还在往外滚的量（像素）：够了才退一级 */
  private wheelPush = 0;
  private wheelLast = 0;
  /** 这一串滚动（含触控板的惯性）已经退过一级了：停手之前不再退 */
  private wheelHold = false;
  /** 过场时锁住一切输入 */
  locked = false;
  /** 察看物品时由察看层接管 */
  overlayHandler: {
    down(ray: THREE.Ray, x: number, y: number): void;
    move(dx: number, dy: number): void;
    up(click: boolean, ray: THREE.Ray): void;
  } | null = null;
  overlayCamera: THREE.Camera | null = null;
  onBack: (() => void) | null = null;
  onBackground: (() => void) | null = null;
  /**
   * 整屏拖拽被别人接管（窥管视角）：设了它，拖动不再环视也不再拾取，位移全交给它。
   * end 在松手时调用。
   */
  grab: { move(dx: number, dy: number): void; end?(click: boolean): void } | null = null;

  constructor(
    private stage: Stage,
    private rig: Rig,
  ) {
    const el = stage.canvas;
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    el.addEventListener('pointermove', (e) => this.onMove(e));
    el.addEventListener('pointerup', (e) => this.onUp(e));
    el.addEventListener('pointercancel', e => this.cancel(e.pointerId));
    el.addEventListener('lostpointercapture', e => this.cancel(e.pointerId));
    el.addEventListener('pointerleave', () => this.setHovered(null));
    window.addEventListener('blur', () => this.cancel());
    rig.onChange.push(() => {
      this.setHovered(null);
      el.style.cursor = '';
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!this.locked) this.onBack?.();
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const now = performance.now();
        const gap = now - this.wheelLast;
        this.wheelLast = now;
        if (gap > 250) this.wheelHold = false;
        if (gap > 1000) this.wheelPush = 0;
        if (this.locked || this.overlayHandler) return;
        // 按滚动量缩放，而不是每个事件固定 8%：触控板一秒几十个小事件，鼠标一格一个大事件
        const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
        const end = this.rig.zoom(Math.max(-1, Math.min(1, px / 100)) * 0.08);
        if (!end) {
          if (px < 0) this.wheelPush = 0;
          return;
        }
        // 拉到头之后再往外推一把（鼠标约两格）才退一级；退过之后，这一串滚动的余势不再连退
        if (this.wheelHold || !this.rig.current.parent) return;
        this.wheelPush += px;
        if (this.wheelPush >= 160) {
          this.wheelPush = 0;
          this.wheelHold = true;
          this.rig.back();
        }
      },
      { passive: false },
    );
  }

  /** 登记可操作物。命中其任意子网格都算它 */
  add(obj: THREE.Object3D, ia: Interactable): void {
    obj.userData.ia = ia;
    this.targets.push(obj);
  }

  remove(obj: THREE.Object3D): void {
    const i = this.targets.indexOf(obj);
    if (i >= 0) this.targets.splice(i, 1);
    delete obj.userData.ia;
  }

  /** 登记"点了就凑近看"的区域 */
  addZone(mesh: THREE.Object3D, view: string, from: string, enabled?: () => boolean): void {
    mesh.visible = false;
    this.zones.push({ mesh, view, from, enabled });
  }

  private setRay(e: { clientX: number; clientY: number }, cam: THREE.Camera): THREE.Ray {
    const r = this.stage.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    // 与 GradeShader 中镜缘的桶形畸变同向取样，否则镜下越靠边越点不准。
    const lens = this.stage.grade.uniforms.uLens.value as number;
    if (lens) {
      const aspect = r.width / r.height;
      const x = this.ndc.x * aspect;
      const far = Math.hypot(aspect, 1) / 2;
      const fit = 1 + lens * (0.06 * far * far + 0.0025 * (0.4 + far * 2));
      this.ndc.multiplyScalar((1 + 0.015 * lens * (x * x + this.ndc.y * this.ndc.y)) / fit);
    }
    this.ray.setFromCamera(this.ndc, cam);
    return this.ray.ray;
  }

  private viewActive(ia: Interactable): boolean {
    let v: string | null = this.rig.current.id;
    if (!ia.views) return this.rig.current.parent !== null && (!ia.enabled || ia.enabled());
    while (v) {
      if (ia.views.includes(v)) return !ia.enabled || ia.enabled();
      v = this.rig.views.get(v)?.parent ?? null;
    }
    return false;
  }

  private pick(): { ia: Interactable; hit: THREE.Intersection; obj: THREE.Object3D } | null {
    // 先排除休眠机关。对整间书斋的雕花、齿轮求交后才查机位，在后几关会拖慢悬停。
    const candidates = this.targets.filter(obj => {
      const ia = obj.userData.ia as Interactable | undefined;
      if (!ia || !this.viewActive(ia)) return false;
      for (let o: THREE.Object3D | null = obj; o; o = o.parent) if (!o.visible) return false;
      return true;
    });
    const hits = this.ray.intersectObjects(candidates, true);
    let spare: { ia: Interactable; hit: THREE.Intersection; obj: THREE.Object3D } | null = null;
    for (const hit of hits) {
      let o: THREE.Object3D | null = hit.object;
      // 祖先链上有任何一层不可见，就当它不存在
      let visible = true;
      for (let p: THREE.Object3D | null = hit.object; p; p = p.parent) if (!p.visible) visible = false;
      if (!visible) continue;
      // 可操作物可以套着可操作物（匣顶小仪里的三环）：里层不响应时，轮到外层
      for (; o; o = o.parent) {
        const ia = o.userData.ia as Interactable | undefined;
        if (ia && this.viewActive(ia) && (!ia.visibleAt || ia.visibleAt(this.ray.ray, hit.distance))) {
          if (!ia.fallback) return { ia, hit, obj: o };
          spare ??= { ia, hit, obj: o };
          break;
        }
      }
    }
    return spare;
  }

  private pickZone(): Zone | null {
    let best: Zone | null = null;
    let bestD = Infinity;
    for (const z of this.zones) {
      if (z.from !== this.rig.current.id) continue;
      if (z.enabled && !z.enabled()) continue;
      const was = z.mesh.visible;
      z.mesh.visible = true;
      const h = this.ray.intersectObject(z.mesh, true);
      z.mesh.visible = was;
      if (h.length && h[0].distance < bestD) {
        bestD = h[0].distance;
        best = z;
      }
    }
    return best;
  }

  /** 从物品栏拖到场景，走与选中后点按相同的判定。不能隔着空处或叠层装配。 */
  useAt(x: number, y: number): boolean {
    if (this.locked || this.overlayHandler || this.grab || this.rig.busy || this.down) return false;
    const ray = this.setRay({ clientX: x, clientY: y }, this.stage.camera);
    const p = this.pick();
    if (!p || (!p.ia.onClick && !p.ia.onDragEnd)) return false;
    const ctx = { ray: ray.clone(), point: p.hit.point.clone(), object: p.hit.object, dx: 0, dy: 0, totalDx: 0, totalDy: 0, click: true };
    p.ia.onDragStart?.(ctx);
    p.ia.onDragEnd?.(ctx);
    p.ia.onClick?.(ctx);
    return true;
  }

  /** 这一点上有没有「点了就凑近看」的地方：有就过去，返回 true。远处拿着零件放过来时用 */
  approach(x: number, y: number): boolean {
    if (this.locked || this.overlayHandler || this.grab || this.rig.busy || this.down) return false;
    this.setRay({ clientX: x, clientY: y }, this.stage.camera);
    const z = this.pickZone();
    if (!z) return false;
    void this.rig.go(z.view);
    return true;
  }

  cancel(id?: number): void {
    if (id === undefined) this.pointers.clear();
    else this.pointers.delete(id);
    if (id === undefined || this.early?.id === id) this.early = null;
    if (this.pointers.size < 2) this.pinch = null;
    const d = this.down;
    if (!d || (id !== undefined && d.id !== id)) return;
    this.down = null;
    this.setHovered(null);
    if (this.overlayHandler && this.overlayCamera) {
      this.overlayHandler.up(false, this.setRay({ clientX: d.lx, clientY: d.ly }, this.overlayCamera).clone());
    } else if (d.ia && d.ctx) {
      d.ctx.click = false;
      d.ctx.cancelled = true;
      d.ia.onDragEnd?.(d.ctx);
    } else this.grab?.end?.(false);
  }

  /** 镜头还在走的时候按下的那一下：点中的是谁、松了没有 */
  private early: { id: number; type: string; x: number; y: number; x0: number; y0: number; t: number; up: boolean; hit: ReturnType<Input['pick']>; ctx: DragCtx | null } | null = null;

  /**
   * 镜头还在走的时候点的，不白费（冷玩 2026-12-24：第六、八关都有人连点两下落空）。
   * 点中的是当时眼前那件东西：到了以后它还点得着，就补上；一直按着没松的，到了接着拖；什么也没点中的，不补。
   */
  private pressEarly(e: PointerEvent): void {
    const ray = this.setRay(e, this.stage.camera);
    const hit = this.pick();
    const q = (this.early = {
      id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), up: false, hit,
      ctx: hit && { ray: ray.clone(), point: hit.hit.point.clone(), object: hit.hit.object, dx: 0, dy: 0, totalDx: 0, totalDy: 0, click: true },
    });
    const arrive = () => {
      if (this.early !== q) return;
      if (this.locked || this.overlayHandler || this.grab || this.stage.paused || (q.up && performance.now() - q.t > 2500)) return void (this.early = null);
      if (this.rig.busy) return void requestAnimationFrame(arrive);
      this.early = null;
      if (!q.up) return this.onDown({ button: 0, pointerId: q.id, pointerType: q.type, clientX: q.x, clientY: q.y } as PointerEvent);
      if (!q.hit || !q.ctx || !this.viewActive(q.hit.ia)) return;
      for (let o: THREE.Object3D | null = q.hit.obj; o; o = o.parent) if (!o.visible) return;
      q.hit.ia.onDragStart?.(q.ctx);
      q.hit.ia.onDragEnd?.(q.ctx);
      q.hit.ia.onClick?.(q.ctx);
    };
    requestAnimationFrame(arrive);
  }

  private onDown(e: PointerEvent): void {
    if (e.button !== 0 || this.locked || this.stage.paused) return;
    if (this.rig.busy && !this.overlayHandler) {
      if (!this.grab && !this.down && !this.early) this.pressEarly(e);
      return;
    }
    if (this.pointers.size >= 2) return;
    try {
      this.stage.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* 合成事件没有真实指针可捕获 */
    }
    if (this.pointers.size === 1 && !this.pointers.has(e.pointerId)) {
      const [first] = this.pointers;
      this.cancel();
      this.pointers.set(...first);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const a = first[1];
      this.pinch = { d: Math.hypot(a.x - e.clientX, a.y - e.clientY), push: 0, backed: false };
      return;
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.down = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), ia: null, ctx: null, moved: false };
    if (this.locked) return;

    if (this.overlayHandler && this.overlayCamera) {
      this.overlayHandler.down(this.setRay(e, this.overlayCamera).clone(), e.clientX, e.clientY);
      return;
    }
    if (this.rig.busy || this.grab) return;
    this.setRay(e, this.stage.camera);
    const p = this.pick();
    if (p) {
      const ctx: DragCtx = { ray: this.ray.ray.clone(), point: p.hit.point.clone(), object: p.hit.object, dx: 0, dy: 0, totalDx: 0, totalDy: 0 };
      this.down.ia = p.ia;
      this.down.ctx = ctx;
      p.ia.onDragStart?.(ctx);
    }
  }

  private onMove(e: PointerEvent): void {
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.stage.paused) return;
    if (this.early?.id === e.pointerId) [this.early.x, this.early.y] = [e.clientX, e.clientY];
    if (this.pinch && this.pointers.size === 2 && this.pointers.has(e.pointerId)) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (!this.locked && !this.overlayHandler) {
        const end = this.rig.zoom((this.pinch.d - d) * 0.004);
        this.pinch.push = end ? this.pinch.push + (this.pinch.d - d) : 0;
        if (this.pinch.push > 35 && !this.pinch.backed && this.rig.current.parent) {
          this.pinch.backed = true;
          this.rig.back();
        }
      }
      this.pinch.d = d;
      return;
    }
    const d = this.down;
    if (!d || d.id !== e.pointerId) {
      if (!this.locked && e.pointerType === 'mouse') this.hover(e);
      return;
    }
    const dx = e.clientX - d.lx;
    const dy = e.clientY - d.ly;
    d.lx = e.clientX;
    d.ly = e.clientY;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > (e.pointerType === 'touch' ? 9 : 6)) d.moved = true;
    if (this.locked) return;
    if (this.overlayHandler) {
      this.overlayHandler.move(dx, dy);
      return;
    }
    if (d.ia && d.ctx) {
      d.ctx.ray.copy(this.setRay(e, this.stage.camera));
      d.ctx.dx = dx;
      d.ctx.dy = dy;
      d.ctx.totalDx = e.clientX - d.x;
      d.ctx.totalDy = e.clientY - d.y;
      if (d.moved) {
        if (d.ia.onDrag) d.ia.onDrag(d.ctx);
        else if (!d.ia.onDragStart && !d.ia.onDragEnd && this.rig.current.orbit !== false) this.rig.orbit(dx, dy);
      }
    } else if (this.grab) {
      this.grab.move(dx, dy);
    } else if (this.rig.current.orbit !== false) {
      this.rig.orbit(dx, dy);
    }
  }

  private onUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    const q = this.early;
    if (q?.id === e.pointerId) {
      q.up = true;
      if (Math.hypot(q.x - q.x0, q.y - q.y0) > 8 || performance.now() - q.t > 700) this.early = null;
    }
    const d = this.down;
    if (!d || d.id !== e.pointerId) return;
    this.down = null;
    const click = !d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < (e.pointerType === 'touch' ? 10 : 7) && performance.now() - d.t < 700;
    if (this.locked) return;
    if (this.overlayHandler && this.overlayCamera) {
      this.overlayHandler.up(click, this.setRay(e, this.overlayCamera).clone());
      return;
    }
    if (d.ia && d.ctx) {
      d.ctx.click = click;
      d.ia.onDragEnd?.(d.ctx);
      if (click) d.ia.onClick?.(d.ctx);
      return;
    }
    if (this.grab) {
      this.grab.end?.(click);
      return;
    }
    if (click && !this.rig.busy) {
      this.setRay(e, this.stage.camera);
      const z = this.pickZone();
      if (z) void this.rig.go(z.view);
      else this.onBackground?.();
    }
  }

  private hovered: Interactable | null = null;
  private setHovered(ia: Interactable | null): void {
    if (ia === this.hovered) return;
    this.hovered?.onHover?.(false);
    this.hovered = ia;
    ia?.onHover?.(true);
  }

  private hover(e: PointerEvent): void {
    const el = this.stage.canvas;
    if (this.overlayHandler || this.rig.busy || this.grab) {
      el.style.cursor = this.grab ? 'grab' : '';
      this.setHovered(null);
      return;
    }
    this.setRay(e, this.stage.camera);
    const p = this.pick();
    this.setHovered(p ? p.ia : null);
    if (p) {
      el.style.cursor = p.ia.cursor ?? (p.ia.onDrag ? 'grab' : 'pointer');
      return;
    }
    el.style.cursor = this.pickZone() ? 'zoom-in' : '';
  }
}
