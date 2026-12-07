import * as THREE from 'three';
import { angleAround, rayOnPlane } from '../../engine/interact';
import { clamp, ease, tween, wrapPi } from '../../engine/tween';
import { addSubView, makeFacePanel, makePickup, makeSealDoor } from '../box';
import type { Ctx } from '../ctx';
import { buildCrank, buildJadeHalf, buildKey } from '../items';
import { box, disc, gearGeometry, lathe, shadowed } from '../mats';

// 模数 0.04：节圆半径 = 0.02 × 齿数
export const GEAR_DEF = {
  D: { n: 10, r: 0.2 }, // 主动轮（曲柄轴）
  O: { n: 15, r: 0.3 }, // 从动轮（连着门闩）
  L: { n: 20, r: 0.4 },
  M: { n: 15, r: 0.3 },
  S: { n: 10, r: 0.2 }, // 缺的那枚小齿轮
} as const;
type GearId = keyof typeof GEAR_DEF;
type PegId = 'A' | 'B' | 'C' | 'E' | 'P';

export const FIXED: Record<'D' | 'O', [number, number]> = { D: [-1.0, -0.57], O: [1.0, -0.27] };
export const PEGS: Record<PegId, [number, number]> = {
  A: [-0.436, -0.365],
  B: [0.108, -0.619],
  C: [0.403, -0.215],
  E: [-0.567, -0.82], // 岔路：能接上主动轮，却通不到头
  P: [-1.1, 0.05], // 闲桩：只用来暂放
};
const MESH_EPS = 0.016;

/** 纯逻辑：给定各齿轮所在的桩，返回与主动轮连通的齿轮集合及其父链 */
export function solveTrain(place: Partial<Record<'L' | 'M' | 'S', PegId | null>>): { linked: Map<string, { parent: string; theta: number }>; reaches: boolean } {
  const nodes: { id: string; x: number; y: number; r: number }[] = [
    { id: 'D', x: FIXED.D[0], y: FIXED.D[1], r: GEAR_DEF.D.r },
    { id: 'O', x: FIXED.O[0], y: FIXED.O[1], r: GEAR_DEF.O.r },
  ];
  for (const g of ['L', 'M', 'S'] as const) {
    const p = place[g];
    if (p) nodes.push({ id: g, x: PEGS[p][0], y: PEGS[p][1], r: GEAR_DEF[g].r });
  }
  const linked = new Map<string, { parent: string; theta: number }>();
  const seen = new Set(['D']);
  const queue = ['D'];
  while (queue.length) {
    const head = queue.shift();
    const a = nodes.find((n) => n.id === head)!;
    for (const b of nodes) {
      if (seen.has(b.id)) continue;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (Math.abs(d - (a.r + b.r)) < MESH_EPS) {
        seen.add(b.id);
        linked.set(b.id, { parent: a.id, theta: Math.atan2(b.y - a.y, b.x - a.x) });
        queue.push(b.id);
      }
    }
  }
  return { linked, reaches: seen.has('O') };
}

/** 这个齿轮放到这根桩上会不会和别的轮子打架 */
export function fits(g: 'L' | 'M' | 'S', peg: PegId, place: Partial<Record<'L' | 'M' | 'S', PegId | null>>): boolean {
  const [x, y] = PEGS[peg];
  const r = GEAR_DEF[g].r;
  const others: [number, number, number][] = [
    [FIXED.D[0], FIXED.D[1], GEAR_DEF.D.r],
    [FIXED.O[0], FIXED.O[1], GEAR_DEF.O.r],
  ];
  for (const o of ['L', 'M', 'S'] as const) {
    if (o === g) continue;
    const p = place[o];
    if (!p) continue;
    if (p === peg) return false;
    others.push([PEGS[p][0], PEGS[p][1], GEAR_DEF[o].r]);
  }
  return others.every(([ox, oy, or]) => Math.hypot(ox - x, oy - y) >= r + or - MESH_EPS);
}

/**
 * 白虎面（右）：轮系。
 * 开局大轮、中轮摆成一条走不通的岔路；要腾挪两枚、补上小齿轮，再插曲柄摇开白虎门。
 */
export function buildRight(ctx: Ctx): void {
  const { mats, state, sfx, hud, input } = ctx;
  const face = ctx.faces.right;
  const RY = 0.68;
  const R = 0.42;
  const GZ = 0.11;

  makeFacePanel(ctx, 'right', [{ kind: 'circle', x: 0, y: RY, r: R }]);
  const door = makeSealDoor(ctx, 'right', 0, RY, R, 'baihu');
  ctx.seals.vein('right', face, [
    [0, RY + R + 0.1],
    [0, 1.2],
  ]);

  // 轮系所在的铜底板（让开兽首门）
  {
    const s = new THREE.Shape();
    const pts: [number, number][] = [
      [-1.42, -1.14],
      [1.42, -1.14],
      [1.42, 0.12],
      [0.62, 0.12],
      [0.5, -0.02],
      [-0.5, -0.02],
      [-0.62, 0.12],
      [-0.74, 0.42],
      [-1.42, 0.42],
    ];
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.008, bevelSegments: 1 });
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.4 + 0.5, uv.getY(i) / 2.4 + 0.5);
    const plate = shadowed(new THREE.Mesh(g, mats.bronzeDark), false, true);
    plate.position.z = 0.004;
    face.add(plate);
  }

  const boss = (x: number, y: number) => {
    const b = lathe(
      [
        [0.0, 0],
        [0.085, 0],
        [0.075, 0.025],
        [0.046, 0.03],
        [0.046, 0.16],
        [0.0, 0.165],
      ],
      mats.gold,
      20,
    );
    b.position.set(x, y, 0.03);
    face.add(b);
    return b;
  };

  // ---- 齿轮实体 ----
  const meshes = {} as Record<GearId, THREE.Mesh>;
  const phase = {} as Record<GearId, number>;
  for (const id of Object.keys(GEAR_DEF) as GearId[]) {
    const def = GEAR_DEF[id];
    const m = shadowed(new THREE.Mesh(gearGeometry(def.n, def.r, 0.07), id === 'S' ? mats.gold : mats.bronze));
    m.position.z = GZ;
    // 齿轮上有减重孔，射线会从孔里漏过去——垫一片看不见的整圆当抓手
    const grab = disc(def.r + 0.03, 0.07, new THREE.MeshBasicMaterial());
    (grab.material as THREE.Material).visible = false;
    grab.castShadow = false;
    m.add(grab);
    face.add(m);
    meshes[id] = m;
    phase[id] = 0;
  }
  meshes.D.position.set(FIXED.D[0], FIXED.D[1], GZ);
  meshes.O.position.set(FIXED.O[0], FIXED.O[1], GZ);
  boss(...FIXED.D);
  boss(...FIXED.O);
  const pegBoss = {} as Record<PegId, THREE.Mesh>;
  for (const p of Object.keys(PEGS) as PegId[]) pegBoss[p] = boss(...PEGS[p]);

  // 从动轮 → 兽首门的连杆（装饰，交代因果）
  const rod = box(0.05, 0.62, 0.03, mats.bronze, 0.01);
  rod.position.set(0.82, 0.12, 0.045);
  rod.rotation.z = 0.62;
  face.add(rod);

  const place: Record<'L' | 'M' | 'S', PegId | null> = state.get('gears', { L: 'B', M: 'E', S: null });
  let crankIn = state.has('crank_in');
  let solved = state.has('seal_right');
  let driveAngle = 0;
  let turned = 0;

  const layout = () => {
    for (const g of ['L', 'M', 'S'] as const) {
      const p = place[g];
      meshes[g].visible = !!p;
      if (p) meshes[g].position.set(PEGS[p][0], PEGS[p][1], GZ);
    }
    spin();
  };

  /** 按啮合关系把相位从主动轮一路推下去，齿永远对着槽 */
  const spin = () => {
    const { linked } = solveTrain(place);
    phase.D = driveAngle;
    // linked 是按 BFS 顺序插入的，父一定先于子
    for (const [id, { parent, theta }] of linked) {
      const a = GEAR_DEF[parent as GearId];
      const b = GEAR_DEF[id as GearId];
      phase[id as GearId] = theta + Math.PI - Math.PI / b.n + ((theta - phase[parent as GearId]) * a.n) / b.n;
    }
    for (const id of Object.keys(meshes) as GearId[]) meshes[id].rotation.z = phase[id];
  };

  // ---- 拖动齿轮换桩 ----
  const N = new THREE.Vector3(0, 0, 1);
  for (const g of ['L', 'M', 'S'] as const) {
    const m = meshes[g];
    let from: PegId | null = null;
    const tmp = new THREE.Vector3();
    input.add(m, {
      views: ['right'],
      cursor: 'grab',
      enabled: () => !solved && m.visible,
      onDragStart: () => {
        from = place[g];
        place[g] = null;
        sfx.tick();
        void tween(0.12, (k) => (m.position.z = GZ + 0.16 * k), ease.out);
        spin();
      },
      onDrag: (c) => {
        const origin = face.localToWorld(new THREE.Vector3(0, 0, GZ + 0.16));
        const n = N.clone().transformDirection(face.matrixWorld);
        if (!rayOnPlane(c.ray, origin, n, tmp)) return;
        face.worldToLocal(tmp);
        m.position.x = clamp(tmp.x, -1.4, 1.4);
        m.position.y = clamp(tmp.y, -1.1, 0.4);
      },
      onDragEnd: () => {
        // 找最近的、放得下的桩
        let best: PegId | null = null;
        let bd = 0.34;
        for (const p of Object.keys(PEGS) as PegId[]) {
          const d = Math.hypot(PEGS[p][0] - m.position.x, PEGS[p][1] - m.position.y);
          if (d < bd) {
            bd = d;
            best = p;
          }
        }
        let to = from;
        if (best && best !== from) {
          if (fits(g, best, place)) to = best;
          else {
            sfx.deny();
            hud.say('这枚轮子在这儿放不下，会和旁边的轮子顶住。');
          }
        }
        place[g] = to;
        state.set('gears', { ...place });
        const sx = m.position.x;
        const sy = m.position.y;
        const [tx, ty] = PEGS[to!];
        void tween(0.2, (k) => {
          m.position.set(sx + (tx - sx) * k, sy + (ty - sy) * k, GZ + 0.16 * (1 - k));
        }, ease.out).then(() => {
          sfx.click();
          spin();
        });
      },
    });
  }

  // ---- 往空桩上装小齿轮 ----
  for (const p of Object.keys(PEGS) as PegId[]) {
    input.add(pegBoss[p], {
      views: ['right'],
      enabled: () => !solved && !Object.values(place).includes(p) && place.S === null,
      onClick: () => {
        if (!ctx.inv.has('gear')) {
          hud.say('一根空着的轴桩。');
          return;
        }
        if (ctx.inv.held !== 'gear') {
          ctx.inv.use('gear');
          return;
        }
        if (!fits('S', p, place)) {
          sfx.deny();
          hud.say('小齿轮在这儿放不下。');
          return;
        }
        ctx.inv.use('gear');
        place.S = p;
        state.set('gears', { ...place });
        layout();
        const m = meshes.S;
        void tween(0.25, (k) => (m.position.z = GZ + 0.3 * (1 - k)), ease.out).then(() => sfx.click());
      },
    });
  }

  // ---- 曲柄 ----
  const socket = box(0.11, 0.11, 0.02, new THREE.MeshBasicMaterial({ color: 0x030303 }));
  socket.position.set(FIXED.D[0], FIXED.D[1], 0.2);
  face.add(socket);
  const crank = new THREE.Group();
  crank.position.set(FIXED.D[0], FIXED.D[1], 0.26);
  const crankModel = buildCrank(mats);
  crank.add(crankModel);
  crank.visible = crankIn;
  face.add(crank);

  const hitD = disc(0.2, 0.2, new THREE.MeshBasicMaterial());
  hitD.position.set(FIXED.D[0], FIXED.D[1], 0.15);
  // 命中体：不画出来，但射线仍打得到
  (hitD.material as THREE.Material).visible = false;
  face.add(hitD);
  input.add(hitD, {
    views: ['right'],
    enabled: () => !crankIn,
    onClick: () => {
      if (!ctx.inv.has('crank')) {
        sfx.deny();
        hud.say('轴心有个方孔，要有柄才摇得动。');
        return;
      }
      if (!ctx.inv.use('crank')) return;
      crankIn = true;
      state.set('crank_in');
      crank.visible = true;
      sfx.slide(0.3);
      void tween(0.35, (k) => (crank.position.z = 0.6 - 0.34 * k), ease.out).then(() => {
        sfx.clunk(0.6);
        hud.say('曲柄装上了。拖着柄绕轴摇动。', 4);
      });
    },
  });
  {
    let last = 0;
    let toothAcc = 0;
    let warned = false;
    const AX = new THREE.Vector3(0, 0, 1);
    const REF = new THREE.Vector3(1, 0, 0);
    const NEED = Math.PI * 2 * 1.6;
    input.add(crank, {
      views: ['right'],
      cursor: 'grab',
      enabled: () => crankIn,
      onDragStart: (c) => {
        last = angleAround(c.ray, crank, AX, REF) ?? 0;
      },
      onDrag: (c) => {
        const a = angleAround(c.ray, crank, AX, REF);
        if (a === null) return;
        const d = clamp(wrapPi(a - last), -0.5, 0.5);
        last = a;
        driveAngle += d;
        crank.rotation.z = driveAngle;
        toothAcc += Math.abs(d);
        if (toothAcc > (Math.PI * 2) / GEAR_DEF.D.n) {
          toothAcc = 0;
          sfx.gear();
        }
        spin();
        const { reaches } = solveTrain(place);
        if (solved) return;
        if (reaches) {
          turned = clamp(turned + Math.abs(d), 0, NEED);
          door.setAmount(turned / NEED);
          if (turned >= NEED) void solve();
        } else if (!warned && Math.abs(driveAngle) > 4) {
          warned = true;
          hud.say('轮子在转，可力道没有传到右边那枚大轮上。', 5);
        }
      },
    });
  }

  const solve = async (instant = false) => {
    solved = true;
    door.opened = true;
    door.setAmount(1);
    if (instant) {
      ctx.seals.light('right', true);
      return;
    }
    state.set('seal_right');
    sfx.clunk();
    ctx.seals.light('right');
    sfx.solve();
    hud.say('白虎门被一齿一齿地摇开了。', 4);
  };

  addSubView(ctx, 'gears', 'right', [0, -0.42, 0.1], 3.7, { zone: [0, -0.5, 2.9, 1.4], label: '轮系' });

  // ---- 白虎龛：星钥 + 玉珏 ----
  const key = buildKey(mats, [0, 0, 0, 0]);
  key.rotation.set(-0.5, 0, -0.35);
  key.scale.setScalar(0.62);
  key.position.set(-0.12, door.shelfY + 0.2, -0.5);
  door.niche.add(key);
  makePickup(ctx, key, 'key', { views: ['right'], enabled: () => solved });
  const jade = buildJadeHalf(mats, 1);
  jade.rotation.set(-0.25, 0.3, 0);
  jade.scale.setScalar(0.55);
  jade.position.set(0.12, door.shelfY + 0.24, -0.72);
  door.niche.add(jade);
  makePickup(ctx, jade, 'jadeA', { views: ['right'], enabled: () => solved });
  addSubView(ctx, 'rightNiche', 'right', [0, RY, -0.3], 2.4, { zone: [0, RY, R * 2, R * 2], enabled: () => solved, label: '白虎龛' });

  layout();
  if (crankIn) crank.position.z = 0.26;
  if (state.has('seal_right')) void solve(true);
}
