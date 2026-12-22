import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import { box, canvasTex, FONT_SEAL, hitMat, lathe, shadowed } from '../mats';
import type { L3Env } from './env3';
import { drainStar, L3_FLAG, L3_SAVE, POT_BASE, POT_CAP, POT_MARK, POT_NAME, potsSolved, readPots, resetPots, siphon, siphonBlock } from './logic';
import { Pour, siphonGeometry, siphonLook } from './water3';
import { B0, glyph, POT_FRONT, POT_R, POT_X, POT_Z, RULER_X, TANK, U, WR, WY } from './xiaoyang';

/**
 * 二、三壶：日、月、星三只 + 渴乌（弯铜管，虹吸）。
 * 点一只壶、再点另一只：先在两边水面各拉一条细线比一比，再把铜管挂上去，水从高的流向低的（logic.siphon）。
 * 星壶左边的小龙头放掉整壶星壶的水；日壶右边的小摇轮从头来。
 * 星壶的水停在红线上（2 格），龙口匀匀地滴进枢轮的水斗——这一处就算对了，三壶锁住。
 */
export function setupPots(env: L3Env, solved: () => Promise<void>) {
  const { ctx, xy, has, active, busy } = env;
  const { state, input, hud, sfx, mats, rig, stage } = ctx;
  const root = xy.root;

  let pots = readPots(state.get(L3_SAVE.pots, null), has(L3_FLAG.pots));
  /** 三壶自己的水正在流（渴乌、龙头、摇轮的演出） */
  let mine = false;
  // 自己的演出期间照样收点击，排在后面做（run）：原来演出时整个锁住输入，这一两秒里点的壶被悄悄吃掉，
  // 接着点的那只就成了「第一头」，选壶顺序错位（冷玩 2026-12-12 #6）
  const can = () => active() && has(L3_FLAG.gate) && !has(L3_FLAG.pots) && (!busy.on || mine);
  let chain: Promise<void> = Promise.resolve();
  let queued = 0;
  /** 排队做一件要演的事；前一件演完才轮到。最多排三件，再多的不收 */
  const run = (fn: () => Promise<void>) => {
    if (queued >= 3) return;
    queued++;
    busy.on = true;
    mine = true;
    chain = chain.then(async () => {
      try {
        if (active() && !has(L3_FLAG.pots)) await fn();
      } catch (e) {
        // 一件演砸了也别把后面的队堵死
        console.error(e);
      } finally {
        queued--;
        if (!queued) {
          mine = false;
          busy.on = false;
        }
      }
    });
  };
  const top = (i: number) => B0 + (POT_BASE[i] + POT_CAP[i]) * U;

  // ---- 渴乌：一根弯铜管，不用时挂在星壶后头背板的钩上，弯处铸着「通水则平」
  // 管子正面开着一道长缝，嵌着玻璃：水走到哪儿、往哪头走，隔着缝看得见
  const look = siphonLook(mats.gold);
  const hook = new THREE.Group();
  hook.position.set(POT_X[2] - 0.02, B0 + 0.86, POT_Z - 0.2);
  root.add(hook);
  {
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 10).rotateX(Math.PI / 2), mats.bronzeDark);
    peg.position.z = -0.04;
    hook.add(shadowed(peg));
    const plate = box(0.4, 0.1, 0.016, mats.bronzeDark, 0.005);
    plate.position.set(0, 0.11, -0.05);
    hook.add(plate);
    const rule = glyph('通水则平', 0.34, 0.075, { font: FONT_SEAL }, 0xe9be68, 0.85);
    rule.position.set(0, 0.11, -0.041);
    hook.add(rule);
  }
  const restCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.14, -0.4, 0),
    new THREE.Vector3(-0.14, -0.06, 0),
    new THREE.Vector3(0, 0.03, 0),
    new THREE.Vector3(0.14, -0.06, 0),
    new THREE.Vector3(0.14, -0.3, 0),
  ]);
  const rest = shadowed(new THREE.Mesh(siphonGeometry(restCurve), look.mat));
  hook.add(rest);
  // 看着像能拿起来拖的零件（2026-12-22 冷玩先拖后点，都没回应）：点它、拖它，都告诉怎么接
  const pipeHit = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.12), hitMat());
  pipeHit.position.set(0, -0.18, 0);
  hook.add(pipeHit);
  const howTo = () => {
    sfx.tick(0.6);
    hud.say('弯铜管自己会过去：先点一只壶，再点另一只，它就接在这两只壶之间。', 5);
  };
  input.add(pipeHit, { name: '弯铜管', views: ['pots'], enabled: () => can() && rest.visible, onClick: howTo, onDragStart: howTo });

  /** 挂在两壶之间的那一根：每次现做 */
  let live: { mesh: THREE.Mesh } | null = null;
  /** out：进水那只壶里，管口停在多高（正好是水停下来的地方：水涨到管口，就断流了）。不写就两头都插到底 */
  const hang = (a: number, b: number, to = -1, out = 0) => {
    const end = (i: number) => (i === to ? out : B0 + POT_BASE[i] * U + 0.04);
    const ya = top(a);
    const yb = top(b);
    const peak = Math.max(ya, yb) + 0.12;
    const z = POT_Z + 0.06;
    const curve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(POT_X[a], end(a), z),
        new THREE.Vector3(POT_X[a], ya + 0.02, z),
        new THREE.Vector3(POT_X[a] + (POT_X[b] - POT_X[a]) * 0.2, peak, z),
        new THREE.Vector3(POT_X[b] - (POT_X[b] - POT_X[a]) * 0.2, peak, z),
        new THREE.Vector3(POT_X[b], yb + 0.02, z),
        new THREE.Vector3(POT_X[b], end(b), z),
      ],
      false,
      'catmullrom',
      0.2,
    );
    const mesh = new THREE.Mesh(siphonGeometry(curve), look.mat);
    root.add(shadowed(mesh));
    return { mesh };
  };
  const unhang = () => {
    if (!live) return;
    root.remove(live.mesh);
    live.mesh.geometry.dispose();
    live = null;
  };
  /** 从管口落进壶里的那一股 */
  const spill = new Pour(root, 0.021);
  const jitter = () => (Math.random() - 0.5) * 0.03;

  // ---- 比水面的细线：先点的那只壶拉一条，贯通三壶到立尺；点了第二只，那只也拉一条，中间一枚箭头从高指到低
  const thread = () => {
    const g = new THREE.Group();
    const w = POT_X[0] + POT_R + 0.06 - (RULER_X + 0.05);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.009, 0.004), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 1.5, 1.6), transparent: true, opacity: 0.95, toneMapped: false }));
    m.position.x = RULER_X + 0.05 + w / 2;
    m.renderOrder = 4;
    g.add(m);
    g.position.z = POT_FRONT + 0.03;
    g.visible = false;
    root.add(g);
    return g;
  };
  const lines = [thread(), thread()];
  const lineOf: (number | null)[] = [null, null];
  const setLine = (k: 0 | 1, pot: number | null) => {
    lineOf[k] = pot;
    lines[k].visible = pot !== null;
  };
  const arrow = new THREE.Group();
  arrow.position.z = POT_FRONT + 0.035;
  arrow.visible = false;
  root.add(arrow);
  const arrowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.25, 0.5), toneMapped: false });
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.016, 1, 0.006), arrowMat);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.075, 4).rotateX(Math.PI), arrowMat);
  arrow.add(shaft, tip);

  // ---- 选中的那只壶：壶口一圈金光
  const ring = new THREE.Mesh(new THREE.TorusGeometry(POT_R + 0.03, 0.013, 8, 40).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb84a, emissiveIntensity: 1.4, metalness: 0.6, roughness: 0.3 }));
  ring.visible = false;
  root.add(ring);
  let picked: number | null = null;
  /** 规则只在第一次接壶时说一遍 */
  let toldRule = false;
  const pick = (i: number | null) => {
    picked = i;
    ring.visible = i !== null;
    if (i !== null) ring.position.set(POT_X[i], top(i) + 0.035, POT_Z);
    if (!live) {
      setLine(0, i);
      setLine(1, null);
    }
  };

  const save = () => state.set(L3_SAVE.pots, pots.slice());

  /** 水量从现在慢慢变到 b */
  const flowTo = async (b: number[], perUnit = 0.3, least = 0.4) => {
    const a = pots.slice();
    const n = Math.max(...b.map((v, i) => Math.abs(v - a[i])));
    pots = b.slice();
    await tween(Math.max(0.4, least + n * perUnit), (k) => xy.setPots(a.map((v, i) => v + (b[i] - v) * k)), ease.inOut);
    save();
    xy.setPots(pots);
  };

  const check = async () => {
    if (!potsSolved(pots)) return;
    state.set(L3_FLAG.pots);
    pick(null);
    input.locked = true;
    await wait(0.4);
    drip(true);
    sfx.solve();
    await solved();
    input.locked = false;
  };

  // 每次水动完报一句三壶各几格。空的说「空」、到了壶口说「满」（冷玩 2026-12-12 #2）
  const NUM = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const amounts = (p: readonly number[]) => p.map((v, i) => `${POT_NAME[i]}壶${v <= 0 ? '空' : v >= POT_CAP[i] ? '满' : `${NUM[v]}格`}`).join('，');
  const markNote = (p: readonly number[]) => (p[2] === POT_MARK || p[2] <= 0 ? '' : p[2] > POT_MARK ? '星壶的水高过了红线。' : '星壶的水还不到红线。');
  const doSiphon = async (a: number, b: number) => {
    const r = siphon(pots, a, b);
    const [hi, lo] = xy.surface(a) >= xy.surface(b) ? [a, b] : [b, a];
    // 先比一比：两条细线，一枚箭头从高的指到低的
    setLine(0, a);
    setLine(1, b);
    const y1 = xy.surface(hi);
    const y0 = xy.surface(lo);
    if (y1 - y0 > 0.12) {
      arrow.visible = true;
      arrow.position.x = (POT_X[1] + POT_X[2]) / 2; // 日、月两壶之间立着天池的柱子，会挡；两条线都贯通三壶，箭头一律画在月、星之间
      tip.position.y = y0 + 0.045;
      shaft.scale.y = y1 - y0 - 0.08;
      shaft.position.y = (y1 + y0 + 0.08) / 2;
    }
    sfx.tick(0.8);
    await wait(0.75);
    rest.visible = false;
    const sink = r ? (r[a] > pots[a] ? a : b) : -1;
    const lip = r ? B0 + (POT_BASE[sink] + r[sink]) * U + 0.022 : 0;
    live = hang(a, b, sink, lip);
    sfx.click();
    await wait(0.25);
    arrow.visible = false;
    if (!r) {
      sfx.deny();
      const blk = siphonBlock(pots, a, b)!;
      const why = blk.why === 'empty' ? `${POT_NAME[blk.pot]}壶是空的` : blk.why === 'full' ? `${POT_NAME[blk.pot]}壶已经满到了口` : blk.gap === 0 ? '两边的水面一样高' : '两边的水面几乎一样高';
      hud.say(`水一动不动：${why}。`, 4);
      await wait(0.7);
    } else {
      const [from, to] = r[a] < pots[a] ? [a, b] : [b, a];
      const starMoved = r[2] !== pots[2];
      // 水先沿管子走过去，再从管口落下来；落点一圈圈涟漪，两边水面一升一降
      look.flow.dir = from === a ? 1 : -1;
      look.flow.tail = 0;
      sfx.slide(0.6, 0.5);
      for (let i = 0; i < 4; i++) sfx.pluck(520 + i * 60, 0.05, i * 0.18);
      hud.hush();
      await tween(0.24, (k) => (look.flow.head = k), ease.in);
      const w = xy.water;
      let sip = 0;
      spill.down(new THREE.Vector3(POT_X[to], lip, POT_Z + 0.06), () => w[to].y(), () => {
        w[to].drop(jitter(), 0.06 + jitter(), 1.9);
        if (sip++ % 2) w[from].drop(jitter(), 0.06 + jitter(), 0.8);
      });
      void spill.open(0.12);
      await flowTo(r);
      void tween(0.2, (k) => (look.flow.tail = k), ease.in).then(() => (look.flow.head = look.flow.tail = 0));
      void spill.close(0.08);
      // 停了以后，两边都还晃几下
      w[to].drop(0, 0.06, 2.4);
      w[to].slosh(0.045, 1.2);
      w[from].slosh(0.03, 1.9);
      hud.say(`${POT_NAME[from]}壶的水流进${POT_NAME[to]}壶${POT_BASE[to] > POT_BASE[from] ? '，往上流的' : ''}。${amounts(r)}。${starMoved ? markNote(r) : ''}`, 5);
      await wait(0.35);
    }
    unhang();
    rest.visible = true;
    sfx.tick(0.6);
    // 演的时候又点了一只壶：它的线接着留着
    setLine(0, picked);
    setLine(1, null);
    await check();
  };

  // ---- 三只壶：点一只、再点一只
  POT_X.forEach((x, i) => {
    const h = POT_CAP[i] * U + 0.2;
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(POT_R + 0.06, POT_R + 0.06, h, 12), hitMat());
    hit.position.set(x, B0 + POT_BASE[i] * U + h / 2 - 0.08, POT_Z);
    root.add(hit);
    input.add(hit, {
      name: `${POT_NAME[i]}壶`,
      views: ['pots'],
      enabled: can,
      onClick: () => {
        if (picked === null) {
          pick(i);
          sfx.tick(0.8);
          if (!toldRule) {
            toldRule = true;
            hud.say('再点另一只壶，弯铜管就接上。水从水面高的流向低的，两边一样高就停；壶放得再高也拦不住。', 7);
          } else hud.say(`另一头接哪只？再点一下${POT_NAME[i]}壶，就不接了。`, 3);
        } else if (picked === i) {
          pick(null);
          sfx.tick(0.5);
          hud.hush();
        } else {
          const a = picked;
          pick(null);
          run(() => doSiphon(a, i));
        }
      },
    });
  });

  // ---- 小龙头：星壶壶底，经一根管子落进退水壶
  const tap = new THREE.Group();
  tap.position.set(POT_X[2] - POT_R - 0.02, B0 + 0.05, POT_Z + 0.12);
  root.add(tap);
  const tapTurn = new THREE.Group();
  {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.14, 12).rotateZ(Math.PI / 2), mats.bronze);
    nozzle.position.x = -0.04;
    tap.add(shadowed(nozzle));
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.08, 16), mats.bronze);
    valve.position.set(-0.05, 0.05, 0);
    tap.add(shadowed(valve));
    // 十字把手：一看就是只龙头
    tapTurn.position.set(-0.05, 0.115, 0);
    tap.add(tapTurn);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.06, 10), mats.gold);
    tapTurn.add(shadowed(stem));
    for (const [w, d] of [[0.17, 0.028], [0.028, 0.17]]) {
      const arm = box(w, 0.026, d, mats.gold, 0.01);
      arm.position.y = 0.03;
      tapTurn.add(arm);
    }
  }
  {
    const a = new THREE.Vector3(POT_X[2] - POT_R - 0.11, B0 + 0.05, POT_Z + 0.12);
    const b = xy.sinkMouth.clone().add(new THREE.Vector3(0.05, 0.05, 0));
    const curve = new THREE.CatmullRomCurve3([a, new THREE.Vector3(a.x - 0.06, a.y - 0.12, a.z - 0.05), new THREE.Vector3(b.x + 0.12, b.y + 0.5, (a.z + b.z) / 2), b]);
    root.add(shadowed(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.022, 8, false), mats.bronzeDark)));
  }
  // 退水壶口落下来的一道水
  const drain = new Pour(root, 0.015).down(xy.sinkMouth.clone().add(new THREE.Vector3(0.05, 0.055, 0)), () => xy.sinkMouth.y - 0.16);
  /** 星壶正往外放：龙头口那一侧的水面打着旋 */
  let draining = false;
  let nextSwirl = 0;
  const tapHit = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.26), hitMat());
  tapHit.position.copy(tap.position).add(new THREE.Vector3(-0.06, 0.06, 0.04));
  root.add(tapHit);
  input.add(tapHit, {
    name: '星壶的龙头',
    views: ['pots'],
    enabled: can,
    onClick: () => {
      pick(null);
      run(async () => {
        const r = drainStar(pots);
        sfx.click();
        await tween(0.2, (k) => (tapTurn.rotation.y = (k * Math.PI) / 2));
        if (!r) {
          hud.say('这是放水的龙头。星壶本来就是空的。', 2.6);
        } else {
          sfx.slide(0.9, 0.5);
          void drain.open(0.15);
          draining = true;
          await flowTo(r, 0.22, 0);
          draining = false;
          await drain.close(0.25);
          hud.say(`星壶的水放掉了。${amounts(r)}。`, 4);
        }
        await tween(0.2, (k) => (tapTurn.rotation.y = ((1 - k) * Math.PI) / 2));
        await check();
      });
    },
  });

  // ---- 小摇轮：日壶右边，把三壶打回开局（从头来）
  const crank = new THREE.Group();
  // 装在天池右前那根柱子上，正对着玩家
  crank.position.set(TANK.x + TANK.w / 2 - 0.02, B0 + POT_BASE[0] * U + 0.02, TANK.z + TANK.d / 2 + 0.13);
  root.add(crank);
  const crankWheel = new THREE.Group();
  crank.add(crankWheel);
  {
    crankWheel.add(shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.016, 10, 36), mats.gold)));
    for (let i = 0; i < 3; i++) {
      const sp = box(0.25, 0.016, 0.016, mats.bronzeDark);
      sp.rotation.z = (i * Math.PI) / 3;
      crankWheel.add(sp);
    }
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 12).rotateX(Math.PI / 2), mats.woodDark);
    handle.position.set(0.13, 0, 0.05);
    crankWheel.add(shadowed(handle));
    // 轮面上一道回头的箭头：摇它就是从头来
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = 13;
    g.beginPath();
    g.arc(64, 64, 38, -Math.PI * 0.35, Math.PI * 1.25);
    g.stroke();
    g.beginPath();
    g.moveTo(64 + 38 * Math.cos(-Math.PI * 0.35) - 26, 64 + 38 * Math.sin(-Math.PI * 0.35) - 8);
    g.lineTo(64 + 38 * Math.cos(-Math.PI * 0.35) + 14, 64 + 38 * Math.sin(-Math.PI * 0.35) - 18);
    g.lineTo(64 + 38 * Math.cos(-Math.PI * 0.35) + 8, 64 + 38 * Math.sin(-Math.PI * 0.35) + 24);
    g.fill();
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.075, 28), mats.bronzeDark);
    disc.position.z = 0.012;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.13), new THREE.MeshStandardMaterial({ map: canvasTex(c), color: 0xffd27a, emissive: 0xffc060, emissiveMap: canvasTex(c), emissiveIntensity: 0.7, transparent: true, depthWrite: false }));
    back.position.z = 0.016;
    crankWheel.add(disc, back);
    const hub = lathe([[0, 0], [0.03, 0], [0.03, 0.03], [0, 0.04]], mats.bronze, 16);
    hub.position.z = -0.03;
    crank.add(hub);
  }
  const crankHit = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.2), hitMat());
  crankHit.position.copy(crank.position);
  root.add(crankHit);
  input.add(crankHit, {
    name: '从头来的摇轮',
    views: ['pots'],
    enabled: can,
    onClick: () => {
      pick(null);
      run(async () => {
        sfx.gear(0.8);
        void tween(1.4, (k) => (crankWheel.rotation.z = -k * Math.PI * 4), ease.inOut);
        const to = resetPots();
        await flowTo(to, 0.25, 0);
        to.forEach((_, i) => xy.water[i].slosh(0.035, i));
        hud.say(`水都打了回去，从头来：${amounts(to)}。`, 4);
      });
    },
  });

  // ---- 龙口滴水：星壶在红线上时，一颗一颗落进枢轮的水斗
  // 舌尖上先鼓起一颗，挂不住了才掉；落进斗里溅起三粒小的
  const dropMat = new THREE.MeshStandardMaterial({ color: 0xbfe6ee, roughness: 0.05, transparent: true, opacity: 0.8, depthWrite: false, emissive: 0x8fd6e2, emissiveIntensity: 0.42 });
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0165, 12, 9), dropMat, 4);
  drops.frustumCulled = false;
  drops.renderOrder = 3;
  drops.visible = false;
  root.add(drops);
  let dripping = false;
  let dt0 = 0;
  let landed = false;
  const drip = (on: boolean) => {
    dripping = drops.visible = on;
    xy.bucket(on, 0);
  };
  const m4 = new THREE.Matrix4();
  stage.onUpdate((dt, t) => {
    look.tick(t);
    spill.tick(t);
    drain.tick(t);
    if (draining && t > nextSwirl) {
      nextSwirl = t + 0.17;
      xy.water[2].drop(-0.12, 0.08 + jitter(), 0.7 + Math.random() * 0.6);
    }
    if (ring.visible) (ring.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.1 + 0.5 * Math.sin(stage.time * 5);
    if (picked !== null && rig.current.id !== 'pots') pick(null);
    lineOf.forEach((p, k) => {
      if (p !== null) lines[k].position.y = xy.surface(p);
    });
    if (!dripping) return;
    dt0 += dt;
    const P = 0.9;
    const k = (dt0 % P) / P;
    const HANG = 0.42;
    const LAND = 0.66;
    const deep = xy.mouth.y - (WY + WR - 0.03);
    if (k < LAND) {
      landed = false;
      const f = Math.max(0, (k - HANG) / (LAND - HANG));
      const s = Math.min(1, 0.25 + k * 2.1);
      drops.setMatrixAt(0, m4.makeScale(s * (1 - 0.18 * f), s * (1.15 + 0.75 * f), s * (1 - 0.18 * f)).setPosition(xy.mouth.x, xy.mouth.y - 0.008 * s - deep * f * f, xy.mouth.z));
      for (let i = 1; i < 4; i++) drops.setMatrixAt(i, m4.makeScale(0, 0, 0));
    } else {
      if (!landed) xy.bucketDrop();
      landed = true;
      const f = (k - LAND) / (1 - LAND);
      drops.setMatrixAt(0, m4.makeScale(0, 0, 0));
      for (let i = 1; i < 4; i++) {
        const a = i * 2.1 + Math.floor(dt0 / P) * 1.3;
        const s = 0.42 * (1 - f);
        drops.setMatrixAt(i, m4.makeScale(s, s, s).setPosition(xy.mouth.x + Math.cos(a) * 0.055 * f, xy.mouth.y - deep + 0.32 * f * (1 - f), xy.mouth.z + Math.sin(a) * 0.055 * f));
      }
    }
    drops.instanceMatrix.needsUpdate = true;
    if (dt0 % P < dt && (rig.current.id === 'esc' || rig.current.id === 'pots')) sfx.pluck(1500 + 50 * Math.floor(Math.random() * 5), 0.025); // 只取五个音高：拨弦按音高缓存，随机浮点数会每 0.9 秒新合成一段、永不释放
  });

  return {
    /** 开闸以后、读档：三壶摆成存着的样子 */
    show: () => xy.setPots(pots),
    drip,
  };
}
