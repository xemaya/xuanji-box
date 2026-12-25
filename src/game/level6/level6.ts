import * as THREE from 'three';
import { paramAlong, rayOnPlane, type DragCtx, type Interactable } from '../../engine/interact';
import { clamp, ease, jolt, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { closing, nextChapter, passage } from '../passage';
import { variant } from '../mats';
import type { Room } from '../room';
import { buildQing, buildRack, QING_TILT } from './bells6';
import { buildBu } from './bu6';
import { addGap, addPickup, addRemark, addSlide, padBox, padMat, type L6Env } from './env6';
import { setupFinale, STAR_BRIGHT, STAR_DIM, STAR_HOUR } from './finale6';
import { buildGan } from './gan6';
import { buildGu } from './gu6';
import { dragIsClick, giveOf, iaOf, nearFirst, reachOf, twin } from './hand6';
import { ITEMS6 } from './items6';
import {
  ALL_RANG, atFront, BELL_FRONT, bellSide, crossed, DOOR_AT, facing, fixed, FOCUS, FOCUS_SAY, FOCUS_TOL, focusStep, GAP_NAME, got, hintsL6, JADE,
  L6_FLAG, L6_ITEM, L6_SAVE, LUSHU, migrateL6, MUTE, PARTS, QING_LU, rangCount, readHooks, readRang, readStand, readTurn, ROWS, SMOKE_TOL, srcOf, straight,
  swapHooks, toneOf, TUBE_H, voiceName, type FocusStep, type Hooks, type L6Now, type Part, type Src,
} from './logic';
import { buildJadeStar } from './jade6';
import { buildLu } from './lu6';
import { buildChui, buildDing, buildYe } from './parts6';
import { buildQi, HZ_RISE, QI_H } from './qi6';
import { relic6 } from './relic6';
import { setupTrace } from './trace6';
import { NOTCH, polar, STAND_FAR, STAND_NEAR, STAND_Y, WHEEL_R, WHEEL_Y } from './size6';
import { makeSpin } from './spin6';
import { softSpecular } from './tex6';
import { buildStation6, FLOOR, QI, RACK, sunRoom } from './station6';
import { capDirSpecular } from './tex6';
import { buildXin, RISE } from './xin6';

/**
 * 第六关《律吕》（2026-12-24「修好它」，设计见 docs/levels/L6/DESIGN.md 开头一节，纯逻辑在 ./logic.ts）。
 *
 * 一架自己会奏的钟，哑了：热气推叶轮，叶轮带鼓身，鼓身上的金钉拨杆，杆牵绳，绳动槌，槌敲钟，钟响管里飞灰。
 * 五样零件收在它自己身上，一样一样装回去；最后借西窗的日光把炉子点着，它自己奏完一曲。
 */

/** 这一关带进来的东西（契约：只有透光镜；跟着走） */
const L6_KEEP = ['lens'];
/** 本关的曝光（舞台默认 1.05）：午后，比夜里的第一关亮 */
const L6_EXPOSURE = 1.5;
/** 冷轮廓光在案面漆上的高光上限（线性亮度）。平时远不到；只压正对反射方向时那一片 */
const SKY_GLOSS_CAP = 0.025;

/** 小钟的音高：黄钟定在 C5，其余照三分损益的律数（管长反比）；清大吕高一个八度 */
const freqOf = (lu: number, high = false) => 523.25 * (81 / LUSHU[lu]) * (high ? 2 : 1);
const NTH = ['一', '二', '三', '四', '五', '六', '七'];
/** 灰星连成以后，案心的铜钮自己弹起来多高 */
const CAP_LOOSE = 0.13;
const HAN = ['零', '一', '两', '三', '四', '五', '六', '七'];

/** 建场时把读眼下机关位置的办法挂上来，提示照实际的样子说 */
let nowOf: (() => L6Now) | null = null;
export function hints6(ctx: Ctx): string[] {
  const { state } = ctx;
  const now = nowOf?.() ?? { hooks: readHooks(state.get(L6_SAVE.hooks, null)), turn: 0, rang: readRang(state.get(L6_SAVE.rang, 0)), stand: 0 };
  return hintsL6((f) => state.has(f), now, ctx.rig.current?.id);
}

export function buildLevel6(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv } = ctx;
  // 细金线、铜轴座最容易把灯反成一团白：这一关的金和铜统一收住高光
  const mats = { ...ctx.mats, gold: softSpecular(variant(ctx.mats.gold, {}), 0.9), bronze: softSpecular(variant(ctx.mats.bronze, {}), 1.2) };
  const scene = stage.scene;

  // 旧版的存档先换成这一版的
  const old = migrateL6(state.flags, state.items);
  if (old) {
    state.flags = old.flags;
    state.items = old.items;
    state.save();
  }
  const has = (f: string) => state.has(f);
  const started = () => has(L6_FLAG.start);
  const active = () => started() && !has(L6_FLAG.fire) && !has(L6_FLAG.finale);
  const busy = { on: false };
  /** 这一关的东西都摸得着：开了局、没进第七关、没在演动画 */
  const awake = () => started() && !has('l7_start') && !busy.on;
  /** 灰星连成了，等人动案心的铜钮 */
  const starred = () => has(L6_FLAG.star) && !has(L6_FLAG.finale);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  let hooks: Hooks = readHooks(state.get(L6_SAVE.hooks, null));
  const env: L6Env = {
    ctx, has, active, busy,
    part: (id) => ({ name: ITEMS6[id].name, gap: GAP_NAME[id as Part], fixed: fixed(id as Part) }),
    hooks: () => hooks,
    go: (view) => void (rig.current.id !== view && rig.go(view)),
  };
  const say = (s: string, t = 4) => hud.say(s, t);
  /** 只说一次的话 */
  const said = new Set<string>();
  const once = (key: string, s: string, t = 5): boolean => {
    if (said.has(key)) return false;
    said.add(key);
    say(s, t);
    return true;
  };
  /** 这一下是碰管子碰出来的，话已经由管子说了 */
  let byTube = false;
  /** 「灰一动不动」那句还挂在屏幕上多久（秒） */
  let dull = 0;

  // =====================================================================
  //  器物
  // =====================================================================
  const st = buildStation6(ctx);
  const rack = buildRack(mats);
  rack.root.position.copy(RACK);
  scene.add(rack.root);
  const qi = buildQi(ctx, mats);
  qi.root.position.copy(QI);
  scene.add(qi.root);
  // 案面是平的漆面：镜头转到冷轮廓光的反射方向时整面泛成灰蓝白（2026-12-12 冷玩，通关前后都一样）。只封这盏灯在这块面上的高光
  for (const m of qi.lacquer) capDirSpecular(m, st.sky, SKY_GLOSS_CAP);
  const gu = buildGu(mats, qi.spin, qi.wood.face, qi.wood.body);
  const lu = buildLu(mats, qi.root, qi.wood.body, stage.camera);
  const xin = buildXin(mats, qi.root);
  const gan = buildGan(mats, [...Array.from({ length: 6 }, (_, k) => ({ at: rack.hitAt(k) })), { at: [rack.qingHit.clone()] }], qi.wood.body);
  qi.root.add(gan.root);
  const all = [st.root, rack.root, qi.root];
  scene.updateMatrixWorld(true);
  /** 鼓身、架子的本地坐标 → 世界 */
  const Q = (x: number, y: number, z: number) => V(QI.x + x, FLOOR + y, QI.z + z);
  const R = (x: number, y: number, z: number) => V(RACK.x + x, FLOOR + y, RACK.z + z);

  // 玉磬：咬在兽嘴里、挂上以后在架上（同一个模型挪来挪去）
  const { root: qing, star: qingStar } = buildQing(mats);
  qing.scale.setScalar(0.84);
  const jade = buildJadeStar(qingStar);
  qing.add(jade.root);
  const qingZone = padBox(3.6, 1.5, 0.6, [0.27, -0.55, 0], qing);
  const inMouth = new THREE.Group();
  {
    // 弯角咬在牙缝里，两条臂往两边、往前垂着，刻着星的那面朝上
    const x = V(0, 0, -1);
    const y = V(-Math.cos(0.72), Math.sin(0.72), 0);
    inMouth.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
    inMouth.scale.setScalar(1 / rack.shou.root.scale.x);
    const at = rack.shou.jaw.position;
    inMouth.position.set(1.2 - at.x, 0.2 - at.y, 0);
    rack.shou.jaw.add(inMouth);
  }
  const placeQing = (where: 'mouth' | 'hook' | 'none') => {
    qing.removeFromParent();
    qing.visible = where !== 'none';
    const cord = rack.qingAt.getObjectByName('cord');
    if (cord) cord.visible = where === 'hook';
    // 挂上以后 C 形钩收掉，绳系在钩杆上（剪影像衣架——G5 美术第二、四轮）；空钩照旧是线索
    rack.hook.children[1].visible = where !== 'hook';
    if (where === 'mouth') {
      inMouth.add(qing);
      qing.position.set(0, 0, 0);
      qing.rotation.set(0, 0, 0);
    } else {
      rack.qingAt.add(qing);
      // 倨孔（磬本地 (0, -0.12)）正套在钩上；鼓长而重，挂起来鼓那头微微往下沉
      const tilt = -QING_TILT;
      const r = 0.12 * qing.scale.x;
      qing.position.set(-r * Math.sin(tilt), r * Math.cos(tilt), 0);
      qing.rotation.set(0, 0, tilt);
    }
  };
  placeQing('hook');

  // 哑钟里的红布、铜叶
  const mouth = rack.bells[0].pivot.position.clone().add(V(0, -0.55 * 2.4 - 2.18, 0.1));
  const bu = buildBu(mats, mouth, V(-7.8, 0, 0));
  rack.root.add(bu.mesh);
  const clothHit = padBox(1.5, 1.7, 1.2, [mouth.x, mouth.y - 0.35, mouth.z + 0.1], rack.root);
  const ye = buildYe(mats);
  rack.root.add(ye);
  /** 铜叶搭在座肩上、靠着柱子 */
  const yeLie = { at: V(-7.42, 1.42, 1.02), rot: V(-0.32, 0.18, -0.2) };
  const yeHid = { at: V(mouth.x, mouth.y + 0.2, 0.1), rot: V(0.05, 0.4, 0.1) };
  const poseYe = (k: number) => {
    ye.position.lerpVectors(yeHid.at, yeLie.at, k);
    const r = yeHid.rot.clone().lerp(yeLie.rot, k);
    ye.rotation.set(r.x, r.y + Math.sin(k * Math.PI) * 0.5, r.z);
  };

  // 管口的金钉：灰冲空以后露出头来
  const tubeDing = buildDing(mats, 0.3);
  {
    const a = ((QING_LU + 0.5) * Math.PI) / 6;
    tubeDing.position.set(-Math.sin(a) * 2.35, QI_H + TUBE_H[QING_LU] - 0.02, -Math.cos(a) * 2.35);
    tubeDing.rotation.set(0.16, 0, -0.12);
    qi.spin.add(tubeDing);
  }
  const dingY = tubeDing.position.y;
  const hookY = rack.qingAt.position.y;
  // 铜套里的槌
  const chuiOn = buildChui(mats);
  gan.socket.add(chuiOn);
  const sockHit = padBox(0.85, 1.7, 0.8, [0, -0.4, 0.05], gan.socket);
  gan.armed = (k) => (k === MUTE ? has(fixed('chui6')) : k === JADE ? has(fixed('qing6')) : true);

  // =====================================================================
  //  钟响
  // =====================================================================
  const glowTo = new Map<THREE.Mesh, number>();
  const glow = (k: number, part: number, dur = 1.2) => {
    if (k >= 6) return;
    const b = rack.bells[k];
    for (const g of part ? [b.glows[1], b.glows[2]] : [b.glows[0]]) {
      glowTo.set(g, 2.2);
      void wait(dur).then(() => glowTo.set(g, 0));
    }
  };
  const chime = (vol = 0.13) => {
    // 玉声：清、短
    sfx.bell(freqOf(QING_LU), vol, 0, 1.0);
    sfx.bell(freqOf(QING_LU) * 3.01, vol * 0.23, 0, 0.5);
  };
  const soft = (l: number, vol: number, dur: number) => sfx.bell(freqOf(l), vol, 0, dur);
  let rang = readRang(state.get(L6_SAVE.rang, 0));
  const lift = { at: 0, to: 0 };
  const liftOfRang = () => (has(got('sui6')) || has(L6_FLAG.fire) || has(L6_FLAG.finale) ? 0 : rangCount(rang) / ROWS);

  /** 炉子着了，它自己在奏：槌荡得开，钟晃得大，敲的那口亮一下 */
  const playing = () => has(L6_FLAG.fire) && !has(L6_FLAG.star);
  /** 镜头在案面正上方看星的时候，灰柱收小，别挡着；它自己奏的时候也矮一些，让出后头的钟 */
  const thin = () => (show.soft() || starred() ? 0.3 : playing() ? 0.62 : 1);
  /** 第 k 口钟（6 是玉磬）响一声。part 0 正中、1 左小鸟、2 右小鸟。返回飞灰的是哪根管，闷着的返回 -1 */
  const ring = (k: number, part = 0, hand = true, vol = 1): number => {
    if (k === JADE) {
      chime(0.14 * vol);
      rack.swingQing();
      void wait(0.06).then(() => qi.puff(QING_LU, 0.95 * thin()));
      return QING_LU;
    }
    const l = part ? bellSide(k) : BELL_FRONT[k];
    if (k === 0 && active() && !has(L6_FLAG.cloth)) {
      // 肚里塞着东西：闷的，管里的灰一动不动
      sfx.muffle(vol);
      rack.swing(0, part, 0.35);
      return -1;
    }
    sfx.bell(freqOf(l, k === 5 && part > 0), (part ? 0.17 : 0.2) * vol, 0, part ? 3.0 : 3.6);
    rack.swing(k, part, playing() ? 2 : hand ? 1 : 0.8);
    if (l === QING_LU && active() && !has(fixed('qing6'))) {
      // 这根管里的灰压着东西：只冒一缕，金光闪一下又埋住
      void wait(0.06).then(() => {
        qi.puff(l, 0.14);
        qi.glint(l);
      });
      void wait(0.5).then(() => once('wisp', '那根管只冒了一缕。灰底下有东西压着，闪了一下。', 5));
    } else void wait(0.06).then(() => qi.puff(l, vol * thin()));
    return l;
  };

  gan.onHit = (k, part, hand) => {
    const l = ring(k, part, hand);
    if (hand) {
      if (l < 0) {
        if (!byTube) dull = once('mute', '「噗」的一声，闷的。钟肚里塞着东西，它那根管里的灰一动不动。', 5) ? 5 : 0;
        byTube = false;
      } else if (dull > 0) {
        // 上一句还在说「灰一动不动」，这一声已经飞起灰来：换掉
        dull = 0;
        said.add('ash');
        say(`${voiceName(k)}是响的，它那根管喷出灰来。`, 4);
      } else if (part) once('bird', '敲在小鸟上，是另一个声，飞灰的也换了一根管。', 5);
      else once('ash', '钟一响，案上有一根铜管喷出灰来。', 4.5);
      return;
    }
    if (playing()) {
      rack.flare(k);
      glow(k, 0, 0.35);
    }
    show.heard(k);
    if (!active() || l < 0 || (rang >> k) & 1) return;
    rang |= 1 << k;
    state.set(L6_SAVE.rang, rang);
    if (has(got('sui6'))) return;
    lift.to = liftOfRang();
    void wait(0.18).then(() => {
      sfx.click(1);
      sfx.latch();
      xin.flash();
    });
    if (rang === ALL_RANG) void wait(1.2).then(() => say('七声都响过了。案心的铜钮升到了顶，底下托着一面小铜镜。', 6));
    else once('rise', '钉子拨响一口钟，案心的铜钮就升起一截。', 5);
  };
  gan.onMiss = (k, hand) => {
    if (k === MUTE && hand) {
      // 没有槌：拿指节叩一下，轻的
      ring(k, 0, true, 0.45);
      if (!byTube) once('bare', '这口钟前头没有槌，只能拿指节叩一下。', 4);
      return void (byTube = false);
    }
    // 空杆落了一下；空钩前那支打了个空
    sfx.tick(0.4);
    if (k === JADE && hand && active()) return once('empty', '槌荡过去，打了个空：前头是一只空钩。', 4);
    if (active() && k === MUTE) once('nochui', '第三口钟前那支杆空落了一下：底下没有槌。', 4.5);
  };

  // =====================================================================
  //  鼓身
  // =====================================================================
  let door = 0;
  /** 叶轮还歪着几成 */
  let sag = 1;
  let scraped = 0;
  /** 手正拽着门环，门跟着开了几成 */
  let ajar = 0;
  /** 小门该开着：拉开过、槌还在里头、正好朝着人 */
  const doorOpen = () => active() && has(L6_FLAG.door) && (!has(got('chui6')) || linger > 0) && atFront(DOOR_AT, spin.turn);
  /** 槌取走以后，门还敞着的一会儿（秒） */
  let linger = 0;
  const rub = (k: number) => {
    sfx.scrape(0.5 + 0.5 * k);
    lu.spark(16 + Math.round(16 * k));
    scraped = 0.25;
  };
  const spin = makeSpin(qi.root, {
    wheel: () => has(fixed('ye6')),
    hooks: () => hooks,
    still: () => has(L6_FLAG.fire),
    pin: () => has(fixed('ding6')),
    lift: gan.lift,
    move: (t) => (qi.spin.rotation.y = (t * Math.PI) / 180),
    drop: (k) => {
      sfx.knock6(k === JADE ? 0.7 : 1);
      gan.drop(k);
    },
    scrape: (k) => {
      rub(k);
      if (active()) once('scrape', '「嚓」的一声，底下冒了火星。鼓身底下的叶轮歪着，擦着炉沿。', 6);
    },
    jam: (row) => {
      sfx.clunk(0.7);
      sfx.cord(196, 0.9);
      jolt(rig, 0.006);
      for (const k of crossed(hooks)) gan.twang(hooks[k], 0.9);
      gan.mark(row);
      void wait(1.6).then(() => gan.mark(-1));
      if (active()) say('一颗钉顶住了杆，过不去：杆上牵的绳和别的绞在一起，绷死了。', 5);
    },
    rest: (_t, stuck) => {
      if (stuck) return pushSay();
      state.set(L6_SAVE.turn, ((((spin.turn + 180) % 360) + 360) % 360) - 180);
    },
  });
  const pushSay = () => {
    if (has(L6_FLAG.fire)) say(starred() ? (has(L6_FLAG.loose) ? '鼓身停稳了，推不动。案心的铜钮倒是松开了。' : '鼓身停稳了，推不动。灰连成的星还缺着一笔。') : '一曲奏完，鼓身停在开头的地方，推不动了。', 4);
    else if (!has(fixed('ye6'))) say('鼓身推不转，只晃得动一点。底下那只叶轮歪着，擦着炉沿。', 4.5);
    else if (!straight(hooks)) say('推得动一截。再过去，钉子就顶住了绞着的绳。', 4);
    else say('按住鼓身往一边推，它跟着手转。', 3);
  };
  spin.bind(input, gu.wallHit, { name: '鼓身', views: ['hall6'], enabled: awake, onClick: () => (rig.current.id === 'gu6' ? pushSay() : env.go('gu6')) });
  const onTable = () => rig.current.id === 'an6' || rig.current.id === 'star6';
  spin.bind(input, qi.zones.table, { name: '案面', views: ['hall6'], enabled: awake, onClick: () => (onTable() ? say(has(L6_FLAG.star) ? '灰扫出来的十一笔，一笔连着一笔。' : '灰落在案面上，细细的一层。', 3) : env.go('an6')) });
  // 管子：拖着也推得动；点一下，它应的那口钟自己响一声，灰就从它嘴里飞起来
  qi.zones.tubes.forEach((z, l) =>
    spin.bind(input, z, {
      name: `铜管${l}`,
      views: ['hall6'],
      enabled: awake,
      onClick: () => {
        qi.glint(l);
        const src = srcOf(l);
        const [k, part] = [Number(src.slice(1)), src[0] === 'z' ? 0 : 1];
        glow(k, part, 1.4);
        gan.tap(k, part);
        // 这一下的话由管子来说
        said.add('ash').add('bird');
        if (k === 0 && stuffed()) {
          byTube = true;
          say('这根管应的是最大那口钟，只听见「噗」的一声，灰没有动。', 4.5);
        } else if (!gan.armed(k)) {
          byTube = true;
          say('这根管应的那口钟没有槌，只轻轻嗡了一声，管里跟着冒了一点灰。', 4.5);
        } else once('tube', '碰一碰铜管，它应的那口钟自己响了一声，灰就飞起来。', 4);
      },
    }),
  );

  // =====================================================================
  //  机位
  // =====================================================================
  /** 总览：整架机器一眼看全。左右能绕，绕不到墙后头去；鼓身自己能转 */
  rig.add({ id: 'hall6', parent: null, target: R(-0.2, 4.0, 4.3), yaw: -0.2, pitch: 0.28, dist: 23.6, yawRange: 0.85, pitchMin: 0.04, pitchMax: 0.85, distMin: 12, distMax: 24.5 });
  const near = (id: string, label: string, target: THREE.Vector3, yaw: number, pitch: number, dist: number, o: { yawRange?: number; pitchMin?: number; pitchMax?: number } = {}) =>
    rig.add({ id, parent: 'hall6', target, yaw, pitch, dist, yawRange: o.yawRange ?? 0.55, pitchMin: o.pitchMin ?? 0.02, pitchMax: o.pitchMax ?? 0.9, distMin: dist * 0.55, distMax: dist * 1.3, label });
  near('kou6', '最大的钟', R(-7.0, 3.7, 0.3), -0.12, -0.02, 9.2, { pitchMin: -0.2, pitchMax: 0.5 });
  near('shou6', '兽头', R(10.0, 8.85, 0.8), 0.42, 0.22, 6.6, { pitchMin: -0.1 });
  near('gou6', '架子右端', R(6.4, 7.0, 0.2), 0.05, 0.05, 8.6, { pitchMin: -0.1 });
  near('sheng6', '拨杆和绳', R(-0.4, 5.5, 2.2), -0.1, 0.56, 12.2, { pitchMin: 0.3, pitchMax: 1.0 });
  near('gu6', '鼓身', Q(0, 3.3, 2.6), 0.02, 0.16, 8.8, { pitchMin: 0.0 });
  near('lu6', '叶轮和小炉', Q(-0.75, 1.35, 2.4), -0.12, 0.24, 8.6, { pitchMin: 0.04, pitchMax: 0.7 });
  near('an6', '案面', Q(0, 4.9, 0.7), 0, 0.8, 10.4, { pitchMin: 0.4, pitchMax: 1.3 });
  const zone = (view: string, parent: THREE.Object3D, size: [number, number, number], at: [number, number, number], from: string[]) => {
    for (const f of ['hall6', ...from]) {
      const z = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial());
      z.position.set(...at);
      parent.add(z);
      input.addZone(z, view, f, started);
    }
  };
  zone('kou6', rack.root, [3.0, 5.4, 2.6], [-7.5, 2.7, 0.1], ['sheng6', 'gu6']);
  zone('shou6', rack.root, [3.2, 2.6, 3.0], [10.0, 9.0, 0.6], ['gou6', 'sheng6']);
  zone('gou6', rack.root, [3.4, 4.2, 1.2], [6.6, 6.6, 0], ['shou6', 'sheng6']);
  zone('sheng6', qi.root, [12.6, 3.0, 4.2], [0, 5.9, -4.6], ['gu6', 'an6', 'kou6', 'gou6']);
  zone('gu6', qi.root, [7.2, 2.0, 7.2], [0, 3.3, 0], ['lu6', 'an6']);
  zone('lu6', qi.root, [7.4, 2.1, 7.2], [0, 1.1, 0], ['gu6', 'kou6']);
  zone('lu6', qi.root, [3.2, 2.0, 3.0], [-2.8, 0.9, 4.0], ['gu6', 'an6']);
  zone('an6', qi.root, [6.6, 0.5, 6.6], [0, 4.7, 0], ['gu6', 'sheng6', 'lu6']);
  // 结局看全景的一处、看星的一处、看梁上的一处
  rig.add({ id: 'zou6', parent: 'hall6', target: R(0.7, 4.6, 4.4), yaw: 0, pitch: 0.36, dist: 21.8, yawRange: 0.35, pitchMin: 0.1, pitchMax: 0.85, distMin: 10, distMax: 23 });
  rig.add({ id: 'star6', parent: 'hall6', target: Q(0, QI_H + 0.2, 0.1), yaw: 0, pitch: 1.2, dist: 11.2, yawRange: 0.25, pitchMin: 0.7, pitchMax: 1.4, distMin: 7, distMax: 14, label: '案面上的星' });
  // 结局里从案面抬起头，看玉磬上刻的那颗
  rig.add({ id: 'jade6', parent: 'hall6', target: R(5.3, 6.5, 0), yaw: -0.12, pitch: 0.02, dist: 3.5, yawRange: 0.2, pitchMin: -0.1, pitchMax: 0.3, distMin: 2.5, distMax: 9 });

  // =====================================================================
  //  敲钟：点哪口响哪口，两边的小鸟是另一声。拽着钟、拉开槌、压下拨杆，松了手也响
  // =====================================================================
  const stuffed = () => active() && !has(L6_FLAG.cloth);
  /** 塞着东西的那口：敲它一下，顺势凑到跟前去看 */
  const lookIn = (i: number) => {
    if (i || !stuffed() || rig.current.id === 'kou6') return;
    void wait(0.45).then(() => awake() && env.go('kou6'));
  };
  rack.bells.forEach((b, i) => {
    const bind = (z: THREE.Mesh, part: number) =>
      input.add(z, {
        name: `第${NTH[i]}口钟${part ? `${part === 1 ? '左' : '右'}边的小鸟` : ''}`,
        views: ['hall6'],
        enabled: awake,
        cursor: 'pointer',
        onHover: (on) => glowTo.set(b.glows[part], on ? 1 : 0),
        onDragStart: () => gan.raise(i, part),
        // 拽着钟往哪边拖，它往哪边歪；松手荡回来，槌跟着落下去
        onDrag: (c) => rack.pull(i, reachOf(c) * Math.sign(c.totalDx) * Math.min(1, Math.abs(c.totalDx) / 24), reachOf(c) * clamp(-c.totalDy / 60, -1, 1)),
        onDragEnd: (c) => {
          if (c.click) return;
          rack.letGo(i);
          gan.tap(i, part);
          lookIn(i);
        },
        onClick: () => {
          gan.tap(i, part);
          lookIn(i);
        },
      });
    b.zones.forEach((z, part) => bind(z, part));
    for (const z of b.upper) bind(z, 0);
  });
  input.add(qingZone, {
    name: '挂着的玉磬',
    views: ['hall6'],
    enabled: () => awake() && has(fixed('qing6')),
    cursor: 'pointer',
    onDragStart: () => gan.raise(JADE),
    onDrag: (c) => rack.pull(JADE, reachOf(c) * clamp(c.totalDx / 40, -1, 1), reachOf(c) * clamp(-c.totalDy / 60, -1, 1)),
    onDragEnd: (c) => {
      if (c.click) return;
      rack.letGo(JADE);
      gan.tap(JADE);
    },
    onClick: () => gan.tap(JADE),
  });
  gan.malletHits.forEach((z, k) =>
    input.add(z, {
      name: `第${NTH[k]}支槌`,
      views: ['hall6'],
      // 没槌的那支归空铜套那块点区管
      enabled: () => awake() && (k !== MUTE || has(fixed('chui6'))),
      onDragStart: () => gan.raise(k),
      onDrag: (c) => gan.raise(k, 0, 1 + 1.6 * reachOf(c)),
      onDragEnd: (c) => void (!c.click && (gan.tap(k), lookIn(k))),
      onClick: () => {
        gan.tap(k);
        lookIn(k);
      },
    }),
  );
  /** 绞着的绳绷死了，这根杆压不动 */
  const tangled = (k: number) => hooks[k] !== k;
  const leverIa = gan.leverHits.map((z, k): Interactable => {
    let v = 0;
    const press = (x: number) => gan.press(k, (v = x));
    const stuckSay = () => {
      gan.twang(hooks[k], 0.8);
      sfx.cord(196, 0.6);
      say('压不动。它牵的绳和别的绞在一起，绷死了。', 4);
    };
    const fall = () => {
      press(0);
      if (tangled(k)) return stuckSay();
      gan.drop(k, true);
      once('lever', '压一下拨杆，绳把槌扯开；一松手，槌落在钟上。', 5);
    };
    const ia: Interactable = {
      name: `第${NTH[k]}根拨杆`,
      views: ['hall6'],
      enabled: awake,
      cursor: 'grab',
      onDrag: (c) => press(reachOf(c, 40) * (tangled(k) ? 0.34 : 1)),
      onDragEnd: (c) => {
        if (c.click) return;
        if (tangled(k) || v > 0.4) fall();
        else press(0);
      },
      onClick: () => void tween(0.16, (q) => press(q * (tangled(k) ? 0.34 : 1)), ease.out).then(fall),
    };
    input.add(z, ia);
    return ia;
  });

  // =====================================================================
  //  哑钟：拽红布，铜叶跟着落下来
  // =====================================================================
  let pulled = 0;
  addSlide(env, {
    hit: clothHit,
    name: '红布的一角',
    views: ['hall6'],
    enabled: () => active() && !busy.on && !has(L6_FLAG.cloth),
    parent: rack.root,
    at: mouth,
    dir: V(0, -1, 0),
    max: 1.1,
    dur: 0.55,
    set: (v) => {
      if (Math.floor(v * 7) !== Math.floor(pulled * 7)) sfx.cloth(0.5);
      pulled = v;
      bu.setPull(v / 1.1);
    },
    done: () => {
      busy.on = true;
      state.set(L6_FLAG.cloth);
      sfx.cloth(1.2);
      ye.visible = true;
      void (async () => {
        void tween(0.72, (k) => bu.setFall(k), ease.in);
        await tween(0.62, poseYe, ease.thud);
        sfx.clunk(0.7);
        sfx.bell(1480, 0.05, 0, 0.5);
        jolt(rig, 0.006);
        await wait(0.35);
        gan.tap(0);
        await wait(0.5);
        say('红布里裹着一片铜叶。钟肚空了，响得亮堂堂的，最高的那根管也飞起灰来。', 6.5);
        busy.on = false;
      })();
    },
  });
  // 远处点布、点钟底下空着的地方，都先凑到跟前；直接往下拽，在哪儿都管用
  nearFirst(env, clothHit, 'kou6');
  /** 等着拿的零件：远处点它先走过去，拖它和点它一样 */
  const pickup = (obj: THREE.Object3D, part: Part, view: string, at: string[], o: Omit<Parameters<typeof addPickup>[3], 'views'>) => {
    addPickup(env, obj, part, { views: ['hall6'], ...o });
    if (!iaOf(obj)) return;
    // 拖也算拿：makePickup 里拖和点走同一条路
    nearFirst(env, obj, view, at);
  };
  /** 空位：远处点它先走过去 */
  const gap = (view: string, o: Parameters<typeof addGap>[1]) => {
    addGap(env, o);
    nearFirst(env, o.hit, view, o.views);
  };
  pickup(ye, 'ye6', 'kou6', ['kou6'], { when: () => has(L6_FLAG.cloth), pad: 0.12 });
  const heap = padBox(2.9, 1.3, 1.5, [-7.7, 0.75, 1.0], rack.root);
  addRemark(env, '掉下来的红布', ['kou6'], heap, '一卷红布，空了。', () => has(L6_FLAG.cloth));
  dragIsClick(heap);

  // =====================================================================
  //  兽头：两只角往外扳开，下巴落下来
  // =====================================================================
  const HORN = [L6_FLAG.hornL, L6_FLAG.hornR];
  const REACH = 0.48;
  const pried = () => has(HORN[0]) && has(HORN[1]);
  rack.shou.horns.forEach((h, i) => {
    const s = i ? -1 : 1;
    let seen = 0;
    const hornHit = padBox(1.35, 1.05, 0.55, [-0.42, 0.34, s * 0.08], h);
    addSlide(env, {
      hit: hornHit,
      name: i ? '靠墙那只角' : '近处那只角',
      views: ['hall6'],
      enabled: () => active() && !busy.on && !has(HORN[i]),
      parent: rack.shou.root,
      at: V(0.3, 1.24, s * 0.26),
      dir: V(0, -0.35, s).normalize(),
      max: REACH,
      dur: 0.55,
      set: (v) => {
        if (Math.floor(v * 14) !== Math.floor(seen * 14)) sfx.gear(0.35);
        seen = v;
        rack.shou.setHorn(i, v / REACH);
      },
      done: () => {
        state.set(HORN[i]);
        sfx.clunk(0.6);
        if (!pried()) {
          void tween(0.3, (k) => rack.shou.setJaw(0.1 * k), ease.settle);
          return say('「咔」，兽嘴松了一点，还咬着。', 4);
        }
        busy.on = true;
        void (async () => {
          await wait(0.25);
          sfx.stone(0.5);
          await tween(0.6, (k) => rack.shou.setJaw(0.1 + 0.9 * k), ease.thud);
          sfx.clunk(0.9);
          jolt(rig, 0.008);
          say('两只角都扳开了，下巴落了下来。玉磬松了。', 5);
          busy.on = false;
        })();
      },
    });
    nearFirst(env, hornHit, 'shou6');
    input.add(twin(hornHit), giveOf({
      name: '扳开了的角',
      enabled: () => awake() && has(HORN[i]),
      set: (v) => rack.shou.setHorn(i, 1 - 0.1 * v),
      why: () => (sfx.gear(0.3), say('这只角已经扳到头了，卡住了，扳不回去。', 3.5)),
    }));
  });
  const qingHit = padBox(2.6, 0.9, 2.8, [0.1, -0.5, 0], inMouth);
  const bitten = giveOf({
    name: '兽嘴里的玉磬',
    enabled: () => active() && !busy.on && !has(got('qing6')),
    set: (v) => qing.position.set(0, -0.07 * v, 0.03 * v),
    sound: () => sfx.stone(0.25),
    why: () => {
      sfx.deny();
      say(HORN.some((f) => has(f)) ? '松了一点，还抽不出来。另一只角还立着。' : '咬得死紧，抽不出来。它头上的两只角，根上都有铜轴。', 4.5);
    },
  });
  input.add(qingHit, {
    ...bitten,
    onDrag: (c) => void (!pried() && bitten.onDrag!(c)),
    onDragEnd: (c) => (pried() ? void (!c.click && !c.cancelled && iaOf(qingHit).onClick!(c)) : bitten.onDragEnd!(c)),
    onClick: (c) => {
      if (!pried()) return bitten.onClick!(c);
      busy.on = true;
      void (async () => {
        sfx.pickup();
        await tween(0.45, (k) => qing.position.set(0, -1.1 * k, 0.25 * Math.sin(k * Math.PI)), ease.in);
        state.set(got('qing6'));
        placeQing('none');
        inv.add('qing6');
        busy.on = false;
        inv.examine('qing6');
      })();
    },
  });
  nearFirst(env, qingHit, 'shou6');
  const leftHead = padBox(2.4, 1.9, 1.8, [-10.0, 9.0, 0.7], rack.root);
  addRemark(env, '左头的兽', ['hall6'], leftHead, '左边这只，嘴里空着，角也是铸死的，扳不动。');
  dragIsClick(leftHead);

  // =====================================================================
  //  空位：装回去
  // =====================================================================
  gap('lu6', {
    part: 'ye6', hit: gu.notchHit, views: ['lu6', 'gu6'], model: gu.ye,
    miss: '叶轮一圈铜叶，这里少了一片。轻的那头翘着，对面擦着炉沿。',
    fit: async () => {
      const at = gu.ye.position.clone();
      const out = polar(NOTCH, 1);
      gu.ye.visible = true;
      sfx.slide(0.3, 0.7);
      await tween(0.45, (k) => gu.ye.position.copy(at).addScaledVector(out, 1.3 * (1 - k)), ease.stiff);
      sfx.click(1);
      sfx.clunk(0.6);
      await wait(0.2);
      sag = 0;
      await tween(0.7, (k) => gu.setSag(1 - k, 0.02 * Math.sin(k * 16) * (1 - k)), ease.settle);
      // 拨一下，自己转开一小段又回来
      sfx.gear(0.4);
      await spin.glide(9, 0.8);
      await spin.glide(0, 1.1);
      spin.set(0);
      say('叶轮摆平了，轻轻一拨，带着整只鼓身转。', 5);
    },
  });
  gap('gou6', {
    part: 'qing6', hit: rack.hookZone, views: ['gou6', 'sheng6', 'shou6'], model: qing, glow: 0.3,
    miss: '一只空钩，正对着的那支槌也打不着东西。',
    fit: async () => {
      placeQing('hook');
      sfx.clunk(0.5);
      await tween(0.35, (k) => (rack.qingAt.position.y = hookY + 0.35 * (1 - k)), ease.settle);
      await wait(0.25);
      // 磬自己嗡一声，它那根管里压着的灰一下全冲出来
      chime(0.12);
      rack.hum(true);
      await wait(0.35);
      await rig.go('an6', 1.3);
      sfx.breath6(1.6);
      qi.empty(QING_LU, true);
      tubeDing.visible = true;
      for (let i = 0; i < 4; i++) {
        qi.puff(QING_LU, 1.25);
        await tween(0.16, (k) => (tubeDing.position.y = dingY - 0.2 * (1 - (i + k) / 4)));
      }
      sfx.bell(freqOf(QING_LU) * 2, 0.05, 0, 1.4);
      say('磬自己嗡了一声。有一根管里的灰全冲了出来，露出一颗金钉。', 6);
    },
  });
  pickup(tubeDing, 'ding6', 'an6', ['an6', 'gu6'], { when: () => has(fixed('qing6')), pad: 0.2, onPick: () => sfx.breath6(0.5) });
  gap('gu6', {
    part: 'ding6', hit: gu.holeHit, views: ['gu6', 'lu6'], model: gu.ding, glow: 0.7,
    miss: '最底下这一行一颗钉也没有，只有一个空方眼。',
    fit: async () => {
      const at = gu.ding.position.clone();
      const out = V(0, 1, 0).applyQuaternion(gu.ding.quaternion);
      const put = (d: number) => gu.ding.position.copy(at).addScaledVector(out, d);
      gu.ding.visible = true;
      await tween(0.3, (k) => put(0.5 - 0.32 * k), ease.out);
      for (let i = 0; i < 3; i++) {
        await tween(0.09, (k) => put(0.18 - 0.06 * (i + k)), ease.in);
        sfx.click(1);
        sfx.knock6(0.7);
        await wait(0.14);
      }
      put(0);
      sfx.bell(freqOf(QING_LU) * 2, 0.04, 0, 1);
      say(has(fixed('ye6')) && straight(hooks) ? '钉进去了。这一颗转到杆底下，玉磬就会响。' : '钉进去了。等鼓身转得起来，它就去拨玉磬那根杆。', 5);
    },
  });
  gap('sheng6', {
    part: 'chui6', hit: sockHit, views: ['sheng6', 'kou6'], model: chuiOn,
    miss: '一根杆、一只空铜套：这口钟前头的槌不见了。',
    fit: async () => {
      chuiOn.visible = true;
      sfx.slide(0.25, 0.6);
      await tween(0.4, (k) => ((chuiOn.position.y = -0.7 * (1 - k)), (chuiOn.rotation.y = 2.4 * (1 - k))), ease.stiff);
      sfx.click(1);
      sfx.knock6(1);
      await wait(0.25);
      gan.tap(MUTE);
      await wait(0.7);
      say('槌插进铜套，自己落下来敲了一下。第三口钟响了。', 5);
    },
  });

  // =====================================================================
  //  理绳：绳头从一只钩挪到另一只
  // =====================================================================
  let drag = -1;
  let over = -1;
  const camDir = V(0, 0, 0);
  const pt = V(0, 0, 0);
  const cordNote = (c: number) => freqOf(c === JADE ? QING_LU : BELL_FRONT[c]) / 2;
  const swapTo = (k: number, j: number, next: Hooks) => {
    const was = hooks;
    hooks = next;
    gan.setHooks(hooks);
    state.set(L6_SAVE.hooks, [...hooks]);
    sfx.latch();
    const now = [k, j].filter((i) => hooks[i] === i && was[i] !== i);
    now.forEach((i, n) =>
      void wait(0.36 + 0.22 * n).then(() => {
        gan.twang(i, 1);
        sfx.cord(cordNote(i), 1);
        glow(i, 0);
        if (gan.armed(i)) gan.tap(i);
        else gan.tug(i);
      }),
    );
    void wait(0.85).then(() => {
      if (straight(hooks)) {
        sfx.solve();
        say(has(fixed('ye6')) ? '七根绳都直了。推一推鼓身，再没有东西顶着它。' : '七根绳都直了。底下的叶轮还歪着，鼓身还转不开。', 5.5);
      } else if (now.length) say(`直了一根，绷得紧紧的，正牵着${voiceName(now[0])}的槌。`, 4);
      else say('换过来了，两根都还斜着。', 3.5);
    });
  };
  /** 绳头、绳身都抓得住；远处点一下先走到跟前，拖在哪儿都管用。yield 是这一处要不要让着它后头的东西 */
  const cordIa = (k: number, name: string, yields: () => boolean): Interactable => ({
    name,
    views: ['hall6'],
    enabled: awake,
    cursor: 'grab',
    get fallback() {
      return yields();
    },
    // 指着的、抓在手里的那根亮起来
    onHover: (on) => void (drag < 0 && gan.glow(on && hooks[k] !== k ? k : -1, 0.35)),
    onDragStart: () => {
      drag = k;
      over = -1;
      gan.glow(k, 0.9);
      if (hooks[k] === k) sfx.cord(cordNote(k), 0.5);
    },
    onDrag: (c) => {
      if (drag !== k) return;
      const home = gan.hookAt(k);
      stage.camera.getWorldDirection(camDir);
      if (!rayOnPlane(c.ray, home, camDir, pt)) return;
      if (hooks[k] === k) {
        // 直着的绷得紧：只让一点
        pt.sub(home);
        const far = pt.length();
        return gan.hold(k, pt.multiplyScalar((0.34 * (1 - Math.exp(-far / 0.8))) / Math.max(far, 1e-3)).add(home));
      }
      // 手拖到了哪根杆的杆头上空（照画面上看的远近），那根杆头亮起来；直了的那几根不收。没拖到就什么也不算
      const was = over;
      over = -1;
      let best = 0.6;
      for (let j = 0; j < ROWS; j++) {
        if (j === k || hooks[j] === j) continue;
        const d = c.ray.distanceToPoint(gan.hookAt(j));
        if (d < best) [best, over] = [d, j];
      }
      if (over !== was) {
        gan.mark(over);
        if (over >= 0) sfx.tick(0.7);
      }
      gan.hold(k, over >= 0 ? pt.lerp(gan.hookAt(over), 0.6) : pt);
    },
    onDragEnd: (c) => {
      gan.mark(-1);
      gan.glow(-1);
      if (drag !== k) return;
      drag = -1;
      gan.hold(k, null);
      if (c.click || c.cancelled) return;
      if (hooks[k] === k) {
        gan.twang(k);
        sfx.cord(cordNote(k), 0.7);
        return say('这一根直直地绷着，不用挪。', 3);
      }
      const next = over >= 0 ? swapHooks(hooks, k, over) : null;
      if (next) return swapTo(k, over, next);
      sfx.tick(0.5);
      once('miss', '绳头弹了回来。得挂到另一根杆尾的小钩上。', 4);
    },
    onClick: () => {
      if (rig.current.id !== 'sheng6' && !straight(hooks)) return env.go('sheng6');
      // 拽一下：看它牵的是哪口钟的槌
      const c = hooks[k];
      gan.tug(c);
      gan.twang(c, 0.35);
      sfx.cord(cordNote(c), 0.45);
      glow(c, 0, 1);
      if (c !== k) say(`拽一拽，动的是${voiceName(c)}的槌。`, 3.5);
      else if (rig.current.id !== 'sheng6') env.go('sheng6');
    },
  });
  // 绞着的绳：靠杆的这一大半，按在跟前谁也不让；靠槌的那一小半、理直了的，让着后头的钟和管
  gan.cordHits.forEach((z, k) => input.add(z, cordIa(k, `第${NTH[k]}根杆的绳`, () => hooks[k] === k || rig.current.id !== 'sheng6')));
  gan.cordTops.forEach((z, k) => input.add(z, cordIa(k, `第${NTH[k]}根杆的绳`, () => true)));
  // 杆头：绳还绞着，抓的是绳头；理直了，按的是杆
  gan.pads.forEach((z, k) => {
    const cord = cordIa(k, `第${NTH[k]}根杆的绳头`, () => false);
    const lever = { ...leverIa[k] };
    let as = cord;
    /** 按下去的时候定下来：这一把算抓绳，还是算压杆 */
    const either = (isCord: (c: DragCtx) => boolean): Partial<Interactable> => ({
      onDragStart: (c) => (as = tangled(k) && isCord(c) ? cord : lever).onDragStart?.(c),
      onDrag: (c) => as.onDrag?.(c),
      onDragEnd: (c) => as.onDragEnd?.(c),
      onClick: (c) => as.onClick?.(c),
    });
    input.add(z, { ...cord, fallback: false, ...either(() => true) });
    // 从低处看过去，杆身挡在杆头前面：按在杆头跟前，照样算抓绳
    Object.assign(leverIa[k], either((c) => c.ray.distanceToPoint(gan.hookAt(k)) < 0.8));
  });

  // =====================================================================
  //  鼓身背面的小门
  // =====================================================================
  // 门是鼓身的一块：按住它拖，照样推得动鼓身
  spin.bind(input, gu.doorHit, {
    name: '小门',
    views: ['hall6'],
    enabled: () => awake() && !has(L6_FLAG.door) && Math.abs(facing(DOOR_AT, spin.turn)) < 80,
    onClick: () => openDoor(),
  });
  function openDoor() {
    env.go('gu6');
    if (!atFront(DOOR_AT, spin.turn)) return say('鼓身上有一扇小门，再推近一点就够得着。', 3.5);
    ajar = 0;
    state.set(L6_FLAG.door);
    sfx.click(0.8);
    sfx.slide(0.5, 0.6);
    void wait(0.5).then(() => say('门里搁着一支小木槌。', 4));
  }
  // 门上的铜环：转到了面前，拽着它就把门拉开；门板别处照旧推鼓身
  input.add(gu.knobHit, {
    name: '小门的铜环',
    views: ['hall6'],
    enabled: () => active() && !busy.on && !has(L6_FLAG.door) && atFront(DOOR_AT, spin.turn),
    cursor: 'grab',
    onDragStart: () => sfx.tick(0.5),
    onDrag: (c) => (ajar = 0.5 * reachOf(c, 70)),
    onDragEnd: (c) => {
      if (c.click) return;
      if (ajar > 0.2 && !c.cancelled) openDoor();
      else ajar = 0;
    },
    onClick: () => openDoor(),
  });
  pickup(gu.chui, 'chui6', 'gu6', ['gu6'], { when: () => has(L6_FLAG.door) && door > 0.6, pad: 0.16, onPick: () => (linger = 5) });

  // =====================================================================
  //  案心：铜钮、凹铜镜
  // =====================================================================
  pickup(xin.sui, 'sui6', 'an6', ['an6', 'gu6'], {
    pad: 0.12,
    when: () => rang === ALL_RANG && lift.at > 0.95,
    onPick: () => void wait(0.7).then(() => ((lift.to = 0), sfx.slide(1.0, 0.4))),
  });
  /** 铜钮眼下抬着多高、手又把它带起来多少 */
  let capGive = 0;
  const layCap = () => {
    xin.setLift(lift.at);
    if (!has(L6_FLAG.finale) && !starred()) qi.setHz(0, RISE * lift.at + capGive);
  };
  const capSay = () => {
    const n = rangCount(rang);
    if (has(got('sui6'))) return '铜钮沉了回去，和案面齐平。按不动，也拔不出来。';
    if (rang === ALL_RANG) return lift.at > 0.95 ? '升到顶了。底下托着一面小铜镜。' : '铜钮还在往上升。';
    return n ? `铜钮升起${HAN[n]}截，还没到头。鼓身再拨响一口没响过的钟，它又升一截。` : '一颗铜钮，按不动，也拔不出来。四周一圈缝。';
  };
  // 镜子露出来以后，这一块让给镜子
  const mirrorOut = () => rang === ALL_RANG && !has(got('sui6')) && lift.at > 0.95;
  input.add(xin.hit, giveOf({
    name: '案心的铜钮',
    enabled: () => awake() && !has(L6_FLAG.fire) && !mirrorOut(),
    set: (v, c) => {
      capGive = 0.06 * v * (c && c.totalDy > 0 ? -1 : 1);
      layCap();
    },
    sound: () => sfx.tick(0.4),
    why: () => say(capSay(), 4),
  }));
  nearFirst(env, xin.hit, 'an6', ['an6', 'gu6', 'star6']);
  // 铜钮底下托着的圆镜：没到头，拿不出来，拖它晃一晃；到了头，点这一整块都算拿镜子
  const inCage = giveOf({
    name: '铜钮底下的圆镜',
    enabled: () => active() && !busy.on && !has(got('sui6')) && lift.at > 0.12,
    set: (v, c) => xin.wobble(v * (c && c.totalDx < 0 ? -1 : 1)),
    sound: () => sfx.tick(0.5),
    why: () => {
      sfx.bell(1660, 0.03, 0, 0.5);
      say('镜子还卡在里头，铜钮升到头才拿得出来。', 4.5);
    },
  });
  const takeMirror = (c: DragCtx) => iaOf(xin.sui).onClick?.(c);
  input.add(xin.cage, {
    ...inCage,
    onDrag: (c) => void (!mirrorOut() && inCage.onDrag!(c)),
    onDragEnd: (c) => (mirrorOut() ? void (!c.click && !c.cancelled && takeMirror(c)) : inCage.onDragEnd!(c)),
    onClick: (c) => (mirrorOut() ? takeMirror(c) : inCage.onClick!(c)),
  });
  nearFirst(env, xin.cage, 'an6', ['an6', 'gu6']);
  // 灰星连成、缺的那一笔描过以后，它松开了：点一下、按住往上提，都把底下的铜管带出来。没描就先点它，它也松开
  let hzAt = 0;
  const capHit = padBox(1.5, 0.75, 1.5, [0, QI_H + 0.25, 0], qi.root);
  addSlide(env, {
    hit: capHit,
    name: '松开的铜钮',
    views: ['hall6'],
    enabled: () => awake() && starred(),
    parent: qi.root,
    at: V(0, QI_H, 0),
    dir: V(0, 1, 0),
    max: HZ_RISE,
    dur: 2.4,
    ease: ease.haul,
    set: (v) => {
      const k = v / HZ_RISE;
      if (Math.floor(k * 9) !== Math.floor(hzAt * 9)) sfx.slide(0.2, 0.4);
      hzAt = k;
      qi.setHz(k, CAP_LOOSE * (1 - k));
    },
    done: () => {
      busy.on = true;
      input.locked = true;
      void show.rise();
    },
  });
  const CAP_SAY = '案心的铜钮松开了，往上顶着一点。';
  /** 半天没动手：说一句眼下看得见的 */
  const nudge = (t: number) => {
    const was = has(L6_FLAG.loose);
    void wait(t).then(() => starred() && awake() && hzAt === 0 && has(L6_FLAG.loose) === was && say(was ? CAP_SAY : '灰从缺口那头往前探，走到一半，又散了。', 5));
  };
  /** 铜钮松开，弹起来一点。pull 是正被手往上提着，高矮跟手走 */
  const loosen = (pull = false) => {
    if (has(L6_FLAG.loose)) return;
    state.set(L6_FLAG.loose);
    if (!pull) void tween(0.5, (k) => hzAt === 0 && qi.setHz(0, CAP_LOOSE * k), ease.settle);
    sfx.latch();
    qi.emit(V(0, QI_H + 0.1, 0), 10, 0.3);
  };
  {
    const ia = iaOf(capHit);
    const { onDrag, onClick } = ia;
    ia.onDrag = (c) => {
      loosen(true);
      onDrag!(c);
    };
    ia.onClick = (c) => {
      if (has(L6_FLAG.loose)) return onClick!(c);
      loosen();
      say(CAP_SAY, 4);
    };
  }
  const traceOn = setupTrace(env, {
    qi,
    soft,
    when: () => awake() && starred() && hzAt === 0,
    broke: () => {
      if (has(L6_FLAG.loose)) return;
      void wait(1.1).then(() => {
        if (!starred() || has(L6_FLAG.loose)) return;
        loosen();
        void wait(1.4).then(() => hzAt === 0 && awake() && say(CAP_SAY, 5));
      });
    },
  });

  // =====================================================================
  //  小铜架、阳燧、炉子
  // =====================================================================
  let stand = readStand(state.get(L6_SAVE.stand, 0));
  let dwell = 0;
  let smoke = 0;
  /** 离光缩成一点还差多少 */
  const off = () => Math.abs(stand - FOCUS);
  const sFar = Q(STAND_FAR.x, STAND_Y, STAND_FAR.z);
  const sDir = STAND_NEAR.clone().sub(STAND_FAR);
  const sLen = sDir.length();
  sDir.normalize();
  let s0 = 0;
  let slid = 0;
  /** 光斑眼下是哪一段：换了一段，字幕当场跟着换 */
  let step: FocusStep | null = null;
  const sayFocus = () => say(FOCUS_SAY[(step = focusStep(stand))], 4);
  const setStand = (v: number) => {
    stand = v;
    lu.setStand(v);
  };
  gap('lu6', {
    part: 'sui6', hit: lu.ringHit, views: ['lu6'], model: lu.sui,
    miss: '小铜架坐在一条槽里，上头一只空圆圈，朝着西窗的日光。',
    fit: async () => {
      const at = lu.sui.position.clone();
      lu.sui.visible = true;
      await tween(0.45, (k) => lu.sui.position.set(at.x, at.y, at.z + 0.55 * (1 - k)), ease.stiff);
      sfx.click(1);
      sfx.bell(1660, 0.05, 0, 0.8);
      await wait(0.15);
      await tween(0.9, (k) => lu.setBeam(k), ease.out);
      step = focusStep(stand);
      say(`日光折进了炉膛。${FOCUS_SAY[step]}`, 5);
    },
  });
  // 透光镜往圆圈上放：它是平的，聚不了光。物品栏里点它照旧是拿到眼前细看；拖到圆圈、铜架上松手，说一句
  let peeked = false;
  let bare = false;
  const upAt = new THREE.Vector2();
  const caster = new THREE.Raycaster();
  window.addEventListener('pointerup', (e) => upAt.set(e.clientX, e.clientY), true);
  const flat = () => {
    sfx.deny();
    say('这面镜子是平的，聚不了光。圆圈还空着。', 4.5);
  };
  const lensReader = () => {
    const el = stage.canvas;
    const box = el.getBoundingClientRect();
    if (document.elementFromPoint(upAt.x, upAt.y) === el) {
      caster.setFromCamera(new THREE.Vector2(((upAt.x - box.left) / box.width) * 2 - 1, 1 - ((upAt.y - box.top) / box.height) * 2), stage.camera);
      if (caster.intersectObjects([lu.ringHit, lu.standHit]).length) {
        env.go('lu6');
        return flat();
      }
    } else peeked = rig.current.id === 'lu6';
    inv.examine('lens');
  };
  {
    // 刚看过透光镜、或者正举着它，就来点圆圈：也是想拿它试
    const ia = iaOf(lu.ringHit);
    const click = ia.onClick!;
    ia.onClick = (c) => {
      if (!has(fixed('sui6')) && inv.held !== 'sui6' && (peeked || ctx.lensOn)) {
        peeked = false;
        return flat();
      }
      click(c);
    };
  }
  const parked = giveOf({
    name: '小铜架',
    enabled: awake,
    set: (v) => lu.setStand(stand + 0.03 * v),
    why: () => say(starred() ? '炉子已经着过了，铜架不用再推。' : '炉火熄了，铜架留在光聚成一点的地方。', 3.5),
  });
  input.add(lu.standHit, {
    name: '小铜架',
    views: ['hall6'],
    enabled: awake,
    cursor: 'grab',
    onDragStart: (c) => (s0 = paramAlong(c.ray, sFar, sDir) / sLen - stand),
    onDrag: (c) => {
      if (busy.on) return;
      if (has(L6_FLAG.fire)) return parked.onDrag!(c);
      const v = clamp(paramAlong(c.ray, sFar, sDir) / sLen - s0, 0, 1);
      slid += Math.abs(v - stand);
      if (slid > 0.06) {
        slid = 0;
        sfx.slide(0.1, 0.35);
      }
      setStand(v);
      if (has(fixed('sui6')) && focusStep(v) !== step && focusStep(v) !== 'dot') sayFocus();
    },
    onDragEnd: (c) => {
      if (busy.on) return;
      if (has(L6_FLAG.fire)) return parked.onDragEnd!(c);
      if (c.click) return;
      state.set(L6_SAVE.stand, stand);
      if (!has(fixed('sui6'))) once('stand', '小铜架在槽里推得动。圆圈还空着，光穿过去，落在地上。', 5);
      else if (off() > FOCUS_TOL) sayFocus();
    },
    // 圆圈空着的时候，点架子哪儿都算点那只圈
    onClick: (c) => (has(L6_FLAG.fire) ? parked.onClick!(c) : has(fixed('sui6')) ? say(`铜架坐在一条槽里，推得动。${FOCUS_SAY[focusStep(stand)]}`, 4.5) : iaOf(lu.ringHit).onClick!(c)),
  });
  nearFirst(env, lu.standHit, 'lu6');
  addRemark(env, '小炉', ['lu6'], lu.stoveHit, '炉门开着，里头搁着一团火绒，几根细柴。没有火。');
  dragIsClick(lu.stoveHit);
  // 叶轮和鼓身是一根轴上的：推叶子，鼓身也跟着转
  const wheelHit = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R + 0.1, WHEEL_R + 0.1, 0.86, 40), padMat());
  wheelHit.position.y = WHEEL_Y + 0.12;
  qi.root.add(wheelHit);
  spin.bind(input, wheelHit, {
    name: '叶轮',
    views: ['hall6'],
    enabled: awake,
    onClick: () => {
      if (rig.current.id !== 'lu6') return env.go('lu6');
      sfx.tick();
      say(has(fixed('ye6')) ? '叶轮摆平了，正对着底下的炉口。' : '叶轮连着上头的鼓身。它歪着，擦着炉沿。', 4);
    },
  });
  {
    // 手里有铜叶：点叶轮哪儿都算点豁口，连轮毂一起
    const ia = iaOf(wheelHit);
    const click = ia.onClick!;
    ia.onClick = (c) => (rig.current.id === 'lu6' && active() && !has(fixed('ye6')) && inv.has('ye6') ? iaOf(gu.notchHit).onClick!(c) : click(c));
  }
  // 空位在会动的东西身上：按住空位拖，和拖那件东西一样
  for (const [gap, body] of [[lu.ringHit, lu.standHit], [gu.holeHit, gu.wallHit], [gu.notchHit, wheelHit]]) {
    const { onDragStart, onDrag, onDragEnd } = iaOf(body);
    Object.assign(iaOf(gap), { onDragStart, onDrag, onDragEnd });
  }
  // 空铜套：拉开那支空杆，松手它落个空
  Object.assign(iaOf(sockHit), {
    onDrag: (c: DragCtx) => gan.raise(MUTE, 0, 1 + 1.6 * reachOf(c)),
    onDragEnd: (c: DragCtx) => {
      if (c.click) return;
      said.add('bare');
      gan.tap(MUTE);
      say('一根杆、一只空铜套：这口钟前头的槌不见了。', 4);
    },
  });
  // 空钩：拨得晃，晃几下又停住
  Object.assign(iaOf(rack.hookZone), {
    onDrag: (c: DragCtx) => rack.pull(7, 2.4 * reachOf(c) * clamp(c.totalDx / 40, -1, 1), 0),
    onDragEnd: (c: DragCtx) => {
      rack.letGo(7);
      if (!c.click) say('一只空钩，正对着的那支槌也打不着东西。', 4);
    },
  });

  // 站在远处、手里正拿着零件，点它的空位：走到跟前去，零件还在手里，再点一下就装上
  for (const [part, hit, view, k] of [
    ['ye6', gu.notchHit, 'lu6', 1.4],
    ['qing6', rack.hookZone, 'gou6', 1.3],
    ['ding6', gu.holeHit, 'gu6', 1.4],
    ['chui6', sockHit, 'sheng6', 2.4],
    ['sui6', lu.ringHit, 'lu6', 1.5],
  ] as const) {
    const near = twin(hit, k);
    input.add(near, {
      name: `${GAP_NAME[part]}（远处）`,
      views: ['hall6'],
      enabled: () => rig.current.id === 'hall6' && active() && !busy.on && inv.held === part && !has(fixed(part)),
      cursor: 'zoom-in',
      onClick: () => env.go(view),
    });
  }

  const show = setupFinale(env, {
    qi, lu, spin, soft, jade,
    hum: () => rack.hum(true),
    setHour: (k) => {
      st.setHour(k);
      lu.setDay(1 - k);
    },
    end: async () => {
      carry();
      const pick = await closing(ctx, 6, '留在钟架前');
      input.locked = false;
      busy.on = false;
      hud.setEnded(nextChapter(ctx, 7));
      // 读档重演也在结局返回以后解锁。切场完成以前不把锁提前交回去。
      if (pick === 'next') await ctx.startL7?.();
    },
  });
  /** 灰星连成了：手交还给玩家 */
  const handOver = () => {
    input.locked = false;
    busy.on = false;
    nudge(9);
  };
  const ignite = async () => {
    busy.on = true;
    input.locked = true;
    state.batch(() => {
      state.set(L6_SAVE.stand, FOCUS);
      state.set(L6_FLAG.fire);
    });
    const from = stand;
    await tween(0.3, (k) => setStand(from + (FOCUS - from) * k), ease.out);
    await show.play({ again: false });
    handOver();
  };

  // 师父的铜管：结局后点它拿到眼前看（不进物品栏，放下就回到案心）
  input.add(padBox(0.9, 2.6, 0.9, [0, 1.35, 0], qi.huangzhong), {
    name: '黄钟管',
    views: ['hall6'],
    enabled: () => started() && !has('l7_start') && has(L6_FLAG.finale) && !inv.isExamining,
    cursor: 'pointer',
    onClick: () => inv.examine(L6_ITEM.huangzhong),
  });

  // =====================================================================
  //  每帧
  // =====================================================================
  stage.onUpdate((dt) => {
    const on = started();
    for (const o of all) o.visible = on;
    if (!on) return;
    if (bare !== (active() && !has(fixed('sui6')))) {
      bare = !bare;
      if (bare) inv.readers.set('lens', lensReader);
      else inv.readers.delete('lens');
    }
    dull = Math.max(0, dull - dt);
    gu.torn.visible = !gu.ye.visible;
    spin.update(dt);
    gan.wide = playing() ? 2.1 : 1;
    gan.update(dt);
    rack.update(dt);
    traceOn(dt);
    qi.update(dt);
    lu.update(dt);
    xin.update(dt);
    // 叶轮擦着炉沿：跟着一抖一抖
    scraped = Math.max(0, scraped - dt);
    if (sag) gu.setSag(1, 0.012 * Math.sin(scraped * 90) * (scraped / 0.25));
    // 小门跟着鼓身开合
    if (linger > 0 && !inv.isExamining) linger -= dt;
    const to = doorOpen() ? 1 : ajar;
    if (door !== to) {
      const was = door;
      // 开得利落；里头空了，自己慢慢合上
      door = to > door ? door + (to - door) * (1 - Math.exp(-dt * 7)) : Math.max(to, door - dt * (has(got('chui6')) ? 0.55 : 1.8));
      if (Math.abs(to - door) < 0.004) door = to;
      if (!to && was > 0.03 && door <= 0.03) sfx.click(0.5);
      gu.setDoor(door);
      gu.niche.visible = door > 0.02;
    }
    if (lift.to !== lift.at) {
      lift.at += (lift.to - lift.at) * (1 - Math.exp(-dt * 5));
      if (Math.abs(lift.to - lift.at) < 5e-4) lift.at = lift.to;
      layCap();
    }
    // 光快缩成一点了，火绒先冒烟，越近越浓；缩成一点，停上一会儿就着
    const lit = active() && !busy.on && has(fixed('sui6'));
    if (lit && off() < SMOKE_TOL) {
      smoke += dt * (3 + 11 * (1 - off() / SMOKE_TOL));
      if (smoke > 1) {
        smoke = 0;
        qi.emit(lu.tinder, 9, 0.26 + 0.14 * (1 - off() / SMOKE_TOL));
      }
    }
    if (lit && off() < FOCUS_TOL) {
      dwell += dt;
      if (dwell > 0.55) {
        dwell = 0;
        void ignite();
      }
    } else dwell = 0;
    for (const b of rack.bells)
      for (const g of b.glows) {
        const m = g.material as THREE.MeshBasicMaterial;
        const v = (glowTo.get(g) ?? 0) * 0.22;
        m.opacity += (v - m.opacity) * (1 - Math.exp(-dt * 12));
        g.visible = m.opacity > 0.004;
      }
  });

  // =====================================================================
  //  进关、读档
  // =====================================================================
  /** 物品栏照 flag 重排：透光镜 + 拿到了还没装上的零件（前面的关在读档时会按它们的清单筛，这里按 flag 补回来） */
  const carry = () => {
    const items = state.items.filter((i) => L6_KEEP.includes(i));
    if (active()) items.push(...PARTS.filter((p) => has(got(p)) && !has(fixed(p))));
    state.items = items;
    state.save();
    inv.drop();
    inv.refresh();
  };
  const begin = () => {
    st.setOn(1);
    // 午后：书斋其余地方照旧沉暗，烛不点；光只从西窗来
    const m = room.mood;
    m.key = 0.16;
    m.fill = 0.22;
    m.hemi = 0.42;
    m.env = 0.42;
    m.moon = 0.02;
    m.candle = 0.25;
    m.dust = 1.5;
    m.wall.setRGB(1.1, 0.94, 0.78);
    room.applyMood();
    stage.grade.uniforms.uWarm.value = 0.3;
    stage.grade.uniforms.uVignette.value = 1;
    stage.grade.uniforms.uLensMask.value = 0;
    // 午后的曝光（G5 关口：玩家机位平均只有第一关一半亮，第一关是夜里）：灯的比例不动——斜阳最亮、角落最暗——只把整张抬上去。
    // 全局的设置：第七关开局要按自己的时辰设回（交接契约见 DESIGN）
    stage.renderer.toneMappingExposure = L6_EXPOSURE;
  };
  /** 只看 flag 和存值，落到该在的样子 */
  const restore = () => {
    const done = has(L6_FLAG.finale);
    const late = done || has(L6_FLAG.fire);
    hooks = readHooks(state.get(L6_SAVE.hooks, null));
    gan.setHooks(hooks);
    spin.set(late ? 0 : readTurn(state.get(L6_SAVE.turn, 0), has(fixed('ye6')), hooks));
    rang = readRang(state.get(L6_SAVE.rang, 0));
    lift.at = lift.to = liftOfRang();
    xin.setLift(lift.at);
    setStand(readStand(state.get(L6_SAVE.stand, 0)));
    lu.setBeam(has(fixed('sui6')) && !done && !has(L6_FLAG.star) ? 1 : 0);
    lu.setFire(0);
    const star = has(L6_FLAG.star);
    lu.setDay(!started() || done ? 0 : star ? 1 - STAR_HOUR : 1);
    st.setHour(done ? 1 : star ? STAR_HOUR : 0);
    sag = has(fixed('ye6')) ? 0 : 1;
    gu.setSag(sag);
    const out = has(L6_FLAG.cloth);
    bu.setPull(out ? 1 : 0);
    bu.setFall(out ? 1 : 0);
    ye.visible = out && !has(got('ye6'));
    poseYe(out ? 1 : 0);
    HORN.forEach((f, i) => rack.shou.setHorn(i, has(f) ? 1 : 0));
    rack.shou.setJaw(pried() ? 1 : has(HORN[0]) || has(HORN[1]) ? 0.1 : 0);
    placeQing(has(fixed('qing6')) ? 'hook' : has(got('qing6')) ? 'none' : 'mouth');
    qi.empty(QING_LU, has(fixed('qing6')) && !done);
    tubeDing.visible = has(fixed('qing6')) && !has(got('ding6'));
    gu.ding.visible = has(fixed('ding6'));
    gu.ye.visible = has(fixed('ye6'));
    chuiOn.visible = has(fixed('chui6'));
    lu.sui.visible = has(fixed('sui6'));
    xin.sui.visible = !has(got('sui6'));
    door = doorOpen() ? 1 : 0;
    gu.setDoor(door);
    gu.niche.visible = door > 0.02;
    gu.chui.visible = !has(got('chui6'));
    qi.setHz(done ? 1 : 0, star && !done && has(L6_FLAG.loose) ? CAP_LOOSE : 0);
    if (!star) layCap();
    qi.shine(done ? STAR_DIM : STAR_BRIGHT);
    qi.setStar(star);
    qi.probe(star && !done);
  };
  nowOf = () => ({ hooks, turn: spin.turn, rang, stand });

  ctx.startL6 = passage(ctx, 6, 'hall6', () => {
    ctx.l4?.dormant();
    begin();
    carry();
    restore();
  }, () => {
    sfx.bell(freqOf(QING_LU) / 2, 0.07, 0.2, 4.5);
    // 叶轮蹭着炉沿晃了一下，又停住：它本来是会动的
    void wait(0.9).then(() => active() && !has(fixed('ye6')) && rub(0.4));
  });

  // 按画面宽窄退远：横屏窄一点（4:3 平板）总览退一点；竖屏装不下这么宽的一架，每处退远多少、往哪边挪，一处一处配过
  const TALL: Record<string, [k: number, dx?: number, dy?: number]> = {
    jade6: [1.4], kou6: [1.3], shou6: [1.35], gou6: [1.35], sheng6: [2.1, -0.8, -1], gu6: [1.5], lu6: [1.6, -0.7, -0.5], an6: [1.45], star6: [1.35],
  };
  // 两个全景：窄屏里站到左前方斜着看。钟架斜过去就收窄了，整件机器能占到画高的一半以上
  const FAR = ['hall6', 'zou6'];
  const SLANT = { yaw: -0.72, pitch: 0.5, dist: 31, target: R(-2.5, 5.4, 4.3) };
  const base6 = new Map<string, { dist: number; distMax: number; pitch: number; yaw: number; target: THREE.Vector3 }>();
  const fitViews = () => {
    const a = window.innerWidth / window.innerHeight;
    const tall = a < 0.85;
    for (const id of [...FAR, ...Object.keys(TALL)]) {
      const [k, dx = 0, dy = 0] = TALL[id] ?? [1];
      const v = rig.views.get(id)!;
      if (!base6.has(id)) base6.set(id, { dist: v.dist, distMax: v.distMax!, pitch: v.pitch, yaw: v.yaw, target: v.target.clone() });
      const b = base6.get(id)!;
      const far = FAR.includes(id);
      const q = tall ? (far ? SLANT.dist / b.dist : k) : far && a < 1.5 ? 1.5 / a : 1;
      v.dist = b.dist * q;
      v.distMax = b.distMax * q;
      v.target.copy(tall && far ? SLANT.target : b.target);
      if (tall && !far) v.target.add(V(dx, dy, 0));
      if (far) [v.yaw, v.pitch] = tall ? [SLANT.yaw, SLANT.pitch] : [b.yaw, b.pitch];
      rig.refit(v);
    }
  };
  fitViews();
  window.addEventListener('resize', fitViews);

  restore();
  if (started()) {
    // 前面的关读档时会摆出它们的结局、按它们的清单筛物品栏：第六关开始以后统统收掉
    ctx.l4?.dormant();
    hud.clearEnded();
    begin();
    if (!has('l7_start')) carry();
  }
  if (has(L6_FLAG.finale)) {
    if (!has('l7_start')) {
      hud.setChrome(false);
      rig.snap('zou6');
      hud.setEnded(nextChapter(ctx, 7));
    }
    qi.hzLight(1);
  } else if (starred()) {
    // 灰星连成了、铜钮还没动：回来时星还亮着
    qi.hzLight(0);
    const settle = () => {
      if (input.locked) return void setTimeout(settle, 200);
      rig.snap('star6');
      nudge(3);
    };
    setTimeout(settle, 0);
  } else if (has(L6_FLAG.fire)) {
    // 结局演到一半关了页面（炉子着了、结局 flag 还没落）：续启以后从火起来那一刻再演一遍。
    // 等标题页过去、主程序放开输入再演（主程序建完各关以后先锁住输入，续启或 ?play 时放开）
    rig.snap('lu6');
    busy.on = true;
    qi.hzLight(0);
    const replay = () => {
      if (input.locked) return void setTimeout(replay, 200);
      input.locked = true;
      rig.snap('lu6');
      setTimeout(() => void show.play({ again: true }).then(handOver), 800);
    };
    setTimeout(replay, 0);
  }

  ctx.l6 = {
    dormant() {
      busy.on = true;
      lu.setDay(0);
      lu.setBeam(0);
      lu.setFire(0);
      // 接手斜阳的第七关有自己的轮廓光。收掉这里朝整间屋投射的冷补光。
      st.kick.intensity = 0;
      st.sky.intensity = 0;
      st.kick.visible = st.sky.visible = false;
    },
    // 第八关夜里关掉本关午后那几盏灯（斜阳、光柱不碰，归第八关管）：只由第八关在 l8_start 以后调（主 session 2026-12-10 准的，只加不改）
    night8() {
      st.night8();
    },
    strike(l: number, side = false) {
      const i = [0, 1, 2, 3, 4, 5].find((k) => toneOf(`${side ? 'c' : 'z'}${k}` as Src) === l);
      if (i !== undefined) {
        gan.bounce(i, side ? 2 : 0);
        ring(i, side ? 2 : 0);
      } else if (l === QING_LU && has(fixed('qing6'))) {
        gan.bounce(JADE);
        ring(JADE);
      } else qi.puff(l);
    },
    puff(l: number) {
      qi.puff(l);
    },
    qing(long = false) {
      // 磬自己嗡一声（第七关「心回」、合奏用）：不落槌；磬挂着才响，林钟管同声飞灰
      if (has(fixed('qing6'))) {
        sfx.bell(freqOf(QING_LU), long ? 0.1 : 0.07, 0.12, long ? 3.2 : 1.8);
        sfx.bell(freqOf(QING_LU) * 3.01, 0.02, 0.12, long ? 1.4 : 0.8);
        rack.hum(long);
      }
      qi.puff(QING_LU, long ? 1 : 0.8);
    },
    // 斜阳只有一个：第六关建、演到未末；第七关开局接过去调到申时，从此归第七关管（主 session 2026-12-09 定）。
    // 第六关之后只在读档时摆一次（begin：未末），第七关在它后面建，读档时要再设一次
    sun() {
      sunRoom(st.sun);
      return { light: st.sun, shaft: st.shaft };
    },
    // 师父铜管那束光（0 … 1，就是 qi.hzLight）：第七关开局压到弱值，之后归第七关管；第六关只在读档时摆回 1
    hz(k: number) {
      qi.hzLight(Math.min(1, Math.max(0, k)));
    },
  };
  // 夜里到它跟前：钟架前一盏、鼓身前一盏
  const night = [new THREE.PointLight(0xffc890, 0, 18, 2), new THREE.PointLight(0xffb878, 0, 11, 2)];
  night[0].position.copy(R(-5.4, 7.8, 7.6));
  night[1].position.copy(Q(-2.6, 5.0, 6.0));
  for (const l of night) {
    l.visible = false;
    scene.add(l);
  }
  ctx.relics[6] = relic6(env, {
    xin, qi, lu, spin,
    bells: rack.bells.map((b) => [...b.zones, ...b.upper]),
    strike: (k) => (gan.bounce(k, 0), void ring(k, 0)),
    lamp: (k) => night.forEach((l, i) => ((l.visible = k > 0.01), (l.intensity = [230, 40][i] * k))),
    view: { target: R(0.2, 4.6, 4.4), yaw: -0.1, pitch: 0.3, dist: 20 },
    near: { target: Q(0, QI_H + 0.9, 0.2), yaw: 0, pitch: 0.42, dist: 6.4 },
  });
  // 验收用的把手（只在开发版）
  if (import.meta.env.DEV) (window as unknown as { __l6: unknown }).__l6 = { rack, qi, gu, lu, gan, spin, st };
}
