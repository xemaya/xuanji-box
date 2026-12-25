import * as THREE from 'three';
import { clamp, ease, type Ease, jolt, lerp, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { ANG, type Figure } from './figure7';
import { ARM } from './limbs7';
import { fixed, footUp, got, holding, L7_FLAG, type Part } from './logic';
import { PI, V } from './shell7';

/**
 * 铜人会做的动作。都是机关带着走的：先蓄一下、走、到头磕一下、晃回来，中间有停顿，不是平移。
 *
 * 两层叠在一起：
 * - 「活」：每帧的呼吸、转头看人、站着时那只脚的轻晃。装回哪件，就多哪一样；
 * - 「做」：一段一段的动作（抬脚、反手拉背板、把扇插进领口……），由各处机关叫它做。
 */

/** 肘到握着的东西多长（前臂加半只手） */
const TO_GRIP = 0.82 + 0.21;
/** 头平时往自己左边坠多少：只剩左边一只翅 */
const LEAN = -0.17;
/** 右手的指头：空着半握、握紧 */
const CUP = 0.62;
/** 手掌朝上，手要绕着小臂拧多少 */
const PALM = Math.PI / 2;

interface Cur {
  head: number;
  LA: number;
  RA: number;
  fan: number;
}

/** 右手伸到哪（躯干局部），肘往哪边拐 */
interface Key {
  at: THREE.Vector3;
  pole: THREE.Vector3;
}

export function setupMoves(ctx: Ctx, fig: Figure) {
  const { state, sfx, rig, stage } = ctx;
  const has = (f: string) => state.has(f);
  const on = (p: Part) => has(fixed(p));
  const { L, R } = fig.arms;
  const headY = fig.head.position.y;
  const mirrorZ = fig.jing.root.position.z;

  /** 眼下摆出来的角度 */
  const cur: Cur = { head: 0, LA: ANG.arm[0], RA: ANG.arm[0], fan: 0 };
  const show = () => {
    fig.apply(cur);
    // 右手正伸着的时候，肩的角不归 cur 管
    if (hand) put(hand.at, hand.pole);
  };
  /** 转到 goal。每个关节各走各的，不齐步 */
  const to = async (goal: Partial<Cur>, dur: number, e: Ease = ease.settle) => {
    const from = { ...cur };
    await tween(dur, (k) => {
      for (const n of Object.keys(goal) as (keyof Cur)[]) cur[n] = lerp(from[n], goal[n]!, k);
      show();
    }, e);
  };

  // =====================================================================
  //  右臂反手：两根骨头照着手的位置自己找肘
  // =====================================================================
  const SHOULDER = V(ARM.x, ARM.y, 0);
  const DOWN = V(0, -1, 0);
  const q = new THREE.Quaternion();
  const u = V(0, 0, 0);
  const p = V(0, 0, 0);
  const f = V(0, 0, 0);
  /** 眼下手伸在哪；null = 归肩的角管 */
  let hand: Key | null = null;
  const put = (at: THREE.Vector3, pole: THREE.Vector3) => {
    // 右臂是左臂的镜像：在它自己的坐标里算，左右翻过来
    const d = V(-at.x, at.y, at.z).sub(SHOULDER);
    const r = clamp(d.length(), 0.3, ARM.upper + TO_GRIP - 0.004);
    d.normalize();
    p.set(-pole.x, pole.y, pole.z);
    p.addScaledVector(d, -p.dot(d)).normalize();
    const c = (ARM.upper ** 2 + r * r - TO_GRIP ** 2) / (2 * ARM.upper * r);
    u.copy(d).multiplyScalar(c).addScaledVector(p, Math.sqrt(Math.max(0, 1 - c * c)));
    f.copy(d).multiplyScalar(r).addScaledVector(u, -ARM.upper).normalize();
    q.setFromUnitVectors(DOWN, u);
    R.swing.quaternion.copy(q);
    f.applyQuaternion(q.invert());
    R.hum.rotation.y = Math.atan2(f.x, f.z);
    R.elbow.rotation.x = -Math.acos(clamp(-f.y, -1, 1));
    hand = { at: at.clone(), pole: pole.clone() };
  };
  /** 肩的角还给 cur 管 */
  const free = () => {
    hand = null;
    R.hand.rotation.set(0, 0, 0);
    R.swing.rotation.set(0, 0, cur.RA);
    R.hum.rotation.y = 0;
    R.elbow.rotation.x = ARM.bend;
    show();
  };
  /** 垂着手的时候，手在哪、肘朝哪 */
  const restKey = (): Key => {
    q.setFromAxisAngle(V(0, 0, 1), cur.RA);
    const e = V(0, -ARM.upper, 0).applyQuaternion(q).add(SHOULDER);
    const g = V(0, -Math.cos(ARM.bend) * TO_GRIP, -Math.sin(ARM.bend) * TO_GRIP).applyQuaternion(q).add(e);
    const mid = SHOULDER.clone().add(g).multiplyScalar(0.5);
    const pole = e.sub(mid).normalize();
    return { at: V(-g.x, g.y, g.z), pole: V(-pole.x, pole.y, pole.z) };
  };
  const key = (x: number, y: number, z: number, px: number, py: number, pz: number): Key => ({ at: V(x, y, z), pole: V(px, py, pz).normalize() });
  /** 沿着几个点走一道弧 */
  const sweep = async (keys: Key[], dur: number, e: Ease) => {
    const all = [hand ?? restKey(), ...keys];
    const path = new THREE.CatmullRomCurve3(all.map((k) => k.at), false, 'centripetal');
    const n = all.length - 1;
    await tween(dur, (k) => {
      const s = clamp(k, 0, 1) * n;
      const i = Math.min(n - 1, Math.floor(s));
      put(path.getPoint(clamp(k, 0, 1)), all[i].pole.clone().lerp(all[i + 1].pole, s - i).normalize());
    }, e);
  };
  const home = async (dur: number) => {
    await sweep([key(-1.15, 3.35, -0.62, -0.3, 0, -1), restKey()], dur, ease.inOut);
    free();
  };
  /** 背后：先往外后方荡，再往里够 */
  const BEHIND = key(-1.12, 3.4, -0.72, -0.5, 0.1, -1);
  const edgeKey = (k: number): Key => {
    const g = fig.back.grip(k);
    return { at: g, pole: V(lerp(-0.55, -0.9, k), -0.35, lerp(-1, -0.5, k)).normalize() };
  };

  /** 背板眼下开几成；手勾着它的边，跟着一起走 */
  let gap = 0;
  const hang = (v: number) => {
    gap = v;
    fig.back.set(v);
    const r = edgeKey(v);
    put(r.at, r.pole);
  };
  /** 勾着边停在那儿等的时候，开着多宽一条缝：腰带勒着就窄 */
  const crack = () => (has(got('chi7')) ? 0.06 : 0.034);
  /** 拽一把：拽到 v 又回到缝那儿 */
  const yank = async (v: number, dur = 0.34) => {
    const g = crack();
    sfx.strain(0.8);
    await tween(dur, (t) => hang(lerp(g, v, t) + 0.005 * Math.sin(t * 40) * t), ease.out);
    await tween(0.12, (t) => hang(lerp(v, g, t)), ease.in);
    sfx.clunk(0.7);
    jolt(rig, 0.012, 0.2);
  };

  /** 指头：1 握紧 … 0 张开 */
  const fingers = { L: 1, R: CUP };
  const grip = (k: number, who: 'L' | 'R' = 'R') => {
    fingers[who] = k;
    fig.arms[who].grip(k);
  };
  const gripTo = (k: number, dur: number, who: 'L' | 'R' = 'R') => {
    const a = fingers[who];
    return tween(dur, (t) => grip(lerp(a, k, t), who), ease.out);
  };

  // =====================================================================
  //  活：呼吸、看人、垂着头
  // =====================================================================
  /** 吸了几成气：0 … 1 */
  let breath = 0;
  let breathing = false;
  let bt = 0;
  /** 离上一次鼓起、瘪下过了多久 */
  let still = 0;
  /** 头垂几成（什么都没装的时候）；看人的时候往哪边转、低多少 */
  let droop = 1;
  const eye = { yaw: 0, pitch: 0, gy: 0, gp: 0, hold: 0 };
  /** 演动作时要它看的地方（躯干局部）；null = 自己看 */
  let stare: THREE.Vector3 | null = null;
  /** 演动作时头归动作管 */
  let mine = true;
  const DROOP = 0.4;
  const droopGoal = () => (on('gan7') ? 0 : 1 - 0.3 * +on('shen7') - 0.3 * +on('pi7') - 0.25 * +on('fei7'));
  const setBreath = (b: number) => {
    breath = b;
    fig.chest.scale.set(1 + 0.03 * b, 1 + 0.008 * b, 1 + 0.075 * b);
    fig.jing.swell(b);
    fig.jing.root.position.z = mirrorZ + 0.02 * b;
    fig.head.position.y = headY + 0.014 * b;
    L.root.position.y = R.root.position.y = 0.012 * b;
  };
  /** 一口气：吸得慢、顶上停一停，吐得更慢，底下再歇一歇 */
  const curve = (t: number) => {
    const x = t % 4.6;
    if (x < 1.5) return ease.inOutSine(x / 1.5);
    if (x < 1.8) return 1;
    if (x < 3.9) return 1 - ease.inOutSine((x - 1.8) / 2.1);
    return 0;
  };
  const m = new THREE.Matrix4();
  const at = V(0, 0, 0);
  /** 眼睛看着的地方（世界坐标） */
  const seen = V(0, 0, 0);
  /** 眼睛朝一个地方看，头该转多少、低多少。看不到的就转到头 */
  const aim = (w: THREE.Vector3): [number, number] => {
    fig.head.updateWorldMatrix(true, false);
    at.copy(w).applyMatrix4(m.copy(fig.head.matrixWorld).invert()).sub(V(0, 0.5, 0.2));
    const yaw = Math.atan2(at.x, at.z);
    return [clamp(yaw, -0.85, 0.85), clamp(Math.atan2(-at.y, Math.hypot(at.x, at.z)), -0.32, 0.62)];
  };
  /** 慢慢靠过去；差得看不出来就停住（一动，影子就要整个重画） */
  const near = (a: number, b: number, k: number) => (Math.abs(b - a) < 1e-3 ? b : a + (b - a) * k);
  const look = (dt: number) => {
    if (!on('gan7') || has(L7_FLAG.xin)) {
      eye.gy = eye.gp = 0;
    } else if (stare) {
      [eye.gy, eye.gp] = aim(fig.torso.localToWorld(seen.copy(stare)));
    } else {
      // 一下一下地看：盯住一阵，再转过去。人走到哪，它看到哪；人凑到它胸前，它就低头看自己胸口
      const own = rig.current.id === 'jing7' || rig.current.id === 'xiong7';
      if (own) fig.jing.root.getWorldPosition(seen);
      else seen.copy(stage.camera.position);
      eye.hold -= dt;
      if (eye.hold <= 0) {
        eye.hold = 0.7 + Math.random() * 1.3;
        const [y, x] = aim(seen);
        if (Math.abs(y - eye.gy) + Math.abs(x - eye.gp) > 0.07) ((eye.gy = y), (eye.gp = x));
      }
    }
    const k = 1 - Math.exp(-dt * 5.5);
    eye.yaw = near(eye.yaw, eye.gy, k);
    eye.pitch = near(eye.pitch, eye.gp, k);
    droop = near(droop, droopGoal(), 1 - Math.exp(-dt * 2.2));
    fig.look.rotation.set(eye.pitch + DROOP * droop, eye.yaw, 0);
  };
  /** 右脚抬着：晃，一下比一下小，隔一阵又晃 */
  let foot = 0;
  let rockT = 0;
  let quiet = true;
  const update = (dt: number) => {
    if (breathing) {
      bt += dt;
      // 起伏很慢，一秒动十五下就看着是连着的：影子也就四帧重画一次
      still += dt;
      if (still > 0.062) {
        still = 0;
        setBreath(curve(bt));
      }
    }
    if (mine) look(dt);
    if (foot > 0.99 && !quiet) {
      rockT += dt;
      const s = rockT % 5;
      fig.legs.set(1, Math.sin(s * 7) * Math.exp(-s * 1.2));
    }
  };

  // =====================================================================
  //  做：一段一段的动作
  // =====================================================================
  const nod = (a: number, dur = 0.5) => {
    const x = fig.look.rotation.x;
    return tween(dur, (k) => (fig.look.rotation.x = x + a * Math.sin(PI * k)), ease.linear);
  };
  /** 整个身子往上一挺，落回来磕一下 */
  const hop = async (h: number) => {
    await tween(0.16, (k) => (fig.torso.position.y = h * k), ease.out);
    await tween(0.14, (k) => (fig.torso.position.y = h * (1 - k)), ease.in);
    fig.torso.position.y = 0;
    sfx.clunk(0.7);
    jolt(rig, 0.014, 0.24);
  };

  // =====================================================================
  //  人拽它的胳膊：抓着的那一点跟着手走，越抬越沉；松手垂回去
  // =====================================================================
  /** 最多抬得动多少 */
  const HEAVY = 0.62;
  const Z = V(0, 0, 1);
  const base = new THREE.Quaternion();
  const turned = new THREE.Quaternion();
  const d0 = V(0, 0, 0);
  const d1 = V(0, 0, 0);
  const falling = { L: false, R: false };
  const restOf = (who: 'L' | 'R') => base.setFromAxisAngle(Z, who === 'L' ? cur.LA : cur.RA);
  /** a、b：抓着的那一点原来在哪、手指要它去哪（肩为原点，外侧是 +x） */
  const lead = (who: 'L' | 'R', a: THREE.Vector3, b: THREE.Vector3) => {
    if (who === 'R' && hand) return hang(Math.max(0, gap + (gap > 0.5 ? 0.02 : 0.03) * Math.tanh(1.5 * a.distanceTo(b))));
    d0.copy(a).normalize();
    d1.copy(b).normalize();
    // 往身子里头是推不动的
    d1.x = Math.max(d1.x, d0.x - 0.04);
    d1.normalize();
    const t = d0.angleTo(d1);
    if (t < 1e-4) return void fig.arms[who].swing.quaternion.copy(restOf(who));
    turned.setFromAxisAngle(d0.cross(d1).normalize(), HEAVY * Math.tanh(t / HEAVY));
    fig.arms[who].swing.quaternion.copy(restOf(who)).premultiply(turned);
  };
  const letGo = async (who: 'L' | 'R') => {
    if (falling[who]) return;
    falling[who] = true;
    if (who === 'R' && hand) {
      const [a, b] = [gap, gap > 0.5 ? 1 : crack()];
      await tween(0.35, (k) => hang(lerp(a, b, k)), ease.settle);
      return void (falling[who] = false);
    }
    const s = fig.arms[who].swing;
    const q0 = s.quaternion.clone();
    const far = q0.angleTo(restOf(who));
    void wait(0.2).then(() => far > 0.06 && (sfx.knock7(), sfx.clunk(0.25 + 0.5 * far)));
    await tween(0.85, (k) => s.quaternion.slerpQuaternions(q0, restOf(who), k), ease.settle);
    s.rotation.set(0, 0, who === 'L' ? cur.LA : cur.RA);
    falling[who] = false;
  };

  const moves = {
    lead, letGo,
    swinging: (who: 'L' | 'R') => falling[who],
    /** 点了一下胳膊：替人提一提，又垂下去 */
    async shrug(who: 'L' | 'R') {
      if (falling[who]) return;
      falling[who] = true;
      sfx.gear(0.6);
      const a = V(0.15, -1, 0);
      await tween(0.3, (k) => lead(who, a, V(0.15 + 0.42 * k, -1 + 0.1 * k, 0.3 * k)), ease.out);
      falling[who] = false;
      await letGo(who);
    },
    cur, show, to, setBreath, grip, gripTo, hop, nod, seen, key, put, sweep, free, update,
    /** 肩的角眼下摆在哪，手就该在哪：伸出去的手照着它收回来，再 free */
    rest: restKey,
    /** 碰一下胳膊：晃一晃。x 横、y 竖，−1 … 1；0、0 就是原样 */
    nudge(who: 'L' | 'R', x: number, y: number) {
      if (who === 'R' && hand) return hang(Math.max(0, gap + (gap > 0.5 ? 0.02 : 0.012) * (x + y)));
      fig.arms[who].swing.rotation.set(-0.16 * y, 0, (who === 'L' ? cur.LA : cur.RA) + (who === 'L' ? 0.16 : -0.16) * x);
    },
    /** 碰一下头：歪一点、仰一点。头归自己管的时候，仰的那点过一会儿自己回来 */
    tilt(a: number, b: number) {
      fig.head.rotation.z = cur.head - a;
      fig.head.rotation.x = -b;
    },
    /** 手掌翻过来朝上几成 */
    palm: (k: number) => void R.hand.rotation.set(0, PALM * k, 0),
    /** 头归谁：演舞、结局时不自己转 */
    head: (own: boolean) => void (mine = own),
    stareAt: (v: THREE.Vector3 | null) => void (stare = v),
    breathe: (yes: boolean) => {
      breathing = yes;
      if (yes) bt = 0;
    },
    get breath() {
      return breath;
    },

    /** 肾：身子一挺，右脚从裙门里抬起来，悬着 */
    async liftFoot() {
      sfx.gear(1.2);
      await wait(0.15);
      await hop(0.035);
      await wait(0.35);
      // 先试一下，没抬动，落回去；再一把抬起来
      sfx.gear(0.8);
      await tween(0.3, (k) => fig.legs.set(0.09 * Math.sin(PI * k)), ease.linear);
      sfx.tick(1);
      await wait(0.22);
      sfx.haul(0.9);
      await tween(1.15, (k) => fig.legs.set((foot = k)), ease.outBack);
      sfx.latch();
      foot = 1;
      rockT = 0;
      quiet = false;
    },
    /** 扇拿走了，脚放下来，咣的一声 */
    async dropFoot() {
      quiet = true;
      await tween(0.42, (k) => fig.legs.set((foot = 1 - k)), ease.in);
      foot = 0;
      sfx.stomp();
      jolt(rig, 0.02, 0.3);
      await hop(0.012);
    },

    /** 脾：十指张一下、握住；两臂一抬一放 */
    async wakeHands() {
      sfx.fingers();
      // 右手里已经有扇了，就只松一松
      await Promise.all([gripTo(on('shan7') ? 0.8 : 0, 0.55), gripTo(0.45, 0.55, 'L')]);
      await wait(0.3);
      sfx.fingers();
      await Promise.all([gripTo(1, 0.3), gripTo(1, 0.3, 'L')]);
      sfx.tick(1);
      await wait(0.2);
      sfx.haul(0.7);
      void to({ LA: ANG.arm[0] + 0.62 }, 0.7, ease.outBack);
      await wait(0.12);
      await to({ RA: ANG.arm[0] + 0.62 }, 0.7, ease.outBack);
      await wait(0.25);
      void to({ LA: ANG.arm[0] }, 0.75);
      await to({ RA: ANG.arm[0] }, 0.75);
      sfx.clunk(0.4);
      void gripTo(on('shan7') ? 1 : CUP, 0.4);
    },
    /** 右手反到背后，手指勾住背板的边，拽得它一颤，就停在那儿等着 */
    async hookBack() {
      const g = edgeKey(0);
      const near = { at: g.at.clone().add(V(-0.24, -0.06, -0.2)), pole: g.pole };
      sfx.haul(0.8);
      void gripTo(0.25, 0.6);
      await sweep([BEHIND, near], 1.15, ease.inOut);
      // 摸两下，勾住了
      for (const x of [0.09, 0.02]) {
        sfx.tick(0.8);
        await sweep([{ at: near.at.clone().add(V(x, 0.02, 0.05)), pole: near.pole }], 0.16, ease.out);
      }
      await sweep([g], 0.24, ease.out);
      await gripTo(0.8, 0.16);
      sfx.click();
      await wait(0.12);
      hang(0);
      sfx.creak7(0.3, 0.7);
      await tween(0.3, (t) => hang(crack() * t), ease.out);
      await yank(crack() + 0.05, 0.26);
    },
    /** 腰带松了，它勾着的那条缝跟着宽了一点 */
    async slack() {
      const g = gap;
      sfx.creak7(0.3, 0.6);
      await tween(0.6, (t) => hang(lerp(g, crack(), t)), ease.settle);
    },
    /** 有人拽它的手、拽背板：跟着让一点。k −1 … 1 */
    tug: (k: number) => hang(crack() + 0.045 * Math.abs(k)),

    /** 扇在手里：先插进后领口 */
    async stowFan() {
      sfx.slide(0.3, 0.5);
      const fan = R.fan!;
      await to({ fan: 0 }, 0.2, ease.out);
      await sweep([key(-1.3, 4.1, 0.35, -0.6, -0.3, -0.6), key(-0.62, 4.95, -0.35, -0.7, 0.9, 0.2)], 0.75, ease.inOut);
      // 插进去的那一下，扇从手里换到领口
      const from = V(0, 0, 0);
      const q0 = new THREE.Quaternion();
      fig.torso.attach(fan.root);
      from.copy(fan.root.position);
      q0.copy(fan.root.quaternion);
      fig.fanTo('collar');
      const goal = fan.root.position.clone();
      const q1 = fan.root.quaternion.clone();
      void gripTo(0.4, 0.2);
      await tween(0.3, (k) => {
        fan.root.position.lerpVectors(from, goal, k);
        fan.root.quaternion.slerpQuaternions(q0, q1, k);
      }, ease.thud);
      sfx.latch();
    },
    async takeFan() {
      const fan = R.fan!;
      void gripTo(0.4, 0.4);
      await sweep([key(-0.95, 4.2, -0.75, -0.7, 0.3, -0.8), key(-0.5, 4.95, -0.3, -0.7, 0.9, 0.2)], 0.8, ease.inOut);
      await gripTo(1, 0.15);
      sfx.slide(0.3, 0.6);
      const p0 = fan.root.position.clone();
      const q0 = fan.root.quaternion.clone();
      R.hand.updateWorldMatrix(true, false);
      const inv = R.hand.matrixWorld.clone().invert().multiply(fig.torso.matrixWorld);
      const world = new THREE.Matrix4().compose(p0, q0, V(1, 1, 1)).premultiply(inv);
      fig.fanTo('hand');
      const p1 = fan.root.position.clone();
      const q1 = fan.root.quaternion.clone();
      world.decompose(p0, q0, V(1, 1, 1));
      void tween(0.35, (k) => {
        fan.root.position.lerpVectors(p0, p1, k);
        fan.root.quaternion.slerpQuaternions(q0, q1, k);
      }, ease.out);
      await sweep([key(-1.35, 4.0, 0.4, -0.6, -0.3, -0.6), restKey()], 0.8, ease.inOut);
      free();
    },

    /** 帮它一把：full 一口气拉到底，停在那儿替人拽着；不然让腰带勒着，拽两下又弹回去，手还勾着 */
    async pullBack(full: boolean) {
      void gripTo(1, 0.16);
      if (!full) {
        for (const v of [0.085, 0.125]) {
          await yank(v);
          await wait(0.12);
        }
        return void gripTo(0.8, 0.2);
      }
      const g = gap;
      sfx.creak7(1.1);
      await tween(1.25, (t) => hang(lerp(g, 1, t)), ease.haul);
      sfx.clunk(0.9);
      jolt(rig, 0.016, 0.26);
    },
    /** 肺拿走了：把背板推回去，松手；扇还插在领口就顺手取回来 */
    async closeBack() {
      sfx.creak7(0.6);
      await tween(0.75, (t) => hang(1 - t), ease.in);
      sfx.clunk(0.9);
      await gripTo(0.35, 0.18);
      if (on('shan7')) {
        await moves.takeFan();
        await wait(0.1);
        await moves.flourish();
      } else {
        await home(0.95);
        void gripTo(CUP, 0.3);
      }
    },

    /** 扇：握紧，唰地张开，扇两下，合上 */
    async flourish() {
      await gripTo(1, 0.18);
      sfx.click(0.8);
      const a = cur.RA;
      void to({ RA: a + 0.62 }, 0.45, ease.outBack);
      sfx.fan(true);
      await to({ fan: ANG.fan[2] * 0.86 }, 0.38, ease.outBack);
      for (let i = 0; i < 2; i++) {
        await to({ RA: a + 0.48 }, 0.2, ease.inOutSine);
        await to({ RA: a + 0.66 }, 0.2, ease.inOutSine);
      }
      await wait(0.12);
      sfx.fan(false);
      await to({ fan: 0 }, 0.26, ease.in);
      await to({ RA: a }, 0.5);
    },

    /** 两翅齐了：头歪着，晃两晃，正过来 */
    async level() {
      const a = cur.head;
      await tween(1.5, (k) => {
        cur.head = a * (1 - k) + 0.16 * Math.sin(k * PI * 3) * (1 - k);
        show();
      }, ease.linear);
      cur.head = 0;
      show();
      sfx.latch();
    },

    /** 照存档摆好：一步到位，不演 */
    settle() {
      Object.assign(cur, { head: on('chi7') ? 0 : LEAN, LA: ANG.arm[0], RA: ANG.arm[0], fan: 0 });
      free();
      stare = null;
      mine = true;
      droop = droopGoal();
      Object.assign(eye, { yaw: 0, pitch: 0, gy: 0, gp: 0, hold: 0 });
      fig.torso.position.y = 0;
      foot = footUp(has) ? 1 : 0;
      quiet = !foot;
      fig.legs.set(foot);
      const hold = holding(has);
      fig.back.set((gap = 0));
      fig.fanTo(hold ? 'collar' : 'hand');
      grip(1, 'L');
      grip(hold ? 0.8 : on('shan7') ? 1 : CUP);
      if (hold) hang(has(L7_FLAG.bei) ? 1 : crack());
      breathing = on('fei7') && !has(L7_FLAG.xin);
      still = 0;
      setBreath(0);
      fig.look.rotation.set(DROOP * droop, 0, 0);
    },
  };
  return moves;
}

export type Moves = ReturnType<typeof setupMoves>;
