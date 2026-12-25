import * as THREE from 'three';
import type { Ctx, Relic } from '../ctx';
import type { Room } from '../room';
import type { Base8 } from './base8';
import type { Part } from './logic';
import type { Moon8 } from './moon8';
import type { Works8 } from './works8';

/** 第八关各文件共用的把手 */
export interface Env8 {
  ctx: Ctx;
  room: Room;
  root: THREE.Group;
  base: Base8;
  works: Works8;
  moon: Moon8;
  has(f: string): boolean;
  set(f: string, v?: unknown): void;
  /** 这一关在玩：开了局、灯还没点 */
  live(): boolean;
  /** 有东西在演：别处先别接手 */
  busy: { on: boolean };
  /** 演一段：锁住输入，演完放开 */
  play(fn: () => Promise<void>): Promise<void>;
  /** 镜头过去。正忙着就等它停 */
  cam(id: string, dur?: number, keep?: boolean): Promise<void>;
  relic(p: Part): Relic | undefined;
  /** 六座的灯、亮一下的圈（seats8.ts 填） */
  seats: Seats8;
  /** 去器物跟前、问是谁家的（trips8.ts 填） */
  trips: Trips8;
  /** 匣顶的镜托、满屋一起动、合匣（show8.ts 填） */
  show: Show8;
  /** 书斋里的灯（night8.ts 填） */
  night: Night8;
}
export interface Seats8 {
  /** 照存档摆好 */
  settle(): void;
  /** 空座的轮廓亮一下 */
  glint(p: Part, dur?: number): Promise<void>;
  /** 拿到一件，回到它的座跟前 */
  home(p: Part): Promise<void>;
  /** 第四关剩下的是哪一只齿轮，这会儿定了：座里的邻轮、物品栏的名字跟着换 */
  fit(): void;
}
export interface Trips8 {
  settle(): void;
  /** 空着手点了空座：镜头转到它家那边，器物亮一下、响一声 */
  ask(p: Part): Promise<void>;
  /** 满屋一起动的时候，灯由镜头管：看着谁谁亮 */
  lamp(p: Part, k: number): void;
  /** 灯还给它自己管；k 是没人看的时候也留几成 */
  rest(k: number): void;
}
export interface Show8 {
  settle(): void;
  /** 护心镜拧正了：天心张开，镜托升起来 */
  rise(): Promise<void>;
  /** 六件齐了：托爪张开 */
  ready(): Promise<void>;
}
export interface Night8 {
  begin(): void;
  /** 合匣以后：烛能点了 */
  settle(): void;
}

/** 一缕暖光绕着东西走：从脚下起，一圈多盘到顶上，前头亮、后头拖着尾巴，绕到背后就被它自己挡住。一遍接一遍：响的是它 */
export class Orbit8 {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private k = 0;
  private head = 0;
  on = false;
  constructor(stage: { readonly sceneHeight: number }) {
    const N = 280;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('aBack', new THREE.BufferAttribute(new Float32Array(N).map((_, i) => i / (N - 1)), 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 }, uHead: { value: 0 }, uAt: { value: new THREE.Vector3() }, uR: { value: new THREE.Vector3(1, 1, 1) }, uPx: { value: 500 } },
      vertexShader: /* glsl */ `
        attribute float aBack;
        uniform float uHead, uPx;
        uniform vec3 uAt, uR;
        varying float vB;
        void main() {
          float s = uHead - 0.55 * aBack;
          float in01 = step(0.0, s) * step(s, 1.0) * smoothstep(0.0, 0.08, s) * smoothstep(1.0, 0.9, s);
          float a = s * 10.4 + 0.8;
          // 头尾收拢一点：从脚边绕上来，在顶上收住
          float r = 0.86 + 0.14 * sin(3.14159 * clamp(s, 0.0, 1.0));
          vec3 p = uAt + uR * vec3(cos(a) * r, 2.0 * clamp(s, 0.0, 1.0) - 1.0, sin(a) * r);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float slim = 1.0 - aBack;
          vB = in01 * slim * slim;
          float big = clamp(0.26 * uR.x, 0.42, 1.0);
          gl_PointSize = in01 < 0.001 ? 0.0 : max(2.5, big * (0.35 + 0.65 * slim) * uPx / -mv.z);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vB;
        uniform float uK;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float g = 0.6 * smoothstep(0.26, 0.04, r) + 0.1 * pow(max(0.0, 1.0 - r), 2.0);
          gl_FragColor = vec4(vec3(1.0, 0.66, 0.3) * g * vB * uK, 1.0);
        }
      `,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 8;
    this.points.raycast = () => {};
    this.points.onBeforeRender = (_r, _s, cam) => (mat.uniforms.uPx.value = (stage.sceneHeight / 2) * (cam as THREE.PerspectiveCamera).projectionMatrix.elements[5]);
  }
  /** 围着哪儿走：中心、三个方向各半径多少 */
  around(at: readonly [number, number, number], r: readonly [number, number, number]): void {
    this.points.material.uniforms.uAt.value.set(...at);
    this.points.material.uniforms.uR.value.set(...r);
    this.head = 0;
  }
  tick(dt: number): void {
    this.k = THREE.MathUtils.clamp(this.k + (this.on ? dt * 3 : -dt * 1.2), 0, 1);
    this.points.visible = this.k > 0.002;
    if (!this.points.visible) return;
    this.head = (this.head + dt / 2.6) % 1.55;
    this.points.material.uniforms.uK.value = this.k;
    this.points.material.uniforms.uHead.value = this.head;
  }
}

/** 一团贴在东西跟前、慢慢呼吸的光：告诉人这儿动得了 */
export class Beacon {
  readonly mesh: THREE.Sprite;
  private k = 0;
  on = false;
  constructor(tex: THREE.Texture, size: number, color = 0xffc070) {
    this.mesh = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }));
    this.mesh.scale.setScalar(size);
    this.mesh.visible = false;
    this.mesh.renderOrder = 9;
    this.mesh.raycast = () => {};
  }
  tick(dt: number, t: number): void {
    this.k = THREE.MathUtils.clamp(this.k + (this.on ? dt * 2.2 : -dt * 3.5), 0, 1);
    this.mesh.visible = this.k > 0.002;
    this.mesh.material.opacity = this.k * (0.34 + 0.24 * Math.sin(t * 3.4));
  }
}
