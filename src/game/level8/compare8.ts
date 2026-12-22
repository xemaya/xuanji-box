import * as THREE from 'three';
import { ease, tween, wait, wrapPi } from '../../engine/tween';
import { instrument } from '../../ui/instrument';
import type { Ctx } from '../ctx';
import { canvasTex, FONT_KAI, hitMat } from '../mats';
import { BOX_TOP, mapAngle, mapPoints, mapTurn, measureMap, PLATE8, type Chart, type ChartStar } from './logic';

const TAU = Math.PI * 2;
const STEP = TAU / PLATE8.divisions;
const R = 1.61,
  MAG = 0.88;
const pt = (s: ChartStar) => new THREE.Vector3(s.x * MAG, s.z * MAG, 0);

/** 黄铜旧图在下，镜光不跟着它转。可直接对照角宿和北斗，或用星尺读位置。 */
export function buildComparison(ctx: Ctx, chart: Chart, parent: THREE.Group, finish: () => void) {
  const { input, rig, stage, hud, sfx, state, mats } = ctx;
  const center = new THREE.Vector3(0, BOX_TOP[1] + 0.29, 0);
  const root = new THREE.Group();
  root.name = '辨星';
  root.visible = false;
  root.position.copy(center);
  root.rotation.x = -Math.PI / 2;
  parent.add(root);
  const view = rig.add({
    id: 'compare8',
    parent: null,
    target: center.clone(),
    yaw: 0,
    pitch: 1.49,
    dist: 7.1,
    orbit: false,
    yawRange: 0,
    pitchMin: 1.49,
    pitchMax: 1.49,
    distMin: 5.5,
    distMax: 9,
    label: '辨星',
  });
  const fit = () => {
    const half = Math.tan(THREE.MathUtils.degToRad(stage.camera.fov / 2));
    view.dist = Math.max(2.27 / half, 1.83 / (half * stage.camera.aspect));
    view.distMin = view.dist * 0.83;
    view.distMax = view.dist * 1.2;
    rig.refit(view);
  };
  fit();
  window.addEventListener('resize', fit);
  const points = mapPoints(chart);
  const copper = new THREE.Group();
  root.add(copper);
  const dark = new THREE.MeshBasicMaterial({ map: mats.tex.bronze, color: 0x285067, toneMapped: false });
  const face = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.072, 112).rotateX(Math.PI / 2), dark);
  face.position.z = -0.045;
  copper.add(face);
  for (const r of [1.44, 1.492, R]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, r === R ? 0.026 : 0.009, 10, 128), mats.gold);
    copper.add(rim);
  }
  const marks = document.createElement('canvas');
  marks.width = marks.height = 1536;
  const g = marks.getContext('2d')!;
  g.translate(768, 768);
  g.scale(768 / R, 768 / R);
  g.lineWidth = 0.005;
  g.strokeStyle = '#9c713c';
  for (let i = 0; i < 120; i++) {
    const a = (i * TAU) / 120;
    const p = i % 10 === 0 ? 1.5 : 1.53;
    g.beginPath();
    g.moveTo(p * Math.cos(a), p * Math.sin(a));
    g.lineTo(1.59 * Math.cos(a), 1.59 * Math.sin(a));
    g.stroke();
  }
  for (const r of [0.43, 0.86, 1.17, 1.33]) {
    g.strokeStyle = '#947d49ae';
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.stroke();
  }
  const known = points.filter((s) => !s.guest);
  for (const [a, b] of chart.links) {
    const p = chart.stars[a],
      q = chart.stars[b];
    if (!known.includes(p) || !known.includes(q)) continue;
    g.strokeStyle = p.name === '北斗' ? '#ffc353' : '#cba15eb8';
    g.lineWidth = p.name === '北斗' ? 0.015 : 0.006;
    g.beginPath();
    g.moveTo(p.x * MAG, -p.z * MAG);
    g.lineTo(q.x * MAG, -q.z * MAG);
    g.stroke();
  }
  for (const s of known) {
    g.strokeStyle = '#ffcd73';
    g.fillStyle = '#170e06';
    g.beginPath();
    g.arc(s.x * MAG, -s.z * MAG, 0.037, 0, TAU);
    g.fill();
    g.lineWidth = 0.008;
    g.stroke();
  }
  const j = pt(chart.jiao);
  g.font = `bold 48px ${FONT_KAI}`;
  g.save();
  g.scale(1 / 480, 1 / 480);
  g.textAlign = 'center';
  g.fillStyle = '#ffc777';
  g.fillText('角', (j.x + 0.095) * 480, 55);
  g.restore();
  const layer = new THREE.Mesh(
    new THREE.PlaneGeometry(R * 2, R * 2),
    new THREE.MeshBasicMaterial({ map: canvasTex(marks), transparent: true, depthWrite: false, toneMapped: false }),
  );
  layer.position.z = 0.008;
  layer.renderOrder = 18;
  copper.add(layer);
  const tooth = new THREE.CylinderGeometry(0.046, 0.055, 0.038, 12).rotateX(Math.PI / 2);
  for (let i = 0; i < 12; i++) {
    const handle = new THREE.Mesh(tooth, i % 3 ? mats.bronze : mats.gold);
    handle.position.set(1.553 * Math.cos(i * STEP), 1.553 * Math.sin(i * STEP), 0.035);
    copper.add(handle);
  }
  const pearl = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 2.1, 2.6) });
  const dot = new THREE.SphereGeometry(0.019, 12, 10);
  const stars = new THREE.InstancedMesh(dot, pearl, points.length);
  const mat = new THREE.Matrix4();
  points.forEach((s, i) => stars.setMatrixAt(i, mat.makeTranslation(s.x * MAG, s.z * MAG, 0.027)));
  root.add(stars);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.073, 0.012, 10, 36), new THREE.MeshBasicMaterial({ color: 0x9cffff }));
  root.add(eye);
  let turn = mapAngle(state.get(PLATE8.rotation, null));
  const stored = state.get<number>(PLATE8.choice, -1);
  let chosen: ChartStar | null = Number.isInteger(stored) ? (points[stored] ?? null) : null;
  let pending = false;
  const active = () => root.visible && rig.current?.id === view.id && !pending;
  const controls = instrument(ctx, 'comparison', active);
  controls.button('左转', () => void rotate(turn + 1));
  controls.button('右转', () => void rotate(turn - 1));
  controls.button('留印', () => void confirmStar());
  const describe = () => {
    eye.visible = !!chosen;
    if (chosen) eye.position.copy(pt(chosen)).setZ(0.05);
    controls.show(chosen ? `入角 ${Math.round(chosen.ru)}　去极 ${Math.round(chosen.quji)}` : '转图对星 · 点星量度');
  };
  let revision = 0;
  const rotate = async (to: number) => {
    const ticket = ++revision;
    const from = copper.rotation.z;
    turn = mapTurn(to);
    state.set(PLATE8.rotation, turn);
    const delta = wrapPi(turn * STEP - from);
    sfx.tick();
    await tween(
      0.24,
      (k) => {
        if (ticket === revision) copper.rotation.z = from + delta * k;
      },
      ease.out,
    );
    if (ticket !== revision) return;
    copper.rotation.z = turn * STEP;
    if (!turn) {
      sfx.bell(659, 0.12);
      hud.say('北斗合了。旧图上，每颗星都有一枚金孔。', 5);
    }
  };
  const confirmStar = async () => {
    if (!active()) return;
    const result = measureMap(turn, chosen);
    if (result !== 'guest') {
      sfx.deny();
      hud.say(
        result === 'skew' ? '金孔与星光还错着。先对一对北斗。' : result === 'empty' ? '点一颗白星，量量它的位置。' : '金孔接住了这颗星。师父的旧图里有它。',
        4,
      );
      return;
    }
    pending = input.locked = true;
    hud.setChrome(false);
    state.set('l8_identified');
    sfx.latch();
    sfx.bell(987.77, 0.16, 0, 3);
    hud.say('入角三度，去极百一度。金孔之外，果然多了一颗星。', 6);
    await tween(1.1, (k) => eye.scale.setScalar(1 + 1.2 * Math.sin(Math.PI * k)));
    await wait(1.65);
    await tween(0.85, (k) => (root.position.y = center.y - k * 0.48));
    root.visible = false;
    finish();
  };
  const read = (p: THREE.Vector3) => {
    let best = 0.13;
    let star: ChartStar | null = null;
    for (const s of points) {
      const d = Math.hypot(p.x - s.x * MAG, p.y - s.z * MAG);
      if (d < best) {
        best = d;
        star = s;
      }
    }
    if (!star) return hud.say('尺下没有星光。拖铜环转动旧图，点白星落尺。', 3);
    hud.hush();
    chosen = star;
    state.set(PLATE8.choice, points.indexOf(star));
    sfx.tick();
    describe();
  };
  const local = (ray: THREE.Ray) => {
    const p = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -center.y - 0.036), new THREE.Vector3());
    return p ? root.worldToLocal(p) : new THREE.Vector3();
  };
  const grab = new THREE.Mesh(new THREE.CircleGeometry(1.75, 96), hitMat());
  grab.position.z = 0.036;
  root.add(grab);
  let last = 0,
    dragging = false;
  input.add(grab, {
    views: ['compare8'],
    enabled: active,
    cursor: 'grab',
    onDragStart: (c) => {
      const p = local(c.ray);
      last = Math.atan2(p.y, p.x);
      dragging = false;
    },
    onDrag: (c) => {
      const p = local(c.ray);
      if (Math.hypot(p.x, p.y) < 0.28) return;
      ++revision;
      const a = Math.atan2(p.y, p.x);
      const was = mapTurn(copper.rotation.z / STEP);
      copper.rotation.z += wrapPi(a - last);
      if (mapTurn(copper.rotation.z / STEP) !== was) sfx.tick();
      last = a;
      dragging = true;
    },
    onDragEnd: (c) => {
      if (dragging) void rotate(c.cancelled ? turn : copper.rotation.z / STEP);
    },
    onClick: (c) => {
      const p = local(c.ray);
      if (Math.hypot(p.x, p.y) > 1.46) void rotate(turn + (p.x < 0 ? 1 : -1));
      else read(p);
    },
  });
  return async () => {
    root.visible = true;
    copper.rotation.z = turn * STEP;
    describe();
    await Promise.all([
      rig.go(view.id, 1.2),
      tween(1, (k) => {
        root.position.y = center.y - (1 - k) * 0.45;
      }),
    ]);
    hud.setChrome(true);
    input.locked = false;
    hud.say('月光穿过镜背，照在旧星图上。北斗错开了。哪颗星，图上从未刻过？', 7);
  };
}
