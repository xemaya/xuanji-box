import * as THREE from 'three';
import { ease, jolt, lerp, tween, wait } from '../../engine/tween';
import { closing, nextChapter } from '../passage';
import type { Room } from '../room';
import { addGive, type L7Env } from './env7';
import { ANG } from './figure7';
import { setupHeart } from './heart7';
import { ARM } from './limbs7';
import { type Beat, DANCE, JU_MAX, JU_NEAR, juDone, L7_FLAG, L7_SAVE, lit, type Pose, POSE_TARGET, POSE_WAIT, readJu, waiting, whole } from './logic';
import { pad, V } from './shell7';
import { applySun, FACE_WINDOW, SCREEN, STAND_YAW, type Station7, SUN_POS } from './station7';
import type { Voice } from './voice7';

export const angOf = (p: Pose) => ({ head: ANG.head[p[0]], LA: ANG.arm[p[1]], RA: ANG.arm[p[2]], fan: ANG.fan[p[3]] });

/**
 * 结局：东西齐了，身上开着的一处处自己合上；它转身对着西窗，舞一段，影子落在漆屏上，和四片银一处处合住，
 * 舞到只差拿扇的那条胳膊，停住了。人捏着它的手举上去，影子跟着手走，合上，歌起；
 * 胸口又开，取出木心（heart7），歌断了，它把扇子合上、收进后领口，朝西窗摊开手掌，日落。
 */
export function setupFinale(env: L7Env, room: Room, st: Station7, p: { voice: Voice; shut: () => Promise<void> }) {
  const { ctx, fig, moves, has, busy } = env;
  const { state, input, hud, sfx, rig, inv, stage } = ctx;
  const { voice } = p;
  const { cur } = moves;

  // =====================================================================
  //  漆屏上的四片银：影子对上哪片，哪片亮
  // =====================================================================
  const DIM = new THREE.Color(0x25272b);
  const ON = new THREE.Color(0x34373c);
  const EDGE_OFF = new THREE.Color(0x8c97a6);
  const EDGE_ON = new THREE.Color(0xffb45a);
  /** 没对上的那片留一道冷的淡边：影子盖住整片时也看得出那儿有一片 */
  const EDGE = 0.45;
  const k4 = [0, 0, 0, 0];
  /** 整圈描线（身形那一道）亮几成 */
  const ring = st.silver[4];
  const outline = (k: number) => void (ring.emissiveIntensity = 0.55 * k);
  let goal = [0, 0, 0, 0];
  let dancing = false;
  const paint = (i: number) => {
    const m = st.silver[i];
    const k = k4[i];
    m.emissiveIntensity = EDGE * (1 - k) + 1.6 * k;
    m.emissive.copy(EDGE_OFF).lerp(EDGE_ON, k);
    m.color.copy(DIM).lerp(ON, k);
    m.roughness = 0.45 - 0.15 * k;
  };
  stage.onUpdate((dt) => {
    if (!has(L7_FLAG.start) || has('l8_start') || !dancing) return;
    for (let i = 0; i < 4; i++) {
      k4[i] += (goal[i] - k4[i]) * Math.min(1, dt * 5);
      paint(i);
    }
  });

  // =====================================================================
  //  舞
  // =====================================================================
  const turnTo = (yaw: number, dur: number) => {
    const y0 = fig.turn.rotation.y;
    return tween(dur, (k) => (fig.turn.rotation.y = lerp(y0, yaw, k)), ease.inOut);
  };
  /** 唱到第几声 */
  let sung = 0;
  const sing = (o = {}) => voice.note(sung++, { base: 0.35, chime: true, ...o });
  /** 拿扇的手伸出去的地方：扇举在脸前头；侧过身，扇探在身前 */
  const VEIL = moves.key(-0.42, 4.72, 0.86, -0.9, -0.7, 0.2);
  const REACH = moves.key(-0.3, 4.5, 1.9, -0.8, -0.8, 0);
  /** 侧身转多少 */
  const SIDE = -1.45;
  /** 伸出去的手收回肩上：手照着胳膊该在的地方走，走到了再还给肩 */
  const handBack = async (dur: number) => {
    await moves.sweep([moves.rest()], dur, ease.inOut);
    moves.free();
  };
  /** 三段身段，各落在那一拍的姿态上 */
  const by: Record<NonNullable<Beat['by']>, (a: ReturnType<typeof angOf>) => Promise<void>> = {
    // 笛高高举着，扇唰地张开掩住脸；从扇边探出头来看一眼，再把扇移开
    veil: async (a) => {
      void moves.to({ ...a, head: 0 }, 0.6, ease.outBack);
      await moves.sweep([VEIL], 0.7, ease.inOut);
      await wait(0.4);
      void sing({ chin: false });
      await moves.to({ head: a.head }, 0.4, ease.outBack);
      await wait(0.35);
      await handBack(0.45);
    },
    // 在转盘上转一整圈，袍片甩开，像一朵花
    whirl: async (a) => {
      void moves.to(a, 0.62, ease.outBack);
      sfx.slide(1.3, 0.8);
      void wait(0.8).then(() => sing());
      const y0 = fig.turn.rotation.y;
      await tween(1.6, (k) => {
        fig.turn.rotation.y = y0 + Math.PI * 2 * ease.inOut(k);
        fig.setRobe(Math.sin(Math.PI * Math.min(1, k * 1.08)) ** 1.4);
      }, ease.linear);
      fig.turn.rotation.y = y0;
      fig.setRobe(0);
      sfx.clunk(0.5);
    },
    // 侧过身去，扇往前一探，屏上剩一个窄窄的侧影；再转回来
    reach: async (a) => {
      goal = [0, 0, 0, 0];
      sfx.slide(0.6, 0.6);
      void moves.to({ ...a, head: 0 }, 0.7, ease.inOut);
      void turnTo(FACE_WINDOW + SIDE, 0.75);
      // 手腕翻过来，扇面立着，侧影里才看得见是一把扇
      void tween(0.7, moves.palm, ease.inOut);
      await moves.sweep([REACH], 0.85, ease.outBack);
      await wait(0.55);
      void sing();
      void tween(0.6, (k) => moves.palm(1 - k), ease.inOut);
      void moves.to({ head: a.head }, 0.7, ease.inOut);
      void turnTo(FACE_WINDOW, 0.75);
      await handBack(0.75);
      sfx.clunk(0.4);
    },
  };
  const beat = async (b: Beat, was?: Beat) => {
    void sing();
    if (b.pose[3] !== was?.pose[3]) sfx.fan(b.pose[3] > 0, 0.8);
    sfx.haul(0.35);
    const a = angOf(b.pose);
    await (b.by ? by[b.by](a) : moves.to(a, 0.62, ease.outBack));
    goal = lit(b.pose).map(Number);
  };
  const dance = async () => {
    input.locked = true;
    await wait(0.4);
    hud.say('一样不缺了。它自己动了起来。', 3);
    moves.head(false);
    const x0 = fig.look.rotation.x;
    const y0 = fig.look.rotation.y;
    void tween(0.8, (k) => fig.look.rotation.set(x0 * (1 - k), y0 * (1 - k), 0), ease.inOut);
    void tween(1.2, (k) => voice.dimBeam(1 - k), ease.inOut);
    await rig.go('hall7', 1.1);
    // 身上开着的地方，一处接一处自己合上
    await p.shut();
    sfx.slide(0.8, 0.8);
    await tween(0.9, (k) => fig.setDoors(1 - k), ease.inOut);
    sfx.latch();
    jolt(rig, 0.016, 0.26);
    await wait(0.4);
    // 转身，对着西窗的斜阳；影子落到屏上
    dancing = true;
    sfx.rumble(2.0);
    void rig.go('wu7', 2.4);
    await turnTo(FACE_WINDOW, 2.4);
    sfx.clunk(0.5);
    await voice.blink(1);
    await wait(0.3);
    hud.say('它开口唱了，对着自己的影子舞起来。', 4);
    for (let i = 0; i < DANCE.length - 1; i++) {
      await beat(DANCE[i], DANCE[i - 1]);
      await wait(0.36);
    }
    // 只差一臂：它自己往上挣了一下，没挣上去，歌也断了
    ju = want = 0;
    await strive(0.2, 0.55);
    voice.face(0);
    hud.say('歌停了，它也停住了。拿扇的手往上抬了抬，没抬上去。', 5);
    input.locked = false;
  };

  // =====================================================================
  //  最后一臂：人捏着它的手举上去，影子跟着走
  // =====================================================================
  const [LOW, HIGH] = [ANG.arm[0], ANG.arm[2]];
  /** 眼下举到几成（0 垂着、1 对上）；手指要它到几成 */
  let ju = readJu(state.get(L7_SAVE.ju, 0), has);
  let want = ju;
  let held = false;
  /** 它自己挣着；手一搭上去就让给手 */
  let striving = false;
  let turnNo = 0;
  /** 停在描线边上多久了 */
  let kept = 0;
  let nearBy = false;
  const raise = (v: number) => {
    ju = v;
    cur.RA = lerp(LOW, HIGH, v);
    moves.show();
  };
  /** 自己往上挣一下，又落回去 */
  const strive = async (h: number, dur: number) => {
    if (striving) return;
    striving = true;
    const me = ++turnNo;
    const to = (v: number) => void (me === turnNo && raise(v));
    const a = ju;
    sfx.strain(0.6);
    await tween(dur, (k) => to(a + h * k + 0.012 * Math.sin(k * 46) * k), ease.out);
    await wait(0.12);
    await tween(0.3, (k) => to(a + h * (1 - k)), ease.in);
    if (me !== turnNo) return;
    sfx.clunk(0.4);
    striving = false;
  };
  const meet = async () => {
    held = false;
    input.locked = true;
    busy.on = true;
    // 对上的这一下就记住：往后只剩歌和开胸口，刷新回来不用再举
    state.set(L7_SAVE.ju, 1);
    state.set(L7_FLAG.wu);
    const a = ju;
    goal = [1, 1, 1, 1];
    sfx.solve();
    ctx.l6?.qing(true);
    void tween(0.7, outline, ease.out);
    await tween(0.35, (k) => raise(lerp(a, 1, k)), ease.outBack);
    hud.say('影子和屏上的描线，一处不差地合住了。', 4.5);
    // 停住，一口气的工夫；歌又起来，这回一声不缺
    await wait(1.5);
    // 从断了的那一声接上，唱完这一句
    for (sung = 2; sung < 6; ) {
      await sing({ base: 0.4 });
      await wait(0.16);
    }
    voice.face(0);
    await wait(0.4);
    // 胸口又开
    sfx.slide(1.2, 0.7);
    await rig.go('kou7', 1.7);
    await tween(1.2, (k) => fig.setDoors(k), ease.inOut);
    await tween(0.8, (k) => glow(k), ease.out);
    busy.on = false;
    input.locked = false;
    hud.say('胸口又开了。木心一明一暗，牵着光丝往外探了探，又缩回去。', 5);
  };
  const free = () => waiting(has) && !busy.on;
  const yieldArm = () => {
    if (!striving) return;
    turnNo++;
    striving = false;
    want = ju;
  };
  let idle = 0;
  stage.onUpdate((dt) => {
    if (!waiting(has) || !dancing || has('l8_start') || input.locked) return;
    if (striving) return;
    if (Math.abs(want - ju) > 1e-4) {
      // 手有分量：影子慢半拍跟上来
      raise(ju + (want - ju) * (1 - Math.exp(-dt * 13)));
      if (Math.abs(want - ju) < 1e-3) raise(want);
    }
    // 靠近描线，那一片先泛起一点亮
    const close = Math.max(0, 1 - Math.abs(ju - 1) / 0.3);
    goal[2] = goal[3] = 0.45 * close;
    const on = juDone(ju);
    if (on !== nearBy) {
      nearBy = on;
      if (on) sfx.tick(0.8);
    }
    kept = on ? kept + dt : 0;
    if (on && (!held || kept > 0.4)) return void meet();
    // 没人动它：过一阵自己又挣一下，那一片银跟着一闪
    idle = held ? 0 : idle + dt;
    if (idle > 7) {
      idle = 0;
      void strive(0.12, 0.45);
      void tween(1.1, (k) => (k4[2] = k4[3] = 0.4 * Math.sin(Math.PI * k)), ease.linear);
    }
  });
  const S = V(-ARM.x, ARM.y, 0);
  const P = V(0, 0, 0);
  const Q = V(0, 0, 0);
  /** 从光那头过这一点，落在屏上哪儿 */
  const cast = (w: THREE.Vector3) => {
    const d = Q.copy(w).sub(SUN_POS);
    const t = P.copy(SCREEN.c).sub(SUN_POS).dot(SCREEN.n) / d.dot(SCREEN.n);
    return w.copy(SUN_POS).addScaledVector(d, t);
  };
  const px = (w: THREE.Vector3): [number, number] => {
    w.project(stage.camera);
    return [w.x * window.innerWidth * 0.5, -w.y * window.innerHeight * 0.5];
  };
  /**
   * 抓着胳膊（或者它的影子）上的一点，举到各成的时候这一点在屏上的哪里。
   * 手指走到哪儿，就找离得最近的那一成：不管镜头从哪边看，抓着的地方总在手指底下。
   */
  let trail: { v: number; x: number; y: number }[] = [];
  let ox = 0;
  let oy = 0;
  const take = (shade: boolean, w: THREE.Vector3): boolean => {
    fig.torso.updateWorldMatrix(true, false);
    P.copy(w);
    if (shade) {
      // 影子上的一点：逆着光找回胳膊上的那一点（胳膊在肩那个平面里转）
      const n = V(0, 0, 1).transformDirection(fig.torso.matrixWorld);
      const s = fig.torso.localToWorld(S.clone());
      const d = Q.copy(w).sub(SUN_POS);
      P.copy(SUN_POS).addScaledVector(d, s.sub(SUN_POS).dot(n) / d.dot(n));
    }
    const l = fig.torso.worldToLocal(P.clone()).sub(S);
    const r = Math.max(0.5, Math.hypot(l.x, l.y));
    const at = Math.atan2(-l.x, -l.y);
    // 不在胳膊的影子上，就不算抓着
    if (shade && (Math.abs(at - cur.RA) > 0.45 || r > 2.9)) return false;
    trail = Array.from({ length: 61 }, (_, i) => {
      const v = (i / 60) * JU_MAX;
      const a = lerp(LOW, HIGH, v) + (at - cur.RA);
      const p = fig.torso.localToWorld(V(S.x - r * Math.sin(a), S.y - r * Math.cos(a), shade ? 0 : l.z));
      const [x, y] = px(shade ? cast(p) : p);
      return { v, x, y };
    });
    const now = trail.reduce((m, o) => (Math.abs(o.v - ju) < Math.abs(m.v - ju) ? o : m));
    [ox, oy] = [now.x, now.y];
    return true;
  };
  const follow = (dx: number, dy: number) => {
    const [x, y] = [ox + dx, oy + dy];
    let best = Infinity;
    let v = ju;
    for (const o of trail) {
      const d = (o.x - x) ** 2 + (o.y - y) ** 2;
      if (d < best) [best, v] = [d, o.v];
    }
    // 到描线跟前，轻轻吸住；使劲往上还能过头，也拖得回来
    const off = v - 1;
    want = Math.abs(off) < JU_NEAR ? 1 + off * 0.25 : v;
  };
  const drop = () => {
    held = false;
    if (juDone(ju) || juDone(want)) return;
    // 松了手，胳膊往下沉一点，停在那里
    want = Math.max(0, want - 0.03);
    sfx.tick(0.6);
    state.set(L7_SAVE.ju, Math.round(want * 100) / 100);
  };
  const handle = (hit: THREE.Object3D, name: string, shade: boolean) => {
    let ok = false;
    input.add(hit, {
      name, views: ['wu7'], cursor: 'grab', fallback: shade,
      enabled: free,
      onDragStart: (c) => {
        yieldArm();
        ok = take(shade, c.point);
        idle = 0;
      },
      onDrag: (c) => {
        if (!ok || !free()) return;
        if (!held) sfx.gear(0.6);
        held = true;
        follow(c.totalDx, c.totalDy);
      },
      onDragEnd: (c) => {
        if (c.click) return;
        if (ok) return drop();
        hud.say('描线嵌在漆里。屏上动得了的，只有它的影子。', 3);
      },
      onClick: () => {
        if (!ok) {
          sfx.knock7();
          return hud.say('描线亮了大半。暗着的那两片，一片是胳膊，一片是扇子。', 3.6);
        }
        // 点一下，托它往上一截；三下就到了
        sfx.haul(0.5);
        want = ju > 1 + JU_NEAR ? 1 : Math.min(1, Math.max(want, ju) + 0.36);
        state.set(L7_SAVE.ju, juDone(want) ? 0 : Math.round(want * 100) / 100);
      },
    });
  };
  const R = fig.arms.R;
  const grabs = [pad(new THREE.SphereGeometry(0.62, 12, 8), R.hand, V(0, -0.3, -0.35)), pad(new THREE.CylinderGeometry(0.34, 0.3, 1.0, 10), R.fore, V(0, -0.4, 0)), pad(new THREE.CylinderGeometry(0.36, 0.34, 1.1, 10), R.hum, V(0, -0.5, 0))];
  for (const g of grabs) handle(g, '拿扇的手', false);
  handle(pad(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), st.screen, V(0, 0, 0.05)), '漆屏', true);
  // 身上别处：碰了，也只是往那条胳膊上使劲
  const body = pad(new THREE.CylinderGeometry(0.85, 1.05, 5.2, 12), fig.torso, V(0, 3.1, 0));
  input.add(body, {
    name: '铜人', views: ['wu7'], fallback: true,
    enabled: free,
    onClick: () => {
      idle = 0;
      if (!striving) void strive(0.12, 0.45);
      hud.say('它别处都站定了，只有拿扇的手又往上挣了一下。', 3.2);
    },
  });
  addGive(body, (x, y) => moves.tilt(0.05 * x, 0.04 * y));

  /** 舞罢，心亮到最足 */
  const glow = (k: number) => {
    fig.heartGlow.emissiveIntensity = lerp(0.9, 3.2, k);
    fig.heartLight.intensity = lerp(0.55, 1.3, k);
  };
  // 等着取心的时候，它一直低低地唱
  let hums = 0;
  let next = 1.2;
  stage.onUpdate((dt) => {
    if (!has(L7_FLAG.wu) || has(L7_FLAG.xin) || busy.on || has('l8_start') || input.locked) return;
    next -= dt;
    if (next > 0) return;
    next = hums % 6 === 5 ? 2.6 : 0.95;
    void voice.note(hums++, { base: 0.22, vol: 0.045, chin: false });
  });

  // =====================================================================
  //  心取出来以后
  // =====================================================================
  /** 木心一进物品栏，就有人马上拿到眼前看：每一段开演前先等细看的浮层收起 */
  const settled = async () => {
    if (!inv.isExamining) return;
    input.locked = false;
    while (inv.isExamining) await wait(0.05);
    input.locked = true;
    await wait(0.3);
  };
  const dusk = async () => {
    if (ctx.lensOn) hud.onLens?.();
    fig.heartLight.intensity = 0;
    hud.say('木心一离开胸口，歌声就断了。', 3.4);
    moves.breathe(false);
    const b0 = moves.breath;
    void tween(0.9, (k) => (voice.face(0.22 * (1 - k)), moves.setBreath(b0 * (1 - k))), ease.inOut);
    await wait(0.3);
    await settled();
    // 眼睛一起暗下去，金线从梢头一口气退回来，胸扇合上
    sfx.slide(0.8, 0.6);
    const n = fig.segs.length;
    await tween(0.9, (k) => {
      voice.see(1 - k);
      voice.dimBeam(0);
      fig.segs.forEach((g, i) => {
        const u = THREE.MathUtils.clamp(k * n - (n - 1 - i), 0, 1);
        if (u < 1) g.set(g.len * (1 - u) + 0.1, 0.16 * (1 - u), 1.1, 0);
        else g.set(0, 0, 0, 0);
      });
      fig.setDoors(1 - k);
      goal = [0, 0, 0, 0];
      outline(1 - k);
    }, ease.inOutSine);
    sfx.latch();
    await settled();
    // 举着扇的手慢慢落下来，扇子一合，插进后领口：人先绕到它右后方，看得见右手，也看得见后领，看着它收好
    void rig.go('ling7', 1.9);
    void moves.to({ head: END.head }, 1.6, ease.inOut);
    await moves.to({ RA: 1.3 }, 1.9, ease.inOut);
    sfx.fan(false, 0.7);
    await moves.to({ fan: 0 }, 0.45, ease.in);
    await wait(0.25);
    hud.say('它把扇子合上，收进了后领口。', 3.4);
    await moves.stowFan();
    await wait(0.2);
    // 手让开，领口上插着的扇露出来
    await moves.sweep([moves.key(-1.2, 3.75, 0.55, -0.9, -0.5, -0.4)], 0.85, ease.inOut);
    await wait(0.35);
    // 腾出来的手朝西窗慢慢伸出去，掌心朝上摊开，停在那里。窗外同时日落
    void rig.go('mo7', 2.6);
    await wait(0.5);
    sfx.rumble(2.4);
    void moves.gripTo(PALM_OPEN, 1.6);
    void moves.sweep([OFFER], 2.5, ease.inOutSine);
    const x0 = fig.look.rotation.x;
    const sun = ctx.l6?.sun();
    await tween(2.5, (k) => {
      moves.palm(k);
      fig.look.rotation.x = lerp(x0, LOOK_HAND, k);
      if (!sun) return;
      applySun(sun, k);
      room.hour('日落', k);
    }, ease.inOutSine);
    await settled();
    state.set(L7_FLAG.finale);
    sfx.finale();
    const pick = await closing(ctx, 7, '留在西窗');
    hud.setEnded(nextChapter(ctx, 8));
    input.locked = false;
    busy.on = false;
    if (pick === 'next') await ctx.startL8?.();
  };
  /** 收场的样子：头正过来，左手放下，右手平平地伸出去，摊着，接着最后一道光 */
  const END = { head: 0, LA: ANG.arm[0], RA: ANG.arm[0], fan: 0 };
  const OFFER = moves.key(-0.72, 4.42, 1.9, -0.9, -1, 0);
  const PALM_OPEN = 0.12;
  const LOOK_HAND = 0.2;
  const offer = () => {
    Object.assign(cur, END);
    fig.fanTo('collar');
    moves.put(OFFER.at, OFFER.pole);
    moves.show();
    moves.palm(1);
    moves.grip(PALM_OPEN);
    fig.look.rotation.set(LOOK_HAND, 0, 0);
  };
  const heart = setupHeart(env, dusk);

  return {
    /** 装完一件就问一次：齐了就舞，舞到差一臂的地方交给人 */
    async after() {
      if (waiting(has)) await dance();
    },
    /** 照存档摆：舞到差一臂的停在屏前，合上了的停在舞姿上，取过心的伸着手 */
    settle() {
      const wu = has(L7_FLAG.wu);
      const done = has(L7_FLAG.xin);
      const out = whole(has);
      fig.turn.rotation.y = out ? FACE_WINDOW : STAND_YAW;
      fig.setDoors(done || (out && !wu) ? 0 : 1);
      fig.setRobe(0);
      dancing = out;
      striving = held = false;
      ju = want = readJu(state.get(L7_SAVE.ju, 0), has);
      goal = !out || done ? [0, 0, 0, 0] : lit(wu ? POSE_TARGET : POSE_WAIT).map(Number);
      goal.forEach((v, i) => ((k4[i] = v), paint(i)));
      heart.settle();
      outline(+(wu && !done));
      if (!out) return;
      moves.head(false);
      fig.look.rotation.set(0, 0, 0);
      if (done) return offer();
      Object.assign(cur, angOf(wu ? POSE_TARGET : POSE_WAIT));
      raise(ju);
      if (wu) glow(1);
      voice.dimBeam(0);
    },
  };
}
