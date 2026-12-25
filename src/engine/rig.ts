import * as THREE from 'three';
import { clamp, ease, tween, wrapPi } from './tween';

export interface ViewDef {
  id: string;
  parent: string | null;
  target: THREE.Vector3;
  yaw: number;
  pitch: number;
  dist: number;
  /** 玩家可在基准姿态附近转动的幅度（弧度）；Infinity = 自由环绕 */
  yawRange?: number;
  /** false = 左键拖空白处不转镜头（规划用的固定机位；滚轮远近照旧） */
  orbit?: boolean;
  pitchMin?: number;
  pitchMax?: number;
  distMin?: number;
  distMax?: number;
  label?: string;
}

/**
 * 机位：所有镜头都是"绕 target 的球坐标"。
 * 总览是自由环绕；近观是在基准姿态上给一点摆头余量，保留纵深感。
 */
export class Rig {
  views = new Map<string, ViewDef>();
  current!: ViewDef;
  busy = false;
  target = new THREE.Vector3();
  yaw = 0;
  pitch = 0.4;
  dist = 12;
  // 玩家输入的目标值，实际值做阻尼跟随
  private gYaw = 0;
  private gPitch = 0.4;
  private gDist = 12;
  private followTime = 0;
  onChange: ((v: ViewDef, prev: ViewDef | null) => void)[] = [];
  /** 镜头抖动（终章用） */
  shake = 0;
  steady = false;

  recenter(): void {
    if (this.busy || this.override) return;
    const v = this.current;
    this.gYaw = this.yaw + wrapPi(v.yaw - this.yaw);
    this.gPitch = v.pitch;
    this.gDist = v.dist;
    this.target.copy(v.target);
  }
  /** 临时接管相机（窥管视角）。设了它，机位就不再摆相机 */
  override: ((cam: THREE.PerspectiveCamera, dt: number, time: number) => void) | null = null;

  /** 每次 snap / go 加一；补间发现自己不是最新的那一次，就不再动机位 */
  private gen = 0;

  constructor(public camera: THREE.PerspectiveCamera) {}

  add(def: ViewDef): ViewDef {
    this.views.set(def.id, def);
    return def;
  }

  /** 立即落位，不走过渡 */
  snap(id: string): void {
    const v = this.views.get(id)!;
    const prev = this.current ?? null;
    // 打断还在走的 go()：它的补间之后不再写机位（否则第二关终章的镜头会把第三关开场拽回浑仪）
    this.gen++;
    this.busy = false;
    this.current = v;
    this.target.copy(v.target);
    this.yaw = this.gYaw = v.yaw;
    this.pitch = this.gPitch = v.pitch;
    this.dist = this.gDist = v.dist;
    this.apply();
    for (const f of this.onChange) f(v, prev);
  }

  async go(id: string, dur = 1.0, keepBearing = true): Promise<void> {
    const v = this.views.get(id);
    if (!v || this.busy) return;
    if (v === this.current) return;
    const prev = this.current;
    this.busy = true;
    this.current = v;
    const gen = ++this.gen;
    for (const f of this.onChange) f(v, prev);

    const t0 = this.target.clone();
    const y0 = this.yaw;
    const p0 = this.pitch;
    const d0 = this.dist;
    // 回到自由环绕的总览时保留当前朝向，别把玩家硬掰回正面
    const free = v.yawRange === Infinity;
    const y1 = free && keepBearing ? y0 : y0 + wrapPi(v.yaw - y0);
    await tween(
      dur,
      (k) => {
        if (gen !== this.gen) return;
        this.target.lerpVectors(t0, v.target, k);
        this.yaw = y0 + (y1 - y0) * k;
        this.pitch = p0 + (v.pitch - p0) * k;
        this.dist = d0 + (v.dist - d0) * k;
      },
      ease.inOut,
    );
    if (gen !== this.gen) return;
    this.gYaw = this.yaw;
    this.gPitch = this.pitch;
    this.gDist = this.dist;
    if (!free) v.yaw = y1; // 记下展开后的角度，免得下次过渡多转一圈
    this.busy = false;
  }

  /** 机位定义改了（转屏后重新构图）：眼下正停在这个机位上，就把镜头挪过去 */
  refit(v: ViewDef): void {
    if (this.current !== v || this.busy || this.override) return;
    this.target.copy(v.target);
    this.gDist = clamp(v.dist, v.distMin ?? v.dist * 0.72, v.distMax ?? v.dist * 1.15);
  }

  back(): void {
    if (this.current.parent) void this.go(this.current.parent, 0.85);
  }

  /** 拖拽环视，dx/dy 为像素 */
  orbit(dx: number, dy: number): void {
    if (this.busy) return;
    const v = this.current;
    const s = v.yawRange === Infinity ? 0.0055 : 0.0022;
    this.gYaw -= dx * s;
    this.gPitch += dy * s;
    const want = this.gYaw;
    this.limit();
    if (this.onEdge) this.onEdge(want - this.gYaw, s);
  }
  /** 环视时左右拖到头了还在拖：rest 是多出来的那点角度（没到头是 0），s 是一个像素合多少弧度 */
  onEdge: ((rest: number, s: number) => void) | null = null;

  /** 滚轮/捏合；返回 true 表示已经拉到头（用于"拉远即退回"） */
  zoom(delta: number): boolean {
    if (this.busy) return false;
    const v = this.current;
    const max = v.distMax ?? v.dist * 1.15;
    const before = this.gDist;
    this.gDist *= 1 + delta;
    this.limit();
    return delta > 0 && before >= max - 1e-3;
  }

  private limit(): void {
    const v = this.current;
    if (v.yawRange !== Infinity) {
      const r = v.yawRange ?? 0.32;
      this.gYaw = clamp(this.gYaw, v.yaw - r, v.yaw + r);
    }
    this.gPitch = clamp(this.gPitch, v.pitchMin ?? v.pitch - 0.22, v.pitchMax ?? v.pitch + 0.22);
    this.gDist = clamp(this.gDist, v.distMin ?? v.dist * 0.72, v.distMax ?? v.dist * 1.15);
  }

  update(dt: number, time: number, dragging = false): void {
    if (this.override) {
      this.override(this.camera, dt, time);
      return;
    }
    // 按住时跟手，松开后的几帧收完余量。回正、演出和普通滚轮仍用原来的缓动。
    this.followTime = dragging ? 0.1 : Math.max(0, this.followTime - dt);
    if (!this.busy) {
      const k = 1 - Math.exp(-dt * (this.followTime > 0 ? 38 : 9));
      this.yaw += (this.gYaw - this.yaw) * k;
      this.pitch += (this.gPitch - this.pitch) * k;
      this.dist += (this.gDist - this.dist) * k;
    }
    this.apply(time);
  }

  private apply(time = 0): void {
    const cp = Math.cos(this.pitch);
    const cam = this.camera;
    cam.position.set(
      this.target.x + this.dist * Math.sin(this.yaw) * cp,
      this.target.y + this.dist * Math.sin(this.pitch),
      this.target.z + this.dist * Math.cos(this.yaw) * cp,
    );
    if (this.steady) { cam.lookAt(this.target); return; }
    // 极轻的呼吸感
    cam.position.x += Math.sin(time * 0.31) * 0.012;
    cam.position.y += Math.sin(time * 0.23 + 1.3) * 0.01;
    if (this.shake > 0) {
      cam.position.x += (Math.random() - 0.5) * this.shake;
      cam.position.y += (Math.random() - 0.5) * this.shake;
    }
    cam.lookAt(this.target);
  }
}
