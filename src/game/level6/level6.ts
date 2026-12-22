import { passage, nextChapter, closing } from '../passage';
import * as THREE from 'three';
import { ease, jolt, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { hitMat } from '../mats';
import type { Room } from '../room';
import { buildQing, buildRack } from './bells6';
import {
  describeSrc,
  hear,
  hintsL6,
  L6_FLAG,
  L6_ITEM,
  L6_SAVE,
  LUSHU,
  PU,
  resumeTune,
  sceneFromFlags,
  srcOf,
  STAR,
  strokesOf,
  sweep,
  tailOf,
  toneOf,
  type Src,
  type Tune,
} from './logic';
import { buildPu } from './pu6';
import { buildQi } from './qi6';
import { buildStation6, FLOOR, PU_AT, PU_TALL, QI, RACK, sunRoom } from './station6';
import { capDirSpecular } from './tex6';

/**
 * 第六关《律吕》（2026-12-22 重做成「钟、管、星」，设计见 docs/levels/L6/DESIGN.md 开头一节，纯逻辑在 ./logic.ts）。
 *
 * 敲钟 → 圆案上对应的铜管飞灰 → 灰在谱架的槽里升到那根管的高度；六道槽填满，案面上连出半颗星，抽屉弹开。
 * 抽屉里的玉磬上刻着整颗星；挂上磬，照同样的步幅把星敲完。
 */

/** 这一关带进来的东西（契约：只有透光镜；透光镜这一关不用，跟着走） */
const L6_KEEP = ['lens'];
/** 本关的曝光（舞台默认 1.05）：午后，比夜里的第一关亮 */
const L6_EXPOSURE = 1.5;
/** 冷轮廓光在案面漆上的高光上限（线性亮度）。平时远不到；只压正对反射方向时那一片 */
const SKY_GLOSS_CAP = 0.025;

/** 小钟的音高：黄钟定在 C5，其余照三分损益的律数（管长反比）；清大吕高一个八度 */
const freqOf = (lu: number, high = false) => 523.25 * (81 / LUSHU[lu]) * (high ? 2 : 1);

const MASTER_NOTE = {
  title: '管里的字条',
  body: '冬至那天夜半，没有人敲钟。\n最高的那根管，黄钟，\n自己飞起了灰。\n我抬起头，看见一颗不认识的星。\n翻遍星图，没有它。',
  sign: '师 记',
};

export function hints6(ctx: Ctx): string[] {
  return hintsL6((f) => ctx.state.has(f));
}

export function buildLevel6(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv, mats } = ctx;
  const scene = stage.scene;
  const has = (f: string) => state.has(f);
  const started = () => has(L6_FLAG.start);
  /** 还在解（星接完以后就是结局了） */
  const playing = () => started() && !has(L6_FLAG.sheng);

  // =====================================================================
  //  器物
  // =====================================================================
  const st = buildStation6(ctx);
  const rack = buildRack(ctx);
  rack.root.position.copy(RACK);
  scene.add(rack.root);
  const qi = buildQi(ctx);
  qi.root.position.copy(QI);
  scene.add(qi.root);
  // 案面是平的漆面：镜头转到冷轮廓光的反射方向时整面泛成灰蓝白（2026-12-12 冷玩，通关前后都一样）。只封这盏灯在这块面上的高光
  for (const m of qi.lacquer) capDirSpecular(m, st.sky, SKY_GLOSS_CAP);
  const pu = buildPu(ctx);
  scene.add(pu.root);

  // 磬：抽屉里一块、挂上以后在架上（同一个模型挪来挪去）
  const qing = buildQing(mats).root;
  qing.scale.setScalar(0.84);
  const qingZone = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.5, 0.6), hitMat());
  qingZone.position.set(0.27, -0.55, 0);
  qing.add(qingZone);
  const placeQing = (where: 'drawer' | 'hook' | 'none') => {
    qing.removeFromParent();
    qing.visible = where !== 'none';
    const cord = rack.qingAt.getObjectByName('cord');
    if (cord) cord.visible = where === 'hook';
    // 挂上以后 C 形钩收掉，绳系在钩杆上（剪影像衣架——G5 美术第二、四轮）；空钩照旧是线索
    rack.hook.children[1].visible = where !== 'hook';
    if (where === 'drawer') {
      pu.tray.add(qing);
      qing.position.set(-0.22, 0.16, -0.42);
      qing.rotation.set(-Math.PI / 2, 0, 0);
    } else if (where === 'hook') {
      rack.qingAt.add(qing);
      // 倨孔（磬本地 (0, -0.12)）正套在钩上；鼓长而重，挂起来鼓那头微微往下沉
      const tilt = -0.12;
      const r = 0.12 * qing.scale.x;
      qing.position.set(-r * Math.sin(tilt), r * Math.cos(tilt), 0);
      qing.rotation.set(0, 0, tilt);
    }
  };

  // =====================================================================
  //  机位
  // =====================================================================
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  /** 入关：从架子左前方斜看，钟磬架是主角，圆案压在前景下沿，谱架挨着架脚 */
  rig.add({ id: 'hall6', parent: null, target: V(1.0, -3.4, -31), yaw: -0.36, pitch: 0.3, dist: 22, yawRange: 0.6, pitchMin: 0.1, pitchMax: 0.75, distMin: 14, distMax: 23 });
  /** 操作：正面，六口钟、十二根管、六道槽同时在画面里 */
  rig.add({ id: 'play6', parent: 'hall6', target: V(0.9, -4.7, -30.5), yaw: 0.0, pitch: 0.46, dist: 20.5, yawRange: 0.35, pitchMin: 0.12, pitchMax: 0.85, distMin: 10, distMax: 22, label: '钟磬架' });
  /** 圆案近观：从上往下看灰线 */
  rig.add({ id: 'qi6', parent: 'play6', target: V(QI.x, FLOOR + 4.4, QI.z + 0.2), yaw: 0, pitch: 1.08, dist: 11, yawRange: 0.7, pitchMin: 0.55, pitchMax: 1.4, distMin: 6, distMax: 13, label: '圆案' });
  {
    const rz = new THREE.Mesh(new THREE.BoxGeometry(18, 12, 4), new THREE.MeshBasicMaterial());
    rz.position.set(0, 6, 0);
    rack.root.add(rz);
    input.addZone(rz, 'play6', 'hall6', started);
    const qz = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 4.3, 24), new THREE.MeshBasicMaterial());
    qz.position.y = 2.1;
    qi.root.add(qz);
    input.addZone(qz, 'play6', 'hall6', started);
    const qz2 = qz.clone();
    qi.root.add(qz2);
    input.addZone(qz2, 'qi6', 'play6', started);
    const pz = new THREE.Mesh(new THREE.BoxGeometry(3.8, 4.6, 2), new THREE.MeshBasicMaterial());
    pz.position.y = 2.3;
    pu.root.add(pz);
    input.addZone(pz, 'play6', 'hall6', started);
  }

  // =====================================================================
  //  敲钟 → 飞灰 → 填槽 / 接星
  // =====================================================================
  let tune: Tune = resumeTune(sceneFromFlags(() => false), null);
  let busy = false;
  const told = { lid: false, wrong: 0, lens: false, first: false, tube: false, sweep: false, count: 0, big: 0, small: 0 };
  const keep = () => state.set(L6_SAVE.tune, { phase: tune.phase, got: tune.got, laid: [...tune.laid] });

  const heard = () => state.get<number>(L6_SAVE.heard, 0);
  /** answer = 管子应不应：玉磬在解谜时只响，不喷灰（它不画星，喷了反而像在画） */
  const ring = (src: Src, part?: number, answer = true) => {
    const lu = toneOf(src);
    if (src === 'qing') {
      // 玉声：清、短
      sfx.bell(freqOf(lu), 0.13, 0, 1.0);
      sfx.bell(freqOf(lu) * 3.01, 0.03, 0, 0.5);
    } else sfx.bell(freqOf(lu, src === 'c5'), src[0] === 'z' ? 0.2 : 0.17, 0, src[0] === 'z' ? 3.6 : 3.0);
    void rack.strike(src, part);
    if (!answer) return;
    qi.puff(lu);
    qi.glint(lu);
  };

  /** 灰停在哪根管脚下，那里就亮着 */
  const mark = () => qi.here(playing() && tune.got > 0 ? tailOf(tune) : -1);

  /** 六道槽填满：半颗星、抽屉弹开 */
  const opened = async () => {
    busy = true;
    input.locked = true;
    state.set(L6_FLAG.shu);
    await wait(0.8);
    pu.blaze();
    for (let k = 0; k < 5; k++) qi.pulse(k);
    sfx.latch();
    await wait(0.7);
    placeQing('drawer');
    sfx.slide(0.9, 0.7);
    await tween(1.1, (k) => pu.setDrawer(k), ease.haul);
    sfx.solve();
    hud.say('六道槽都满了。圆案上的灰连成了半颗星，谱架底下的抽屉弹开了。', 7);
    input.locked = false;
    busy = false;
  };

  const HAN = ['零', '一', '两', '三', '四', '五'];
  const listen = (lu: number) => {
    const sc = sceneFromFlags(has);
    if (!sc.listening || !playing()) return;
    const r = hear(tune, lu);
    tune = r.tune;
    keep();
    const ev = r.ev;
    if (ev.kind === 'fit') {
      pu.ask(-1);
      if (ev.full) busy = true;
      void pu.rise(ev.slot, lu).then(async () => {
        sfx.tick();
        if (ev.slot > 0) await qi.stroke(PU[ev.slot - 1], PU[ev.slot]);
        mark();
        if (ev.full) return void opened();
        pu.ask(tune.phase === 'pu' ? tune.got : -1);
        if (ev.slot === 1) hud.say('这一道也对上了。灰从上一根管脚，扫到了这一根。', 4);
      });
    } else if (ev.kind === 'long' || ev.kind === 'short') {
      told.wrong++;
      void pu.rise(ev.slot, lu).then(() => {
        const big = ev.kind === 'long';
        if (told.wrong >= 4 && !has(L6_FLAG.side)) {
          told.wrong = -8;
          return hud.say('每口钟的两边各有一只金色小鸟，还没有敲过。', 5);
        }
        if (big ? told.big++ < 3 : told.small++ < 3) hud.say(big ? '灰冒出了槽头：这根管高了。' : '灰没够到槽头：这根管矮了。', 2.6);
      });
    } else if (ev.kind === 'same') hud.say('灰已经停在这根管脚下了。', 2.4);
    else if (ev.kind === 'stroke') {
      const drawn = qi.stroke(ev.from, ev.to);
      if (ev.judge === undefined) {
        // 只报数，不说对错（六笔一起看）
        const n = tune.laid.length;
        const long = n > told.count;
        told.count = Math.max(told.count, n);
        void drawn.then(mark);
        hud.say(`${HAN[n]}笔。${n === 1 && long ? '画完六笔，再看走得对不对。' : n === 2 && long ? '画错了，点案心的铜钮，能扫掉最后一笔。' : n === 5 ? '再一笔就画完了。' : ''}`, long ? 4 : 2);
        return;
      }
      const left = ev.judge;
      busy = true;
      void drawn.then(async () => {
        input.locked = true;
        await wait(0.5);
        if (left === 6) {
          state.set(L6_FLAG.sheng);
          mark();
          await finale();
        } else {
          sfx.slide(0.25, 0.5);
          qi.crumble(5 + left);
          mark();
          hud.say(left ? `${left === 1 ? '头一笔走对了，' : `头${HAN[left]}笔步子一样大，`}留下了。后面的灰都散了。` : '六笔都散了。看看前半颗星：每一笔，跨过的管子一样多。', 6);
        }
        input.locked = false;
        busy = false;
      });
    }
  };

  const strike = (src: Src, part?: number) => {
    const lu = toneOf(src);
    ring(src, part, src !== 'qing' || !playing());
    if (src !== 'qing' && !(heard() & (1 << lu))) state.set(L6_SAVE.heard, heard() | (1 << lu));
    if (src[0] === 'c' && !has(L6_FLAG.side)) {
      state.set(L6_FLAG.side);
      hud.say('敲在小鸟上，飞灰的换了一根管。原来一口钟有两声。', 5);
    } else if (!told.first && tune.phase === 'pu' && !tune.got) {
      told.first = true;
      hud.say('钟一响，圆案上有一根管喷出灰来。谱架上亮着的那道槽，在等一样高的灰。', 6);
    }
    if (src !== 'qing') listen(lu);
  };

  // 六口钟、十二个点区；钟身上半和甬也能点，敲正面（G5 冷玩第二轮：点在钟的上半截没反应）
  const glowTo = new Map<THREE.Mesh, number>();
  rack.bells.forEach((b, i) => {
    const bind = (z: THREE.Mesh, part: number) => {
      const src = (part === 0 ? `z${i}` : `c${i}`) as Src;
      input.add(z, {
        name: `${describeSrc(src)}${part === 1 ? '左' : ''}`,
        // 远景里也敲得响：一点钟就响，镜头同时走近（冷玩：头一下只拉近、没声，以为点错了）
        views: ['play6', 'hall6'],
        enabled: () => started() && !has('l7_start') && !busy,
        cursor: 'pointer',
        onHover: (on) => {
          glowTo.set(b.glows[part], on ? 1 : 0);
          // 敲响过的：指着它，对应的那根管也亮一下
          if (on && heard() & (1 << toneOf(src))) qi.glint(toneOf(src));
        },
        onDragStart: () => rack.raise(src, part),
        onClick: () => {
          if (rig.current.id === 'hall6') void rig.go('play6');
          strike(src, part);
        },
      });
    };
    b.zones.forEach((z, part) => bind(z, part));
    for (const z of b.upper) bind(z, 0);
  });
  // 点管子：亮出是哪口钟管它
  qi.zones.tubes.forEach((z, lu) =>
    input.add(z, {
      name: `铜管${lu}`,
      views: ['play6', 'qi6'],
      enabled: () => started() && !has('l7_start') && !busy,
      cursor: 'pointer',
      onClick: () => {
        qi.glint(lu);
        sfx.tick();
        if (!(heard() & (1 << lu))) return void hud.say('这根管还没有飞过灰：管它的那一处，还没有敲过。', 3.5);
        const src = srcOf(lu);
        const b = rack.bells[Number(src.slice(1))];
        for (const g of src[0] === 'z' ? [b.glows[0]] : [b.glows[1], b.glows[2]]) {
          glowTo.set(g, 2.4);
          setTimeout(() => glowTo.set(g, 0), 1500);
        }
        hud.say(`管它的是${describeSrc(src).replace('口', '口钟的')}。`, 3);
      },
    }),
  );

  // 磬：挂上以后点它，响一声、拿到眼前看刻着的星（不记进星里）
  input.add(qingZone, {
    name: '玉磬',
    views: ['play6'],
    enabled: () => started() && !busy && sceneFromFlags(has).qingHung,
    cursor: 'pointer',
    onDragStart: () => rack.raise('qing'),
    onClick: () => {
      strike('qing');
      if (playing()) void wait(0.45).then(() => !busy && inv.examine(L6_ITEM.qing));
    },
  });
  // 架尾空钩：挂磬
  input.add(rack.hookZone, {
    name: '空钩',
    views: ['play6'],
    enabled: () => playing() && !busy && !sceneFromFlags(has).qingHung,
    onClick: () => {
      if (!sceneFromFlags(has).qingInHand) return void hud.say('一只空钩。这里原来还挂着一样东西。', 4);
      // 手里只有它能挂：不必先选中（一点就挂）
      state.items = state.items.filter((i) => i !== L6_ITEM.qing);
      inv.drop();
      inv.refresh();
      state.set(L6_FLAG.qing);
      placeQing('hook');
      sfx.clunk(0.6);
      void wait(0.5).then(() => ring('qing', undefined, false));
      void wait(0.6).then(() => hud.say('磬挂上了。现在每敲一声，灰就从亮着的管脚扫到新响的那一根。照磬上那颗星，画完剩下的六笔。', 9));
    },
  });
  // 谱架：抽屉、屏
  input.add(pu.zones.drawer, {
    name: '抽屉',
    views: ['play6', 'hall6'],
    enabled: () => playing() && !busy && sceneFromFlags(has).drawer,
    cursor: 'pointer',
    onClick: () => {
      state.set(L6_FLAG.qingGot);
      placeQing('none');
      inv.add(L6_ITEM.qing);
      sfx.pickup();
      void tween(0.8, (k) => pu.setDrawer(1 - k), ease.inOut);
      void wait(0.35).then(() => inv.examine(L6_ITEM.qing));
    },
  });
  input.add(pu.zones.panel, {
    name: '谱屏',
    views: ['play6'],
    enabled: () => playing() && !busy,
    onClick: () => void hud.say(tune.phase === 'pu' ? '六道槽，长短不一。亮着的那道，在等一样高的灰。' : '六道槽都满了。', 4),
  });
  // 案心的铜盖：扫掉最后一笔
  input.add(qi.zones.lid, {
    name: '铜盖',
    views: ['qi6', 'play6'],
    enabled: () => playing() && !busy,
    onClick: () => {
      const n = strokesOf(tune).length;
      const t = sweep(tune);
      if (t !== tune) {
        tune = t;
        keep();
        qi.crumble(n - 1);
        mark();
        sfx.slide(0.2, 0.4);
        if (!told.sweep) hud.say('最后一笔灰扫掉了。', 2.5);
        told.sweep = true;
      } else if (sceneFromFlags(has).qingHung) hud.say('半颗星还在。接着敲钟，把它画完。', 3);
      else hud.say('平平的一面铜盖，中间一颗铜钮，按不动。', 3);
    },
  });

  // =====================================================================
  //  结局：磬自己振起来 → 十二根管依次飞灰、星一笔一笔亮 → 最后一笔走到一半散了 →
  //  星光升到梁上淡掉 → 案心的铜钮升起来，是一根铜管（师父的字条卷在里面）→ 斜阳移开
  // =====================================================================
  const top = FLOOR + qi.top;
  rig.add({ id: 'star6', parent: 'play6', target: V(QI.x, top + 0.5, QI.z), yaw: 0, pitch: 0.98, dist: 11.5, yawRange: 0.2, pitchMin: 0.6, pitchMax: 1.3, distMin: 8, distMax: 14 });
  rig.add({ id: 'rise6', parent: 'play6', target: V(RACK.x + 0.4, FLOOR + 10.5, RACK.z - 1), yaw: 0, pitch: -0.02, dist: 24, yawRange: 0.2, pitchMin: -0.2, pitchMax: 0.4, distMin: 16, distMax: 26 });
  const finale = async () => {
    if (ctx.lensOn) hud.onLens?.();
    sfx.bell(freqOf(7), 0.12, 0.15, 3.2);
    rack.hum(true);
    hud.say('六笔都对上了。挂着的玉磬自己振了起来，久久不歇。', 5);
    await wait(1.4);
    await rig.go('star6', 1.8);
    for (let k = 0; k < 12; k++) {
      qi.puff(STAR[k], 0.9);
      if (k) qi.pulse(k - 1);
      sfx.bell(freqOf(STAR[k]), 0.04, 0, 1.6);
      await wait(0.52);
    }
    await wait(0.3);
    sfx.bell(freqOf(STAR[11]) * 1.5, 0.025, 0, 1.2);
    await qi.half(STAR[11], STAR[0]);
    hud.say('回到第一根管的那一笔，走到一半散了。磬上缺的，正是它。', 7);
    await wait(2);
    void rig.go('rise6', 3.4);
    await tween(5.2, (k) => qi.ascend(k), ease.linear);
    qi.ascend(1);
    void rig.go('play6', 2.4);
    await wait(1.8);
    sfx.rumble(1.6);
    void tween(2.6, (k) => qi.hzLight(k), ease.inOut);
    await tween(2.2, (k) => qi.setHz(k), ease.settle);
    jolt(rig, 0.01);
    hud.say('案心的铜钮升了起来：它是一根铜管的盖子。管里卷着一张字条。', 5);
    await wait(1.4);
    await hud.showNote(MASTER_NOTE);
    // 斜阳从钟架上移开
    await tween(4, (k) => st.setHour(k), ease.inOut);
    state.set(L6_FLAG.finale);
    carry();
    const pick = await closing(ctx, 6, '留在钟架前');
    input.locked = false;
    hud.setEnded(nextChapter(ctx, 7));
    // 读档重演也在 finale 返回以后解锁。切场完成以前不把锁提前交回去。
    if (pick === 'next') await ctx.startL7?.();
  };
  // 师父的铜管：结局后点它拿到眼前看（不进物品栏，放下就回到案心）
  {
    const hz = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 2.6, 12), hitMat());
    hz.position.y = 1.35;
    qi.huangzhong.add(hz);
    input.add(hz, {
      name: '黄钟管',
      views: ['play6', 'qi6'],
      enabled: () => started() && !has('l7_start') && has(L6_FLAG.finale) && !inv.isExamining,
      cursor: 'pointer',
      onClick: () => inv.examine(L6_ITEM.huangzhong),
    });
  }

  // =====================================================================
  //  每帧
  // =====================================================================
  stage.onUpdate((dt) => {
    const on = started();
    st.root.visible = rack.root.visible = qi.root.visible = pu.root.visible = on;
    if (!on) return;
    rack.update(dt);
    qi.update(dt);
    pu.update(dt);
    // 本关用不着透光镜：举起来说一句，别让人满屋子照（G5 冷玩代理照了二十来下）。只说一次
    if (ctx.lensOn && !told.lens && !busy && !has(L6_FLAG.finale)) {
      told.lens = true;
      hud.say('镜子在这里照不出什么。敲一口钟，看哪根管飞起灰来。', 5);
    }
    for (const b of rack.bells)
      for (const g of b.glows) {
        const m = g.material as THREE.MeshBasicMaterial;
        const to = (glowTo.get(g) ?? 0) * 0.22;
        m.opacity += (to - m.opacity) * (1 - Math.exp(-dt * 12));
      }
  });

  // =====================================================================
  //  进关、读档
  // =====================================================================
  /** 物品栏照 flag 重排：透光镜 + 手上的磬（前面的关在读档时会按它们的清单筛，这里按 flag 补回来） */
  const carry = () => {
    if (has(L6_FLAG.sheng) && !has(L6_FLAG.qing)) state.set(L6_FLAG.qing);
    const items = state.items.filter((i) => L6_KEEP.includes(i));
    if (sceneFromFlags(has).qingInHand) items.push(L6_ITEM.qing);
    state.items = items;
    state.save();
    inv.drop();
    inv.refresh();
  };
  const begin = () => {
    st.setOn(1);
    st.setHour(has(L6_FLAG.finale) ? 1 : 0);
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
  const restore = () => {
    const sc = sceneFromFlags(has);
    tune = resumeTune(sc, state.get(L6_SAVE.tune, null));
    qi.setStrokes(strokesOf(tune));
    mark();
    qi.setHz(sc.huangzhongUp ? 1 : 0);
    pu.fill(tune.got);
    pu.ask(tune.phase === 'pu' ? tune.got : -1);
    pu.setDrawer(sc.drawer ? 1 : 0);
    placeQing(sc.drawer ? 'drawer' : sc.qingHung ? 'hook' : 'none');
  };

  ctx.startL6 = passage(ctx, 6, 'hall6', () => {
    ctx.l4?.dormant();
    begin();
    carry();
    restore();
  }, () => {
    sfx.bell(freqOf(7) / 2, 0.07, 0.2, 4.5);
    void wait(0.7).then(() => {
      qi.puff(7, 0.9);
      qi.glint(7);
    });
  });

  // 按内容宽度退远。横屏：六口钟到谱架（x -8.2 … 11）要一起装下，窄一点的横屏（4:3 平板）也退；
  // 竖屏（手机竖持）：谱架挪到圆案前面，只按钟磬架的宽度退。
  // 退远有上限：镜头不过书案前沿（z = -3），不然第一关的匣子挡在前景；钟磬架是往下俯看的，镜头可以退到书案上方（z = 1）。
  const tall = () => stage.camera.aspect < 1;
  const FIT6: Record<string, { cx?: number; half?: number; wide?: number; zMax?: number }> = {
    hall6: {},
    play6: { cx: -0.2, half: 7.6, wide: 9.7, zMax: 1 },
    qi6: {},
    star6: {},
    rise6: { zMax: -8 }, // 平视北墙：书案的前沿会横在画面底下
  };
  const fitBase6 = new Map<string, { target: THREE.Vector3; dist: number; distMax: number }>();
  const fitL6Views = () => {
    pu.root.position.copy(tall() ? PU_TALL : PU_AT);
    pu.root.rotation.y = tall() ? 0 : -0.3;
    st.lampAt(pu.root.position);
    const w = window.innerWidth;
    const cam = stage.camera;
    const tH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect;
    const usable = (w - 16) / w;
    for (const [id, f] of Object.entries(FIT6)) {
      const v = rig.views.get(id);
      if (!v) continue;
      if (!fitBase6.has(id)) fitBase6.set(id, { target: v.target.clone(), dist: v.dist, distMax: v.distMax ?? v.dist * 1.15 });
      const b = fitBase6.get(id)!;
      const room = ((f.zMax ?? -3) - b.target.z) / Math.max(0.2, Math.cos(v.pitch) * Math.cos(v.yaw));
      // 0.3875 = tan18° × 4/3 × 0.895（横屏 4:3、让开物品栏以后的半宽系数）
      const half = !tall() && f.wide ? f.wide : (f.half ?? b.dist * 0.3875);
      const need = Math.min(half / (tH * usable), Math.max(b.dist, room));
      if ((cam.aspect >= 1.2 && !f.wide) || need <= b.dist) {
        v.target.copy(b.target);
        v.dist = b.dist;
        v.distMax = b.distMax;
      } else {
        v.dist = need;
        v.distMax = Math.max(b.distMax, need * 1.1);
        v.target.copy(b.target);
        if (tall() && f.cx !== undefined) v.target.x = f.cx;
      }
      rig.refit(v);
    }
  };
  fitL6Views();
  window.addEventListener('resize', fitL6Views);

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
      rig.snap('play6');
      hud.setEnded(nextChapter(ctx, 7));
    }
    qi.hzLight(1);
  } else if (has(L6_FLAG.sheng)) {
    // 结局演到一半关了页面（星已经接完、结局 flag 还没落）：续启以后从头再演一遍结局。
    // 不然这时钟已经不响（playing() 为假）、结局又不来，玩家卡死（G5 读夹具 l6_sheng 查出）。
    // 等标题页过去、主程序放开输入再演（主程序建完各关以后先锁住输入，续启或 ?play 时放开）
    rig.snap('play6');
    busy = true;
    qi.hzLight(0);
    qi.setHz(0);
    const replay = () => {
      if (input.locked) return void setTimeout(replay, 200);
      input.locked = true;
      setTimeout(() => void finale().then(() => ((input.locked = false), (busy = false))), 800);
    };
    setTimeout(replay, 0);
  }

  ctx.l6 = {
    dormant() {
      busy = true;
      pu.calm();
      // 接手斜阳的第七关有自己的轮廓光。收掉这里朝整间屋投射的冷补光。
      st.kick.intensity = 0;
      st.sky.intensity = 0;
      st.kick.visible = st.sky.visible = false;
    },
    // 第八关夜里关掉本关午后那几盏灯（斜阳、光柱不碰，归第八关管）：只由第八关在 l8_start 以后调（主 session 2026-12-10 准的，只加不改）
    night8() {
      st.night8();
    },
    strike(lu: number, side = false) {
      const i = side ? [0, 1, 2, 3, 4, 5].find((k) => toneOf(`c${k}` as Src) === lu) : [0, 1, 2, 3, 4, 5].find((k) => toneOf(`z${k}` as Src) === lu);
      if (lu === 7 && sceneFromFlags(has).qingHung && i === undefined) return ring('qing');
      const src = (i === undefined ? null : `${side ? 'c' : 'z'}${i}`) as Src | null;
      if (src) ring(src);
      else qi.puff(lu);
    },
    puff(lu: number) {
      qi.puff(lu);
    },
    qing(long = false) {
      // 磬自己嗡一声（第七关「心回」、合奏用）：不落槌；磬挂着才响，林钟管同声飞灰
      if (sceneFromFlags(has).qingHung) {
        sfx.bell(freqOf(7), long ? 0.1 : 0.07, 0.12, long ? 3.2 : 1.8);
        sfx.bell(freqOf(7) * 3.01, 0.02, 0.12, long ? 1.4 : 0.8);
        rack.hum(long);
      }
      qi.puff(7, long ? 1 : 0.8);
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
  // 验收用的把手（只在开发版）
  if (import.meta.env.DEV) (window as unknown as { __l6: unknown }).__l6 = { rack, qi, pu, st, strike, get tune() { return tune; } };
}
