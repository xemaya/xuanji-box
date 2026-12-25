import * as THREE from 'three';
import { angleAround } from '../../engine/interact';
import { ease, lerp, tween, wait } from '../../engine/tween';
import { addPickup, type L7Env } from './env7';
import { type Jing, jingDone, JING_N, L7_FLAG, L7_SAVE, mod, readJing, whole } from './logic';
import { V } from './shell7';
import type { Voice } from './voice7';

const STEP = (Math.PI * 2) / JING_N;

/**
 * 护心镜：镜面两圈活圈，拼的是一条盘龙。没有气的时候两圈咬死着；肺装上，镜心一鼓，圈就松了。
 * 捏住一圈绕着镜心转，外圈连着里圈一起走，里圈自己走，一格一咔。接成整龙，镜面像一扇小门弹开。
 */
export function setupMirror(env: L7Env, voice: Voice) {
  const { ctx, fig, has, active, busy, on } = env;
  const { state, hud, sfx, input, stage } = ctx;
  const { jing } = fig;

  /** 两圈眼下在第几格；转着的时候带小数 */
  let j: Jing = readJing(state.get(L7_SAVE.jing, null), has);
  let running = false;
  /** 外圈、里圈各转过一回没有：头一回说一句谁带着谁 */
  const told = [false, false];
  const open = () => has(L7_FLAG.he);

  let g: { ring: 0 | 1; a: number; sum: number; cell: number } | null = null;
  const Z = V(0, 0, 1);
  const UP = V(0, 1, 0);
  /** 顺着钟表为正 */
  const angle = (r: THREE.Ray) => {
    const a = angleAround(r, jing.rings[0], Z, UP);
    return a === null ? null : -a;
  };
  const place = (ring: 0 | 1, d: number) => jing.turn(ring ? [j[0], j[1] + d] : [j[0] + d, j[1] + d]);

  const pop = async () => {
    state.set(L7_FLAG.he);
    busy.on = true;
    // 龙从头亮到尾
    sfx.solve();
    void tween(1.0, (k) => jing.bright(lerp(voice.sight ? 1 : 0.35, 2.2, Math.sin(Math.PI * k))), ease.linear).then(() => jing.bright(1));
    await wait(0.75);
    sfx.latch();
    await tween(1.0, (k) => jing.open(k), ease.settle);
    busy.on = false;
    hud.say('龙接上了，镜面像一扇小门弹开。里头是一盏八角小灯笼。', 4.5);
  };
  const finish = async (ring: 0 | 1, from: number) => {
    const n = Math.round(from);
    running = true;
    await tween(0.18, (k) => place(ring, lerp(from, n, k)), ease.outBack);
    j = ring ? [j[0], mod(j[1] + n, JING_N)] : [mod(j[0] + n, JING_N), mod(j[1] + n, JING_N)];
    jing.turn(j);
    running = false;
    if (!n) return void sfx.gear(0.5);
    sfx.click(0.6);
    if (jingDone(j)) return void pop();
    state.set(L7_SAVE.jing, [...j]);
    if (!told[ring]) {
      told[ring] = true;
      hud.say(ring ? '里圈自己转，外圈不动。外圈一转，里圈就得跟着走。' : '外圈一转，里圈也跟着走。', 4);
    } else if (j[0] === 0 && ring === 0) hud.say('最外一圈的龙，和镜边接上了。', 3);
  };
  const shake = (ring: 0 | 1, d: number) => {
    running = true;
    sfx.deny();
    void tween(0.36, (k) => place(ring, d * (1 - k) + 0.05 * Math.sin(k * 20) * (1 - k)), ease.linear).then(() => {
      jing.turn(j);
      running = false;
    });
    hud.say('护心镜的两圈挤在一处，咬得死死的，拧不动。镜面塌着，像少了一口气撑着它。', 4);
  };
  jing.hits.forEach((hit, i) => {
    const ring = i as 0 | 1;
    input.add(hit, {
      name: ring ? '护心镜的里圈' : '护心镜的外圈',
      views: ['jing7'],
      cursor: 'grab',
      enabled: () => active() && !busy.on && !open(),
      onDragStart: (d) => {
        if (running) return void (g = null);
        const a = angle(d.ray);
        g = a === null ? null : { ring, a, sum: 0, cell: 0 };
      },
      onDrag: (d) => {
        if (!g) return;
        const a = angle(d.ray);
        if (a === null) return;
        g.sum += Math.atan2(Math.sin(a - g.a), Math.cos(a - g.a));
        g.a = a;
        const v = g.sum / STEP;
        if (!on('fei7')) return place(ring, 0.16 * Math.tanh(v));
        place(ring, v);
        const c = Math.round(v);
        if (c !== g.cell) {
          g.cell = c;
          sfx.gear(1);
        }
      },
      onDragEnd: (d) => {
        const h = g;
        g = null;
        if (d.click || !h) return;
        const v = h.sum / STEP;
        if (on('fei7')) void finish(ring, v);
        else shake(ring, 0.16 * Math.tanh(v));
      },
      onClick: () => {
        if (running) return;
        if (!on('fei7')) return shake(ring, 0.04);
        // 点一下：晃一晃，看得出转的是哪一圈
        running = true;
        sfx.gear(0.8);
        void tween(0.5, (k) => place(ring, 0.3 * Math.sin(Math.PI * 2 * k) * (1 - k)), ease.linear).then(() => {
          jing.turn(j);
          running = false;
        });
        hud.say(ring ? '里圈松着，按住了能绕着镜心转。' : '外圈松着，按住了能绕着镜心转。', 3);
      },
    });
  });

  addPickup(env, fig.stash['心'], 'xin7', {
    views: ['jing7'], pad: 0.03, when: open,
    onPick: () => hud.say('护心镜里头，是一颗木头的心。', 3.5),
  });

  // 肝装上，两道眼光落在镜面上，断纹就看得清；没有肝，镜面是暗的
  let lum = -1;
  // 凑近了看镜面：胸口那盏灯（装上心以前闲着）挪到镜子左边，贴着面扫过去，龙身一半亮一半暗
  const lamp = fig.heartLight;
  const home = lamp.position.clone();
  const SCAN = V(-0.62, 4.78, 0.74);
  let scan = 0;
  stage.onUpdate((dt) => {
    if (!has(L7_FLAG.start) || has('l8_start')) return;
    const near = +(ctx.rig.current.id === 'jing7' && !on('xin7') && active());
    if (near || scan) {
      scan += (near - scan) * (1 - Math.exp(-dt * 4));
      if (!near && scan < 0.02) scan = 0;
      lamp.position.copy(scan ? SCAN : home);
      lamp.intensity = 0.42 * scan;
    }
    if (busy.on) return;
    const to = open() ? 0.9 : voice.sight ? 1 : 0.3;
    if (Math.abs(to - lum) < 0.004) return;
    lum = lum < 0 ? to : lum + (to - lum) * (1 - Math.exp(-dt * 3));
    jing.bright(lum);
  });

  return {
    async close() {
      if (!open()) return;
      await tween(0.35, (k) => jing.open(1 - k), ease.in);
      sfx.click();
    },
    settle: () => {
      j = readJing(state.get(L7_SAVE.jing, null), has);
      jing.turn(j);
      jing.open(open() && !whole(has) ? 1 : 0);
    },
    get jing(): Jing {
      return j;
    },
  };
}
