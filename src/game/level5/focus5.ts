import * as THREE from 'three';
import { ease, tween } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { box, hitMat } from '../mats';
import { adjustFocus, focusAxis, focused, FOCUS_KEY, FOCUS_LOCK, imageShift, readFocus } from './logic';
import { BH, JADE_FACE, SCREEN_X, ZC } from './station5';

// 穿过日、月两重铭带的光，在璧心把北斗映成两层。三枚滑钮沿各自的槽走。
// 刻孔、棱线、支架都是玉璧前面的实体。光点随滑钮的连续位置走，落槽才锁定。
const pattern = [
  [-0.72, 0.21],
  [-0.32, 0.12],
  [-0.19, 0.46],
  [-0.61, 0.57],
  [-0.07, -0.18],
  [0.32, -0.28],
  [0.78, -0.12],
] as const;
const chain = [1, 2, 3, 0, 1, 4, 5, 6];
const base = 1.15,
  pitch = 0.116;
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
    dist: 8.1,
    yawRange: 0.075,
    pitchMin: 0.1,
    pitchMax: 0.26,
    distMin: 6.6,
    distMax: 10.5,
    label: '合影',
  });
  const fit = () => {
    const aspect = stage.camera.aspect;
    const half = Math.tan(THREE.MathUtils.degToRad(stage.camera.fov / 2));
    view.dist = Math.max(8.1, 2.08 / (half * aspect));
    view.distMax = view.dist * 1.35;
    rig.refit(view);
  };
  fit();
  window.addEventListener('resize', fit);
  let stops = readFocus(state.get(FOCUS_KEY, null));
  const now: [number, number, number] = [...stops];
  let running = false;
  const on = () => root.visible && !running && !state.has('l6_start') && !state.has(FOCUS_LOCK);
  const dark = new THREE.MeshStandardMaterial({ color: 0x10302b, metalness: 0.28, roughness: 0.46, map: mats.tex.bronze });
  const gold = mats.gold;
  const at = (o: THREE.Object3D, x: number, y: number, z: number, parent: THREE.Object3D = root) => {
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const rim = (r: number, w: number, z: number, material: THREE.Material) => at(new THREE.Mesh(new THREE.TorusGeometry(r, w, 8, 96), material), 0, 0, z);
  at(new THREE.Mesh(new THREE.CylinderGeometry(1.085, 1.1, 0.06, 96).rotateX(Math.PI / 2), dark), 0, 0, 0.018);
  rim(1.09, 0.023, 0.058, mats.bronze);
  rim(1.035, 0.006, 0.056, gold);
  rim(0.985, 0.005, 0.056, gold);
  const sky = new THREE.Group();
  root.add(sky);
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 1.9, 0.75), toneMapped: false });
  const jade = new THREE.MeshBasicMaterial({ color: 0x91ded1 });
  const ghost = new THREE.MeshBasicMaterial({ color: 0xf9c36e, transparent: true, opacity: 0.21, depthWrite: false });
  const dots = new THREE.SphereGeometry(0.032, 18, 12);
  const hole = new THREE.TorusGeometry(0.055, 0.009, 8, 30);
  const haze = new THREE.CircleGeometry(0.082, 24);
  pattern.forEach(([x, y]) => {
    at(new THREE.Mesh(hole, jade), x, y, 0.065);
    at(new THREE.Mesh(dots, light), x, y, 0.1, sky);
    at(new THREE.Mesh(haze, ghost), x, y, 0.09, sky);
  });
  for (const layer of [root, sky]) {
    const pts = chain.map((i) => new THREE.Vector3(...pattern[i], layer === root ? 0.062 : 0.085));
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: layer === root ? 0x89d6ce : 0xffc174, transparent: true, opacity: 0.56 }),
    );
    layer.add(line);
  }
  const knobs: THREE.Group[] = [];
  const render = () => {
    const v = imageShift(now);
    sky.position.set(v.x, v.y, 0);
    sky.scale.set(v.scale, v.scale, 1);
    knobs.forEach((k, i) => (k.position.x = base + now[i] * pitch));
  };
  for (let i = 0; i < 3; i++) {
    const rail = new THREE.Group();
    rail.rotation.z = focusAxis(i);
    root.add(rail);
    at(box(0.92, 0.23, 0.06, mats.bronze, 0.02), 1.5, 0, 0.045, rail);
    at(box(0.81, 0.075, 0.02, mats.woodDark, 0.009), 1.5, 0, 0.08, rail);
    for (let j = 0; j <= 6; j++)
      for (const sign of [-1, 1]) {
        at(box(0.012, j === 3 ? 0.08 : 0.045, 0.012, gold), base + pitch * j, sign * 0.083, 0.08, rail);
      }
    const slider = new THREE.Group();
    knobs.push(slider);
    rail.add(slider);
    at(new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.122, 0.1, 32).rotateX(Math.PI / 2), gold), 0, 0, 0.133, slider);
    at(new THREE.Mesh(new THREE.SphereGeometry(0.076, 24, 14), mats.jade), 0, 0, 0.185, slider);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.49, 0.26), hitMat());
    at(grip, 1.52, 0, 0.16, rail);
    const plane = new THREE.Plane(new THREE.Vector3(1, 0, 0), -root.position.x + 0.15);
    const point = new THREE.Vector3();
    const sample = (ray: THREE.Ray) => (ray.intersectPlane(plane, point) ? (rail.worldToLocal(point).x - base) / pitch : now[i]);
    const settle = async (stop: number) => {
      if (!on()) return;
      running = true;
      stops = adjustFocus(stops, i, stop);
      state.set(FOCUS_KEY, [...stops]);
      const from = now[i];
      sfx.tick();
      await tween(
        0.12,
        (k) => {
          now[i] = from + (stops[i] - from) * k;
          render();
        },
        ease.out,
      );
      running = false;
      if (focused(stops)) complete();
    };
    let offset = 0;
    input.add(grip, {
      views: ['focus5'],
      enabled: on,
      cursor: 'grab',
      onDragStart(c) {
        const at = sample(c.ray);
        offset = Math.abs(at - now[i]) < 0.85 ? now[i] - at : 0;
      },
      onDrag(c) {
        const value = THREE.MathUtils.clamp(sample(c.ray) + offset, 0, 6);
        if (Math.round(now[i]) !== Math.round(value)) sfx.tick(0.6);
        now[i] = value;
        render();
      },
      onDragEnd(c) {
        if (!c.click) void settle(c.cancelled ? stops[i] : now[i]);
      },
      onClick(c) {
        void settle(sample(c.ray));
      },
    });
  }
  const hit = new THREE.Mesh(new THREE.CircleGeometry(1.96, 64), hitMat());
  at(hit, 0, 0, 0.04);
  input.add(hit, {
    views: ['bi5', 'an5'],
    enabled: on,
    onClick: () => {
      if (rig.current.id !== view.id) void rig.go(view.id);
      else hud.say('青色是镶口，金色是光。沿三道槽滑动玉钮，让七点光同时落进镶口。', 5);
    },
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
        tween(
          0.9,
          (k) => {
            root.position.x = view.target.x + 0.42 * (1 - k);
          },
          ease.out,
        ),
      ]);
      running = false;
      hud.say('璧心浮出七处镶口。三枚玉钮牵动的，是同一片星光。', 7);
    },
    async close() {
      running = true;
      sfx.latch();
      light.color.setRGB(1.5, 3, 3);
      await tween(0.9, (k) => {
        root.position.x = view.target.x + 0.45 * k;
      });
      root.visible = false;
    },
  };
}
