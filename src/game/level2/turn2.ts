import * as THREE from 'three';
import { angleAround, type DragCtx, type Interactable } from '../../engine/interact';
import { clamp, ease, tween, wait, wrapPi } from '../../engine/tween';
import { moonDir } from './armillary';
import { addGap, addPickup, hidden, isFar, padAt, padBox, PIN_VIEW, RING_VIEW, walkTo, type L2Env } from './env2';
import { fixed, got, holdOf, L2_FLAG, L2_SAVE, lightThrough, LOW_AT, offFrom, pearlOut, readRings, ringsFacing, tongueFree, TONGUE_AT, turnCrank, type Rings } from './logic';
import { buildBing2, buildGou2, HOOK_L, PEARL_R } from './parts2';
import { CRANK_R, HEAD_Y, polar, RING_H, RING_STEP, TUBE_L, type Shown } from './size2';

const AXIS = new THREE.Vector3(0, 1, 0);
const REF = new THREE.Vector3(0, 0, 1);

export interface Turn {
  /** 三道环此刻停在第几格 */
  at(): Rings;
  /** 眼前的转角（带小数） */
  shown: Shown;
  /** 月光在极轴架里的方位角、在世界里的方向 */
  beta: number;
  toMoon: THREE.Vector3;
  /** 终章、信物：三道环各自另外转过去多少弧度 */
  extra: [number, number, number];
  /** 璇玑脱开内环，自己指东西（终章） */
  loose: { on: boolean };
  /** 玉璧、管口的亮：装上以后各自亮起来 */
  glow: { jade: number; tube: number };
  /** 铜舌弹起来了 */
  onTongue?: () => void;
  /** 三口对齐、玉衡也在：该收尾了 */
  onLight?: () => void;
  pose(): void;
}

/**
 * 三道环：璇玑、曲柄、铜钩、火珠、玉衡都装在这儿；摇，和摇的时候谁带着谁、谁顶着谁。
 *
 * 摇是一比一跟手的（按住曲柄的握把，或者内环本身，绕着圈拖），过一格响一声；拨齿顶上挡条，声音重一层，外面那道跟着走。
 * 带到锁着的那道，手还能再压过去一点点，锁着它的那件东西就抖：银销在眼里颤，或者龙爪在环沿上颤。
 */
export function setupTurn(env: L2Env): Turn {
  const { ctx, has, active, busy, arm } = env;
  const { state, input, hud, sfx, rig, stage } = ctx;
  const { rings, mats } = arm;
  const on = (p: Parameters<typeof fixed>[0]) => has(fixed(p));
  const hold = () => holdOf(has);
  let s: Rings = readRings(state.get(L2_SAVE.rings, null), has);
  const shown: Shown = [s[0], s[1], s[2]];
  /** 站在远处点一处空位、手里又没有那样东西：先凑近，再说缺什么 */
  const closer = (part: 'bing2' | 'zhu2' | 'heng2', view: string, miss: string, from = ['armil']) => ({
    miss,
    first: () => {
      if (ctx.inv.has(part) || !from.includes(rig.current.id)) return false;
      void rig.go(view);
      hud.say(miss, 5);
      return true;
    },
  });
  const toMoon = moonDir(arm.centre);
  const beta = (() => {
    // 调平以后极轴架的朝向：歪着的时候别量
    const q = arm.root.getWorldQuaternion(new THREE.Quaternion()).multiply(arm.axis.quaternion);
    const v = toMoon.clone().applyQuaternion(q.invert());
    return Math.atan2(v.x, v.z);
  })();
  const over = () => has(L2_FLAG.rings) || has(L2_FLAG.finale);
  const crankOn = () => on('bing2') && on('xuanji');
  /** 压过头的一点点（格）：松手弹回去 */
  let strain = 0;
  /** 各道环自己的晃（弧度） */
  const sway = [0, 0, 0];
  /** 硬拽银销那一下，中环跟着一抖（弧度） */
  let kick = 0;
  /** 玉衡抬起多少（装的时候） */
  let lift = 0;
  /** 极轴当中断着的时候，曲柄带着上头那截轴空转过多少弧度 */
  let idle = 0;

  const pose = (): void => {
    rings[0].rotation.y = beta + (shown[0] + strain) * RING_STEP + sway[0] + self.extra[0];
    rings[1].rotation.y = beta + shown[1] * RING_STEP + sway[1] + kick + self.extra[1];
    rings[2].rotation.y = beta + shown[2] * RING_STEP + sway[2] + self.extra[2];
    arm.shaft.rotation.y = rings[0].rotation.y + idle;
    if (!self.loose.on) arm.setAim(rings[0].rotation.y - Math.PI / 2, lift);
  };
  const self: Turn = {
    at: () => s,
    shown,
    beta,
    toMoon,
    extra: [0, 0, 0],
    loose: { on: false },
    glow: { jade: on('xuanji') ? 1 : 0, tube: on('heng2') ? 1 : 0 },
    pose,
  };

  // =====================================================================
  //  装上去的两件：曲柄、铜钩
  // =====================================================================
  const crank = buildBing2(mats);
  const crankSeat = new THREE.Group();
  crankSeat.position.y = HEAD_Y[1] - 0.075;
  arm.shaft.add(crankSeat);
  crankSeat.add(crank);
  // 握把好抓一些
  padBox(0.26, 0.42, 0.3, [0, 0.12, CRANK_R], crank);
  padBox(0.2, 0.16, 0.4, [0, 0.02, 0.2], crank);
  const headPad = padBox(0.34, 0.5, 0.34, [0, HEAD_Y[1] - 0.12, 0], arm.shaft);

  const hook = buildGou2(mats);
  hook.scale.setScalar(0.8);
  // 钩尖穿过销头的眼，钩身朝外
  hook.position.set(-0.045, 0.085, 0);
  hook.rotation.set(-0.35, 0.5, 0);
  arm.pin.add(hook);
  const pinPad = padBox(0.2, 0.34, 0.2, [0, 0.06, 0], arm.pin);
  const hookPad = padBox(0.24, HOOK_L * 0.8 + 0.14, 0.24, [0, 0.27, -0.03], arm.pin);

  // =====================================================================
  //  摇
  // =====================================================================
  let grabbing = false;
  let last = 0;
  /** 吸住还剩多少（格，带正负） */
  let stick = 0;
  let touched = [false, false];
  let jammed = '';
  let tremble = 0;
  let saidJam = -99;
  /** 走一小段（格，最多一格）。返回真走了多少 */
  const advance = (d: number): number => {
    const now: Rings = [shown[0], shown[1], shown[2]];
    const { to, jam } = turnCrank(now, d, hold());
    const went = to[0] - now[0];
    const mid = Math.abs(to[1] - now[1]) > 1e-9;
    const outer = Math.abs(to[2] - now[2]) > 1e-9;
    if (mid && !touched[0]) sfx.clunk(0.45);
    if (outer && !touched[1]) sfx.clunk(0.75);
    touched = [mid, outer];
    // 走到一格上响一声；带着外面的，声音重一层
    if (Math.abs(went) > 1e-9 && Math.abs(to[0] - Math.round(to[0])) < 1e-6) {
      if (outer) sfx.gear(1);
      else if (mid) sfx.gear(0.7);
      else sfx.tick(0.8);
    }
    for (const k of [0, 1, 2] as const) shown[k] = to[k];
    if (jam && jam !== jammed) {
      sfx.clunk(jam === 'mid' ? 0.6 : 0.9);
      tremble = 1;
      if (stage.time - saidJam > 14) {
        saidJam = stage.time;
        hud.say(jam === 'mid' ? '内环的红齿顶上了中环。中环被那根银销钉着，走不动。' : '中环的青齿顶上了外环。外环叫一只龙爪攥着，走不动。', 5);
      }
    }
    jammed = jam;
    return went;
  };
  const near = (v: number, at = 0) => Math.abs(offFrom(v, at)) < 1e-6;
  /** 刚走到的这一格要不要吸住：带着的那道缺口正好到了要紧的地方 */
  const catches = (was: Rings): boolean => {
    const moved = shown.map((v, k) => Math.abs(v - was[k]) > 1e-9);
    if (moved[0] && !has(got('zhu2')) && near(shown[0], LOW_AT)) return true;
    if (moved[1] && has(L2_FLAG.pin) && !has(L2_FLAG.tongue) && near(shown[1], TONGUE_AT)) return true;
    if (!on('heng2')) return false;
    // 从外往里：外面那道对着了，里头这道才吸
    const face = ringsFacing([shown[0], shown[1], shown[2]]);
    return (moved[2] && face[2]) || (moved[1] && face[1] && face[2]) || (moved[0] && face[0] && face[1] && face[2]);
  };
  /** 手又走了 d 格：一格一格送出去，走到要紧的格上就吸住一会儿 */
  const feed = (d: number) => {
    let left = d;
    for (let guard = 0; Math.abs(left) > 1e-9 && guard < 60; guard++) {
      const dir = Math.sign(left);
      if (stick && Math.sign(stick) !== dir) stick = 0;
      if (stick) {
        const eat = Math.min(Math.abs(left), Math.abs(stick));
        left -= dir * eat;
        stick = Math.abs(stick) - eat < 1e-6 ? 0 : stick - dir * eat;
        continue;
      }
      if (strain && Math.sign(strain) !== dir) {
        // 往回松：先把压过头的那点还回来
        strain = 0;
        jammed = '';
      }
      const next = dir > 0 ? Math.floor(shown[0] + 1e-6) + 1 : Math.ceil(shown[0] - 1e-6) - 1;
      const step = dir * Math.min(Math.abs(left), Math.abs(next - shown[0]));
      const was: Rings = [shown[0], shown[1], shown[2]];
      const went = advance(step);
      left -= step;
      if (Math.abs(went - step) > 1e-9) {
        // 顶住了：剩下的都压在锁着的那件东西上，越压越走不动
        const push = Math.abs(step - went) + Math.abs(left);
        strain += (dir * 0.36 - strain) * (1 - Math.exp(-push * 0.8));
        tremble = Math.max(tremble, Math.min(1, 0.4 + push));
        return;
      }
      if (Math.abs(shown[0] - Math.round(shown[0])) < 1e-6) {
        for (const k of [0, 1, 2] as const) shown[k] = Math.round(shown[k]);
        if (catches(was)) {
          stick = dir * 1.25;
          sfx.latch();
        }
      }
    }
  };
  /** 松手：落到最近的格上，记下来，看看有没有走到要紧的地方 */
  const settle = async () => {
    jammed = '';
    const from: Shown = [shown[0], shown[1], shown[2]];
    const st = strain;
    const { to } = turnCrank(from, Math.round(from[0]) - from[0], hold());
    s = [Math.round(to[0]), Math.round(to[1]), Math.round(to[2])];
    state.set(L2_SAVE.rings, [...s]);
    const goal = s;
    let cut = false;
    if (st || Math.abs(goal[0] - from[0]) > 1e-6)
      await tween(0.14, (k) => {
        if (cut || grabbing) return void (cut = true);
        strain = st * (1 - k);
        for (const i of [0, 1, 2] as const) shown[i] = from[i] + (goal[i] - from[i]) * k;
      }, ease.out);
    if (!cut) check();
  };
  let toldPearl = false;
  const check = () => {
    if (over() || grabbing) return;
    let just = false;
    if (!has(got('zhu2')) && pearlOut(s) && !toldPearl) {
      toldPearl = true;
      sfx.bell(1318, 0.06, 0, 1.6);
      hud.say('一颗火珠从内环的缺口里露出来了。', 4);
      just = true;
    }
    if (has(L2_FLAG.pin) && !has(L2_FLAG.tongue) && tongueFree(s)) {
      state.set(L2_FLAG.tongue);
      if (!just) return self.onTongue?.();
      // 火珠和铜舌赶在同一把：先让人看清火珠，再转过去看铜舌
      busy.on = true;
      return void wait(2.2).then(() => {
        busy.on = false;
        self.onTongue?.();
      });
    }
    if (on('heng2') && lightThrough(s) === 3) self.onLight?.();
  };

  // =====================================================================
  //  拽银销、推中环：盘子一震，抓着环的那条闭嘴的龙下巴跟着磕一下
  // =====================================================================
  /** 拿走铜钩以前，这一震才有话说 */
  const biting = () => active() && !on('gou2') && !has(L2_FLAG.jaw);
  let toured = -99;
  const jolt = async (say: string) => {
    sfx.clunk(0.6);
    sfx.creak2(0.6, 0.5);
    tremble = 1;
    hud.say(say, 4.5);
    void tween(0.55, (k) => {
      const v = Math.sin(k * Math.PI * 5) * (1 - k) ** 1.5;
      kick = 0.024 * v;
      pull = Math.max(pull * (1 - k), 0.9 * Math.abs(v));
      env.quake(0.5 * v);
    });
    if (!biting()) return;
    const back = rig.current.id;
    // 银销、三环跟前看不见那条龙：头一回把镜头带过去看一眼，再带回来；往后只听得见「嗒」的一声
    const away = back === PIN_VIEW || back === RING_VIEW;
    if (!away || stage.time - toured < 45) return void wait(0.18).then(env.knock);
    toured = stage.time;
    busy.on = true;
    await wait(0.65);
    if (rig.current.id === back) {
      await rig.go('armilBite', 1.05);
      env.knock();
      hud.say('那条龙一只爪子抓着环。环一震，它的下巴「嗒」地磕了一下，牙缝里铜光一闪。', 5);
      void tween(0.5, (k) => env.quake(Math.sin(k * Math.PI * 6) * (1 - k) ** 1.5));
      await wait(2.3);
      if ((rig.current.id as string) === 'armilBite') await rig.go(back, 1.05);
    }
    busy.on = false;
  };

  const angleOf = (c: { ray: THREE.Ray }, obj: THREE.Object3D) => angleAround(c.ray, obj, AXIS, REF);
  const cranking = () => active() && crankOn() && !busy.on && !over();
  const crankDrag = (pivot: THREE.Object3D) => ({
    start: (c: { ray: THREE.Ray }) => {
      grabbing = true;
      last = angleOf(c, pivot) ?? 0;
      stick = 0;
      touched = [false, false];
    },
    move: (c: { ray: THREE.Ray }) => {
      if (!grabbing || busy.on || over()) return;
      const a = angleOf(c, pivot);
      if (a === null) return;
      feed(clamp(wrapPi(a - last) / RING_STEP, -5, 5));
      last = a;
      pose();
    },
    end: () => {
      if (!grabbing) return;
      grabbing = false;
      void settle();
    },
  });
  // 量角度的平面不能跟着环转：各拿一个不转的空物件当轴心
  const hub = (y: number) => {
    const o = new THREE.Object3D();
    o.position.y = y;
    arm.axis.add(o);
    return o;
  };
  const hub0 = hub(0);
  const hubHead = hub(HEAD_Y[1]);
  const byCrank = crankDrag(hubHead);
  const byRing = crankDrag(hub0);
  // 远处斜着看，环是一道扁弧，绕着轴心量不准：捏住的那一点顺着环走，手沿着它在屏幕上的走向拖了多少，就转多少
  const px = new THREE.Vector3();
  const toPx = (r: number, a: number, y: number): [number, number] => {
    px.copy(arm.axis.localToWorld(polar(r, a, y))).project(stage.camera);
    return [((px.x + 1) / 2) * window.innerWidth, ((1 - px.y) / 2) * window.innerHeight];
  };
  const spot = { r: 0, a: 0, y: 0 };
  const byTouch = {
    start: (c: DragCtx) => {
      grabbing = true;
      stick = 0;
      touched = [false, false];
      const p = arm.axis.worldToLocal(c.point.clone());
      Object.assign(spot, { r: Math.hypot(p.x, p.z), a: Math.atan2(p.x, p.z), y: p.y });
    },
    move: (c: DragCtx) => {
      if (!grabbing || busy.on || over()) return;
      const [x0, y0] = toPx(spot.r, spot.a, spot.y);
      const [x1, y1] = toPx(spot.r, spot.a + 0.02, spot.y);
      const tx = (x1 - x0) / 0.02;
      const ty = (y1 - y0) / 0.02;
      const d = clamp((c.dx * tx + c.dy * ty) / Math.max(tx * tx + ty * ty, 70 * 70), -0.6, 0.6);
      spot.a += d;
      feed(d / RING_STEP);
      pose();
    },
  };
  let toldCrank = false;
  let toldIdle = -99;
  /** 当中断着：带着上头那截轴空转 */
  let spinning = false;
  let notchIdle = 0;
  const tickIdle = () => {
    const n = Math.floor(idle / (RING_STEP * 2));
    if (n !== notchIdle) sfx.tick(0.7);
    notchIdle = n;
  };
  const sayIdle = () => {
    if (stage.time - toldIdle < 6) return;
    toldIdle = stage.time;
    hud.say('曲柄带着极轴空转。轴在当中断了一截，劲儿传不到环上。', 5);
  };
  /** 自己空转整整一圈 */
  const freewheel = async (sec: number) => {
    let was = 0;
    sfx.gear(0.6);
    await tween(sec, (k) => {
      // 半路上手来接着摇：就跟着手
      if (!spinning) idle += Math.PI * 2 * (k - was);
      was = k;
      tickIdle();
    }, ease.inOut);
  };
  input.add(crank, {
    name: '曲柄',
    views: ['armil'],
    cursor: 'grab',
    enabled: () => on('bing2') && active() && !busy.on && !over(),
    onDragStart: (c) => {
      if (cranking()) return byCrank.start(c);
      spinning = !on('xuanji');
      last = angleOf(c, hubHead) ?? 0;
    },
    onDrag: (c) => {
      if (!spinning) return byCrank.move(c);
      const a = angleOf(c, hubHead);
      if (a === null) return;
      idle += clamp(wrapPi(a - last), -1, 1);
      last = a;
      tickIdle();
      sayIdle();
    },
    onDragEnd: (c) => {
      if (!spinning) return byCrank.end();
      spinning = false;
      if (!c.click) sfx.tick(0.5);
    },
    onClick: () => {
      if (!on('xuanji')) {
        sayIdle();
        return void freewheel(1.5);
      }
      if (rig.current.id !== RING_VIEW) return void rig.go(RING_VIEW);
      if (!toldCrank) hud.say('按住握把，绕着圈摇。', 3);
      toldCrank = true;
    },
  });

  // ---------- 直接推环 ----------
  let pushK = -1;
  let pushed = 0;
  /** 在三环那个机位，或者它底下的几个近景 */
  const nearRings = () => {
    for (let v: string | null = rig.current.id; v; v = rig.views.get(v)?.parent ?? null) if (v === RING_VIEW) return true;
    return false;
  };
  const toldRefuse = [-99, -99, -99];
  const refuse = (k: number) => {
    const h = hold();
    if (stage.time - toldRefuse[k] < (isFar(rig.current.id) ? 12 : 3)) return;
    toldRefuse[k] = stage.time;
    if (k === 1 && h.mid && biting()) return void jolt('中环叫一根银销钉死了。一推，连着的盘子、架子都跟着抖。');
    if (k === 0) hud.say(on('xuanji') ? '内环松了，可是溜光的，手推不走。得有个使劲的地方。' : '内环歪在承盘上。当中的轴断了一截，没有东西架着它。', 5);
    else if (k === 1) hud.say(h.mid ? '中环叫一根银销钉死了。销头上有个小环，手指太粗，伸不进去。' : '中环没有把手，推不走。内环伸出来的红齿顶着它，才带得动。', 5);
    else hud.say(h.outer ? '外环叫一只龙爪死死攥着。' : '外环没有把手，推不走。中环伸出来的青齿顶着它，才带得动。', 5);
  };
  ['内环', '中环', '外环'].forEach((name, k) => {
    input.add(rings[k], {
      name,
      views: ['armil'],
      cursor: 'grab',
      // 远处看，它前头还有架子和龙：别的都不接的时候才轮到它
      get fallback() {
        return isFar(rig.current.id);
      },
      enabled: () => active() && !busy.on && !over() && (isFar(rig.current.id) || nearRings()),
      onDragStart: (c) => {
        const far = isFar(rig.current.id);
        pushK = -1;
        if (far && hidden(env, c)) return;
        if (k === 0 && cranking()) return far ? byTouch.start(c) : byRing.start(c);
        last = angleOf(c, hub0) ?? 0;
        pushK = k;
        pushed = 0;
      },
      onDrag: (c) => {
        const far = isFar(rig.current.id);
        if (grabbing) return far ? byTouch.move(c) : byRing.move(c);
        // 远处推不动的：抖一下，照样能拖着转过去看
        if (far) rig.orbit(c.dx, c.dy);
        if (pushK !== k) return;
        // 推不动：跟着手歪一点点就顶住
        const a = far ? last + c.totalDx / 260 : angleOf(c, hub0);
        if (a === null) return;
        pushed = wrapPi(a - last);
        sway[k] = 0.028 * Math.tanh(pushed * 3);
        const h = hold();
        if ((k === 1 && h.mid) || (k === 2 && h.outer)) tremble = Math.max(tremble, Math.min(1, Math.abs(pushed) * 3));
      },
      onDragEnd: (c) => {
        if (grabbing) return byRing.end();
        if (pushK !== k) return;
        pushK = -1;
        const from = sway[k];
        void tween(0.5, (t) => (sway[k] = from * Math.cos(t * Math.PI * 3) * (1 - t) ** 2));
        if (!c.click && Math.abs(pushed) > 0.05) refuse(k);
      },
      onClick: (c) => {
        if (isFar(rig.current.id)) return void (walkTo(env, c) || rig.go(RING_VIEW));
        if (k === 0 && cranking()) return hud.say('内环伸着一块红齿。按住内环，或者曲柄的握把，绕着圈转。', 3.5);
        sfx.clunk(0.35);
        void tween(0.55, (t) => (sway[k] = Math.sin(t * Math.PI * 4) * (1 - t) ** 2 * 0.03));
        refuse(k);
      },
    });
  });

  // =====================================================================
  //  空位一：环心 ← 璇玑
  // =====================================================================
  /** 没有璇玑架着，内环歪歪地搭在承盘上 */
  const sag = (k: number) => {
    rings[0].rotation.x = 0.028 * k;
    rings[0].rotation.z = -0.02 * k;
    rings[0].position.y = -0.012 * k;
  };
  sag(on('xuanji') ? 0 : 1);
  const ballPad = (r: number, parent: THREE.Object3D) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), new THREE.MeshBasicMaterial({ visible: false }));
    parent.add(m);
    return m;
  };
  const corePad = ballPad(1.25, arm.axis);
  addGap(env, {
    part: 'xuanji',
    hit: corePad,
    views: ['armil'],
    model: arm.core,
    glow: 0.2,
    miss: '三道环的正中空着，极轴在那儿断了一截。',
    fit: async () => {
      if (rig.current.id !== RING_VIEW && rig.current.id !== 'armilCore') void rig.go('armilCore', 1.1);
      const { core, tube } = arm;
      tube.visible = false;
      core.visible = true;
      const p0 = new THREE.Vector3(0, 0.9, -2.6);
      // 从北边斜着落进两只圆座，先碰一头，再碰一头
      await tween(0.95, (k) => {
        core.position.copy(p0).multiplyScalar(1 - k);
        core.scale.setScalar(0.55 + 0.45 * Math.min(1, k * 1.6));
        core.rotation.x = 0.7 * (1 - k);
      }, ease.inOut);
      core.rotation.x = 0;
      core.position.set(0, 0, 0);
      core.scale.setScalar(1);
      idle = 0;
      sfx.clunk(0.8);
      sfx.bell(587.33, 0.14, 0.12, 3);
      await wait(0.12);
      sfx.latch();
      // 玉璧亮起来；内环抬平，自己荡两下，停住
      void tween(1.6, (k) => (self.glow.jade = k), ease.out);
      await tween(0.28, (k) => sag(1 - k), ease.out);
      sfx.gear(0.6);
      let side = 0;
      await tween(2.6, (k) => {
        const v = Math.sin(k * Math.PI * 5) * (1 - k) ** 2 * 0.2;
        sway[0] = v;
        if (Math.sign(v) !== side) {
          side = Math.sign(v);
          sfx.tick(0.7 * (1 - k));
        }
      });
      sway[0] = 0;
      hud.say('璇玑落进去，玉璧亮了。内环浮起来，自己荡了两下。', 5);
    },
  });

  // =====================================================================
  //  空位二：轴头 ← 曲柄
  // =====================================================================
  addGap(env, {
    part: 'bing2',
    hit: headPad,
    views: ['armil'],
    model: crank,
    glow: 0.25,
    ...closer('bing2', 'armilHead', '极轴穿出环外，头上是一截方的，光秃秃的，像是缺个套上去的东西。'),
    fit: async () => {
      void rig.go('armilHead', 0.9);
      crank.visible = true;
      await tween(0.7, (k) => {
        crank.position.y = 0.75 * (1 - k) ** 1.6;
        crank.rotation.y = 1.3 * (1 - k);
      }, ease.inOut);
      sfx.clunk(0.8);
      await wait(0.1);
      sfx.latch();
      if (!on('xuanji')) {
        await wait(0.3);
        toldIdle = stage.time;
        hud.say('套紧了。可是极轴当中还断着一截，光是空转。', 5);
        return freewheel(2.1);
      }
      // 试着自己转一点：环里有东西跟着滚
      await wait(0.35);
      void rig.go(RING_VIEW, 1.2);
      await wait(0.9);
      await tween(1.5, (k) => (sway[0] = Math.sin(k * Math.PI * 2) * 0.16 * (1 - k * 0.4)), ease.inOutSine);
      sway[0] = 0;
      hud.say('摇得动了。内环里头有什么东西，骨碌碌地滚。', 5);
    },
  });

  // =====================================================================
  //  内环里的珠子：一颗真在槽里滚的珠子
  // =====================================================================
  const { pearl } = arm;
  const R = 1.578;
  /** 珠子在极轴架里的方位角（最低处是 π）、快慢 */
  let pa = Math.PI;
  let pv = 0;
  let ringWas = NaN;
  let rib = 0;
  const _q = new THREE.Quaternion();
  // 珠子刚滚过来还在晃：点区放宽一圈
  padBox(0.52, 0.5, 0.52, [0, 0, 0], pearl);
  const pearlStep = (dt: number) => {
    const a = rings[0].rotation.y;
    if (Number.isNaN(ringWas)) ringWas = a;
    const w = dt > 0 ? clamp((a - ringWas) / dt, -6, 6) : 0;
    ringWas = a;
    if (!pearl.visible || has(got('zhu2'))) return;
    // 晃到看不出来了就停死：影子只在东西动了才重画，它不停，影子就得一直画
    if (dt > 0 && Math.abs(w) < 1e-3 && Math.abs(pv) < 0.012 && Math.abs(pa - Math.PI) < 0.004) {
      if (pa === Math.PI) return;
      pa = Math.PI;
      pv = 0;
    }
    const n = Math.max(1, Math.ceil(dt / 0.01));
    for (let i = 0; i < n; i++) {
      const d = dt / n;
      // 往最低处滚；环壁蹭着它，带走一点
      pv += (-7.2 * Math.sin(pa - Math.PI) - 1.2 * (pv - 0.62 * w)) * d;
      pa += pv * d;
    }
    pearl.position.copy(polar(R, pa, -RING_H[0] + 0.026 + PEARL_R));
    pearl.quaternion.setFromAxisAngle(AXIS, pa).multiply(_q.setFromAxisAngle(REF, (-pa * R) / PEARL_R));
    const slot = Math.floor((pa - a) / RING_STEP);
    if (slot === rib) return;
    rib = slot;
    const fast = Math.min(1, Math.abs(pv - w) * 0.6);
    if (fast > 0.08 && active()) sfx.roll2(0.35 + 0.65 * fast, fast);
  };
  addPickup(env, pearl, 'zhu2', { views: [RING_VIEW], when: () => pearlOut(s) && !grabbing });

  // =====================================================================
  //  空位三：银销 ← 铜钩；钩住了往外拔
  // =====================================================================
  const pinHome = arm.pin.position.clone();
  let pull = 0;
  /** 拔掉的销和钩：落在高几上，一直搁在那儿 */
  const dropPin = () => {
    arm.root.add(arm.pin);
    arm.pin.position.set(0.7, 0.05, -2.75);
    arm.pin.rotation.set(Math.PI / 2 - 0.02, 0, 1.15);
    rings[1].position.y = -0.022;
  };
  const PINNED = '银销拽不动，它把中环钉死在承盘上。销头上有个小环，手指太粗，伸不进去。';
  addGap(env, {
    part: 'gou2',
    hit: pinPad,
    views: ['armil'],
    model: hook,
    glow: 0.7,
    miss: PINNED,
    // 没有钩子：走到跟前，拽一把
    first: () => {
      if (ctx.inv.has('gou2')) return false;
      void (async () => {
        if (rig.current.id !== PIN_VIEW && rig.current.id !== RING_VIEW) await rig.go(PIN_VIEW);
        if (rig.current.id === PIN_VIEW || rig.current.id === RING_VIEW) await jolt(PINNED);
      })();
      return true;
    },
    fit: async () => {
      if (rig.current.id !== PIN_VIEW) await rig.go(PIN_VIEW, 0.9);
      hook.visible = true;
      const at = hook.position.clone();
      await tween(0.55, (k) => hook.position.copy(at).add(new THREE.Vector3(-0.16 * (1 - k), 0.4 * (1 - k), -0.05 * (1 - k))), ease.inOut);
      sfx.click(1.2);
      await tween(0.3, (k) => (hook.rotation.z = -0.25 * Math.sin(k * Math.PI) * (1 - k)));
      hud.say('钩住了。', 2.5);
    },
  });
  // 拖银销也是拽：跟着手拱起来一点，松手缩回去。手里拿着铜钩，拖过来就是钩上
  const pinIa = pinPad.userData.ia as Interactable;
  let tugging = false;
  Object.assign(pinIa, {
    cursor: 'grab',
    onDragStart: () => (tugging = true),
    onDrag: (c: DragCtx) => {
      if (ctx.inv.held) return;
      const k = Math.tanh(Math.hypot(c.totalDx, c.totalDy) / 110);
      if (pull < 0.3 && k > 0.3) sfx.creak2(0.5, 0.6);
      pull = 0.8 * k;
      tremble = Math.max(tremble, 0.6 * k);
    },
    onDragEnd: (c: DragCtx) => {
      tugging = false;
      if (c.click || c.cancelled) return void (pull = 0);
      pinIa.onClick!(c);
    },
  });
  let pulling = false;
  let handPull = 0;
  let creaked = 0;
  const out = new THREE.Vector3();
  const aim = new THREE.Vector2(0, -1);
  const org = new THREE.Vector3();
  const yank = async () => {
    pulling = false;
    state.set(L2_FLAG.pin);
    busy.on = true;
    pull = 0;
    tremble = 0;
    // 「嘣」地一下脱出来，甩出去，落在高几上
    sfx.click(1.4);
    sfx.clunk(0.9);
    sfx.bell(740, 0.12, 0, 1.6);
    const a = arm.pin.position.clone();
    const r = arm.pin.rotation.clone();
    void tween(0.62, (k) => {
      arm.pin.position.set(a.x + 0.5 * k, a.y + 1.9 * k - 0.5 * k * k, a.z + 0.1 * k);
      arm.pin.rotation.set(r.x + 1.4 * k, r.y, r.z - 2.4 * k);
    }, ease.out).then(async () => {
      dropPin();
      sfx.click(0.8);
      sfx.bell(1480, 0.05, 0, 0.9);
      await wait(0.13);
      sfx.tick(0.8);
    });
    if (rig.current.id === PIN_VIEW) void wait(0.25).then(() => rig.go(RING_VIEW, 1.0));
    // 中环没了销，往下一沉，来回晃几晃才停
    await tween(0.16, (k) => (rings[1].position.y = -0.022 * k), ease.in);
    sfx.clunk(0.8);
    let side = 0;
    await tween(2.3, (k) => {
      const v = Math.sin(k * Math.PI * 6) * (1 - k) ** 2 * 0.15;
      sway[1] = v;
      rings[1].rotation.x = 0.022 * Math.sin(k * Math.PI * 7) * (1 - k) ** 2;
      if (Math.sign(v) !== side) {
        side = Math.sign(v);
        sfx.gear(0.9 * (1 - k));
      }
    });
    sway[1] = 0;
    rings[1].rotation.x = 0;
    busy.on = false;
    hud.say('银销拔掉了，中环落下来，晃了几晃。', 4);
    check();
  };
  input.add(hookPad, {
    name: '铜钩',
    views: ['armil'],
    cursor: 'grab',
    enabled: () => active() && on('gou2') && !has(L2_FLAG.pin) && !busy.on,
    onDragStart: () => {
      // 站得远，先凑近
      if (rig.current.id !== PIN_VIEW && rig.current.id !== RING_VIEW) return;
      pulling = true;
      handPull = 0;
      creaked = 0;
      arm.pin.updateWorldMatrix(true, false);
      arm.pin.getWorldPosition(org);
      out.set(0, 1, 0).transformDirection(arm.pin.matrixWorld);
      // 销子的轴落在屏幕上朝哪边：顺着这个方向拖了多少像素，就是拔了多少
      const cam = stage.camera;
      const a = org.clone().project(cam);
      const b = org.clone().addScaledVector(out, 0.25).project(cam);
      aim.set((b.x - a.x) * window.innerWidth, (a.y - b.y) * window.innerHeight);
      if (aim.length() < 30) aim.set(0, -1);
      aim.normalize();
    },
    onDrag: (c) => {
      if (!pulling) return;
      handPull = (c.totalDx * aim.x + c.totalDy * aim.y) / Math.min(170, window.innerHeight * 0.24);
      const k = clamp(handPull, 0, 1);
      // 只跟一两成的手，销子一点一点往外拱
      pull = k * k * 0.8 + 0.1 * k;
      const n = Math.floor(k * 9);
      if (n > creaked) {
        creaked = n;
        sfx.creak2(k, 0.5 + 0.5 * k);
      }
      tremble = Math.max(tremble, k * 0.7);
      if (k >= 1) void yank();
    },
    onDragEnd: (c) => {
      if (!pulling) return;
      pulling = false;
      const from = pull;
      if (from > 0.02) {
        sfx.tick(0.6);
        void tween(0.4, (t) => (pull = from * Math.cos(t * Math.PI * 2.5) * (1 - t) ** 2));
      }
      if (!c.click && handPull > 0.12) hud.say('销子往外拱了一点，又缩了回去。再使劲拔。', 3.5);
    },
    onClick: () => {
      if (rig.current.id !== PIN_VIEW) return void rig.go(PIN_VIEW);
      hud.say('按住钩子，往外拔。', 3);
    },
  });
  if (has(L2_FLAG.pin)) dropPin();

  // =====================================================================
  //  空位四：第四条龙 ← 火珠
  // =====================================================================
  const { lever } = arm;
  lever.set(on('zhu2') ? 1 : 0);
  // 头一回走到它跟前：空着的爪和扣着外环的爪是一根轴，光看不容易连起来
  let toldFour = false;
  rig.onChange.push((v) => {
    if (toldFour || v.id !== 'armilFour' || !active() || on('zhu2')) return;
    toldFour = true;
    hud.say('这条龙的一只爪空着，翘在半空。同一根铜轴的那一头，扣着外环。', 5);
  });
  addGap(env, {
    part: 'zhu2',
    hit: padBox(0.62, 0.5, 0.62, [0, 0, 0], lever.palm),
    views: ['armil'],
    model: lever.pearl,
    glow: 0.8,
    ...closer('zhu2', 'armilFour', '四条龙，三条都托着珠子，就这一条手里空着。它那根铜轴的另一头，死死扣着外环。'),
    fit: async () => {
      if (rig.current.id !== 'armilFour') void rig.go('armilFour', 0.9);
      const b = lever.pearl;
      b.visible = true;
      await tween(0.6, (k) => {
        b.position.y = 0.9 * (1 - k);
        b.rotation.x = 2 * (1 - k);
      }, ease.in);
      sfx.clunk(0.5);
      sfx.bell(988, 0.07, 0, 1.4);
      // 先吃住劲，慢慢沉，到一半「哗」地翻过去
      await tween(0.9, (k) => lever.set(0.12 * k), ease.inOut);
      sfx.creak2(0.5, 1);
      await tween(0.55, (k) => lever.set(0.12 + 0.88 * k), ease.in);
      sfx.clunk(1.1);
      sfx.drum(0.6);
      await tween(0.6, (k) => lever.set(1 - 0.07 * Math.sin(k * Math.PI * 3) * (1 - k)));
      lever.set(1);
      // 外环松了：慢慢滑一段，又滑回来，低低地嗡一声
      void rig.go(RING_VIEW, 1.3);
      sfx.bell(196, 0.16, 0.3, 3.5);
      await tween(3.0, (k) => (sway[2] = Math.sin(k * Math.PI * 4) * (1 - k) ** 1.8 * 0.13), ease.inOutSine);
      sway[2] = 0;
      hud.say('火珠一压，铜轴翻了过去，那头的爪子松开了外环。', 5);
      check();
    },
  });

  // =====================================================================
  //  空位五：内环双耳 ← 玉衡
  // =====================================================================
  const { tube } = arm;
  const tubePad = new THREE.Group();
  arm.core.add(tubePad);
  ballPad(1.05, tubePad);
  padBox(TUBE_L * 2.05, 0.34, 0.5, [0, 0, 0], tubePad);
  addGap(env, {
    part: 'heng2',
    hit: tubePad,
    views: ['armil'],
    model: tube,
    glow: 0.5,
    ...closer('heng2', 'armilCore', '玉璧当中空着一个圆孔，内环里侧一上一下对着两只空卡口。少一支两头够得着它们的东西。'),
    fit: async () => {
      if (rig.current.id !== RING_VIEW && rig.current.id !== 'armilCore') void rig.go('armilCore', 1.0);
      const UP = 0.85;
      await tween(0.6, (k) => (lift = UP * k), ease.inOut);
      tube.visible = true;
      sfx.slide(0.7, 0.8);
      await tween(0.95, (k) => {
        tube.position.y = 3.0 * (1 - k);
        tube.rotation.y = 1.8 * (1 - k);
      }, ease.out);
      sfx.click(0.9);
      await wait(0.12);
      // 放平，两头「咔、咔」落进卡口
      await tween(0.62, (k) => (lift = UP * (1 - k)), ease.in);
      sfx.latch();
      void wait(0.13).then(() => sfx.latch());
      await tween(0.4, (k) => (lift = 0.03 * Math.sin(k * Math.PI * 2) * (1 - k)));
      lift = 0;
      sfx.bell(1174.7, 0.1, 0.1, 3);
      void tween(1.4, (k) => (self.glow.tube = k), ease.out);
      hud.say('两头卡住了。管口亮着一点月色。', 4);
      if (rig.current.id !== RING_VIEW) void rig.go(RING_VIEW, 1.4);
      check();
    },
  });

  // 空位的点区盖住了当中一大片：在这儿绕着圈拖，一样是摇内环
  const gapIa = tubePad.userData.ia as Interactable;
  Object.assign(gapIa, {
    onDragStart: (c: DragCtx) => {
      if (cranking() && rig.current.id === RING_VIEW) byRing.start(c);
    },
    onDrag: (c: DragCtx) => (grabbing ? byRing.move(c) : rig.orbit(c.dx, c.dy)),
    onDragEnd: byRing.end,
  });

  // 点的是环心那一片（不管前头挡着轴头、曲柄还是内环的边），离球心多近算
  const _c = new THREE.Vector3();
  const midst = (ray: THREE.Ray, r: number) => ray.distanceToPoint(arm.axis.getWorldPosition(_c)) < r;
  const coreIa = corePad.userData.ia as Interactable;
  for (const o of [headPad, crank, ...rings, corePad, tubePad]) {
    const ia = o.userData.ia as Interactable;
    const own = ia.onClick;
    ia.onClick = (c) => {
      const { held } = ctx.inv;
      // 手里拿着该装进当中的那一件，点着环心就算点着空位；璇玑点在红齿上不算
      if (held === 'xuanji' && ia !== coreIa && midst(c.ray, 1.25) && coreIa.enabled!()) return coreIa.onClick!(c);
      if (held === 'heng2' && ia !== gapIa && (o === crank || o === rings[0]) && gapIa.enabled!()) return gapIa.onClick!(c);
      // 拿着曲柄点环：走到轴头跟前去
      if (held === 'bing2' && o !== headPad && !on('bing2') && rig.current.id !== 'armilHead') {
        sfx.tick(0.6);
        void rig.go('armilHead', 1.0);
        return hud.say('曲柄的套口里是方的。', 4);
      }
      own?.(c);
    };
  }
  // 银销的点区小，却常常落在环心那只大球后头：点得着银销的地方，别的都让开
  const offPin = (ray: THREE.Ray) => has(L2_FLAG.pin) || padAt(on('gou2') ? hookPad : pinPad, ray) === Infinity;
  // 龙嘴、玉管在前头的地方也让开：点着它们，说的就得是它们
  const clear = (ray: THREE.Ray, distance: number) => offPin(ray) && env.ahead.every((f) => f(ray) > distance);
  gapIa.visibleAt = clear;
  // 站在远处时留一圈边，点着是凑近看
  coreIa.visibleAt = (ray, d) => clear(ray, d) && (rig.current.id !== 'armil' || midst(ray, 1.02));
  for (const r of rings) (r.userData.ia as Interactable).visibleAt = (ray, d) => env.ahead.every((f) => f(ray) > d);

  // =====================================================================
  //  每帧
  // =====================================================================
  stage.onUpdate((dt, t) => {
    // 钩子还没挂上，它的点区别挡在销头前面
    hookPad.visible = on('gou2');
    arm.wide.visible = crankOn();
    if (active()) {
      const h = hold();
      if (tremble > 0) {
        const pressing = (grabbing && strain !== 0) || pulling || tugging || pushK > 0;
        tremble = pressing ? Math.max(0.35, tremble * Math.exp(-dt * 1.2)) : tremble * Math.exp(-dt * 9);
        if (tremble < 0.004) tremble = 0;
        const shake = tremble * Math.sin(t * 74);
        if (h.mid) {
          arm.pin.position.x = pinHome.x + 0.006 * shake;
          arm.pin.rotation.z = 0.05 * shake;
          if (pushK !== 1) sway[1] = 0.004 * shake;
        } else if (h.outer) {
          lever.set(0.028 * Math.abs(shake));
          if (pushK !== 2) sway[2] = 0.004 * shake;
        }
      }
      if (h.mid) arm.pin.position.y = pinHome.y + 0.05 * pull;
      pearlStep(Math.min(dt, 0.05));
    }
    pose();
  });
  pearl.visible = !has(got('zhu2'));
  pearlStep(0);
  pose();
  return self;
}
