import * as THREE from 'three';
import { angleAround, rayOnPlane, type Interactable } from '../../engine/interact';
import { clamp, ease, tween, wrapPi } from '../../engine/tween';
import { addSubView, makeFacePanel, makePickup, makeSealDoor } from '../box';
import type { Ctx } from '../ctx';
import { buildCrank, buildJadeHalf, buildKey } from '../items';
import { box, disc, gearGeometry, hitMat, inlay, lathe, shadowed } from '../mats';
import { FIXED, fits, GEAR_DEF, GEAR_START, PEGS, solveTrain, trainSolvable, type GearId, type PegId } from './logic';


/**
 * 白虎面（右）：轮系。
 * 开局大轮、中轮摆成一条走不通的岔路；要腾挪两枚、补上小齿轮，再插曲柄摇开白虎门。
 * 摆进死局（例如开局就把小齿轮装上闲桩）时，铜板右下角的复位钮把三枚轮子退回开局、小齿轮落回手里。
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

  const axleEye = new THREE.MeshBasicMaterial({ color: 0x120a04 });
  const boss = (x: number, y: number) => {
    const b = lathe(
      [
        // 一眼看得出是根轴：宽座、细身、平头，头上一个顶针眼（原来是圆头，像颗装饰钉）
        [0.0, 0],
        [0.12, 0],
        [0.114, 0.018],
        [0.098, 0.022],
        [0.092, 0.012],
        [0.062, 0.012],
        [0.058, 0.036],
        [0.044, 0.04],
        [0.044, 0.15],
        [0.037, 0.158],
        [0.0, 0.158],
      ],
      mats.gold,
      24,
    );
    b.position.set(x, y, 0.03);
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.017, 14), axleEye);
    eye.position.z = 0.1595;
    b.add(eye);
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

  // 从动轮 → 兽首门的连杆：下端别在轮子的偏心处，上端在导环里进出（轮子一转它就跟着走）
  const ROD = { len: 0.76, pin: 0.138, at: Math.PI / 2, guide: [0.68, 0.32] as const };
  const rod = box(0.05, ROD.len, 0.03, mats.bronze, 0.01);
  face.add(rod);
  const eyelet = lathe(
    [
      [0.036, 0],
      [0.036, 0.05],
      [0.062, 0.05],
      [0.07, 0],
    ],
    mats.gold,
    24,
  );
  eyelet.position.set(ROD.guide[0], ROD.guide[1], 0.028);
  face.add(eyelet);
  const swing = (turnedBy: number) => {
    const x = FIXED.O[0] + Math.cos(ROD.at + turnedBy) * ROD.pin;
    const y = FIXED.O[1] + Math.sin(ROD.at + turnedBy) * ROD.pin;
    const a = Math.atan2(ROD.guide[1] - y, ROD.guide[0] - x);
    rod.position.set(x + (Math.cos(a) * ROD.len) / 2, y + (Math.sin(a) * ROD.len) / 2, 0.045);
    rod.rotation.z = a - Math.PI / 2;
  };
  swing(0);
  /** 从动轮没接上时停在哪，连杆就从哪算起 */
  let phaseO0: number | null = null;

  const place: Record<'L' | 'M' | 'S', PegId | null> = { ...state.get('gears', GEAR_START) };
  let crankIn = state.has('crank_in');
  let solved = state.has('seal_right');
  let driveAngle = 0;
  let turned = 0;
  let rodTurn = 0;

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
    if (!linked.has('O')) phaseO0 = null;
    else swing(phase.O - (phaseO0 ??= phase.O - rodTurn));
    if (phaseO0 !== null) rodTurn = phase.O - phaseO0;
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
        if (from === null) return;
        place[g] = null;
        sfx.tick();
        void tween(0.12, (k) => (m.position.z = GZ + 0.16 * k), ease.out);
        spin();
      },
      onDrag: (c) => {
        if (from === null) return;
        const origin = face.localToWorld(new THREE.Vector3(0, 0, GZ + 0.16));
        const n = N.clone().transformDirection(face.matrixWorld);
        if (!rayOnPlane(c.ray, origin, n, tmp)) return;
        face.worldToLocal(tmp);
        m.position.x = clamp(tmp.x, -1.4, 1.4);
        m.position.y = clamp(tmp.y, -1.1, 0.4);
      },
      onDragEnd: (c) => {
        if (from === null) return;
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
        if (!c.cancelled && best && best !== from) {
          if (fits(g, best, place)) to = best;
          else {
            sfx.deny();
            place[g] = from;
            hud.say(trainSolvable(place) ? '这枚轮子在这儿放不下，会和旁边的轮子顶住。' : '这枚轮子在这儿放不下。三枚轮子已经互相顶死了——铜板右下角有一枚带回转箭头的圆钮。', 5);
          }
        }
        place[g] = to;
        from = null;
        state.set('gears', { ...place });
        const sx = m.position.x;
        const sy = m.position.y;
        const [tx, ty] = PEGS[to];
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
        void tween(0.25, (k) => (m.position.z = GZ + 0.3 * (1 - k)), ease.out).then(() => {
          sfx.click();
          if (!trainSolvable(place)) hud.say('小齿轮装上了。可三枚轮子这样挤着，好像谁也挪不动了。', 5);
        });
      },
    });
  }

  // ---- 复位钮（回转箭头）：三枚轮子退回开局，装上的小齿轮落回手里（没有它，轮系有 3 个死局，只能清档重来）----
  {
    const KX = 1.14;
    const KY = -0.88;
    // 金口的座圈 + 深色的钮帽 + 鎏金箭头：和轴桩的金头一个调子，又一眼看得出是能按的
    const base = lathe(
      [
        [0.0, 0],
        [0.13, 0],
        [0.124, 0.024],
        [0.104, 0.03],
        [0.098, 0.012],
        [0.0, 0.012],
      ],
      mats.gold,
      32,
    );
    base.position.set(KX, KY, 0.03);
    face.add(shadowed(base, false, true));
    const knob = new THREE.Group();
    knob.position.set(KX, KY, 0.05);
    face.add(knob);
    const cap = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.094, 0.05, 32).rotateX(Math.PI / 2), mats.bronzeDark));
    cap.position.z = 0.025;
    knob.add(cap);
    // 回转箭头：不认得字也知道是「退回去」
    const ic = document.createElement('canvas');
    ic.width = ic.height = 192;
    const ig = ic.getContext('2d')!;
    ig.strokeStyle = ig.fillStyle = '#fff';
    ig.lineWidth = 17;
    ig.lineCap = 'butt';
    ig.beginPath();
    ig.arc(96, 98, 50, -Math.PI * 0.42, Math.PI * 1.06);
    ig.stroke();
    ig.beginPath();
    ig.moveTo(120, 14);
    ig.lineTo(68, 48);
    ig.lineTo(124, 82);
    ig.closePath();
    ig.fill();
    const glyph = inlay(ic, 0.14, 0.14);
    glyph.position.z = 0.051;
    knob.add(glyph);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.16), hitMat());
    hit.position.set(KX, KY, 0.08);
    face.add(hit);
    let busy = false;
    input.add(hit, {
      views: ['right'],
      enabled: () => !solved && !busy,
      onClick: async () => {
        const atStart = place.L === GEAR_START.L && place.M === GEAR_START.M && place.S === null;
        busy = true;
        sfx.click();
        await tween(0.12, (k) => (knob.position.z = 0.05 - 0.03 * k));
        if (atStart) {
          hud.say('轮子本来就在原位。', 2.6);
        } else {
          const hadS = place.S !== null;
          const moving = (['L', 'M', 'S'] as const).filter((g) => place[g] !== null);
          const fromPos = moving.map((g) => meshes[g].position.clone());
          place.L = GEAR_START.L;
          place.M = GEAR_START.M;
          place.S = null;
          state.set('gears', { ...place });
          if (hadS) ctx.inv.add('gear', true);
          sfx.slide(0.4);
          await tween(0.45, (k) => {
            moving.forEach((g, i) => {
              const p0 = fromPos[i];
              const tgt = place[g];
              if (tgt) meshes[g].position.set(p0.x + (PEGS[tgt][0] - p0.x) * k, p0.y + (PEGS[tgt][1] - p0.y) * k, GZ + 0.16 * Math.sin(k * Math.PI));
              else meshes[g].position.z = GZ + 0.4 * k;
            });
          }, ease.inOut);
          layout();
          sfx.clunk(0.4);
          hud.say(hadS ? '咔哒一声，大轮、中轮退回了原来的桩上，小齿轮落回你手里。' : '咔哒一声，大轮、中轮退回了原来的桩上。', 4);
        }
        await tween(0.15, (k) => (knob.position.z = 0.02 + 0.03 * k));
        busy = false;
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
    const NEED = Math.PI * 2 * 0.95;
    const ia: Interactable = {
      views: ['right'],
      cursor: 'grab',
      enabled: () => crankIn && !solved,
      onClick: () => {
        if (ctx.rig.current.id === 'right') return void ctx.rig.go('gears');
        hud.say('握住曲柄绕轴摇动，接上的轮子会跟着转。', 3);
      },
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
          door.setAmount((turned / NEED) * 0.8);
          if (turned >= NEED) void solve();
        } else if (!warned && Math.abs(driveAngle) > 4) {
          warned = true;
          hud.say('轮子在转，可力道没有传到右边那枚大轮上。', 5);
        }
      },
    };
    input.add(crank, ia);
    // 柄臂细、柄头小，差一点没拖准就成了转镜头，近观被拖歪（冷玩 #12）：沿柄垫一块看不见的宽抓手，跟着柄转。
    // 兜底点区——射线上有齿轮、轴桩、复位钮时仍归它们，不抢
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.26, 0.34), hitMat());
    pad.position.set(0.2, 0, 0.2);
    crank.add(pad);
    input.add(pad, {
      ...ia,
      fallback: true,
      // 白虎面全景里点到这块抓手：照旧凑近到轮系（原先这儿是轮系的点区）
      onClick: () => {
        if (ctx.rig.current.id === 'right') void ctx.rig.go('gears');
      },
    });
  }

  const solve = async (instant = false) => {
    solved = true;
    door.opened = true;
    if (instant) {
      door.setAmount(1);
      ctx.seals.light('right', true);
      return;
    }
    state.set('seal_right');
    // 摇到八成，剩下的门自己滑到底：看着已经开了、却还拿不到，是第一关冷玩两次都提的
    void tween(0.6, (k) => door.setAmount(0.8 + 0.2 * k), ease.out);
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
  // 门是跟着曲柄一点点开的，摇到七八成时两半门已经几乎退出圆框、龛里的东西看得清清楚楚，
  // 可要摇到头（solved）才拿得到——那时点龛口没有一点回应，像点坏了（冷玩 #5）。
  // 龛口垫一片看不见的点区：门没开到头时点它，说一句还差什么；开到头就让开，交给龛里的物件和近观
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(R, 32), hitMat());
  mouth.position.set(0, RY, 0.06);
  face.add(mouth);
  input.add(mouth, {
    views: ['right'],
    enabled: () => !solved,
    // 从门上起拖照旧是环视（别的三扇门都是）：点区只接单击
    onDrag: (c) => {
      if (ctx.rig.current.orbit !== false) ctx.rig.orbit(c.dx, c.dy);
    },
    onClick: () => {
      sfx.deny();
      hud.say(turned > 0 ? '白虎门还没摇到头，龛里的东西够不着——接着摇。' : '白虎门闭得严实，手扳不开。', 4);
    },
  });

  layout();
  if (crankIn) crank.position.z = 0.26;
  if (state.has('seal_right')) void solve(true);
}
