import * as THREE from 'three';
import { rayOnPlane, type Interactable } from '../../engine/interact';
import { clamp, ease, tween, wait } from '../../engine/tween';
import { Stream } from '../../engine/water';
import { instrument } from '../../ui/instrument';
import { makePickup } from '../box';
import { buildEwer, EWER_TIP } from '../items';
import { twistGlyph } from '../mats';
import { addPickup, addRemark, behindDragon, hidden, padAt, padBox, turnHand, walkTo, type L2Env } from './env2';
import { got, isLevel, L2_FLAG, L2_SAVE, readScrews, SCREW_MAX, SCREW_NAME, SCREW_START, twistScrew } from './logic';
import { buildBing2 } from './parts2';
import { PILLAR, PLUMB, SCREW_DIR } from './size2';

const QUARTER = Math.PI / 2;

/**
 * 水趺：水壶、注水、四根螺柱调平；当中立柱的小圆门前垂着一只铅坠，底下的盘面上开着一只金眼。
 * 歪着，坠尖对不上那只眼；平了，它正好落进去，门扣松开，柱子里头立着曲柄。
 */
export function setupBase(env: L2Env) {
  const { ctx, has, active, busy, arm } = env;
  const { state, input, hud, sfx, rig, stage, inv, mats } = ctx;
  const { stand } = arm;
  const cam = stage.camera;
  const h = readScrews(state.get(L2_SAVE.screws, null), has(L2_FLAG.level));
  const disp = [...h];
  let wet = has(L2_FLAG.water) ? 1 : 0;
  const DRY = '十字槽是干的，四枚红浮标沉在槽底。槽沿刻着「注水取平」。';

  // ---------- 案角的水壶 ----------
  const ewer = buildEwer(mats);
  ewer.position.set(-2.35, 0, 2.35);
  ewer.rotation.y = 0.55;
  arm.root.add(ewer);
  // 整只壶都点得着：腹、颈、嘴、提梁
  const ewerPad = padBox(1.0, 1.16, 0.8, [0.04, 0.55, 0], ewer);
  makePickup(ctx, ewer, 'ewer', { name: '水壶', views: ['armil', 'armilBase', 'armilDoor'], enabled: () => active() && !busy.on });
  // 隔着龙的身子点不着它
  const ewerIa = ewer.userData.ia as Interactable | undefined;
  if (ewerIa) ewerIa.visibleAt = (ray, d) => !behindDragon(env, ray, d);
  /** 这一点上看见的是水壶：螺柄、水槽放宽的点区都让给它 */
  const onEwer = (ray: THREE.Ray): boolean => {
    if (!ewer.visible || has('got_ewer')) return false;
    const d = padAt(ewerPad, ray);
    return d < Infinity && !behindDragon(env, ray, d);
  };
  const pourG = new THREE.Group();
  const pourer = buildEwer(mats);
  pourG.add(pourer);
  const stream = new Stream(0.02);
  pourG.add(stream.group);
  pourG.visible = false;
  stand.base.add(pourG);

  /** 水壶悬到离镜头最近的那一道槽上，倾过去，水顺着槽漫开 */
  const pour = async () => {
    const toCam = stand.base.worldToLocal(cam.position.clone()).setY(0).normalize();
    let best = 0;
    SCREW_DIR.forEach(([dx, dz], i) => {
      if (dx * toCam.x + dz * toCam.z > SCREW_DIR[best][0] * toCam.x + SCREW_DIR[best][1] * toCam.z) best = i;
    });
    const [dx, dz] = SCREW_DIR[best];
    pourG.position.set(dx * 2.55, 1.35, dz * 2.55);
    // 壶嘴（模型的 +X）朝中柱
    pourG.rotation.y = Math.atan2(dz, -dx);
    pourer.rotation.z = 0;
    stream.head = stream.tail = 0;
    stream.tick(0);
    pourG.visible = true;
    const TILT = 0.95;
    const tip = new THREE.Vector3();
    const place = (k: number) => {
      pourer.rotation.z = -TILT * k;
      tip.copy(EWER_TIP).applyAxisAngle(new THREE.Vector3(0, 0, 1), -TILT * k);
    };
    await tween(0.35, (k) => pourG.scale.setScalar(0.4 + 0.6 * k), ease.out);
    await tween(0.6, place, ease.inOutSine);
    // 水从壶嘴带着一点往前的劲儿出来，弯一下，直落进槽里；头先到，槽里的水才开始涨
    const drop = pourG.position.y + tip.y - 0.37;
    stream.path([tip.clone(), tip.clone().add(new THREE.Vector3(0.05, -0.02, 0)), tip.clone().add(new THREE.Vector3(0.1, -0.16, 0)), tip.clone().add(new THREE.Vector3(0.12, -drop, 0))]);
    let now = 0;
    const run = (sec: number, fn: (k: number) => void, e?: (k: number) => number) => {
      const from = now;
      return tween(sec, (k) => {
        now = from + k * sec;
        stream.tick(now);
        fn(e ? e(k) : k);
      });
    };
    for (let i = 0; i < 6; i++) sfx.pluck(900 + ((i * 173) % 500), 0.12, i * 0.28);
    await run(0.22, (k) => (stream.head = k * k));
    stream.head = 1;
    stand.ripple.still(2.4);
    await run(2.0, (k) => (wet = k), ease.inOutSine);
    await run(0.2, (k) => (stream.tail = k * k));
    stream.tail = 1;
    stream.tick(now);
    void tween(3, (k) => stand.ripple.still(2.4 - 2.1 * k), ease.out);
    await tween(0.45, (k) => place(1 - k), ease.inOutSine);
    await tween(0.3, (k) => pourG.scale.setScalar(1 - 0.6 * k), ease.in);
    pourG.visible = false;
  };
  const tryPour = () => {
    if (!inv.has('ewer')) {
      sfx.deny();
      return hud.say(DRY, 5);
    }
    if (!inv.held) {
      sfx.tick(0.6);
      return hud.say('要拿东西试，先在右侧点它，再点这里。', 3.5);
    }
    if (!inv.use('ewer')) return;
    state.set(L2_FLAG.water);
    busy.on = true;
    void pour().then(() => {
      busy.on = false;
      if (isLevel(h)) void level();
      else hud.say('浮标漂起来了，都往高的一头跑。', 5);
    });
  };
  input.add(stand.base, {
    name: '十字水槽',
    views: ['armilBase'],
    enabled: () => active() && !has(L2_FLAG.water) && !busy.on,
    visibleAt: (ray) => !onEwer(ray),
    onClick: tryPour,
  });

  // =====================================================================
  //  螺柱
  // =====================================================================
  let toldFloat = has(L2_FLAG.level);
  let toldGrab = -1e9;
  /** 南北、东西两道里已经平了几道（平一道响一声） */
  const flat = () => (h[0] === h[2] ? 1 : 0) + (h[1] === h[3] ? 1 : 0);
  const stuck = () => {
    sfx.deny();
    hud.say('这一柱拧到头了。', 3);
  };
  /** 第 i 根螺柱落到差 d 格的地方，记下来 */
  const turn = (i: number, d: number): void => {
    if (has(L2_FLAG.level)) return;
    const t = twistScrew(h, i, d);
    if (!t) return stuck();
    const before = flat();
    h[i] = t[i];
    state.set(L2_SAVE.screws, [...h]);
    if (!has(L2_FLAG.water)) return;
    if (isLevel(h)) void level();
    else if (flat() > before) {
      sfx.bell(880, 0.1, 0, 2);
      hud.say('这一道平了，两头的浮标都停在金线上。还有一道。', 4);
    } else if (!toldFloat) {
      toldFloat = true;
      hud.say(d < 0 ? '浮标跟着动了：这头一拧低，它就往另一头退。' : '浮标跟着动了：这头一升高，它就往这头来。', 5);
    }
  };
  // 拧：按住螺柱，绕着它画圈，一直跟着手。逆时针升，顺时针降，四分之一圈一格；松手落到最近的一格
  const hand = turnHand(cam);
  /** 手里这一柱：从几格拧起、眼下拧到几格（带小数）、响过第几格 */
  let from = 0;
  let live = 0;
  let notch = 0;
  const rot = h.map((v) => v * QUARTER);
  /** 平了以后柱头锁死：硬拧，横把抖一抖 */
  const jar = [0, 0, 0, 0];
  let toldLock = -99;
  const locked = (i: number) => {
    sfx.clunk(0.35);
    void tween(0.5, (k) => (jar[i] = 0.09 * Math.sin(k * Math.PI * 6) * (1 - k) ** 1.6));
    if (stage.time - toldLock < 8) return;
    toldLock = stage.time;
    hud.say('仪器已经平了，这一柱锁住了，拧不动。', 3.5);
  };
  let grabbed = -1;
  let adjusting = -1;
  const adjust = instrument(ctx, 'screw-trim', () => active() && rig.current.id === 'armilBase' && adjusting >= 0 && !has(L2_FLAG.level));
  adjust.watch(() => adjust.show(SCREW_NAME[adjusting] + '柱'));
  const fine = (d: number) => {
    if (grabbed >= 0) return;
    sfx.gear(0.7);
    turn(adjusting, d);
  };
  adjust.button('↶ 升', () => fine(1));
  adjust.button('↷ 降', () => fine(-1));
  adjust.button('收起', () => (adjusting = -1));
  rig.onChange.push(() => (adjusting = -1));
  // 钮顶一圈带箭头的弧：告诉人这东西是转的；跟着旋钮一起转
  const twistTex = twistGlyph();
  const twistMats = stand.screws.map((sc) => {
    const m = new THREE.MeshBasicMaterial({ map: twistTex, color: 0xffd88a, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), m);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.2;
    ring.renderOrder = 4;
    ring.userData.fx = true;
    (sc.userData.knob as THREE.Group).add(ring);
    return { m, ring };
  });
  stand.screws.forEach((sc, i) => {
    let path = 0;
    let told = false;
    /** 隔着龙按到的、已经锁死的：这一笔还是转着看 */
    let idle = '';
    const bar = padBox(1.0, 0.3, 0.56, [0, 0.05, 0], sc.userData.knob as THREE.Group);
    const afar = () => rig.current.id === 'armil';
    input.add(sc, {
      name: `「${SCREW_NAME[i]}」头的螺柱`,
      views: ['armil'],
      cursor: 'grab',
      get fallback() {
        return afar() || has(L2_FLAG.level);
      },
      enabled: () => active() && !busy.on && (afar() || rig.current.id === 'armilBase' || (!has(L2_FLAG.level) && rig.current.id === 'armilDoor')),
      // 水壶挨着它：点的是壶，就不是柱
      visibleAt: (ray) => padAt(bar, ray) < Infinity || !onEwer(ray),
      onDragStart: (c) => {
        idle = afar() && hidden(env, c) ? 'behind' : has(L2_FLAG.level) ? 'locked' : '';
        if (idle) return;
        hand.start(c, sc);
        grabbed = i;
        from = live = notch = h[i];
        path = 0;
        told = false;
        // 细调的那排小钮跟着换成手里这一柱
        if (adjusting >= 0) adjusting = i;
      },
      onDrag: (c) => {
        if (idle) {
          rig.orbit(c.dx, c.dy);
          if (idle === 'locked') locked(i);
          idle = 'done';
          return;
        }
        if (grabbed !== i) return;
        path += Math.hypot(c.dx, c.dy);
        const v = from - hand.feed(c) / QUARTER;
        // 到头了还能再压过去一点点；往回拧立刻就松
        live = clamp(v, -0.14, SCREW_MAX + 0.14);
        from += live - v;
        if (live !== v && !told) {
          told = true;
          stuck();
        }
        const n = clamp(Math.round(live), 0, SCREW_MAX);
        if (n === notch) return;
        notch = n;
        told = false;
        sfx.gear(0.7);
      },
      onDragEnd: (c) => {
        if (grabbed !== i) return;
        grabbed = -1;
        if (c.click) return;
        if (notch !== h[i]) return turn(i, notch - h[i]);
        if (c.cancelled || told || path < 24) return;
        if (afar()) return hud.say('不到一格，又弹回来了。绕着它多拧一些。', 4);
        adjusting = i;
        toldGrab = stage.time;
        hud.say('不到一格，又弹回来了。绕着它多拧一些，或者点「升」「降」。', 5);
      },
      onClick: (c) => {
        grabbed = -1;
        if (afar()) return void (walkTo(env, c) || rig.go('armilBase'));
        if (has(L2_FLAG.level)) return locked(i);
        // 螺柱的抓取面盖住了大半段槽：拿着水壶点槽，就是往槽里倒水
        if (!has(L2_FLAG.water) && inv.held === 'ewer') return tryPour();
        adjusting = i;
        if (stage.time - toldGrab > 5) {
          toldGrab = stage.time;
          hud.say(has(L2_FLAG.water) ? '绕着它画圈拧，或者点「升」「降」。' : '按住它画圈能拧。槽里没有水，看不出哪头高。', 4);
        }
      },
    });
  });

  // =====================================================================
  //  铅坠：一只两个方向都能摆的摆锤，总朝着地。坠尖底下的盘面上有一只金眼
  // =====================================================================
  const doorOpen = () => has(L2_FLAG.level);
  let door = doorOpen() ? 1 : 0;
  stand.pillar.setDoor(door);
  /** 坠尖落进金眼里多少 */
  let sunk = door;
  stand.setPlumb(sunk);
  /** 摆角：绕 x（朝门）、绕 z（朝两边），和它们的快慢 */
  const sw = { x: 0, z: 0, vx: 0, vz: 0 };
  let holding = false;
  /** 朝门摆到这儿就磕在柱子上了（弧度） */
  const TOUCH = (Math.abs(PLUMB.z) - PILLAR.r - 0.03 - PLUMB.r) / PLUMB.len;
  const rest = () => {
    // 立柱歪过去多少，铅坠就反着偏多少
    const q = arm.tilt.rotation;
    return { x: -q.x, z: -q.z };
  };
  /** 调平以后让它快些定下来 */
  let calm = 0;
  let struck = -9;
  const plumbStep = (dt: number) => {
    const r = rest();
    if (!holding) {
      const W2 = 11;
      const DAMP = 0.75 + 3.2 * calm + 40 * sunk;
      const n = Math.max(1, Math.ceil(dt / 0.012));
      for (let i = 0; i < n; i++) {
        const d = dt / n;
        sw.vx += (-W2 * Math.sin(sw.x - r.x) - DAMP * sw.vx) * d;
        sw.vz += (-W2 * Math.sin(sw.z - r.z) - DAMP * sw.vz) * d;
        sw.x += sw.vx * d;
        sw.z += sw.vz * d;
        if (Math.abs(sw.z) < 0.2 && -sw.x > TOUCH && sw.vx < 0) {
          const hit = Math.abs(sw.vx);
          sw.x = -TOUCH;
          sw.vx = hit > 0.12 ? hit * 0.32 : 0;
          if (hit > 0.18 && stage.time - struck > 0.12) {
            struck = stage.time;
            sfx.tick(Math.min(0.9, hit * 0.8));
          }
        }
      }
    }
    stand.plumb.rotation.set(sw.x, 0, sw.z);
  };
  const plumbPad = padBox(0.24, 0.62, 0.24, [0, -PLUMB.len + 0.02, 0], stand.plumb);
  let toldPlumb = false;
  const _p = new THREE.Vector3();
  const _n = new THREE.Vector3();
  input.add(plumbPad, {
    name: '铅坠',
    views: ['armilDoor'],
    cursor: 'grab',
    // 门开着、曲柄还在里头：让开，别挡着手
    enabled: () => active() && !busy.on && (!doorOpen() || has(got('bing2'))),
    onDragStart: () => {
      holding = true;
      sw.vx = sw.vz = 0;
    },
    onDrag: (c) => {
      // 手在过坠身、朝着镜头的那个面上走，折成两个方向的摆角
      const org = stand.plumb.getWorldPosition(new THREE.Vector3());
      _n.copy(cam.position).sub(org).setY(0).normalize();
      _p.set(0, -PLUMB.len, 0).add(org);
      const hit = new THREE.Vector3();
      if (!rayOnPlane(c.ray, _p, _n, hit)) return;
      const v = arm.tilt.worldToLocal(hit).sub(stand.plumb.position);
      const lim = 0.42;
      const z = clamp(Math.atan2(v.x, PLUMB.len), -lim, lim) * (1 - sunk);
      // 正面看只有左右；往外拉用上下：往下拖就是朝自己这边拉
      const x = clamp(sw.x + c.dy * 0.0016, -TOUCH, 0.3) * (1 - sunk);
      sw.vx = sw.vz = 0;
      sw.x += (x - sw.x) * 0.9;
      sw.z += (z - sw.z) * 0.6;
    },
    onDragEnd: (c) => {
      holding = false;
      if (c.click) {
        // 点一下：推它一把
        sw.vx = 1.5;
        sw.vz = 0.5;
        sfx.tick(0.5);
        if (doorOpen()) hud.say('坠尖落在金眼里，一动不动。仪器是平的。', 3.5);
      }
      if (toldPlumb || doorOpen()) return;
      toldPlumb = true;
      void wait(1.3).then(() => !doorOpen() && active() && hud.say('铅坠荡了几下，尖还是偏在那只金眼外头。整座仪器是歪的。', 5));
    },
  });
  input.add(stand.pillar.root, {
    name: '小圆门',
    views: ['armilDoor'],
    fallback: true,
    enabled: () => active() && !doorOpen() && !busy.on,
    onClick: () => {
      sfx.clunk(0.35);
      void tween(0.35, (k) => stand.pillar.setDoor(Math.sin(k * Math.PI * 2) * (1 - k) * 0.03));
      sw.vx = 0.5;
      hud.say('门在里头扣着，手推不开。门前垂着一只铅坠，底下开着一只小金眼。', 5);
    },
  });

  // ---------- 柱里的曲柄 ----------
  const crank = buildBing2(mats);
  crank.scale.setScalar(0.62);
  // 斜靠在柱子里，握把朝着门
  crank.position.set(-0.075, -0.13, -0.09);
  crank.rotation.set(-0.25, 0.35, 0.42);
  stand.pillar.niche.add(crank);
  crank.visible = !has(got('bing2'));
  addPickup(env, crank, 'bing2', { views: ['armilDoor'], pad: 0.05, when: () => door > 0.6, onPick: () => sfx.pickup() });

  // ---------- 立柱跟前像是能用、其实不归手管的几处 ----------
  const { root: pillar, niche } = stand.pillar;
  addRemark(env, '弯铜管', ['armilDoor'], padBox(0.13, 0.42, 0.16, [0, 0.76, -0.36], pillar), '一根弯铜管，挑着铅坠的红线。');
  addRemark(env, '柱腔', ['armilDoor'], padBox(0.36, 0.36, 0.3, [0, 0, -0.12], niche), '柱子里空了，曲柄已经拿走了。', () => doorOpen() && has(got('bing2')));

  /** 平了：浮标一起停住，铅坠荡开，门弹开 */
  async function level(): Promise<void> {
    if (has(L2_FLAG.level)) return;
    state.set(L2_FLAG.level);
    busy.on = true;
    adjusting = -1;
    sfx.bell(880, 0.1, 0, 2);
    sfx.bell(1174.7, 0.1, 0.16, 2.4);
    await wait(0.75);
    // 整座仪器往回一坐
    sfx.clunk(1);
    sfx.rumble(0.9);
    await wait(0.5);
    void rig.go('armilDoor', 1.5);
    await wait(1.55);
    // 铅坠来回荡两下，定住，尖往下一沉
    await tween(1.1, (k) => (calm = k));
    sfx.tick(1);
    await tween(0.28, (k) => stand.setPlumb((sunk = k)), ease.in);
    sfx.latch();
    await wait(0.12);
    await tween(0.95, (k) => stand.pillar.setDoor((door = k)), ease.outBounce);
    busy.on = false;
    hud.say('坠尖落进了金眼，小圆门弹开了。柱子里立着一只曲柄。', 5);
  }

  // =====================================================================
  //  每帧
  // =====================================================================
  let settled = false;
  let wasJarred = false;
  stage.onUpdate((dt, t) => {
    let moving = t < 0.5 || !settled;
    for (let i = 0; i < 4; i++) {
      // 旋钮紧跟着手，整座仪器慢半拍才歪过去
      const to = grabbed === i ? live : h[i];
      const k = 1 - Math.exp(-dt * (has(L2_FLAG.level) ? 3.2 : 9));
      if (Math.abs(disp[i] - to) > 1e-3 || Math.abs(rot[i] - to * QUARTER) > 1e-3) moving = true;
      else {
        disp[i] = to;
        rot[i] = to * QUARTER;
      }
      disp[i] += (to - disp[i]) * k;
      rot[i] += (to * QUARTER - rot[i]) * (1 - Math.exp(-dt * 24));
    }
    const jarred = jar.some((v) => v !== 0);
    if (moving || wet < 1 || jarred || wasJarred) stand.setLevel(disp, wet, jarred ? rot.map((v, i) => v + jar[i]) : rot);
    wasJarred = jarred;
    settled = true;
    if (active() || holding) plumbStep(Math.min(dt, 0.05));
    const hintOn = (rig.current.id === 'armilBase' || grabbed >= 0) && active() && !has(L2_FLAG.level) && ((has(L2_FLAG.water) && !pourG.visible) || grabbed >= 0 || adjusting >= 0);
    const fresh = SCREW_START.every((v, i) => h[i] === v);
    twistMats.forEach(({ m, ring }, i) => {
      const to = !hintOn ? 0 : (grabbed >= 0 ? grabbed : adjusting) === i ? 1 : grabbed >= 0 || adjusting >= 0 ? 0.08 : fresh ? 0.3 + 0.14 * Math.sin(t * 2.4) : 0.1;
      m.opacity += (to - m.opacity) * Math.min(1, dt * 8);
      ring.visible = m.opacity > 0.004;
    });
  });

  // 头一回凑近底座、槽还干着：把看见的说出来
  let toldDry = false;
  rig.onChange.push((v) => {
    if (v.id !== 'armilBase' || toldDry || !active() || has(L2_FLAG.water)) return;
    toldDry = true;
    hud.say(DRY, 6);
  });
  stand.setLevel(h, wet, rot);
  Object.assign(sw, rest());
  return { ewer, screws: () => h };
}
