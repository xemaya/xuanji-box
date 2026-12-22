import * as THREE from 'three';
import { ease, tween, wait, wrapPi } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { canvasTex, hitMat } from '../mats';
import { DIPPER, DIPPER_LINES } from '../puzzles/top';
import { BOX_TOP, mapAngle, mapHit, mapNear, mapStars, mapTurn, PLATE8 } from './logic';

const TAU = Math.PI * 2;
/** 存档里的一格（一周分 12）是多少弧度 */
const STEP = TAU / PLATE8.divisions;
/** 盘的半径 */
const R = 1.61;
type P2 = readonly [number, number];

/**
 * 辨星（2026-12-22 重做，DESIGN「2026-12-22 简化」）：一张旧铜盘上七个金孔，月光从镜背投下七颗亮星。
 * 手按着铜盘绕圈拖，越近越亮，对上就吸住、七颗一齐亮；然后盘上没有孔的地方自己亮起一颗，点它就收尾。
 * 没有错选，没有要读的数。月光不跟着盘转。
 */
export function buildComparison(ctx: Ctx, parent: THREE.Group, finish: () => void) {
  const { input, rig, stage, hud, sfx, state, mats } = ctx;
  const { seven, guest } = mapStars(DIPPER.map((d) => d.p));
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
    label: '匣顶',
  });
  const fit = () => {
    const half = Math.tan(THREE.MathUtils.degToRad(stage.camera.fov / 2));
    view.dist = Math.max(2.27 / half, 1.88 / (half * stage.camera.aspect));
    view.distMin = view.dist * 0.83;
    view.distMax = view.dist * 1.2;
    rig.refit(view);
  };
  fit();
  window.addEventListener('resize', fit);

  // ---------------------------------------------------------------- 旧铜盘
  const copper = new THREE.Group();
  root.add(copper);
  const face = new THREE.Mesh(
    new THREE.CylinderGeometry(R, R, 0.072, 112).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: mats.tex.bronze, color: 0x5a6068, toneMapped: false }),
  );
  face.position.z = -0.045;
  copper.add(face);
  for (const r of [1.44, 1.492, R]) copper.add(new THREE.Mesh(new THREE.TorusGeometry(r, r === R ? 0.026 : 0.009, 10, 128), mats.gold));
  /** 画在盘上的一层：画布正中是盘心，单位是世界单位 */
  const layer = (draw: (g: CanvasRenderingContext2D) => void, z: number, order: number, o: THREE.MeshBasicMaterialParameters = {}) => {
    const c = document.createElement('canvas');
    c.width = c.height = 1536;
    const g = c.getContext('2d')!;
    g.translate(768, 768);
    g.scale(768 / R, -768 / R);
    draw(g);
    const m = new THREE.MeshBasicMaterial({ map: canvasTex(c), transparent: true, depthWrite: false, toneMapped: false, ...o });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), m);
    mesh.position.z = z;
    mesh.renderOrder = order;
    copper.add(mesh);
    return m;
  };
  const link = (g: CanvasRenderingContext2D) => {
    for (const [a, b] of DIPPER_LINES) {
      g.beginPath();
      g.moveTo(...(seven[a] as [number, number]));
      g.lineTo(...(seven[b] as [number, number]));
      g.stroke();
    }
  };
  layer(
    (g) => {
      // 盘面中间亮、边上暗，像一面磨旧了的铜盘
      const sh = g.createRadialGradient(-0.35, 0.4, 0.1, 0, 0, R);
      sh.addColorStop(0, 'rgba(214,190,146,0.2)');
      sh.addColorStop(0.55, 'rgba(20,16,12,0.12)');
      sh.addColorStop(1, 'rgba(4,4,6,0.66)');
      g.fillStyle = sh;
      g.beginPath();
      g.arc(0, 0, R, 0, TAU);
      g.fill();
      // 刻线：一道暗、一道亮，错开一点
      const cut = (w: number, a: number, path: () => void) => {
        for (const [d, col] of [[0.005, `rgba(6,4,2,${a})`], [0, `rgba(196,152,88,${a * 0.75})`]] as const) {
          g.save();
          g.translate(d, -d);
          g.lineWidth = w;
          g.strokeStyle = col;
          g.beginPath();
          path();
          g.stroke();
          g.restore();
        }
      };
      for (let i = 0; i < 120; i++) {
        const a = (i * TAU) / 120;
        const p = i % 10 ? 1.53 : 1.505;
        cut(0.005, 0.7, () => {
          g.moveTo(p * Math.cos(a), p * Math.sin(a));
          g.lineTo(1.585 * Math.cos(a), 1.585 * Math.sin(a));
        });
      }
      for (const r of [0.2, 0.5, 0.95, 1.4]) cut(0.006, 0.5, () => g.arc(0, 0, r, 0, TAU));
      // 盘心一朵八瓣花
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8;
        cut(0.007, 0.55, () => g.ellipse(0.1 * Math.cos(a), 0.1 * Math.sin(a), 0.085, 0.036, a, 0, TAU));
      }
      // 七个孔之间的金线
      g.lineCap = 'round';
      g.lineWidth = 0.03;
      g.strokeStyle = 'rgba(8,5,2,0.8)';
      link(g);
      g.lineWidth = 0.016;
      g.strokeStyle = '#d9a24a';
      link(g);
      for (const [x, y] of seven) {
        g.fillStyle = '#0a0705';
        g.beginPath();
        g.arc(x, y, 0.08, 0, TAU);
        g.fill();
      }
    },
    0.008,
    18,
  );
  const at = new THREE.Matrix4();
  const spread = (mesh: THREE.InstancedMesh, z: number) => {
    seven.forEach(([x, y], i) => mesh.setMatrixAt(i, at.makeTranslation(x, y, z)));
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  };
  copper.add(spread(new THREE.InstancedMesh(new THREE.TorusGeometry(0.086, 0.016, 10, 36), mats.gold, seven.length), 0.014));
  const knob = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.046, 0.055, 0.038, 12).rotateX(Math.PI / 2), mats.gold, 12);
  for (let i = 0; i < 12; i++) knob.setMatrixAt(i, at.makeTranslation(1.553 * Math.cos(i * STEP), 1.553 * Math.sin(i * STEP), 0.035));
  copper.add(knob);
  /** 接住光以后：金线、金孔一齐亮 */
  const lit = layer(
    (g) => {
      g.lineCap = 'round';
      for (const [w, a] of [[0.11, 0.1], [0.06, 0.25], [0.02, 1]] as const) {
        g.lineWidth = w;
        g.strokeStyle = `rgba(255,226,160,${a})`;
        link(g);
      }
      for (const [x, y] of seven) {
        const r = g.createRadialGradient(x, y, 0, x, y, 0.15);
        r.addColorStop(0, 'rgba(255,248,226,1)');
        r.addColorStop(0.35, 'rgba(255,224,150,0.7)');
        r.addColorStop(1, 'rgba(255,190,90,0)');
        g.fillStyle = r;
        g.fillRect(x - 0.15, y - 0.15, 0.3, 0.3);
      }
    },
    0.02,
    20,
    { blending: THREE.AdditiveBlending, opacity: 0 },
  );

  // 盘外头三段带箭头的弧：告诉人这张盘是转的（和第二关三环一个样子）。转过一次就不再显
  const cue = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const g = c.getContext('2d')!;
    g.translate(512, 512);
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = 9;
    g.lineCap = 'round';
    const r = 478;
    for (let i = 0; i < 3; i++) {
      const a0 = (i / 3) * TAU + 0.2;
      const a1 = a0 + 0.62;
      g.beginPath();
      g.arc(0, 0, r, a0, a1);
      g.stroke();
      for (const [a, d] of [[a0, -1], [a1, 1]]) {
        g.save();
        g.rotate(a);
        g.translate(r, 0);
        g.beginPath();
        g.moveTo(-16, 0);
        g.lineTo(16, 0);
        g.lineTo(0, d * 30);
        g.closePath();
        g.fill();
        g.restore();
      }
    }
    const m = new THREE.MeshBasicMaterial({ map: canvasTex(c), color: 0xffd88a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const half = (1.75 * 512) / r;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), m);
    mesh.position.z = 0.05;
    mesh.renderOrder = 21;
    mesh.userData.fx = true;
    mesh.raycast = () => {};
    root.add(mesh);
    return m;
  })();

  // ---------------------------------------------------------------- 月光里的星
  const glow = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.14, 'rgba(235,245,255,0.95)');
    r.addColorStop(0.3, 'rgba(170,205,255,0.32)');
    r.addColorStop(1, 'rgba(140,180,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    return canvasTex(c);
  })();
  const light = () => new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const starMat = light();
  const stars = spread(new THREE.InstancedMesh(new THREE.PlaneGeometry(0.36, 0.36), starMat, seven.length), 0.06);
  stars.renderOrder = 22;
  root.add(stars);
  const guestMat = light();
  const extra = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), guestMat);
  extra.position.set(guest[0], guest[1], 0.07);
  extra.renderOrder = 23;
  extra.visible = false;
  root.add(extra);

  // ---------------------------------------------------------------- 转盘
  let turn = mapAngle(state.get(PLATE8.rotation, null));
  let turned = state.get(PLATE8.rotation, null) !== null;
  let phase: 'turn' | 'wait' | 'guest' = 'turn';
  /** 对上那一下的余亮 */
  let flash = 0;
  const active = () => root.visible && rig.current?.id === view.id;
  const put = (v: number) => {
    const was = Math.round(turn);
    turn = mapTurn(v);
    copper.rotation.z = turn * STEP;
    if (Math.round(turn) !== was) sfx.tick();
  };
  const settle = async () => {
    phase = 'wait';
    turned = true;
    const from = turn;
    state.set(PLATE8.rotation, 0);
    sfx.latch();
    await tween(0.22, (k) => (copper.rotation.z = from * (1 - k) * STEP), ease.out);
    turn = 0;
    sfx.bell(659.25, 0.13, 0, 3);
    sfx.bell(987.77, 0.07, 0.12, 3);
    void tween(0.5, (k) => (flash = k), ease.out);
    hud.say('七颗星，都落进了金孔。', 3);
    await wait(1.9);
    await more();
  };
  /** 旧图上没有的那颗自己亮起来 */
  const more = async () => {
    phase = 'wait';
    extra.visible = true;
    sfx.pluck(1318.5, 0.12, 0);
    await tween(1.1, (k) => extra.scale.setScalar(0.001 + k), ease.out);
    hud.say('旁边又亮起一颗。旧图上没有它。', 6);
    phase = 'guest';
  };
  const choose = async () => {
    if (phase !== 'guest') return;
    phase = 'wait';
    input.locked = true;
    hud.setChrome(false);
    state.set('l8_identified');
    sfx.latch();
    sfx.bell(987.77, 0.16, 0, 3);
    hud.say('就是它。师父那一夜抬头看见的，也是这一颗。', 5);
    await tween(1.1, (k) => extra.scale.setScalar(1 + 1.3 * Math.sin(Math.PI * k)));
    await wait(1.4);
    await tween(0.85, (k) => (root.position.y = center.y - k * 0.48));
    root.visible = false;
    finish();
  };
  stage.onUpdate((dt, t) => {
    if (!root.visible) return;
    const k = phase === 'turn' ? mapNear(turn) : 1;
    starMat.color.setScalar(phase === 'turn' ? 0.6 + 0.4 * k : 0.62 + 0.12 * flash);
    lit.opacity = phase === 'turn' ? 0.5 * k : 0.4 + 0.25 * flash;
    guestMat.color.setScalar(phase === 'guest' ? 1.0 + 0.22 * Math.sin(t * 3) : 1.15);
    const c = !turned && phase === 'turn' && active() ? 0.5 + 0.18 * Math.sin(t * 2.4) : 0;
    cue.opacity += (c - cue.opacity) * Math.min(1, dt * 6);
  });

  // ---------------------------------------------------------------- 点、拖
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -center.y - 0.036);
  const local = (ray: THREE.Ray) => {
    const p = ray.intersectPlane(plane, new THREE.Vector3());
    return p ? root.worldToLocal(p) : new THREE.Vector3();
  };
  const grab = new THREE.Mesh(new THREE.CircleGeometry(1.85, 64), hitMat());
  grab.position.z = 0.036;
  root.add(grab);
  let last = 0;
  let moved = false;
  input.add(grab, {
    name: '铜盘',
    views: ['compare8'],
    enabled: () => active() && phase !== 'wait',
    cursor: 'grab',
    onDragStart: (c) => {
      const p = local(c.ray);
      last = Math.atan2(p.y, p.x);
      moved = false;
    },
    onDrag: (c) => {
      if (phase !== 'turn') return;
      const p = local(c.ray);
      if (Math.hypot(p.x, p.y) < 0.2) return;
      const a = Math.atan2(p.y, p.x);
      put(turn + wrapPi(a - last) / STEP);
      last = a;
      moved = turned = true;
      if (mapHit(turn)) void settle();
    },
    onDragEnd: () => {
      if (moved && phase === 'turn') state.set(PLATE8.rotation, turn);
    },
    // 点一下也转：点在左半边往左、右半边往右，各走一格
    onClick: (c) => {
      if (phase === 'guest') {
        sfx.tick();
        return hud.say('多出来的那颗还亮着。点它。', 3);
      }
      if (phase !== 'turn') return;
      const from = turn;
      const to = Math.round(from) + (local(c.ray).x < 0 ? 1 : -1);
      phase = 'wait';
      turned = true;
      void tween(0.3, (k) => put(from + (to - from) * k), ease.out).then(() => {
        phase = 'turn';
        put(to);
        state.set(PLATE8.rotation, turn);
        if (mapHit(turn)) void settle();
      });
    },
  });
  const pick = new THREE.Mesh(new THREE.CircleGeometry(0.34, 32), hitMat());
  pick.position.set(guest[0], guest[1], 0.09);
  pick.name = '多出来的星';
  root.add(pick);
  input.add(pick, { name: '多出来的星', views: ['compare8'], enabled: () => active() && phase === 'guest', onClick: () => void choose() });

  return async () => {
    root.visible = true;
    phase = 'wait';
    copper.rotation.z = turn * STEP;
    await Promise.all([
      rig.go(view.id, 1.2),
      tween(1, (k) => {
        root.position.y = center.y - (1 - k) * 0.45;
      }),
    ]);
    hud.setChrome(true);
    input.locked = false;
    // 旧档停在「已经对上」：接着亮起多出来的那颗
    if (mapHit(turn)) {
      copper.rotation.z = turn = 0;
      flash = 1;
      return more();
    }
    phase = 'turn';
    hud.say('月光穿过镜背，投下七颗星，和旧铜盘上的孔错开了。', 7);
  };
}
