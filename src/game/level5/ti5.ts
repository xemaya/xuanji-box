import * as THREE from 'three';
import { paramAlong } from '../../engine/interact';
import { clamp, ease, jolt, tween, wait } from '../../engine/tween';
import { comb, powder } from './ce5';
import { Pile, place, plate, ruyi } from './craft5';
import { addGap, addPickup, padBox, type L5Env } from './env5';
import { face, Y90 } from './lian5';
import { fixed, got, L5_FLAG, L5_SAVE, readStep, TURN_N } from './logic';
import { buildCheng, buildHeye, buildNiu } from './parts5';
import { BAR, DRAWER, DRAWERS } from './size5';

/**
 * 门里三只抽屉和左边那根铜挡条。
 *   上屉有钮，一拉就开，里头是撑杆；拿走了自己合回去。
 *   中屉陷在里头，没有钮，只有一个方眼；它左边伸出一只铜耳，正托着挡条的上爪。
 *   下屉让挡条的下爪别在面前。中屉拉出来，铜耳退走，挡条「嗒」地落下去，下屉就松了，里头是荷叶托。
 * 点谁动谁：每只抽屉松开以后都能随便拉开、推回，开着的那只整块面板都是抓手。上头有一只开着，底下的就让它挡着，不动。
 */
export interface Ti {
  /** 三只抽屉各拉出多少（0 齐平，1 到头）。中屉可以是负的：-1 陷到底 */
  set(i: 0 | 1 | 2, k: number): void;
  now(i: 0 | 1 | 2): number;
  /** 挡条落下去多少，0..1 */
  bar(k: number): void;
}

export function setupTi(env: L5Env): Ti {
  const { ctx, has, active, busy, root, lac } = env;
  const { input, state, sfx, hud, rig, mats, inv } = ctx;
  const { black, red, gild, bronze, gold } = lac;
  const F = L5_FLAG;
  const { w, h } = DRAWER;
  const deep = DRAWER.face - DRAWER.back - 0.35;

  const pos = [0, 0, 0];
  const boxes = DRAWERS.map((y, i) => {
    const g = new THREE.Group();
    g.position.set(0, y, DRAWER.face);
    root.add(g);
    const p = new Pile();
    p.block(black, [w, h, 0.055], [0, 0, -0.0285], { c: 0.01 });
    p.add(gild, face(`ti${i}` as 'ti0', w - 0.02, h - 0.02), place([0, 0, 0.0005]));
    // 盒身：底、两帮、后背。帮上露着几道明榫
    p.block(red, [w - 0.06, 0.02, deep], [0, -h / 2 + 0.03, -deep / 2 - 0.05]);
    for (const s of [-1, 1]) {
      p.block(red, [0.035, h - 0.07, deep], [s * (w / 2 - 0.045), -0.02, -deep / 2 - 0.05], { c: 0.006 });
      p.block(gold, [0.02, 0.006, deep - 0.02], [s * (w / 2 - 0.045), h / 2 - 0.053, -deep / 2 - 0.05], { c: 0.002 });
      for (let k = 0; k < 3; k++) p.block(black, [0.006, 0.055, 0.045], [s * (w / 2 - 0.026), -0.1 + k * 0.1, -0.08], { c: 0.002 });
    }
    p.block(red, [w - 0.08, h - 0.07, 0.035], [0, -0.02, -deep - 0.04], { c: 0.006 });
    p.block(red, [w - 0.09, h - 0.06, 0.012], [0, -0.005, -0.062]);
    // 钮的铜座
    for (const s of [-1, 1]) p.add(bronze, plate(ruyi(0.15, 0.17, 0.35), 0.012, { bevel: 0.004 }), place([s * 0.05, 0, 0.001], [0, 0, -s * Y90]));
    if (i === 1) {
      // 方眼
      for (const [bw, bh, x, y1] of [[0.13, 0.03, 0, 0.05], [0.13, 0.03, 0, -0.05], [0.03, 0.07, 0.05, 0], [0.03, 0.07, -0.05, 0]]) p.block(gold, [bw, bh, 0.026], [x, y1, 0.012], { c: 0.005 });
      const eye = new THREE.Mesh(new THREE.PlaneGeometry(0.074, 0.074), new THREE.MeshBasicMaterial({ color: 0x030202 }));
      eye.position.z = 0.0145;
      g.add(eye);
      // 左边那只铜耳：伸到前头去托着挡条
      p.block(bronze, [0.06, 0.05, BAR.arm + 0.03], [-w / 2 - 0.045, 0.095, BAR.arm / 2 - 0.02], { c: 0.008 });
      p.block(bronze, [0.05, 0.15, 0.03], [-w / 2 - 0.012, 0.06, -0.03], { c: 0.006 });
      p.block(gold, [0.066, 0.056, 0.02], [-w / 2 - 0.045, 0.095, BAR.arm - 0.035], { c: 0.004 });
    }
    p.build(g);
    return g;
  });
  const set: Ti['set'] = (i, k) => {
    pos[i] = k;
    boxes[i].position.z = DRAWER.face + (k < 0 ? DRAWER.sunk * k : DRAWER.out[i] * k);
  };
  for (const i of [0, 2] as const) boxes[i].add(buildNiu(mats));

  // ---- 挡条
  const barG = new THREE.Group();
  barG.position.set(BAR.x, 0, BAR.z);
  root.add(barG);
  {
    const p = new Pile();
    p.block(bronze, [0.07, BAR.top - 0.58, 0.03], [0, (BAR.top + 0.58) / 2, 0], { c: 0.007 });
    // 上爪：架在铜耳上
    p.block(bronze, [0.16, 0.05, 0.034], [0.07, BAR.ear + 0.005, 0], { c: 0.008 });
    // 下爪：别在下屉面前
    p.block(bronze, [0.3, 0.055, 0.034], [0.15, BAR.lug, 0], { c: 0.008 });
    p.ball(gold, 0.036, [0.3, BAR.lug, 0.004], [1, 1, 0.8]);
    p.add(gold, plate(ruyi(0.1, 0.13, 0.4), 0.012, { bevel: 0.003 }), place([0, BAR.top - 0.02, -0.006]));
    for (const y of [0.98, 1.5]) p.block(gold, [0.078, 0.018, 0.038], [0, y, 0], { c: 0.004 });
    p.build(barG);
  }
  const bar = (k: number) => (barG.position.y = -BAR.drop * k);

  // ---- 里头的东西
  {
    const p = new Pile();
    powder(p, lac, [-1.05, -0.14, -0.6], 0.22, 0.2);
    powder(p, lac, [-0.5, -0.14, -0.42], 0.16, 0.16);
    comb(p, lac, [0.15, -0.135, -0.36], 0.9);
    comb(p, lac, [0.72, -0.135, -0.62], 0.8);
    for (let i = 0; i < 3; i++) {
      p.rod(gold, 0.012, 0.85, [1.1, -0.12 + i * 0.004, -0.34 - i * 0.12], 'x', 8, 0.006);
      p.ball(lac.jade, 0.035, [0.66, -0.115, -0.34 - i * 0.12]);
    }
    p.build(boxes[1]);
  }
  const cheng = buildCheng(mats);
  cheng.position.set(-0.46, 0.03, -0.92);
  cheng.rotation.set(0, -Y90 - 0.12, 0);
  boxes[0].add(cheng);
  {
    // 撑杆枕在两块软垫上
    const p = new Pile();
    for (const x of [-0.28, 0.3]) {
      p.block(red, [0.16, 0.12, 0.3], [x, -0.075, -0.93], { c: 0.03 });
      p.block(gold, [0.165, 0.008, 0.05], [x, -0.012, -0.93], { c: 0.003 });
    }
    p.build(boxes[0]);
  }
  const heye = buildHeye(mats);
  heye.root.position.set(0.24, -0.02, -0.72);
  heye.root.rotation.set(-0.35, 0, Y90);
  boxes[2].add(heye.root);
  /** 拉出来的抽屉里头，整个一格 */
  const inside = (i: 0 | 1 | 2) => padBox(w - 0.02, h + 0.02, DRAWER.out[i] - 0.2, [0, 0, -0.22 - (DRAWER.out[i] - 0.2) / 2], new THREE.Group());

  // ---- 读档摆位
  set(0, has(F.upper) && !has(got('cheng5')) ? 1 : 0);
  set(1, has(F.lower) ? 0 : has(F.middle) ? 1 : -1);
  set(2, has(F.lower) && !has(got('heye5')) ? 1 : 0);
  bar(has(F.middle) ? 1 : 0);

  const back = async (i: 0 | 1 | 2, dur = 0.7) => {
    const from = pos[i];
    if (!from) return;
    void wait(dur * 0.7).then(() => sfx.board(0.3));
    await tween(dur, (k) => set(i, from * (1 - k)), ease.thud);
  };
  /** 门开着，圆座还没转到把抽屉合上的那一格 */
  const ready = () => has(F.doors) && active() && !busy.on && !has(F.bloom) && readStep(ctx.state.get(L5_SAVE.turn, 0), TURN_N) < 3;

  // =====================================================================
  //  拉、推：手到哪儿抽屉到哪儿，松手滑到近的那一头；点一下，开的合上、合的拉开
  // =====================================================================
  const NAME = ['最上面的抽屉', '当中的抽屉', '最下面的抽屉'] as const;
  const FLAG = [F.upper, F.middle, F.lower] as const;
  let moving = -1;
  /** 上头有一只开着，正好遮着它 */
  const under = (i: number) => pos.findIndex((v, k) => k < i && v > 0.25);
  /** 拉开第 i 只的时候说什么、做什么（只有头一回） */
  const first: [() => void, () => void, () => void] = [
    () => hud.say('抽屉里横着一根铜杆，一头圆，一头方。', 4),
    () => void dropBar(),
    () => hud.say('抽屉里躺着一只铜的荷叶托，叶子收拢着。', 4),
  ];
  const slide = async (i: 0 | 1 | 2, to: 0 | 1) => {
    moving = i;
    const from = pos[i];
    const far = Math.abs(to - from);
    if (to && far > 0.5) sfx.slide(0.3, 0.7);
    await tween(0.16 + (to ? 0.68 : 0.5) * far, (k) => set(i, from + (to - from) * k), to ? ease.haul : ease.thud);
    if (far > 0.02) sfx.board(to ? 0.5 : 0.35);
    moving = -1;
    if (to && !has(FLAG[i])) {
      state.set(FLAG[i]);
      jolt(rig, 0.006, 0.18);
      first[i]();
    }
  };
  /** 眼下拉得动吗：下屉先得让挡条落下去，中屉先得有钮 */
  const loose = (i: number) => (i === 0 ? true : i === 1 ? has(fixed('niu5')) : has(F.middle));
  const org = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const face1 = new THREE.Vector3();
  const drawer = (i: 0 | 1 | 2) => {
    const lo = i === 1 ? -1 : 0;
    const zOf = (k: number) => (k < 0 ? DRAWER.sunk * k : DRAWER.out[i] * k);
    const kOf = (z: number) => (z < 0 ? z / DRAWER.sunk : z / DRAWER.out[i]);
    let p0 = 0;
    let from = 0;
    let holding = false;
    let bumped = false;
    const blocked = () => {
      const u = under(i);
      if (u < 0) return false;
      sfx.deny();
      hud.say(`${NAME[u]}还开着，挡在它上头。`, 3.5);
      return true;
    };
    const act = {
      onDragStart: (c: { ray: THREE.Ray }) => {
        bumped = false;
        holding = !rig.busy && (pos[i] > 0.25 || under(i) < 0);
        if (!holding) return;
        root.updateWorldMatrix(true, false);
        root.localToWorld(org.copy(face1.set(0, DRAWERS[i], DRAWER.face)));
        dir.set(0, 0, 1).transformDirection(root.matrixWorld);
        from = pos[i];
        p0 = paramAlong(c.ray, org, dir) - zOf(from);
      },
      onDrag: (c: { ray: THREE.Ray; totalDx: number; totalDy: number }) => {
        if (moving >= 0) return;
        if (!holding) {
          if (!bumped && Math.hypot(c.totalDx, c.totalDy) > 14) (bumped = true), blocked();
          return;
        }
        const k = clamp(kOf(paramAlong(c.ray, org, dir) - p0), has(FLAG[i]) ? 0 : lo, 1);
        if (k !== pos[i] && Math.floor(k * 9) !== Math.floor(pos[i] * 9)) sfx.tick(0.25);
        set(i, k);
      },
      onDragEnd: (c: { click?: boolean }) => {
        if (!holding || c.click || moving >= 0) return;
        holding = false;
        // 往外拉过三成就开到头，往回推过三成就合上
        const k = pos[i];
        const out = k - from > 0.3 || (k > 0.7 && k - from > -0.3);
        if (!out && !has(FLAG[i])) return void tween(0.25, (t) => set(i, k + ((i === 1 ? -1 : 0) - k) * t), ease.out);
        void slide(i, out ? 1 : 0);
      },
      onClick: () => {
        if (pos[i] > 0.25) return void slide(i, 0);
        if (!blocked()) void slide(i, 1);
      },
    };
    const on = () => ready() && loose(i) && moving < 0;
    // 整块面板都抓得住；开着的时候比面板再厚一点
    input.add(padBox(w, h, 0.36, [0, 0, 0.02], boxes[i]), { name: NAME[i], views: ['zheng5'], cursor: 'grab', enabled: on, ...act });
    return { on, act };
  };
  const d0 = drawer(0);
  const d2 = drawer(2);
  addPickup(env, cheng, 'cheng5', { views: ['zheng5'], when: () => pos[0] > 0.5 && !has(got('cheng5')), pad: 0.07, onPick: () => void wait(0.7).then(() => back(0)) });
  // 里头空了，抓着里头也能推
  for (const [i, d] of [[0, d0], [2, d2]] as const) {
    const g = inside(i);
    boxes[i].add(g);
    input.add(g, { name: NAME[i], views: ['zheng5'], cursor: 'grab', enabled: () => d.on() && pos[i] > 0.25 && has(got(i ? 'heye5' : 'cheng5')), ...d.act });
  }

  // ---- 中屉
  const niu = buildNiu(mats);
  boxes[1].add(niu);
  addGap(env, {
    part: 'niu5',
    hit: padBox(0.34, 0.3, 0.2, [0, 0, 0.06], boxes[1]),
    views: ['zheng5'],
    model: niu,
    miss: '没有拉钮，只剩一个方眼。手指头抠不住。',
    first: () => {
      if (!has(F.doors)) {
        sfx.deny();
        hud.say('隔着花板够不着。先开门。', 3);
        return true;
      }
      if (inv.held !== 'cheng5') return false;
      sfx.deny();
      hud.say('撑杆的方脚伸进方眼，里头没有东西咬住它，一拉就滑了出来。', 4.5);
      return true;
    },
    fit: async () => {
      niu.visible = true;
      await tween(0.42, (k) => {
        niu.position.z = 0.5 * (1 - k);
        niu.rotation.z = -1.2 * (1 - k);
      }, ease.inOut);
      sfx.clunk(0.4);
      await tween(0.24, (k) => (niu.rotation.z = 0.5 * Math.sin(k * Math.PI)), ease.out);
      sfx.tick(1);
      hud.say('方脚插进方眼，一拧，咬住了。', 3.5);
    },
  });
  const d1 = drawer(1);
  {
    // 梳子、粉盒：点了有话；按住拖，还是推抽屉
    const g = inside(1);
    boxes[1].add(g);
    input.add(g, {
      name: '梳子和粉盒', views: ['zheng5'], cursor: 'pointer', enabled: () => d1.on() && pos[1] > 0.25, ...d1.act,
      onClick: () => {
        sfx.tick(0.4);
        hud.say('两把梳子，两只粉盒，几支簪子，摆得整整齐齐。镜架上用不着它们。', 4);
      },
    });
  }
  let fell = has(F.middle);
  const dropBar = async () => {
    if (fell) return;
    fell = true;
    busy.on = true;
    await wait(0.18);
    await tween(0.3, bar, ease.thud);
    sfx.clunk(0.9);
    sfx.bell(880, 0.05, 0, 0.8);
    jolt(rig, 0.008, 0.18);
    busy.on = false;
    hud.say('铜耳退出来，左边那根挡条没了托，嗒地落了下去。', 4.5);
  };
  // 没安钮的时候点抽屉面、扒着抽屉面往外拉：没处下手，颤一下
  const slip = async () => {
    moving = 1;
    sfx.deny();
    hud.say('它比上下两只陷进去一截，面上没有拉钮，只有一个方眼。', 4);
    await tween(0.3, (k) => set(1, -1 + 0.16 * Math.sin(k * Math.PI) * (1 - k * 0.5)), ease.linear);
    set(1, -1);
    moving = -1;
  };
  input.add(padBox(w - 0.5, h, 0.1, [0.2, 0, 0.02], boxes[1]), {
    name: '当中的抽屉', views: ['zheng5'], fallback: true, enabled: () => ready() && !has(fixed('niu5')) && moving < 0,
    onDragEnd: (c) => {
      if (!c.click && Math.hypot(c.totalDx, c.totalDy) > 12) void slip();
    },
    onClick: () => void slip(),
  });

  // ---- 下屉：挡条还没落下去的时候，一拉就撞上
  let stuck = false;
  const shaded = () => {
    const u = under(2);
    if (u < 0) return false;
    sfx.deny();
    hud.say(`${NAME[u]}还开着，挡在它上头。`, 3.5);
    return true;
  };
  const jam = async () => {
    stuck = true;
    await tween(0.14, (k) => set(2, 0.03 * k), ease.out);
    sfx.deny();
    sfx.tick(1);
    await tween(0.2, (k) => set(2, 0.03 * (1 - k)), ease.thud);
    stuck = false;
    hud.say('一拉就撞上了：左边那根铜挡条，下头一只爪横在它面前。', 4.5);
  };
  input.add(padBox(w, h, 0.32, [0, 0, 0.11], boxes[2]), {
    name: '最下面的抽屉', views: ['zheng5'], enabled: () => ready() && !has(F.middle) && !stuck,
    onDragEnd: (c) => {
      if (!c.click && Math.hypot(c.totalDx, c.totalDy) > 12 && !shaded()) void jam();
    },
    onClick: () => void (shaded() || jam()),
  });
  addPickup(env, heye.root, 'heye5', { views: ['zheng5'], when: () => pos[2] > 0.5 && !has(got('heye5')), pad: 0.08, onPick: () => void wait(0.7).then(() => back(2)) });
  // 整格都算点着里头那样东西。要在 addPickup 之后挂：它照外形留一圈点区，先挂了就会鼓出来盖住面板
  for (const [i, o] of [[0, cheng], [2, heye.root]] as const) {
    const g = inside(i);
    boxes[i].add(g);
    o.attach(g);
  }
  // 挡条：扳它，让一点就弹回来。两只爪子伸在抽屉面前，点区要比抽屉面更靠外才点得着
  const barPad = new THREE.Group();
  barG.add(barPad);
  padBox(0.5, 1.3, 0.12, [0.1, 1.15, 0.04], barPad);
  const claws = new THREE.Group();
  barPad.add(claws);
  padBox(0.52, 0.24, 0.06, [0.16, BAR.lug + 0.12, 0.24], claws);
  padBox(0.36, 0.24, 0.06, [0.08, BAR.ear + 0.06, 0.18], claws);
  claws.visible = !has(F.middle);
  let bent = false;
  const onEar = '上爪架在当中抽屉的铜耳上，下爪横在最下面那只面前。';
  const down = '挡条落到底了，下爪沉到抽屉底下，不挡着了。';
  const sway = (dx: number, dy: number) => {
    // 往上提得起一点；往下叫铜耳托着，只压得动一丝
    barG.position.y = -BAR.drop * (fell ? 1 : 0) + (dy < 0 ? 0.045 : -0.012) * Math.tanh(Math.abs(dy) / 60);
    barG.position.x = BAR.x + 0.022 * Math.tanh(dx / 60);
  };
  input.add(barPad, {
    name: '铜挡条', views: ['zheng5'], cursor: 'grab', enabled: () => ready() && moving < 0,
    onDragStart: () => (bent = false),
    onDrag: (c) => {
      if (busy.on) return;
      sway(c.totalDx, c.totalDy);
      if (bent || Math.hypot(c.totalDx, c.totalDy) < 14) return;
      bent = true;
      sfx.gear(0.4);
      hud.say(fell ? down : '让一点又弹回来：上爪叫当中那只抽屉的铜耳托着。', 5);
    },
    onDragEnd: (c) => {
      const [x, y, y0] = [barG.position.x - BAR.x, barG.position.y, -BAR.drop * (fell ? 1 : 0)];
      if (c.click || (!x && y === y0)) return;
      busy.on = true;
      sfx.tick(1);
      void tween(0.34, (k) => {
        const s = Math.cos(k * Math.PI * 3) * (1 - k) ** 2;
        barG.position.x = BAR.x + x * s;
        barG.position.y = y0 + (y - y0) * (fell ? s : Math.abs(s));
      }, ease.linear).then(() => (busy.on = false));
    },
    onClick: () => {
      sfx.tick(0.7);
      hud.say(fell ? down : onEar, 5);
    },
  });
  ctx.stage.onUpdate(() => (claws.visible = !fell));
  return { set, now: (i) => pos[i], bar };
}
