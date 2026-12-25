import * as THREE from 'three';
import { angleAround } from '../../engine/interact';
import { clamp, ease, jolt, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { ITEMS } from '../items';
import { canvasTex, FONT_KAI } from '../mats';
import { L7_ITEM } from '../level7/logic';
import { passage } from '../passage';
import { padBox, padMat } from '../repair';
import type { Room } from '../room';
import { buildBase8, HX, HZ, type Side } from './base8';
import type { Env8 } from './env8';
import { fixed, got, hintsL8, L8_FLAG as F, migrateL8, PARTS, readNow, SEATS, type Part } from './logic';
import { buildMoon8 } from './moon8';
import { buildNight8 } from './night8';
import { buildSeats8 } from './seats8';
import { buildShow8 } from './show8';
import { chartOfSky } from './tian8';
import { buildTrips8 } from './trips8';
import { buildWorks8 } from './works8';

/**
 * 第八关《尘封》（终章）。设计见 docs/levels/L8/DESIGN.md「2026-12-24 修好它」，纯逻辑在 logic.ts。
 *
 * 回到第一关那只匣子：钥匙再转半圈，匣子升起来，底下还有一层（base8.ts 的底座、works8.ts 会动的件）。
 * 六个空座（seats8.ts）等着前六关的六件信物（trips8.ts，器物自己怎么动在各关的 relic*.ts）。
 * 装齐了，匣顶升起镜托，透光镜放上去，满屋一起动，然后合匣（show8.ts）；最后点灯（night8.ts）。
 */

export function hints8(ctx: Ctx): string[] {
  const has = (f: string) => ctx.state.has(f);
  return hintsL8(has, readNow(has, (k, d) => ctx.state.get(k, d)), ctx.rig.current.id);
}

export function buildLevel8(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv } = ctx;
  const moved = migrateL8(state.flags, state.items);
  if (moved) {
    state.flags = moved.flags;
    state.items = moved.items;
    state.save();
  }
  const has = (f: string) => state.has(f);
  const started = () => has(F.start);
  if (!ctx.l7?.figure || !ctx.l1Drawer) return;
  const drawer = ctx.l1Drawer;
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const root = new THREE.Group();
  root.name = 'level8';
  root.visible = false;
  stage.scene.add(root);
  const base = buildBase8(ctx, root);
  const works = buildWorks8(ctx, base);
  const moon = buildMoon8(ctx, room, chartOfSky(room.sky), root);
  const env = {
    ctx, room, root, base, works, moon, has,
    set: (f: string, v: unknown = true) => state.set(f, v),
    live: () => started() && !has(F.finale),
    busy: { on: false },
    async play(fn: () => Promise<void>) {
      env.busy.on = true;
      input.locked = true;
      try {
        await fn();
      } finally {
        input.locked = false;
        env.busy.on = false;
      }
    },
    async cam(id: string, dur = 1, keep = true) {
      while (rig.busy) await wait(0.05);
      await rig.go(id, dur, keep);
    },
    relic: (p: Part) => ctx.relics[SEATS[p].from],
  } as Env8;

  // =====================================================================
  //  机位
  // =====================================================================
  rig.add({ id: 'an8', parent: null, target: V(0, 2.2, 0), yaw: 0.5, pitch: 0.36, dist: 23, yawRange: Infinity, pitchMin: 0.3, pitchMax: 1.0, distMin: 16, distMax: 30, label: '书斋' });
  rig.add({ id: 'xia8', parent: 'an8', target: V(0, 1.7, 0), yaw: 0.5, pitch: 0.24, dist: 11, yawRange: Infinity, pitchMin: 0.02, pitchMax: 1.15, distMin: 6, distMax: 20, label: '匣' });
  // 铜人站在漆屏背后，从案前望过去只露一个头顶：绕到屏那一边，人在近处、匣在远处
  rig.add({ id: 'yao8', parent: 'an8', target: V(15.5, 2.2, 10), yaw: 0.42, pitch: 0.35, dist: 31, yawRange: 0.2, label: '书斋' });
  rig.add({ id: 'suo8', parent: 'xia8', target: V(1.1, 2.1, 1.7), yaw: 0.12, pitch: 0.1, dist: 4.4, yawRange: 0.4, label: '钥匙' });
  const face = (id: string, at: THREE.Vector3, yaw: number, dist: number, label: string) =>
    rig.add({ id, parent: 'xia8', target: at, yaw, pitch: 0.14, dist, yawRange: 0.55, pitchMin: -0.05, pitchMax: 0.7, distMin: 2.2, distMax: 20, label });
  face('zuo_s', V(0, 1.02, HZ), 0, 5, '匣底 · 正面');
  face('zuo_n', V(0, 1.02, -HZ), Math.PI, 3.1, '匣底 · 北面');
  face('zuo_e', V(-HX, 1.02, 0), -Math.PI / 2, 2.8, '匣底 · 东面');
  face('zuo_w', V(HX, 1.02, 0), Math.PI / 2, 2.8, '匣底 · 西面');
  // 因果要在一个画面里看见：两面一起看的角上
  rig.add({ id: 'jiao_en', parent: 'xia8', target: V(-1.1, 1.15, -0.9), yaw: -Math.PI * 0.72, pitch: 0.2, dist: 7.6, yawRange: 0.4, label: '匣底' });
  rig.add({ id: 'jiao_ws', parent: 'xia8', target: V(1.1, 1.1, 0.9), yaw: 0.86, pitch: 0.2, dist: 7.4, yawRange: 0.4, label: '匣底' });
  rig.add({ id: 'tian8', parent: 'xia8', target: V(0, 5.2, 0), yaw: 0.45, pitch: 0.42, dist: 6.4, yawRange: Infinity, pitchMin: 0.1, pitchMax: 1.2, distMin: 4, distMax: 10, label: '匣顶' });
  // 匣子升起来：先低低地看着匣脚，再慢慢绕过去
  rig.add({ id: 'sheng8', parent: null, target: V(0, 1.15, 0), yaw: -0.4, pitch: 0.07, dist: 9.6, yawRange: 0.3 });
  // 站在匣边抬头：藻顶上的星在当中，镜托的环露在画面下沿（尺寸在 fit 里按横竖屏给）
  rig.add({ id: 'wang8', parent: 'tian8', target: V(0, 6.8, 0), yaw: 0.84, pitch: -1.1, dist: 1.8, yawRange: 0.001, pitchMin: -1.1, pitchMax: -1.1, distMin: 1.8, distMax: 1.81, label: '匣顶 · 抬头' });
  // 满屋动过一圈以后停的地方：匣子和镜托在下，那颗星正对着眼睛
  rig.add({ id: 'xing8', parent: null, target: V(0, 7.6, 0), yaw: 1.3, pitch: -0.5, dist: 14, yawRange: 0.25, pitchMin: -0.62, pitchMax: -0.3, distMin: 12, distMax: 16 });
  rig.add({ id: 'fin8', parent: 'an8', target: V(-0.9, 2.0, 0.6), yaw: -0.55, pitch: 0.32, dist: 9.6, yawRange: 0.3, pitchMin: 0.1, pitchMax: 0.6, distMin: 7, distMax: 13, label: '书案' });
  rig.add({ id: 'fin8k', parent: null, target: V(-0.9, -0.25, 0.6), yaw: -0.55, pitch: 0.32, dist: 14.9, yawRange: 0.2, pitchMin: 0.2, pitchMax: 0.45 });
  /** 横屏、竖屏各站多远 */
  const FAR: Readonly<Record<string, [number, number]>> = { an8: [23, 24.5], yao8: [31, 34], xia8: [11, 15], suo8: [4.4, 5.6], zuo_s: [5, 8.6], zuo_n: [3.1, 4.1], zuo_e: [2.8, 3.7], zuo_w: [2.8, 3.7], jiao_en: [7.6, 10.5], jiao_ws: [7.4, 10.5], tian8: [6.4, 7.5], sheng8: [9.6, 13], xing8: [14.5, 14.5], fin8: [9.6, 13] };
  const fit = () => {
    const tall = innerWidth < innerHeight ? 1 : 0;
    const up = has(F.key) && !has(F.feng);
    for (const [id, d] of Object.entries(FAR)) {
      const v = rig.views.get(id)!;
      v.dist = d[tall] * (id === 'xia8' && up ? 1.2 : 1);
      if (id === 'xia8') v.target.y = up ? 2.45 : 1.75;
      if (id === 'yao8') {
        v.target.set(tall ? 13 : 15.5, 2.2, tall ? 7 : 10);
        v.yaw = tall ? 0.9 : 0.42;
      }
      rig.refit(v);
    }
    /** 眼睛在哪（离匣心多远、多高、在哪个方位），仰多少度 */
    const stand = (id: string, out: number, h: number, az: number, up: number) => {
      const v = rig.views.get(id)!;
      const [a, e] = [THREE.MathUtils.degToRad(az), THREE.MathUtils.degToRad(up)];
      const r = out - v.dist * Math.cos(e);
      v.target.set(Math.sin(a) * r, h + v.dist * Math.sin(e), Math.cos(a) * r);
      v.yaw = a;
      v.pitch = -e;
      if (id === 'wang8') v.pitchMin = v.pitchMax = -e;
      rig.refit(v);
    };
    stand('wang8', tall ? 2.3 : 2.0, 5.2, tall ? 112 : 140, tall ? 71 : 64);
    stand('xing8', 14, 1.0, tall ? 86 : 78, tall ? 33 : 30);
  };
  fit();
  window.addEventListener('resize', fit);

  env.show = buildShow8(env);
  env.trips = buildTrips8(env);
  env.seats = buildSeats8(env);
  env.night = buildNight8(env);
  stage.onUpdate((dt, t) => {
    if (!root.visible) return;
    const id = rig.current.id;
    moon.rest(id.replace(/_n$/, (m) => (id === 'zuo_n' ? m : '')), has(F.finale) ? 0.4 : 1);
    moon.update(dt, t);
  });

  // 点哪儿看哪儿：书斋里点匣子，凑近匣子
  const zone = (view: string, from: string, at: THREE.Vector3, size: [number, number, number], when: () => boolean) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), padMat());
    m.position.copy(at);
    root.add(m);
    input.addZone(m, view, from, () => started() && !env.busy.on && when());
  };
  for (const from of ['an8', 'yao8']) zone('xia8', from, V(0, 2.5, 0), [5.2, 5.2, 4.2], () => true);
  const open = () => has(F.key) && !has(F.lens);
  zone('suo8', 'xia8', V(1.35, 2.35, 1.8), [1.1, 1.3, 0.5], () => !has(F.key));
  const wall = (view: string, side: Side) => {
    const [x, z] = side === 's' ? [0, HZ] : side === 'n' ? [0, -HZ] : side === 'w' ? [HX, 0] : [-HX, 0];
    // 整面都收，匣身也算；只认朝着人的这几面，不然从前头点过去会落到背面
    const facing = () => stage.camera.position.x * Math.sign(x) + stage.camera.position.z * Math.sign(z) > Math.abs(x || z);
    zone(view, 'xia8', V(x, 2.1, z), side === 's' || side === 'n' ? [4.2, 4.2, 0.3] : [0.3, 4.2, 3.2], () => open() && facing());
  };
  for (const [v, s] of [['zuo_s', 's'], ['zuo_n', 'n'], ['zuo_e', 'e'], ['zuo_w', 'w']] as const) wall(v, s);
  // 近景里转过墙角：点旁边那一面就转过去
  for (const [v, s, from] of [['zuo_e', 'e', 'zuo_s'], ['zuo_w', 'w', 'zuo_s'], ['zuo_e', 'e', 'zuo_n'], ['zuo_w', 'w', 'zuo_n'], ['zuo_s', 's', 'zuo_e'], ['zuo_n', 'n', 'zuo_e'], ['zuo_s', 's', 'zuo_w'], ['zuo_n', 'n', 'zuo_w']] as const) {
    const [x, z] = s === 's' ? [0, HZ] : s === 'n' ? [0, -HZ] : s === 'w' ? [HX, 0] : [-HX, 0];
    zone(v, from, V(x, 0.95, z), s === 's' || s === 'n' ? [3.6, 1.9, 0.2] : [0.2, 1.9, 2.6], open);
  }

  // 近景里往旁边拖，拖过柱子还不停手，就换到那一面，不用先退后
  {
    const ROUND = ['zuo_s', 'zuo_w', 'zuo_n', 'zuo_e'];
    let over = 0;
    rig.onChange.push(() => (over = 0));
    rig.onEdge = (rest, s) => {
      const i = ROUND.indexOf(rig.current.id);
      if (!rest || i < 0 || !open() || !env.live() || env.busy.on) return void (over = 0);
      over = Math.sign(rest) === Math.sign(over) ? over + rest : rest;
      if (Math.abs(over) < 64 * s) return;
      const to = ROUND[(i + (over > 0 ? 1 : 3)) % 4];
      over = 0;
      void rig.go(to, 0.9, false);
    };
  }

  // =====================================================================
  //  案头师父的信：末行朱笔这时才看得清
  // =====================================================================
  const LETTER = ITEMS.letter.note!;
  const RED = '匣底还有一层。\n物各归位，匣自合。';
  const letterNote = {
    title: LETTER.title,
    sign: LETTER.sign,
    body: `${LETTER.body}\n${RED.split('\n').map((l) => `<span style="color:#a02c1a">${l}</span>`).join('\n')}`,
  };
  const letterMesh = (() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 720;
    const q = c.getContext('2d')!;
    const img = ctx.mats.paper.map?.image as HTMLImageElement | undefined;
    if (img && img.width > 8) q.drawImage(img, 0, 0, c.width, c.height);
    else {
      q.fillStyle = '#d9c7a0';
      q.fillRect(0, 0, c.width, c.height);
    }
    q.fillStyle = 'rgba(30,18,10,0.82)';
    q.font = `34px ${FONT_KAI}`;
    q.textAlign = 'center';
    // 和第一关案上那封一样的竖排行气（room.ts），末行朱笔
    const lines = ['吾徒亲启', '为师一生所学尽藏此匣', '匣有四面各镇一象', '四象归位璇玑自开', '夜观北斗方知寒暑流转', '匣底还有一层', '物各归位匣自合'];
    lines.forEach((ln, i) => {
      if (i >= lines.length - 2) q.fillStyle = 'rgba(170,40,20,0.95)';
      const x = c.width - 70 - i * 62;
      [...ln].forEach((ch, j) => q.fillText(ch, x, 110 + j * 44));
    });
    // 纸压暗一些：月光落在案头，照第一关的白纸会爆成一块白
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.4), new THREE.MeshStandardMaterial({ map: canvasTex(c), color: new THREE.Color(0.4, 0.38, 0.35), roughness: 1 }));
    m.rotation.set(-Math.PI / 2, 0, -0.28);
    m.position.set(3.64, 0.012, 2.1);
    m.receiveShadow = true;
    return m;
  })();
  root.add(letterMesh);
  input.add(letterMesh, {
    name: '师父的信',
    views: ['an8', 'xia8'],
    enabled: () => env.live() && !env.busy.on,
    onClick: () => {
      sfx.paper();
      void hud.showNote(letterNote).then(() => {
        if (!has(F.key)) hud.say('钥匙还插在正面的锁上。', 4.5);
      });
    },
  });

  // =====================================================================
  //  开局：钥匙再转半圈，匣子升起来
  // =====================================================================
  const key = drawer.key;
  const keyHit = padBox(0.72, 0.9, 0.8, [0, 0, 0.1], key);
  let last: number | null = null;
  let turned = 0;
  let tick = 0;
  const setKey = (a: number) => {
    turned = a;
    key.rotation.z = -a;
  };
  const enough = () => void env.play(async () => {
    const a = turned;
    await tween(0.18, (k) => setKey(a + (Math.PI - a) * k), ease.out);
    await rise();
  });
  const back = () => {
    const a = turned;
    if (a < 0.02) return;
    void tween(0.4, (k) => last === null && !env.busy.on && setKey(a * (1 - k)), ease.outBack);
  };
  input.add(keyHit, {
    name: '钥匙',
    views: ['an8'],
    enabled: () => env.live() && !has(F.key) && !env.busy.on && rig.current.id !== 'an8',
    onDragStart: (c) => {
      last = angleAround(c.ray, key, V(0, 0, 1), V(1, 0, 0));
      tick = 0;
    },
    onDrag: (c) => {
      const a = angleAround(c.ray, key, V(0, 0, 1), V(1, 0, 0));
      if (a === null || last === null) return;
      const d = Math.atan2(Math.sin(a - last), Math.cos(a - last));
      last = a;
      setKey(clamp(turned - d, -0.08, Math.PI));
      if (Math.floor(turned / 0.4) !== tick) {
        tick = Math.floor(turned / 0.4);
        sfx.pawl(0.7);
      }
      if (turned > Math.PI - 0.3) {
        last = null;
        enough();
      }
    },
    onDragEnd: (c) => {
      if (last === null) return;
      last = null;
      if (c.click) return;
      if (turned > 0.25) hud.say('松手就弹回来了。要一口气转半圈。', 3);
      back();
    },
    onClick: () => {
      last = null;
      void env.play(async () => {
        sfx.strain(0.5);
        await tween(0.9, (k) => setKey(Math.PI * k), ease.stiff);
        await rise();
      });
    },
  });

  /** 匣子升起来：底座先落到案上，匣脚留在原地，铜柱顶着匣子慢慢往上；错金线跟着一道道亮，灰往下掉 */
  const rise = async () => {
    state.set(F.key);
    sfx.clunk(1);
    sfx.latch();
    hud.hush();
    hud.setChrome(false);
    jolt(rig, 0.012);
    await wait(0.35);
    fit();
    void env.cam('sheng8', 1.7, false);
    // 匣肚里先有动静
    sfx.rumble(1.6);
    await tween(1.3, (k) => (ctx.box.position.x = 0.012 * Math.sin(k * 60) * Math.sin(Math.PI * k)), ease.linear);
    ctx.box.position.x = 0;
    base.gild(0, 0);
    sfx.slide(0.4, 0.7);
    await tween(0.55, (k) => base.drop(1 - k), ease.thud);
    base.drop(0);
    sfx.stomp(1);
    jolt(rig, 0.035, 0.4);
    await wait(0.45);
    moon.shed();
    sfx.rise8(5.6);
    void turnView(6.4);
    await tween(5.4, (k) => {
      base.lift(k);
      base.spin(k * 3);
      // 扫光跟在匣底后头：露出一截，亮一截
      base.gild(0.2 + 1.7 * k, 0.12 * k);
    }, ease.haul);
    sfx.stomp(0.8);
    sfx.latch();
    jolt(rig, 0.024, 0.35);
    void tween(1.6, (k) => base.gild(1.9 + 0.68 * k, 0.12), ease.linear).then(() => base.gild(9, 0.12));
    await wait(0.35);
    // 六个空座，轮廓挨个亮一下
    PARTS.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b)).forEach((p, i) =>
      void wait(i * 0.28).then(() => {
        sfx.bell([392, 440, 523.25, 587.33, 659.25, 783.99][i], 0.05, 0, 1.6);
        void env.seats.glint(p, 1.7);
      }));
    await wait(1.7);
    hud.say('匣底还有一层，空着六个座。', 5);
    hud.setChrome(true);
    await env.cam('xia8', 1.4);
  };
  const order: Part[] = ['chi8', 'jing8', 'ding8', 'yue8', 'niao8', 'zhu8'];
  /** 升的时候镜头从匣脚慢慢退开、绕过去：先看见东面，再是正面、西面 */
  const turnView = async (dur: number) => {
    while (rig.busy) await wait(0.05);
    const v = rig.current;
    const [y0, p0, d0, t0] = [rig.yaw, rig.pitch, rig.dist, v.target.y];
    const free = rig as unknown as { gYaw: number; gPitch: number; gDist: number };
    await tween(dur, (k) => {
      rig.yaw = free.gYaw = y0 + 1.1 * k;
      rig.pitch = free.gPitch = p0 + 0.09 * k;
      rig.dist = free.gDist = d0 * (1 + 0.36 * k);
      rig.target.y = t0 + 1.25 * k;
    }, ease.inOutSine);
  };

  // =====================================================================
  //  开关、读档
  // =====================================================================
  /** 点镜子先拿在手上，再点一次才细看 */
  const lensReader = () => {
    if (inv.held === 'lens') return inv.examine('lens');
    inv.held = 'lens';
    sfx.tick();
    inv.refresh();
  };
  const begin = () => {
    env.night.begin();
    // 第五关的 show8 会把物品栏里透光镜的点法清回默认，所以在它后头登记
    inv.readers.set('lens', lensReader);
    void drawer.set(false, false, true);
  };
  /** 物品栏：手里该有什么，全照记录算。搁在口上没推进去的，还在手里 */
  const carry = () => {
    const items: string[] = [];
    if (!has(F.lens)) items.push('lens');
    if (!has(F.heart)) items.push(L7_ITEM.xin);
    for (const p of PARTS) if (has(got(p)) && !has(fixed(p))) items.push(p);
    state.items = has(F.finale) ? [] : items;
    state.save();
    inv.drop();
    inv.refresh();
    hud.setLens(state.items.includes('lens'), false);
  };
  const restore = () => {
    setKey(has(F.key) ? Math.PI : 0);
    fit();
    env.seats.settle();
    env.trips.settle();
    env.show.settle();
    for (const p of PARTS) if (has(got(p))) moon.dust.awake([0, 2, 5, 4, 6, 3][PARTS.indexOf(p)]);
  };
  ctx.startL8 = passage(ctx, 8, 'an8', () => {
    begin();
    restore();
    carry();
  }, () => {
    void wait(9).then(() => {
      if (!has(F.key) && !hud.noteOpen && !inv.isExamining && rig.current.id === 'an8' && !env.busy.on) hud.say('师父的信还压在案头，点开看看。', 5);
    });
  });

  // 行记里的斋图：点哪一处，过一道暗场就到
  const stations: Record<number, string> = { 1: 'xia8', 2: 'yi8', 3: 'xy8', 4: 'che8', 5: 'jing8', 6: 'zhong8', 7: 'ren8', 8: 'an8' };
  const fadeTo = (v: number, dur: number) => {
    const u = stage.grade.uniforms.uFade;
    const from = u.value as number;
    return tween(dur, (k) => (u.value = from + (v - from) * k), ease.inOutSine);
  };
  ctx.visit = (n) => {
    const view = stations[n];
    if (!view || !env.live() || env.busy.on || input.locked || rig.busy || !hud.chromeShown || rig.current.id === view) return;
    if ((!has(F.key) || has(F.lens)) && n !== 1 && n !== 8) return;
    return () =>
      void env.play(async () => {
        await fadeTo(0, 0.4);
        rig.snap(view);
        await fadeTo(1, 0.45);
      });
  };

  if (started()) {
    hud.clearEnded();
    begin();
    restore();
    carry();
    rig.snap(has(F.finale) ? 'fin8' : has(F.show) && !has(F.feng) ? 'xing8' : has(F.lens) && !has(F.feng) ? 'wang8' : 'xia8');
    if (has(F.finale)) {
      hud.setChrome(false);
      hud.setEnded();
    }
  }
}
