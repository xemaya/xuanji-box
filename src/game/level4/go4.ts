import * as THREE from 'three';
import { ease, jolt, tween, wait } from '../../engine/tween';
import { closing, nextChapter } from '../passage';
import type { Room } from '../room';
import type { L4Env } from './env4';
import { followAt, HITCH_TURN, L4_ALL, L4_FLAG, L4_SAVE, MIDS, notYet, NOW1, ROUTE_LEN, routeAt, strikes, wrap } from './logic';
import { ITEMS4 } from './parts4';
import { SUN_I, toWorld, type Station4 } from './station4';

const HALF = Math.PI / 2;
const KEEP = ['lens'];

interface Pose {
  t: THREE.Vector3;
  yaw: number;
  pitch: number;
  dist: number;
}

export interface Go {
  /** 人放开了牵杆：落下去，套住铜钩。样样都好了就接着 tighten；还缺着东西，说一句缺什么 */
  hitch(): Promise<void>;
  /** 把牵杆提起来，两辆车松开 */
  unhook(): Promise<void>;
  /** 样样都好了：锤坠着，两辆车一紧，门和底箱跟着合上，只剩抽楔 */
  tighten(): Promise<void>;
  /** 已经收拾好、只差抽楔 */
  readonly tight: boolean;
  /** 正在路上 */
  readonly away: boolean;
  /** 抽掉木楔：锤往下坠，两辆车自己走到窗下 */
  drive(): Promise<void>;
  /** 走到 d 处（读档、第八关用） */
  travel(d: number, path?: (d: number) => ReturnType<typeof routeAt>): void;
  /** 窗光落在哪 */
  readonly sunOn: readonly [number, number];
}

/** 结尾：挂车、自己走、手落进铜承口、晨光照过来。车一走起来就没有要动手的了 */
export function setupGo(
  env: L4Env,
  p: {
    room: Room;
    st: Station4;
    shut: () => Promise<void>;
    /** 鼓车自己滚到挂车的地方 */
    near: () => Promise<void>;
    /** 牵杆眼下放下来几成 */
    bar: () => number;
    pullWedge: () => Promise<void>;
    setLift: (k: number) => void;
    /** 结局的光：0 平时，1 收成一束 */
    beam: (k: number) => void;
    finSun: () => void;
  },
): Go {
  const { ctx, car, drum, yard, now, has } = env;
  const { state, input, hud, sfx, rig, inv } = ctx;
  let sunOn: readonly [number, number] = [routeAt(0).x, routeAt(0).y];

  const travel: Go['travel'] = (d, path = routeAt) => {
    const c = path(d);
    env.setCar(c, c.ang, d);
    env.setDrum(followAt(d, path), d);
    sunOn = [c.x, c.y];
  };

  let tight = env.sealed(), away = false;
  const hitch = async () => {
    // 离得远就放的：先走到两车当中，看得见它落在哪
    if (env.at() !== 'gou4') await env.go('gou4', 1);
    // 差一点没对正的，铜环一拉就正了；鼓车停得远的，也跟着拉过来
    const t0 = env.turn, by = wrap(HITCH_TURN - t0);
    if (Math.abs(by) > 1e-4) await tween(0.26, (k) => env.setTurn(t0 + by * k), ease.in);
    const far = Math.abs(now.s) > 0.1;
    await p.near();
    if (far) void env.go('gou4', 0.7); // 鼓车靠过来了，两车当中也跟着挪正
    const k0 = p.bar();
    state.set(L4_FLAG.gua);
    now.turn = HITCH_TURN;
    env.setTurn(HITCH_TURN);
    env.save();
    sfx.slide(0.3, 0.6);
    await tween(0.7, (k) => drum.setBar(k0 + (1 - k0) * k), ease.outBounce);
    sfx.latch();
    sfx.clunk(0.9);
    jolt(rig, 0.012, 0.25);
    // 两辆车一起轻轻一挣：锤憋着劲
    await tween(0.5, (k) => {
      const x = 0.05 * Math.sin(k * Math.PI * 2) * (1 - k);
      travel(x);
    }, ease.linear);
    travel(0);
    if (!env.sealed()) return hud.say(`两辆车连上了。${notYet(has, now)}`, 5);
    await tighten('铜环套住了铜钩。');
  };
  const unhook = async () => {
    if (env.at() !== 'gou4') await env.go('gou4', 1);
    const k0 = p.bar();
    sfx.latch();
    state.set(L4_FLAG.gua, false);
    env.save();
    await tween(0.6, (k) => drum.setBar(k0 * (1 - k)), ease.inOut);
    sfx.knock4(0.5, 420);
    hud.say('铜环提了起来，两辆车松开了。', 3.6);
  };
  /** say：前头刚发生了什么 */
  const tighten = async (say = '两辆车都齐了。') => {
    tight = true;
    // 挂着车修好的，没有机会再转一转看他指得稳不稳：一样算数
    state.set(L4_FLAG.ren);
    if (env.at() !== 'gou4') await env.go('gou4', 1.1);
    // 车一紧，门扇和底箱跟着合上：手里拿着的齿轮先滚回红布上
    const held = MIDS.filter((g) => now.mid[g] === 'hand');
    hud.say(held.length ? `${say}${held.length > 1 ? '两只齿轮' : ITEMS4[held[0]].name}滚回底箱的红布上，箱子和车门都合上了。` : `${say}车一紧，底箱和车门都合上了。`, 4);
    await p.shut();
    await wait(0.9);
    hud.say('锤坠着，车憋着劲，只有轮子前头那块木楔还顶着。', 6);
  };

  // =====================================================================
  //  镜头跟车：直接写机位的四个数，收尾时 rig.go 能从这儿接着走
  // =====================================================================
  const cam: Pose = { t: new THREE.Vector3(), yaw: 0, pitch: 0, dist: 0 };
  const from: Pose = { t: new THREE.Vector3(), yaw: 0, pitch: 0, dist: 0 };
  const film = () => {
    cam.t.copy(rig.target);
    [cam.yaw, cam.pitch, cam.dist] = [wrap(rig.yaw), rig.pitch, rig.dist];
    from.t.copy(cam.t);
    [from.yaw, from.pitch, from.dist] = [cam.yaw, cam.pitch, cam.dist];
    rig.override = (c) => {
      const cp = Math.cos(cam.pitch);
      c.position.set(cam.t.x + cam.dist * Math.sin(cam.yaw) * cp, cam.t.y + cam.dist * Math.sin(cam.pitch), cam.t.z + cam.dist * Math.cos(cam.yaw) * cp);
      c.lookAt(cam.t);
      rig.target.copy(cam.t);
      [rig.yaw, rig.pitch, rig.dist] = [cam.yaw, cam.pitch, cam.dist];
    };
  };
  const sm = (a: number, b: number, x: number) => ease.inOutSine(THREE.MathUtils.clamp((x - a) / (b - a), 0, 1));
  const tall = () => (window.innerWidth / window.innerHeight < 0.85 ? 1.5 : 1);
  /** 走到 d 时镜头该在哪：起步在西南，过了门转到西边，末了低下来看着他把手伸进铜口 */
  const follow = (d: number): Pose => {
    const c = routeAt(d), f = followAt(d);
    const k = sm(ROUTE_LEN - 9, ROUTE_LEN - 1, d);
    return {
      t: toWorld(c.x * 0.6 + f.x * 0.4, c.y * 0.6 + f.y * 0.4, 0.72 + 0.1 * k),
      yaw: -HALF + 0.42 + 0.02 * k,
      pitch: 0.34 - 0.08 * k,
      dist: (4.4 - 0.2 * k) * tall(),
    };
  };
  const blend = (to: Pose, k: number) => {
    cam.t.lerpVectors(from.t, to.t, k);
    cam.yaw = from.yaw + wrap(to.yaw - from.yaw) * k;
    cam.pitch = from.pitch + (to.pitch - from.pitch) * k;
    cam.dist = from.dist + (to.dist - from.dist) * k;
  };

  /** 存档停在抽楔之前：路上刷新页面，回到「只差抽掉木楔」那一步 */
  const drive = async () => {
    if (env.busy.on) return;
    env.busy.on = true;
    away = true;
    input.locked = true;
    inv.drop();
    hud.setChrome(false);
    sfx.slide(0.3, 1);
    await p.pullWedge();
    sfx.clunk(1);
    film();
    const T = 12;
    let hits = 0, tooth = 0, told = false;
    sfx.stone(1.2);
    hud.say('木楔一抽，锤往下坠，两辆车自己走了。', 4);
    await tween(T, (u) => {
      // 起步、收尾慢，中间匀着走
      const e = 0.09, v = 1 / (1 - e);
      const k = u < e ? (v * u * u) / (2 * e) : u > 1 - e ? 1 - (v * (1 - u) * (1 - u)) / (2 * e) : v * (u - e / 2);
      const d = ROUTE_LEN * k;
      travel(d);
      p.setLift(1 - k);
      blend(follow(d), sm(0, 0.26, u));
      if (!told && u > 0.4) {
        told = true;
        hud.say('抽掉轮下的木楔，车就上路。古人把动身叫「发轫」。', 5);
      }
      const n = strikes(d);
      if (n !== hits) {
        hits = n;
        // 三下一组：头一下重，后两下轻
        sfx.drum(n % 3 === 1 ? 0.55 : 0.2);
        drum.thump(n % 3 === 1 ? 0.9 : 0.5);
      }
      const g = Math.floor(d / 0.5);
      if (g !== tooth) {
        tooth = g;
        sfx.gear(0.25);
      }
    }, ease.linear);
    sfx.clunk(0.8);
    await finale();
  };

  const finale = async () => {
    if (ctx.lensOn) hud.onLens?.();
    Object.assign(now, { ...NOW1, mid: { ...NOW1.mid, ...now.mid } });
    now.wedge = 'hand';
    now.lift = 0;
    now.turn = NOW1.turn;
    state.batch(() => {
      for (const [k, v] of Object.entries(L4_ALL)) if (!(k in state.flags)) state.set(k, v);
      state.set(L4_SAVE.xie, 'hand');
      state.set(L4_SAVE.lift, 0);
      state.set(L4_FLAG.finale);
      state.items = state.items.filter((i) => KEEP.includes(i));
    });
    inv.held = null;
    inv.refresh();
    await wait(0.1);
    rig.override = null;
    // 1. 平看木人、手、铜承口
    await rig.go('fin4', 1.1);
    const up = yard.socket.userData.up as number;
    await tween(0.45, (k) => (yard.socket.position.y = up - 0.32 * k), ease.in);
    sfx.latch();
    void tween(0.9, (k) => (yard.socketFlash.intensity = 6 * (1 - k) * (1 - k)), ease.out);
    hud.say('「嗒」，木人的手指落进了铜口。', 3);
    await wait(0.9);
    // 2. 屋里暗下去，窗光收成一束，落在铜口上；镜头一路退到全景，石梁上一线晨光往窗那头爬
    p.finSun();
    const sunFrom = p.st.sun.target.position.clone();
    const ang0 = p.st.sun.angle;
    const m = p.room.mood;
    const m0 = { key: m.key, fill: m.fill, hemi: m.hemi, env: m.env };
    const gm = yard.beamGlow.material as THREE.MeshBasicMaterial;
    sfx.bell(659.3, 0.1, 0.4, 3);
    void wait(0.7).then(() => rig.go('fin4w', 2));
    void tween(2.5, (k) => {
      p.st.sun.target.position.lerpVectors(sunFrom, yard.tip, k);
      p.st.sun.angle = ang0 + (0.035 - ang0) * k;
      p.st.sun.intensity = SUN_I + (18 - SUN_I) * k;
      m.key = m0.key * (1 - 0.6 * k);
      m.fill = m0.fill * (1 - 0.6 * k);
      m.hemi = m0.hemi * (1 - 0.55 * k);
      m.env = m0.env * (1 - 0.5 * k);
      p.beam(k);
      p.room.applyMood();
    }, ease.inOutSine);
    void wait(1.3).then(() =>
      tween(1.8, (k) => {
        yard.beamGlow.scale.y = Math.max(0.001, k);
        gm.opacity = 0.75;
      }, ease.inOutSine),
    );
    await wait(2.4);
    // 3. 全景：梁侧刻字显出来，鼓敲八下
    void tween(2, (k) => ((yard.inscription.material as THREE.MeshBasicMaterial).opacity = k * 0.95), ease.inOutSine);
    for (let i = 0; i < 8; i++) {
      await tween(0.15, (k) => drum.puppet.setArm(1 - k), ease.in);
      sfx.drum(0.5);
      drum.thump(0.8);
      await tween(0.2, (k) => drum.puppet.setArm(k), ease.out);
    }
    sfx.bell(1318.5, 0.18, 0, 4);
    await wait(0.6);
    hud.setChrome(false);
    sfx.finale();
    env.busy.on = false;
    const pick = await closing(ctx, 4, '留在台前');
    input.locked = false;
    hud.setEnded(nextChapter(ctx, 5));
    if (pick === 'next') ctx.startL5?.();
  };
  void car;
  return {
    hitch,
    unhook,
    tighten: () => tighten(),
    get tight() {
      return tight;
    },
    get away() {
      return away;
    },
    drive,
    travel,
    get sunOn() {
      return sunOn;
    },
  };
}
