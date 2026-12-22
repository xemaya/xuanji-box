import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import { box, FONT_SEAL, hitMat, lathe, shadowed } from '../mats';
import type { L3Env } from './env3';
import { drainStar, L3_FLAG, L3_SAVE, POT_BASE, POT_CAP, POT_MARK, POT_NAME, POT_START, potsSolved, resetPots, siphon, siphonBlock } from './logic';
import { B0, glyph, POT_R, POT_X, POT_Z, U } from './xiaoyang';

/**
 * 二、平水：日、月、星三壶 + 渴乌（虹吸）。
 * 点一只壶、再点另一只：渴乌挂在两壶之间，水从水面高的流向低的（logic.siphon）。
 * 星壶底下的泄水嘴整壶泄进退水壶；日壶右边的升水轮把三壶打回开局（复原）。
 * 星壶停在准线（2 格），龙口匀匀地滴进枢轮的水斗——这一处就算对了，三壶锁住。
 */
export function setupPots(env: L3Env): { view: THREE.Vector3; drip: (on: boolean) => void; update: (dt: number, t: number) => void } {
  const { ctx, xy, has, active, busy } = env;
  const { state, input, hud, sfx, mats } = ctx;
  const root = xy.root;

  let pots = (state.get<number[]>(L3_SAVE.pots, [...POT_START]) ?? [...POT_START]).slice(0, 3);
  /** 平水自己的水正在流（渴乌、泄、升水的演出） */
  let mine = false;
  // 自己的演出期间照样收点击，排在后面做（run）：原来演出时整个锁住输入，这一两秒里点的壶被悄悄吃掉，
  // 接着点的那只就成了「第一头」，选壶顺序错位（冷玩 2026-12-12 #6）
  const can = () => active() && has(L3_FLAG.gua) && !has(L3_FLAG.pots) && (!busy.on || mine);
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

  // ---- 渴乌：一根弯铜管，不用时挂在刻度板左边的钩上
  const tubeMat = mats.bronze;
  const hook = new THREE.Group();
  hook.position.set(0.6, B0 + 0.62, POT_Z - 0.22);
  root.add(hook);
  {
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 10).rotateX(Math.PI / 2), mats.bronzeDark);
    peg.position.z = -0.06;
    hook.add(peg);
  }
  const restCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.1, -0.42, 0),
    new THREE.Vector3(-0.1, -0.05, 0),
    new THREE.Vector3(0, 0.03, 0),
    new THREE.Vector3(0.1, -0.05, 0),
    new THREE.Vector3(0.1, -0.3, 0),
  ]);
  const rest = shadowed(new THREE.Mesh(new THREE.TubeGeometry(restCurve, 40, 0.017, 8, false), tubeMat));
  hook.add(rest);
  const lbl = glyph('渴乌', 0.14, 0.07, { font: FONT_SEAL }, 0xe9be68, 0.6);
  lbl.position.set(0, 0.14, -0.05);
  hook.add(lbl);
  // 2026-12-21 用户定：把「水面拉平」这条规则刻在器物上（原来只写在第二档提示里）
  const rule = glyph('通水则平', 0.26, 0.05, { font: FONT_SEAL }, 0xe9be68, 0.5);
  rule.position.set(0, 0.07, -0.05);
  hook.add(rule);

  /** 挂在两壶之间的那一根：每次现做 */
  let live: THREE.Mesh | null = null;
  const hang = (a: number, b: number) => {
    const ya = top(a);
    const yb = top(b);
    const peak = Math.max(ya, yb) + 0.2;
    const za = POT_Z + 0.04;
    const pts = [
      new THREE.Vector3(POT_X[a], B0 + POT_BASE[a] * U + 0.06, za),
      new THREE.Vector3(POT_X[a], ya + 0.06, za),
      new THREE.Vector3(POT_X[a] + (POT_X[b] - POT_X[a]) * 0.2, peak, za),
      new THREE.Vector3(POT_X[b] - (POT_X[b] - POT_X[a]) * 0.2, peak, za),
      new THREE.Vector3(POT_X[b], yb + 0.06, za),
      new THREE.Vector3(POT_X[b], B0 + POT_BASE[b] * U + 0.06, za),
    ];
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2), 80, 0.017, 8, false), tubeMat);
    root.add(shadowed(m));
    return m;
  };
  const unhang = () => {
    if (!live) return;
    root.remove(live);
    live.geometry.dispose();
    live = null;
  };

  // ---- 选中的那只壶：壶口一圈金光
  const ring = new THREE.Mesh(new THREE.TorusGeometry(POT_R + 0.03, 0.012, 8, 40).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb84a, emissiveIntensity: 1.4, metalness: 0.6, roughness: 0.3 }));
  ring.visible = false;
  root.add(ring);
  let picked: number | null = null;
  /** 「通水则平」这条规则只在第一次接壶时说一遍 */
  let toldRule = false;
  const pick = (i: number | null) => {
    picked = i;
    ring.visible = i !== null;
    if (i !== null) ring.position.set(POT_X[i], top(i) + 0.03, POT_Z);
  };

  const save = () => state.set(L3_SAVE.pots, pots.slice());

  /** 水量从 a 慢慢变到 b */
  const flowTo = async (b: number[], perUnit = 0.32) => {
    const a = pots.slice();
    const n = Math.max(...b.map((v, i) => Math.abs(v - a[i])));
    await tween(Math.max(0.4, n * perUnit), (k) => xy.setPots(a.map((v, i) => v + (b[i] - v) * k)), ease.inOut);
    pots = b.slice();
    save();
    xy.setPots(pots);
  };

  const check = async () => {
    if (!potsSolved(pots)) return;
    state.set(L3_FLAG.pots);
    pick(null);
    await wait(0.4);
    drip(true);
    sfx.solve();
    hud.say('星壶的水面停在朱红的准线上。龙口里冒出一颗水珠——「嗒」，落进枢轮的水斗，再一颗，匀匀的。', 8);
  };

  // 每次水动完报一句三壶各几格：刻度线在机位里看得出高低，数不清格数（冷玩时读不出水位）。
  // 空的说「空」、到了壶口说「满」：光报「日三、月五」分不清哪只是装满了的（冷玩 2026-12-12 #2）
  const NUM = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const amounts = (p: readonly number[]) =>
    p.map((v, i) => (v <= 0 ? `${POT_NAME[i]}空` : v >= POT_CAP[i] ? `${POT_NAME[i]}满（${NUM[v] ?? v}格）` : `${POT_NAME[i]}${NUM[v] ?? v}格`)).join('、');
  /** 星壶进了水、还没停在准线上：只说在准线的哪一边（箍和金针上看得出，下半截常被天衡挡住），不说准线在第几格 */
  const markNote = (p: readonly number[]) => (p[2] === POT_MARK || p[2] <= 0 ? '' : p[2] > POT_MARK ? '星壶的水面高过了朱红的准线。' : '星壶的水面还够不到朱红的准线。');
  const doSiphon = async (a: number, b: number) => {
    const r = siphon(pots, a, b);
    rest.visible = false;
    live = hang(a, b);
    sfx.click();
    await wait(0.35);
    if (!r) {
      sfx.deny();
      // 不动要有一句原因，只说眼下的样子（哪只空、哪只满、水面齐着），不讲渴乌的道理
      const blk = siphonBlock(pots, a, b);
      const why = !blk
        ? ''
        : blk.why === 'empty'
          ? `${POT_NAME[blk.pot]}壶是空的`
          : blk.why === 'full'
            ? `${POT_NAME[blk.pot]}壶已经满到了口`
            : blk.gap === 0
              ? '两边的水面正齐着'
              : '两边的水面差不多齐了';
      hud.say(`渴乌挂在${POT_NAME[a]}、${POT_NAME[b]}两壶之间，水一动不动${why ? `：${why}` : ''}。`, 4.5);
      await wait(0.9);
    } else {
      sfx.slide(0.6, 0.5);
      for (let i = 0; i < 4; i++) sfx.pluck(520 + i * 60, 0.05, i * 0.18);
      // 说清楚水往哪只壶走、流完各几格（上一句「渴乌的一头放进……」别留在屏上）
      const [from, to] = r[a] < pots[a] ? [a, b] : [b, a];
      const starMoved = r[2] !== pots[2];
      hud.hush();
      await flowTo(r);
      hud.say(`${POT_NAME[from]}壶的水流进${POT_NAME[to]}壶：${amounts(r)}。${starMoved ? markNote(r) : ''}`, 5);
      // 水停了，渴乌再挂一会儿才收回钩上：字幕说「挂在两壶之间」，要看得见它挂过
      await wait(0.5);
    }
    unhang();
    rest.visible = true;
    sfx.tick(0.6);
    await check();
  };

  // ---- 三只壶：点一只、再点一只
  POT_X.forEach((x, i) => {
    const h = POT_CAP[i] * U + 0.16;
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(POT_R + 0.06, POT_R + 0.06, h, 12), hitMat());
    hit.position.set(x, B0 + POT_BASE[i] * U + h / 2 - 0.04, POT_Z);
    root.add(hit);
    input.add(hit, {
      views: ['pots', 'water'],
      enabled: can,
      onClick: () => {
        if (ctx.rig.current.id !== 'pots') return void ctx.rig.go('pots', 1.2);
        if (picked === null) {
          pick(i);
          sfx.tick(0.8);
          if (!toldRule) {
            toldRule = true;
            hud.say(`渴乌只认水面高低：接上两壶，水面就拉到同一把刻度上（高处那壶水少时，水会往上流）。另一头放进哪只？`, 6);
          } else hud.say(`渴乌的一头放进${POT_NAME[i]}壶。另一头放进哪只？`, 3);
        } else if (picked === i) {
          pick(null);
          sfx.tick(0.5);
        } else {
          const a = picked;
          pick(null);
          run(() => doSiphon(a, i));
        }
      },
    });
  });

  // ---- 泄水嘴：星壶壶底，经一根管子落进退水壶
  const tap = new THREE.Group();
  tap.position.set(POT_X[2] - POT_R - 0.02, B0 + 0.05, POT_Z + 0.08);
  root.add(tap);
  {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.12, 12).rotateZ(Math.PI / 2), mats.bronze);
    nozzle.position.x = -0.04;
    tap.add(shadowed(nozzle));
    // 阀和金把手做大、「泄」字放大：冷玩第二轮整关没发现这只泄水嘴
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 16), mats.bronze);
    valve.position.set(-0.04, 0.045, 0);
    tap.add(valve);
    const handle = box(0.2, 0.026, 0.03, mats.gold, 0.006);
    handle.position.set(-0.04, 0.09, 0);
    handle.name = 'handle';
    tap.add(handle);
    // 字写在把手上方：下方在平水机位里被天衡梁挡住
    const t = glyph('泄', 0.1, 0.1, { font: FONT_SEAL }, 0xe9be68, 0.9);
    t.position.set(-0.1, 0.17, 0.04);
    tap.add(t);
  }
  const drainPipe = (() => {
    const a = new THREE.Vector3(POT_X[2] - POT_R - 0.1, B0 + 0.05, POT_Z + 0.08);
    const b = xy.sinkMouth.clone().add(new THREE.Vector3(0.05, 0.05, 0));
    const curve = new THREE.CatmullRomCurve3([a, new THREE.Vector3(a.x - 0.12, a.y - 0.1, a.z), new THREE.Vector3(b.x + 0.12, b.y + 0.5, (a.z + b.z) / 2), b]);
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.02, 8, false), mats.bronzeDark);
    root.add(shadowed(m));
    return m;
  })();
  void drainPipe;
  // 退水壶口落下来的一道水
  const splashMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.75, 0.85), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const splash = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.2, 8, 1, true), splashMat);
  splash.position.copy(xy.sinkMouth).add(new THREE.Vector3(0.05, -0.05, 0));
  splash.visible = false;
  root.add(splash);
  const tapHit = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.24), hitMat());
  tapHit.position.copy(tap.position).add(new THREE.Vector3(-0.04, 0.02, 0));
  root.add(tapHit);
  input.add(tapHit, {
    views: ['pots', 'water'],
    enabled: can,
    onClick: () => {
      if (ctx.rig.current.id !== 'pots') return void ctx.rig.go('pots', 1.2);
      pick(null);
      run(async () => {
        const r = drainStar(pots);
        const handle = tap.getObjectByName('handle')!;
        sfx.click();
        await tween(0.2, (k) => (handle.rotation.y = (k * Math.PI) / 2));
        if (!r) {
          hud.say('星壶是空的，泄不出什么。', 2.5);
        } else {
          splash.visible = true;
          sfx.slide(0.9, 0.5);
          void tween(0.3, (k) => (splashMat.opacity = 0.5 * k));
          await flowTo(r, 0.22);
          await tween(0.3, (k) => (splashMat.opacity = 0.5 * (1 - k)));
          splash.visible = false;
          hud.say(`星壶的水泄进退水壶：${amounts(r)}。`, 4);
        }
        await tween(0.2, (k) => (handle.rotation.y = ((1 - k) * Math.PI) / 2));
        await check();
      });
    },
  });

  // ---- 升水轮：日壶右边一只小摇轮，把三壶打回开局（复原）
  const crank = new THREE.Group();
  crank.position.set(POT_X[0] + POT_R + 0.24, B0 + POT_BASE[0] * U - 0.25, POT_Z + 0.05);
  root.add(crank);
  const crankWheel = new THREE.Group();
  crank.add(crankWheel);
  {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 8, 32), mats.bronze);
    crankWheel.add(rim);
    for (let i = 0; i < 6; i++) {
      const sp = box(0.2, 0.012, 0.012, mats.bronzeDark);
      sp.rotation.z = (i * Math.PI) / 6;
      crankWheel.add(sp);
    }
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.08, 8).rotateX(Math.PI / 2), mats.woodDark);
    handle.position.set(0.11, 0, 0.04);
    crankWheel.add(handle);
    const post = box(0.04, 0.4, 0.04, mats.woodDark, 0.006);
    post.position.set(0, -0.2, -0.03);
    crank.add(post);
    const t = glyph('升水', 0.14, 0.07, { font: FONT_SEAL }, 0xe9be68, 0.7);
    t.position.set(0, -0.17, 0.0);
    crank.add(t);
    const hub = lathe(
      [
        [0, 0],
        [0.03, 0],
        [0.03, 0.03],
        [0, 0.04],
      ],
      mats.bronze,
      16,
    );
    hub.rotation.x = Math.PI / 2;
    crankWheel.add(hub);
  }
  const crankHit = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.2), hitMat());
  crankHit.position.copy(crank.position).add(new THREE.Vector3(0, -0.05, 0));
  root.add(crankHit);
  input.add(crankHit, {
    views: ['pots', 'water'],
    enabled: can,
    onClick: () => {
      if (ctx.rig.current.id !== 'pots') return void ctx.rig.go('pots', 1.2);
      pick(null);
      run(async () => {
        sfx.gear(0.8);
        void tween(1.4, (k) => (crankWheel.rotation.z = -k * Math.PI * 4), ease.inOut);
        const to = resetPots();
        await flowTo(to, 0.25);
        hud.say(`摇升水轮：退水壶里的水打回去，三壶回到原样——${amounts(to)}。`, 5);
      });
    },
  });

  // ---- 龙口滴水：星壶在准线上时，一颗一颗落进首斗正上方的水斗
  // 远处也能看见这滴水。用透明水色和环境高光，避免为一颗水珠重画整间书斋做折射。
  const dropMat = new THREE.MeshStandardMaterial({ color: 0xb4dfeb, roughness: 0.06, transparent: true, opacity: 0.46, depthWrite: false });
  const drop = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), dropMat);
  drop.scale.y = 1.4;
  drop.visible = false;
  root.add(drop);
  let dripping = false;
  let dt0 = 0;
  const drip = (on: boolean) => {
    dripping = on;
    drop.visible = on;
  };
  const update = (dt: number) => {
    if (ring.visible) (ring.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.1 + 0.5 * Math.sin(ctx.stage.time * 5);
    if (picked !== null && ctx.rig.current.id !== 'pots') pick(null);
    if (!dripping) return;
    dt0 += dt;
    const P = 0.9;
    const k = (dt0 % P) / P;
    const fall = 0.26;
    drop.position.copy(xy.mouth);
    drop.position.y -= fall * k * k;
    drop.visible = k < 0.92;
    if (dt0 % P < dt && (ctx.rig.current.id === 'esc' || ctx.rig.current.id === 'pots')) sfx.pluck(1500 + 50 * Math.floor(Math.random() * 5), 0.025); // 只取五个音高：拨弦按音高缓存，随机浮点数会每 0.9 秒新合成一段、永不释放
  };

  // 读档
  xy.setPots(has(L3_FLAG.gua) ? pots : [0, 0, 0]);
  if (has(L3_FLAG.pots)) drip(true);

  return {
    view: new THREE.Vector3((POT_X[0] + POT_X[2]) / 2, B0 + 0.5, POT_Z),
    drip,
    update,
  };
}
