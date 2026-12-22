import * as THREE from 'three';
import { ease, tween } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { canvasTex, hitMat } from '../mats';
import { adjustFocus, focused, focusImage, FOCUS_KEY, FOCUS_LOCK, FOCUS_MAX, FOCUS_TRUE, readFocus } from './logic';
import { BH, JADE_FACE, SCREEN_X, ZC } from './station5';

/**
 * 合影：两圈都亮以后，璧心推出一面小铜盘。盘上七个孔不动，七点光糊开着；盘边一圈铜环、环上一枚玉钮。
 * 拖着玉钮转环，七点光跟着收拢、转正、变清楚（logic.ts 的 focusImage）；转到位，七点落进七孔，松手锁住。
 * （2026-12-22 小改：原来是三枚滑钮。）
 */
const S = 0.8;
const pattern = ([
  [-0.72, 0.21],
  [-0.32, 0.12],
  [-0.19, 0.46],
  [-0.61, 0.57],
  [-0.07, -0.18],
  [0.32, -0.28],
  [0.78, -0.12],
] as const).map(([x, y]) => [x * S, (y - 0.1) * S] as const);
const chain = [1, 2, 3, 0, 1, 4, 5, 6];
/** 环心线、玉钮所在的半径；各档的方位（从 +x 逆时针，弧度）：第一道在左上，顺时针往右数 */
export const RING_R = 0.97;
export const stopAngle = (k: number) => ((160 - (140 / FOCUS_MAX) * k) * Math.PI) / 180;
const perStop = ((140 / FOCUS_MAX) * Math.PI) / 180;

/** 一团软光 */
function softDot(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return canvasTex(c);
}

export function buildFocus5(ctx: Ctx, parent: THREE.Object3D, complete: () => void) {
  const { rig, stage, input, state, mats, sfx, hud } = ctx;
  const root = new THREE.Group();
  root.name = '合影';
  root.position.set(SCREEN_X + JADE_FACE - 0.055, BH, ZC);
  root.rotation.y = -Math.PI / 2;
  root.visible = false;
  parent.add(root);
  const view = rig.add({
    id: 'focus5',
    parent: 'bi5',
    target: root.position.clone(),
    yaw: -Math.PI / 2 + 0.26,
    pitch: 0.175,
    dist: 6.6,
    yawRange: 0.075,
    pitchMin: 0.1,
    pitchMax: 0.26,
    distMin: 5.2,
    distMax: 10.5,
    label: '照壁',
  });
  const fit = () => {
    const aspect = stage.camera.aspect;
    const half = Math.tan(THREE.MathUtils.degToRad(stage.camera.fov / 2));
    view.dist = Math.max(6.6, 1.5 / (half * aspect));
    view.distMax = view.dist * 1.35;
    rig.refit(view);
  };
  fit();
  window.addEventListener('resize', fit);

  let stop = readFocus(state.get(FOCUS_KEY, null));
  let now = stop;
  let running = false;
  let touched = false;
  const on = () => root.visible && !running && !state.has('l6_start') && !state.has(FOCUS_LOCK);

  const add = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, p: THREE.Object3D = root): T => {
    o.position.set(x, y, z);
    p.add(o);
    return o;
  };
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b2c28, metalness: 0.35, roughness: 0.5, map: mats.tex.bronze });
  const torus = (r: number, w: number, m: THREE.Material) => new THREE.Mesh(new THREE.TorusGeometry(r, w, 10, 96), m);
  // 盘：一片暗铜，两道细金线
  add(new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.12, 0.06, 96).rotateX(Math.PI / 2), mats.bronze), 0, 0, 0.012);
  add(new THREE.Mesh(new THREE.CircleGeometry(0.89, 96), dark), 0, 0, 0.044);
  add(torus(0.875, 0.006, mats.gold), 0, 0, 0.046);
  // 外沿七道刻痕：每一档一道，嵌白玉
  const tick = new THREE.MeshBasicMaterial({ color: 0xcfe6d8 });
  for (let k = 0; k <= FOCUS_MAX; k++) {
    const a = stopAngle(k);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.012), tick);
    m.rotation.z = a;
    add(m, Math.cos(a) * 1.068, Math.sin(a) * 1.068, 0.046);
  }
  // 七个孔
  const holeEdge = new THREE.MeshStandardMaterial({ color: 0x9fd6c6, metalness: 0.2, roughness: 0.4, emissive: 0x2f7f70, emissiveIntensity: 0.7 });
  const holeIn = new THREE.MeshBasicMaterial({ color: 0x020403 });
  for (const [x, y] of pattern) {
    add(new THREE.Mesh(new THREE.CircleGeometry(0.05, 24), holeIn), x, y, 0.047);
    add(new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.009, 8, 30), holeEdge), x, y, 0.052);
  }
  // 七点光
  const sky = add(new THREE.Group(), 0, 0, 0.066);
  const dotTex = softDot();
  const core = new THREE.MeshBasicMaterial({ map: dotTex, color: new THREE.Color(2.6, 1.9, 0.95), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const haze = new THREE.MeshBasicMaterial({ map: dotTex, color: 0xffb765, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const quad = new THREE.PlaneGeometry(1, 1);
  const cores: THREE.Mesh[] = [];
  const hazes: THREE.Mesh[] = [];
  for (const [x, y] of pattern) {
    hazes.push(add(new THREE.Mesh(quad, haze), x, y, 0, sky));
    cores.push(add(new THREE.Mesh(quad, core), x, y, 0.002, sky));
  }
  const lineOf = (color: number, opacity: number) =>
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(chain.map((i) => new THREE.Vector3(...pattern[i], 0))),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
    );
  // 连线只留孔的这一套：光点再连一套，两套叠着乱（冷玩 2026-12-22）
  add(lineOf(0x7fc4b6, 0.55), 0, 0, 0.049);

  // 铜环：转的就是它。滚花一圈，一枚玉钮，钮外一根小针指着刻痕
  const ring = add(new THREE.Group(), 0, 0, 0.07);
  const band = new THREE.Mesh(new THREE.TorusGeometry(RING_R - 0.01, 0.052, 10, 96), mats.bronze);
  band.scale.z = 0.62;
  ring.add(band);
  const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.012, 0.05), mats.gold, 96);
  const mm = new THREE.Matrix4();
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    teeth.setMatrixAt(i, mm.makeRotationZ(a).setPosition(Math.cos(a) * (RING_R + 0.036), Math.sin(a) * (RING_R + 0.036), 0.006));
  }
  ring.add(teeth);
  const knob = add(new THREE.Group(), RING_R - 0.01, 0, 0.03, ring);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.14, 0.07, 32).rotateX(Math.PI / 2), mats.gold), 0, 0, 0, knob);
  const jade = (mats.jade as THREE.MeshStandardMaterial).clone();
  jade.emissive = new THREE.Color(0x4fe0b8);
  jade.emissiveIntensity = 0.15;
  const ball = add(new THREE.Mesh(new THREE.SphereGeometry(0.102, 28, 18), jade), 0, 0, 0.05, knob);
  ball.scale.z = 0.8;
  const pin = add(new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.1, 12), mats.gold), 0.155, 0, 0, knob);
  pin.rotation.z = -Math.PI / 2;

  const render = () => {
    const v = focusImage(now);
    sky.scale.set(v.scale, v.scale, 1);
    sky.rotation.z = v.turn;
    for (const c of cores) c.scale.setScalar(0.13 + 0.06 * v.blur);
    for (const h of hazes) h.scale.setScalar(0.2 + 0.1 * v.blur);
    core.opacity = 1 - 0.68 * v.blur;
    haze.opacity = 0.5 - 0.16 * v.blur;
    ring.rotation.z = stopAngle(now);
  };

  const grip = new THREE.Mesh(new THREE.RingGeometry(0.45, 1.36, 64), hitMat());
  add(grip, 0, 0, 0.13);
  const plane = new THREE.Plane(new THREE.Vector3(1, 0, 0), -root.position.x + 0.1);
  const point = new THREE.Vector3();
  const angleAt = (ray: THREE.Ray): number | null => {
    if (!ray.intersectPlane(plane, point)) return null;
    root.worldToLocal(point);
    return Math.atan2(point.y, point.x);
  };
  const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const settle = async (to: number) => {
    if (!on()) return;
    running = true;
    stop = adjustFocus(to);
    state.set(FOCUS_KEY, stop);
    const from = now;
    sfx.tick();
    await tween(
      Math.min(0.5, 0.12 + Math.abs(stop - from) * 0.09),
      (k) => {
        now = from + (stop - from) * k;
        render();
      },
      ease.out,
    );
    running = false;
    if (focused(stop)) complete();
  };
  let grab: number | null = null;
  input.add(grip, {
    views: ['focus5'],
    enabled: on,
    cursor: 'grab',
    onDragStart(c) {
      grab = angleAt(c.ray);
      touched = true;
    },
    onDrag(c) {
      const a = angleAt(c.ray);
      if (a === null || grab === null) return;
      // 顺时针转，档数往上走
      const v = THREE.MathUtils.clamp(now - near(a - grab) / perStop, 0, FOCUS_MAX);
      grab = a;
      if (Math.round(v) !== Math.round(now)) sfx.tick(0.6);
      now = v;
      render();
    },
    onDragEnd(c) {
      if (!c.click) void settle(c.cancelled ? stop : now);
    },
    onClick(c) {
      const a = angleAt(c.ray);
      if (a === null) return;
      // 点刻痕，玉钮就转到那一道；点在玉钮上、或者刻痕以外的地方，说一句怎么转
      const k = near(stopAngle(0) - a) / perStop;
      if (k < -0.6 || k > FOCUS_MAX + 0.6 || Math.round(k) === stop) return hud.say('按住环上的玉钮，拖着它转。', 4);
      void settle(k);
    },
  });
  const hit = new THREE.Mesh(new THREE.CircleGeometry(1.96, 64), hitMat());
  add(hit, 0, 0, 0.04);
  input.add(hit, {
    views: ['bi5', 'an5'],
    enabled: on,
    onClick: () => void rig.go(view.id),
  });
  // 没动过的时候，玉钮一明一暗，看得出是它能动
  stage.onUpdate((_dt, t) => {
    if (root.visible) jade.emissiveIntensity = on() && !touched ? 0.45 + 0.35 * Math.sin(t * 2.6) : 0.15;
  });
  render();
  return {
    get visible() {
      return root.visible;
    },
    async open() {
      root.visible = true;
      running = true;
      sfx.slide(0.9);
      await Promise.all([
        rig.go(view.id, 1.1),
        tween(0.9, (k) => (root.position.x = view.target.x + 0.42 * (1 - k)), ease.out),
      ]);
      running = false;
      hud.say('玉璧中间推出一面小铜盘：七个孔，七团糊开的光，盘边一枚玉钮。', 7);
    },
    async close() {
      running = true;
      sfx.latch();
      now = FOCUS_TRUE;
      render();
      const c0 = core.color.clone();
      await tween(0.9, (k) => {
        core.color.copy(c0).multiplyScalar(1 + 0.8 * Math.sin(k * Math.PI));
        root.position.x = view.target.x + 0.45 * ease.inOut(Math.max(0, k * 1.6 - 0.6));
      });
      root.visible = false;
    },
  };
}
