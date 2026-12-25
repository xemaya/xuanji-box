import * as THREE from 'three';
import type { DragCtx, Interactable } from '../../engine/interact';
import { ease, jolt, tween, wait } from '../../engine/tween';
import { addGap, addGive, addPickup, addRemark, type L7Env, soft } from './env7';
import { footUp, got, holding, L7_FLAG } from './logic';
import { pad, V } from './shell7';
import { STAND_YAW } from './station7';

/** 玉环往下拉多远就到底了 */
const PULL = 0.2;
/** 腰带松了，裙门自己弹开几成；红绸还牵着，荡不到头 */
const AJAR = 0.2;

/**
 * 腰前的玉环连着系裙门的绸带：拉下来、松手，带子抽开，正面那片裙甲像门一样荡开，肾挂在里头；
 * 后腰的铜条一抽，腰带不勒着了，裙门自己弹开一条缝，单靠红绸牵着。
 * 肾装上，右脚从裙门里抬起来，脚底下的浅槽里躺着扇；扇装进右手，唰地张开扇两下。
 */
export function setupSkirt(env: L7Env) {
  const { ctx, fig, moves, has, active, busy } = env;
  const { state, hud, sfx, rig, stage } = ctx;
  const { sash, skirt } = fig;

  // ---- 玉环：挂着的，会晃 ----
  let swing = 0;
  stage.onUpdate((dt) => {
    if (!has(L7_FLAG.start) || has('l8_start')) return;
    if (Math.abs(swing) + Math.abs(sash.sway) < 1e-4) return;
    const h = Math.min(dt, 0.033);
    swing += (-46 * sash.sway - 2.4 * swing) * h;
    sash.sway = THREE.MathUtils.clamp(sash.sway + swing * h, -0.8, 0.8);
    fig.hang();
  });
  const tug = (v: number) => {
    sash.tug = v;
    fig.hang();
  };
  const loose = (v: number) => {
    sash.loose = v;
    fig.hang();
  };
  /** 裙门这会儿该开几成 */
  const rest = () => (has(L7_FLAG.qun) ? 1 : has(got('chi7')) ? AJAR : 0);
  /** 裙门只开着一条缝的时候，从开口那一侧看，才看得进去 */
  const side = () => void (rig.views.get('yao7')!.yaw = STAND_YAW - (rest() === AJAR ? 0.45 : 0.1));
  /** 环拉到底了，一松手：环弹回去，带子跟着从结里抽出来，搭扣一响，裙甲才开 */
  const open = async () => {
    const a = rest();
    state.set(L7_FLAG.qun);
    busy.on = true;
    const [t, l] = [sash.tug, sash.loose];
    swing += 2.2;
    sfx.slide(0.3, 0.9);
    void tween(0.55, (k) => tug(t * (1 - k)), ease.outBack);
    await tween(0.42, (k) => loose(l + (1 - l) * k), ease.inOut);
    await wait(0.08);
    sfx.latch();
    jolt(rig, 0.008, 0.18);
    await tween(0.22, (k) => skirt.set(a + 0.03 * k), ease.out);
    await wait(0.1);
    // 搭扣一脱，裙甲自己弹开一条缝，再慢慢荡到头
    sfx.creak7(0.9, 0.8);
    await tween(1.25, (k) => skirt.set(a + 0.03 + (0.97 - a) * k), ease.settle);
    side();
    busy.on = false;
    hud.say('绸带抽开了，裙甲像门一样荡开。里头是它的两条腿，中间挂着一件木头东西。', 4.5);
  };
  /** 往下拉几成：带子一点点从结里抽 */
  const draw = (k: number) => {
    sash.loose = 0.62 * Math.max(0, k);
    tug(PULL * k);
  };
  let pulling = false;
  let f: ((dx: number, dy: number) => [number, number]) | null = null;
  let drawn = 0;
  const A = V(0, 0, 0);
  const B = V(0, 0, 0);
  const back = async () => {
    pulling = true;
    const d = drawn;
    sfx.tick(0.7);
    await tween(0.35, (k) => draw(d * (1 - k)), ease.outBack);
    draw((drawn = 0));
    pulling = false;
  };
  const FRONT = ['yao7', 'xiong7', 'jiao7', 'shou7', 'shang7'];
  /** any：往哪个方向拽都算数（绸结） */
  const ring = (any: boolean): Interactable => ({
    name: any ? '红绸结' : '玉环', views: FRONT, cursor: 'grab', visibleAt: env.clear,
    enabled: () => active() && !busy.on && !has(L7_FLAG.qun),
    onDragStart: () => {
      if (pulling) return void (f = null);
      sash.root.parent!.updateWorldMatrix(true, false);
      sash.root.parent!.localToWorld(A.copy(sash.root.position));
      sash.root.parent!.localToWorld(B.copy(sash.root.position).add(V(0, -PULL, 0)));
      f = env.along(A, B);
      drawn = 0;
    },
    onDrag: (c) => {
      if (!f) return;
      const [t, q] = f(c.totalDx, c.totalDy);
      const v = THREE.MathUtils.clamp(any ? Math.hypot(t, q) : t, -0.12, 1);
      if (v >= 1 && drawn < 1) sfx.strain(0.5);
      sash.sway = 0.4 * soft(c.totalDx);
      draw((drawn = v));
    },
    onDragEnd: (c) => {
      const h = f;
      f = null;
      if (c.click || !h) return;
      if (drawn > 0.4 && !c.cancelled) void open();
      else void back();
    },
    onClick: () => {
      if (pulling) return;
      pulling = true;
      sfx.strain(0.5);
      void tween(0.4, (k) => draw(k), ease.stiff).then(async () => {
        await wait(0.12);
        pulling = false;
        await open();
      });
    },
  });
  ctx.input.add(sash.zone, ring(false));
  // 拽红绸结，就是拽玉环那一头的带子
  ctx.input.add(fig.bowHit, ring(true));
  // 开过以后它就是一枚坠子；碰一下，晃一晃
  const spare = pad(new THREE.SphereGeometry(0.17, 10, 8), sash.root, V(0, -0.26, 0));
  ctx.input.add(spare, {
    name: '玉环', views: FRONT, visibleAt: env.clear,
    enabled: () => active() && !busy.on && has(L7_FLAG.qun),
    onClick: () => {
      swing += 4;
      sfx.bell(1568, 0.05, 0, 0.9);
      hud.say('玉环晃了晃，带子空挂着。', 3);
    },
  });
  addGive(spare, (x) => {
    sash.sway = 0.4 * x;
    fig.hang();
  });
  // 裙甲自己扳不动
  let shy = false;
  const flap = (v: number) => skirt.set(rest() + v * (has(L7_FLAG.qun) ? -0.06 : has(got('chi7')) ? 0.035 : 0.014));
  ctx.input.add(skirt.hit, {
    name: '裙甲', views: ['yao7'], fallback: true,
    enabled: () => active() && !busy.on,
    onClick: () => {
      if (shy) return;
      shy = true;
      const o = has(L7_FLAG.qun);
      sfx.deny();
      void tween(0.45, (k) => flap(Math.abs(Math.sin(Math.PI * 2 * k)) * (1 - k)), ease.linear).then(() => (shy = false));
      if (o) return hud.say('裙甲在铰上晃了一下，合不拢，也不用合。', 3.5);
      swing += 1.4;
      env.stir();
      hud.say(rest() ? '裙甲开着一条缝，让红绸牵住了，扳不动。带子的一头，穿在腰前的玉环上。' : '裙甲让绸带系着，扳不开。带子的一头，穿在腰前的玉环上。', 3.8);
    },
  });
  addGive(skirt.hit, (x, y) => flap(Math.hypot(x, y)));

  // ---- 肾 ----
  addPickup(env, fig.stash['肾'], 'shen7', {
    views: ['yao7'], pad: 0.05, when: () => has(L7_FLAG.qun),
    onPick: () => hud.say('一对连在一起的木腰子。', 3),
  });

  // ---- 脚底下的扇 ----
  addPickup(env, fig.bedFan, 'shan7', {
    views: ['jiao7'], pad: 0.05, when: () => footUp(has),
    onPick: () => {
      busy.on = true;
      sfx.slide(0.35, 0.6);
      void (async () => {
        await wait(0.55);
        await moves.dropFoot();
        busy.on = false;
        hud.say('扇子一拿走，它把脚放下了。', 3);
      })();
    },
  });
  addRemark(env, '右脚', ['jiao7'], fig.legs.foot, () => (footUp(has) ? '它自己抬着，不用扶。脚底下露着一截扇子。' : has(got('shan7')) ? '脚放稳了。' : '脚压着一道浅槽，搬不动。槽里露出一点漆黑发亮的东西。'), {
    sway: (x, y) => fig.legs.set(+footUp(has), 1.6 * (x + y)),
  });

  // ---- 右手 ----
  const fan = fig.arms.R.fan!;
  // 合着的扇十几片叠在一起，影子一片只能淡淡一点
  addGap(env, {
    part: 'shan7', hit: fig.handZone, views: ['shou7', 'bei7'], model: fan.root, glow: 0.05,
    miss: '右手半握着，手心是空的。左手里有一支笛。',
    fit: async () => {
      hud.hush();
      fan.root.visible = true;
      if (holding(has)) {
        // 它正拽着背板，腾不出手
        fig.fanTo('collar');
        const y = fan.root.position.y;
        await tween(0.45, (k) => (fan.root.position.y = y + 0.7 * (1 - k)), ease.thud);
        sfx.latch();
        hud.say('它拽着背板，腾不出手。扇子先插在后领口。', 4);
      } else {
        const p = fan.root.position.clone();
        fan.set(0);
        await tween(0.4, (k) => {
          fan.root.position.set(p.x, p.y + 0.12 * (1 - k), p.z - 0.7 * (1 - k));
          fan.stow(1 - k);
        }, ease.thud);
        sfx.latch();
        jolt(rig, 0.01, 0.2);
        await env.watch('shang7', () => moves.flourish(), 0.9);
        hud.say('它握住扇子，唰地张开，扇了两下，又合上。', 4);
      }
      await env.after();
    },
  });

  addGive(fig.handZone, (x, y) => moves.nudge('R', x, y));
  // 它勾着背板等人的时候，空着手点这只手，是要帮它拽一把：归 back7
  const palm = fig.handZone.userData.ia as Interactable;
  const empty = palm.enabled!;
  palm.enabled = () => empty() && !(holding(has) && ctx.inv.held !== 'shan7');
  // 扇在手里了：碰一下，它把扇子捻开一点
  addRemark(env, '折扇', ['shou7', 'xiong7', 'yao7', 'jiao7'], pad(new THREE.SphereGeometry(0.34, 12, 8), fig.arms.R.hand, V(0, -0.2, -0.12)), () => '扇骨捻开一点，又合上了。它攥得很紧。', {
    when: () => has(env.part('shan7').fixed) && !holding(has),
    sound: () => sfx.fan(true, 0.5),
    sway: (x, y) => fan.set(1.5 * Math.min(1, Math.hypot(x, y) * 1.6)),
  });

  addRemark(env, '木笛', ['shou7', 'bi7', 'xiong7', 'yao7', 'jiao7'], fig.flute, () => '木笛轻轻呜了一声。左手攥得很紧，这只手不缺什么。', {
    sound: () => sfx.hum(784, 0.4, 0.06),
    sway: (x, y) => moves.nudge('L', x, y),
  });

  /** 照存档摆 */
  const settle = () => {
    const o = has(L7_FLAG.qun);
    skirt.set(rest());
    side();
    sash.loose = +o;
    tug(0);
    fan.set(0);
  };
  return {
    settle,
    setSkirt: (k: number) => skirt.set(k),
    palm: (c: DragCtx) => palm.onClick!(c),
    /** 腰带一松：搭扣脱了，裙门弹出来，让红绸一把拽住，来回荡两下 */
    async spring() {
      side();
      sfx.latch();
      sfx.creak7(0.5, 0.7);
      swing += 3.2;
      await tween(1.5, (k) => skirt.set(AJAR * (1 - Math.exp(-7 * k) * Math.cos(11 * k))), ease.linear);
      skirt.set(rest());
    },
    /** 裙门一张一合（后头有人扯腰带、扯裙甲） */
    async clap() {
      swing += 2;
      sfx.creak7(0.3, 0.5);
      await tween(1.1, (k) => skirt.set(rest() + 0.08 * Math.sin(k * 16) * (1 - k)), ease.linear);
      skirt.set(rest());
    },
  };
}
