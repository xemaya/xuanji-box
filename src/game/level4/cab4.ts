import * as THREE from 'three';
import type { DragCtx } from '../../engine/interact';
import { clamp, ease, jolt, tween, wait } from '../../engine/tween';
import { addGap, addPickup, addRemark, alsoDrag, alsoTake, drags, facing, fromAfar, firm, onScreen, padBox, pulled, reach, seen, tug, yank, type Drag, type L4Env } from './env4';
import { GEAR_Z } from './gears4';
import { DISC, fixed, type Gear, got, HITCH_TURN, L4_FLAG, MAN, MAN_AT, type Mid, MIDS, type Slot, slotsOf, steady, wrap } from './logic';
import { BEAD_R } from './car4';
import { CELL, toWorld } from './station4';

export interface Cab {
  /** 手拍一下鼓：铜珠跳一下，又落回碗里 */
  hop(): void;
  /** 鼓敲响了：铜珠跳出碗，底箱弹开 */
  out(): Promise<void>;
  /** 打开后门、凑近看 */
  open(): Promise<void>;
  /** 收拾好上路：门关上，底箱推回去 */
  shut(): Promise<void>;
  /** 底箱上的一处：点它说的是箱子 */
  tapBox(d: DragCtx): void;
  settle(): void;
  /** 门扇跟着车转：车尾朝着鼓车时自己合上，让出铜钩；凑近看车厢时敞开 */
  update(dt: number): void;
}

/** 指南车的车厢：后门、大轮里别着的鼓槌、齿轮架、底箱和压着它的铜珠 */
export function setupCab(env: L4Env, nudge: (after: 'chi') => void): Cab {
  const { ctx, car, now, has } = env;
  const { state, input, hud, sfx, inv, rig, stage } = ctx;
  const back = new THREE.Vector3(0, 0, -1);
  const behind = facing(env, car.body, new THREE.Vector3(0, 1.2, -1.1), back);
  /** 从旁边、从上头看下去，拉开的箱子里也看得见 */
  const above = facing(env, car.body, new THREE.Vector3(0, 0.75, -1.5), new THREE.Vector3(0, 0.8, -0.6), 0.2);
  const inBox = () => behind() || (has(L4_FLAG.zhu) && above());

  // =====================================================================
  //  后门、鼓槌、大轮
  // =====================================================================
  let ajar = 0, swinging = 0;
  const setDoors = (k: number) => {
    ajar = k;
    car.setDoors(k);
  };
  const swing = async (to: number, dur = 0.9) => {
    const k0 = ajar;
    if (Math.abs(to - k0) < 0.01) return;
    if (to > k0) sfx.latch();
    sfx.slide(0.4, 0.5);
    swinging++;
    await tween(dur, (k) => setDoors(k0 + (to - k0) * k), ease.settle);
    swinging--;
  };
  /** 门扇眼下该敞几成：凑近看车厢时敞开；车尾转到鼓车跟前，自己合上，不挡着铜钩 */
  const wide = (): number => {
    if (!has(L4_FLAG.men) || env.sealed()) return 0;
    if (env.at() === 'men4' || env.at() === 'zhu4') return 1;
    return THREE.MathUtils.smoothstep(Math.abs(wrap(env.turn - HITCH_TURN)), 0.6, 1.1);
  };
  const open = async () => {
    if (has(L4_FLAG.men)) return env.go('men4');
    state.set(L4_FLAG.men);
    void swing(1);
    await env.go('men4', 1.1);
    hud.say('门里一架子铜齿轮，底下平放着一只大轮。大轮的辐条里别着一根木槌。', 6);
  };
  /** 门关着：拉着门环往外一带就开；开着：抓门扇就是抓车 */
  const pullDoor = yank({ px: 34, set: (k) => setDoors(0.16 * k), go: () => void open() });
  input.add(car.doorHit, firm(env, seen({
    name: '车厢后门',
    views: ['yard4'],
    cursor: 'grab',
    enabled: () => !env.sealed() && (!has(L4_FLAG.men) || env.at() !== 'men4'),
    ...drags((d) => (has(L4_FLAG.men) ? (reach(env, d, 14) ?? env.haul.car) : pullDoor)),
    onClick: (d) => {
      const part = has(L4_FLAG.men) ? reach(env, d) : null;
      if (part) return part.onClick!(d);
      void open();
    },
  }, behind)));

  // 门开着的时候凑近看：门扇就是门扇，拖它跟着手合一点，松手又敞开（不当成转车）
  for (const [i, h] of car.leafHits.entries())
    input.add(h, firm(env, {
      name: '车厢的门扇',
      views: ['men4', 'gu4'],
      cursor: 'grab',
      enabled: () => has(L4_FLAG.men) && !env.sealed() && ajar > 0.5,
      ...tug(env, {
        line: () => {
          // 门扇外边那一头，往合上的方向走
          const l = car.doors[i], w = h.position.x * 2, y = h.position.y;
          const a = l.localToWorld(new THREE.Vector3(w, y, 0)), b = l.localToWorld(new THREE.Vector3(w, y, 1));
          return [a, b.sub(a).normalize().multiplyScalar(i ? 1 : -1)];
        },
        set: (k) => (car.doors[i].rotation.y = (i ? -2.45 : 2.45) * ajar * (1 - (k > 0 ? 0.5 : 0.04) * Math.abs(k))),
        why: () => '门轴上有劲，一松手又敞开了。',
        sound: () => sfx.slide(0.2, 0.4),
      }),
      onClick: () => {
        sfx.knock4(0.35, 420);
        if (env.at() !== 'men4') void env.go('men4');
        else hud.say('车厢的门敞着。', 2.6);
      },
    }));

  addPickup(env, car.mallet, 'chui4', {
    views: ['men4'],
    pad: 0.05,
    when: () => has(L4_FLAG.men),
    onPick: () => {
      sfx.knock4(0.9, 480);
      void tween(0.6, (k) => (car.big.rotation.y = 0.05 * Math.sin(k * Math.PI * 4) * (1 - k)), ease.linear);
    },
  });
  alsoTake(car.mallet);
  fromAfar(env, car.mallet, '鼓槌', 'men4', () => has(L4_FLAG.men) && !has(got('chui4')), behind, true);
  const freeSay = () => (has(got('chui4')) ? '大轮连着两边的车轮，车一转它就转。' : '大轮卡得死死的，辐条里别着一根木槌。');
  const right = (): [THREE.Vector3, THREE.Vector3] => {
    const a = car.body.localToWorld(new THREE.Vector3(0, 1, -1)), b = car.body.localToWorld(new THREE.Vector3(1, 1, -1));
    return [a, b.sub(a).normalize()];
  };
  input.add(car.bigHit, firm(env, seen({
    name: '平放的大轮',
    views: ['men4'],
    cursor: 'grab',
    fallback: true,
    enabled: () => has(L4_FLAG.men),
    ...tug(env, { line: right, set: (k) => (car.big.rotation.y = env.turn - 0.05 * k), why: freeSay, sound: () => sfx.knock4(0.4, 300) }),
    onClick: () => {
      sfx.knock4(0.4, 300);
      void tween(0.35, (k) => (car.big.rotation.y = env.turn + 0.02 * Math.sin(k * Math.PI * 3) * (1 - k)), ease.linear);
      hud.say(freeSay(), 4);
    },
  }, behind)));

  // =====================================================================
  //  齿轮：木人的六角轴只认中号齿轮；中间两根轴上的，拿得下来，也套得回去
  // =====================================================================
  const { train } = car;
  const slots = () => slotsOf(has, now);
  const inCab = () => has(L4_FLAG.men);
  let sound0 = steady(slots());
  const refit = () =>
    env.act(async () => {
      const step = train.refit(slots());
      await tween(0.55, (k) => {
        step(k);
        env.easeMan(k);
      }, ease.inOut);
      step(1);
      env.setTurn(env.turn);
      sfx.gear(1);
      const ok = steady(slots());
      if (ok && !sound0) {
        await linked('三只齿轮一只咬着一只，从车轮一直通到木人脚下。成了。');
        // 成了以后往哪儿看：别处应一声
        await wait(1.5);
        nudge('chi');
      }
      sound0 = ok;
    });
  /** 咬齐了：走一格给人看 */
  const linked = async (say: string) => {
    hud.say(say, 5);
    for (const [a, b] of [[0, 0.16], [0.16, 0.3], [0.3, 0]] as const) {
      sfx.gear(0.9);
      await tween(0.42, (k) => train.nudge(a + (b - a) * k), ease.outBack);
    }
    train.nudge(0);
    env.setTurn(env.turn);
  };
  // 木人轴上的空位
  const chi = train.gear('chi4');
  chi.position.set(MAN_AT[0], MAN_AT[1], GEAR_Z);
  const heldMid = (): Mid | null => ((MIDS as readonly string[]).includes(inv.held ?? '') ? (inv.held as Mid) : null);
  addGap(env, {
    part: 'chi4',
    hit: train.hits[MAN],
    views: ['men4'],
    model: chi,
    miss: '最上面那根轴空着一段，是六角的。它连着车顶上的木人。',
    first: () => {
      if (!heldMid()) return false;
      sfx.deny();
      hud.say('这只齿轮的孔是圆的，六角的轴套不进去。', 4);
      return true;
    },
    fit: async () => {
      const step = train.refit(slots());
      const z = chi.position.z;
      sfx.pin(0.6);
      await tween(0.5, (k) => {
        chi.position.z = z - 0.4 * (1 - k);
        chi.rotation.z = 0.5 * (1 - k);
      }, ease.thud);
      sfx.clunk(0.9);
      sfx.gear(1);
      const p = new THREE.Vector3(MAN_AT[0], MAN_AT[1], z);
      await tween(0.6, (k) => {
        step(k);
        chi.position.copy(p);
      }, ease.inOutSine);
      step(1);
      // 先在车厢里看着它们咬上、走一格；再抬头，看木人跟着转过去
      const between = slots().slice(0, 2).filter(Boolean).length;
      const right = steady(slots());
      hud.say(right ? '三只齿轮一只咬着一只，从车轮一直通到木人脚下。成了。' : between ? `中号齿轮咬上了。可是车往哪边转，木人的${has(fixed('shou4')) ? '手' : '胳膊'}也跟着往哪边偏。` : '中号齿轮套上了木人的轴。它底下还空着，够不着车轮那只。', 5);
      if (between)
        for (const [to, d] of [[0.16, 0.45], [0.3, 0.45]] as const) {
          const a = to === 0.16 ? 0 : 0.16;
          sfx.gear(0.9);
          await tween(d, (k) => train.nudge(a + (to - a) * k), ease.outBack);
        }
      sound0 = steady(slots());
      await wait(0.35);
      await env.peek('ren4', async () => {
        sfx.slide(1, 0.35);
        await tween(1.1, (k) => env.easeMan(k), ease.inOutSine);
        train.nudge(0);
        env.setTurn(env.turn);
        sfx.latch();
        await wait(0.5);
      }, 0.9);
      if (right) {
        await wait(0.6);
        nudge('chi');
      }
    },
  });
  addRemark(env, '木人的齿轮', ['men4'], padBox(0.4, 0.4, 0.1, [MAN_AT[0], MAN_AT[1], GEAR_Z], train.root), '中号齿轮套在六角轴上，咬得很紧。它带着车顶上的木人。', () => has(fixed('chi4')));

  /** 底箱开着：拿下来的齿轮就搁在红布上，不占手 */
  const boxOpen = () => has(L4_FLAG.zhu) && !env.sealed();
  /** 从 from（车身里的一处）落进底箱 */
  const drop = async (g: Mid, from: THREE.Vector3, dur = 0.55) => {
    const m = car.spare[g];
    const { at, turn } = car.spareAt[g];
    const a = from.clone().sub(m.parent!.position), e0 = new THREE.Quaternion(), e1 = new THREE.Quaternion().setFromEuler(turn);
    m.visible = true;
    await tween(dur, (k) => {
      m.position.lerpVectors(a, at, k);
      m.position.z -= 0.34 * Math.sin(k * Math.PI);
      m.position.y += 0.1 * Math.sin(k * Math.PI);
      m.quaternion.slerpQuaternions(e0, e1, k);
    }, ease.in);
    lie(g);
    sfx.paper();
    sfx.clunk(0.4);
  };
  const lie = (g: Mid) => {
    const m = car.spare[g];
    m.visible = now.mid[g] === 'box';
    m.position.copy(car.spareAt[g].at);
    m.rotation.copy(car.spareAt[g].turn);
  };
  /** 离开轴的那一只归哪儿：底箱开着就落进去，没开就拿在手里 */
  const off = (g: Mid, from: THREE.Vector3): boolean => {
    if (!boxOpen()) {
      now.mid[g] = 'hand';
      return false;
    }
    now.mid[g] = 'box';
    void drop(g, from);
    return true;
  };
  const where = (slot: Slot) => {
    const q = train.at(slot);
    return new THREE.Vector3(q[0], q[1], GEAR_Z - 0.1);
  };
  const put = (g: Mid, at: 0 | 1) => {
    const other = MIDS.find((m) => m !== g && now.mid[m] === at);
    now.mid[g] = at;
    inv.remove(g);
    const boxed = other ? off(other, where(at)) : false;
    if (other && !boxed) inv.add(other, true);
    env.save();
    inv.held = other && !boxed ? other : null;
    inv.refresh();
    sfx.clunk(0.7);
    void refit();
  };
  const take = (g: Mid, from: THREE.Vector3) => {
    if (off(g, from)) sfx.gear(0.6);
    else inv.add(g);
    env.save();
    void refit();
  };
  for (const g of MIDS) {
    lie(g);
    const pick = () => {
      now.mid[g] = 'hand';
      env.save();
      inv.add(g);
      inv.held = g;
      inv.refresh();
      const m = car.spare[g];
      const a = m.position.clone();
      void tween(0.3, (k) => {
        m.position.set(a.x, a.y + 0.3 * k, a.z - 0.3 * k);
        m.scale.setScalar(1 - 0.7 * k);
      }, ease.in).then(() => {
        m.scale.setScalar(1);
        lie(g);
      });
    };
    input.add(car.spare[g], firm(env, {
      name: g === 'da4' ? '箱里的大齿轮' : '箱里的小齿轮',
      views: ['men4', 'gu4'],
      cursor: 'pointer',
      enabled: () => now.mid[g] === 'box' && !env.sealed(),
      ...yank({ px: 14, go: pick }),
      onClick: pick,
    }));
    fromAfar(env, car.spare[g], g === 'da4' ? '箱里的大齿轮' : '箱里的小齿轮', 'men4', () => now.mid[g] === 'box' && !env.sealed(), inBox);
  }
  const boardAt = (d: DragCtx): [number, number] | null => {
    car.body.updateWorldMatrix(true, false);
    const o = car.body.localToWorld(new THREE.Vector3(0, 0, GEAR_Z - 0.14));
    const n = car.body.localToWorld(new THREE.Vector3(0, 0, GEAR_Z - 1.14)).sub(o).normalize();
    const p = d.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, o), new THREE.Vector3());
    if (!p) return null;
    car.body.worldToLocal(p);
    return [p.x, p.y];
  };
  let carrying: Mid | null = null;
  const grip = [0, 0];
  const centre = (d: DragCtx): [number, number] | null => {
    const p = boardAt(d);
    return p && [p[0] + grip[0], p[1] + grip[1]];
  };
  for (const slot of [0, 1] as const) {
    input.add(train.hits[slot], firm(env, {
      name: slot ? '右边的轴' : '左边的轴',
      views: ['men4'],
      enabled: inCab,
      cursor: 'pointer',
      onDragStart: (d) => {
        carrying = heldMid() ? null : ((slots()[slot] as Mid | null) ?? null);
        const p = boardAt(d), q = train.at(slot);
        [grip[0], grip[1]] = p ? [q[0] - p[0], q[1] - p[1]] : [0, 0];
      },
      onDrag: (d) => {
        const p = carrying && centre(d);
        if (p) train.lift(carrying, p);
      },
      onDragEnd: (d) => {
        const g = carrying;
        carrying = null;
        train.lift(null);
        if (!g || d.click) return;
        const p = d.cancelled ? null : centre(d);
        if (d.cancelled) return void refit();
        // 松在哪根轴附近就套上哪根；松在外头就取下来
        let best: Slot | null = null, bd = 0.32;
        if (p) for (const k of [0, 1, 2] as const) {
          const q = train.at(k), l = Math.hypot(p[0] - q[0], p[1] - q[1]);
          if (l < bd) [best, bd] = [k, l];
        }
        if (best === MAN) {
          sfx.deny();
          hud.say('这只齿轮的孔是圆的，六角的轴套不进去。', 4);
          return void refit();
        }
        if (best === null) return take(g, p ? new THREE.Vector3(p[0], p[1], GEAR_Z - 0.14) : where(slot));
        if (best === slot) {
          hud.say(`${g === 'da4' ? '大齿轮' : '小齿轮'}咬着旁边的齿轮，车轮不转，它也不转。轴是圆的，往外一带就取得下来。`, 4.5);
          return void refit();
        }
        put(g, best as 0 | 1);
      },
      onClick: () => {
        const g = heldMid();
        if (g) return put(g, slot);
        if (inv.held) {
          sfx.deny();
          return hud.say(inv.held === 'chi4' ? '这根轴是圆的，六角的孔套上去直打滑。' : '这里只套得上齿轮。', 4);
        }
        const there = slots()[slot] as Mid | null;
        // 镜头刚自己转回来：落在齿轮上的这一下多半是点岔了，只碰一下，不拆
        if (there && env.fresh()) return sfx.gear(0.35);
        if (there) return take(there, where(slot));
        sfx.tick();
        hud.say('这根轴空着。', 3);
      },
    }));
  }
  const cast = '这只连着车轮，铸死在轴上。车转多少，它就转多少。';
  input.add(train.driveHit, firm(env, {
    name: '车轮的齿轮',
    views: ['men4'],
    cursor: 'grab',
    enabled: inCab,
    ...tug(env, { line: right, set: (k) => train.nudge(0.05 * k), why: () => cast, sound: () => sfx.gear(0.4) }),
    onClick: () => {
      sfx.tick();
      hud.say(cast, 4);
    },
  }));
  // 齿轮后头那两根摇臂：拨一下让一点，又弹回来
  const arm = '摇臂托着中间那根轴。齿轮有大有小，它就跟着让，好叫齿咬得上。';
  for (const i of [0, 1] as const)
    input.add(train.armHits[i], firm(env, {
      name: '齿轮架上的摇臂',
      views: ['men4'],
      cursor: 'grab',
      enabled: inCab,
      ...tug(env, {
        line: () => {
          const h = train.armHits[i], a = h.localToWorld(new THREE.Vector3(0.2, 0, 0)), b = h.localToWorld(new THREE.Vector3(0.2, 1, 0));
          return [a, b.sub(a).normalize()];
        },
        set: (k) => train.swayArm(i, 0.09 * k),
        why: () => arm,
        sound: () => sfx.gear(0.4),
      }),
      onClick: () => {
        sfx.gear(0.4);
        void tween(0.45, (k) => train.swayArm(i, 0.05 * Math.sin(k * Math.PI * 3) * (1 - k)), ease.linear);
        hud.say(arm, 4.5);
      },
    }));
  alsoDrag(train.hits[MAN], tug(env, { line: right, set: (k) => train.nudge(0.03 * k), why: () => (has(fixed('chi4')) ? '中号齿轮套在六角轴上，咬得很紧。' : '这根轴连着车顶上的木人，拧不动。'), sound: () => sfx.gear(0.3) }));

  // =====================================================================
  //  底箱、铜碗里的珠子
  // =====================================================================
  const { bead } = car;
  const nest = bead.parent!;
  const rest0 = (bead.userData.rest as THREE.Vector3).clone();
  /** 珠子滚走以后歇在哪：车尾朝哪边，就歇在那边的地上 */
  const spots = [[-0.95, -2.25], [1.35, -2.15], [-1.0, 2.2], [-1.75, -1.9]].map(([x, y]) => toWorld(DISC[0] + x, DISC[1] + y, BEAD_R * CELL));
  const lay = (p: THREE.Vector3) => {
    stage.scene.add(bead);
    bead.scale.setScalar(CELL);
    bead.position.copy(p);
  };
  const settle = () => {
    setDoors(wide());
    const gone = has(L4_FLAG.zhu);
    car.setTongue(gone ? 1 : 0);
    car.setBox(gone && !env.sealed() ? 1 : 0);
    if (gone) lay(spots[0]);
    train.refit(slots())(1);
    chi.visible = has(fixed('chi4'));
  };
  settle();

  const under = () => !has(L4_FLAG.zhu);
  const poke = () => {
    sfx.bead(0.35, 1);
    void tween(0.4, (k) => (bead.position.x = rest0.x + 0.016 * Math.sin(k * Math.PI * 4) * (1 - k)), ease.linear);
  };
  const slippery = '铜珠坐在碗里，碗深珠子滑，指头抠不出来。它的分量压着底箱的铜舌。';
  input.add(car.beadHit, firm(env, seen({
    name: '铜珠',
    views: ['yard4'],
    cursor: 'grab',
    enabled: under,
    ...tug(env, {
      line: right,
      set: (k) => {
        if (!hopping && under()) bead.position.set(rest0.x + 0.03 * k, rest0.y + 0.022 * k * k, rest0.z);
      },
      why: () => slippery,
      sound: () => sfx.bead(0.35, 1),
    }),
    onClick: () => {
      if (env.at() === 'yard4') void env.go('men4');
      poke();
      hud.say(slippery, 5.5);
    },
  }, behind)));
  /** 底箱：锁着，拉一拉就弹回去；弹开以后，推得进去一截、拉得出来 */
  const locked = '底箱拉不开。一片铜舌卡着箱面，铜舌的另一头是一只碗，碗里坐着一颗铜珠。';
  const outward = (): [THREE.Vector3, THREE.Vector3] => {
    const a = car.body.localToWorld(new THREE.Vector3(0, 0.65, -1.2)), b = car.body.localToWorld(new THREE.Vector3(0, 0.65, -2.2));
    return [a, b.sub(a).normalize()];
  };
  const latched = tug(env, { line: outward, set: (k) => car.setBox(0.06 * Math.abs(k)), why: () => locked, sound: () => (sfx.deny(), sfx.knock4(0.3, 260)) });
  let boxK = 1;
  const drawer: Drag = (() => {
    let g = new THREE.Vector2(), k0 = 1;
    return {
      onDragStart: () => {
        g = onScreen(env, ...outward());
        k0 = boxK;
      },
      onDrag: (d) => {
        const k = clamp(k0 + pulled(d, g) / 110, 0.35, 1);
        if (Math.floor(k * 9) !== Math.floor(boxK * 9)) sfx.tick(0.4);
        car.setBox((boxK = k));
      },
    };
  })();
  input.add(car.boxHit, firm(env, seen({
    name: '底箱',
    views: ['yard4'],
    cursor: 'grab',
    enabled: () => !env.sealed(),
    fallback: true,
    ...drags(() => (under() ? latched : drawer)),
    onClick: () => tapBox(),
  }, inBox)));
  const tapBox = () => {
      const close = env.at() === 'men4' || env.at() === 'gu4';
      const g = heldMid();
      if (g && !under()) {
        // 手里的齿轮放回红布上；离得远就先凑近
        return void (close ? Promise.resolve() : env.go('men4')).then(() => {
          if (inv.held !== g || env.busy.on) return;
          now.mid[g] = 'box';
          inv.remove(g);
          env.save();
          void drop(g, new THREE.Vector3(0.1, 1.2, -1.7));
        });
      }
      if (!close) void env.go('men4');
      if (!under()) {
        sfx.knock4(0.5, 260);
        if (close) hud.say(!has(got('chi4')) ? '底箱开着，红布上躺着一只齿轮。' : MIDS.some((m) => now.mid[m] === 'box') ? '底箱里铺着红布，拿下来的齿轮搁在上头。' : '底箱空了。底下铺着红布。', 3.5);
        return;
      }
      sfx.deny();
      void tween(0.4, (k) => car.setBox(0.06 * Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k)), ease.linear).then(() => car.setBox(0));
      hud.say(locked, 5.5);
  };
  addPickup(env, car.chi, 'chi4', { views: ['men4', 'gu4'], pad: 0.04, when: () => has(L4_FLAG.zhu) });
  alsoTake(car.chi);
  fromAfar(env, car.chi, '中号齿轮', 'men4', () => has(L4_FLAG.zhu) && !has(got('chi4')), inBox);
  const rolled = (() => {
    const g = new THREE.Group();
    bead.add(g);
    return padBox(0.4, 0.4, 0.4, [0, 0, 0], g);
  })();
  addRemark(env, '铜珠', ['yard4'], rolled, '铜珠滚到了地上，不碍事了。', () => has(L4_FLAG.zhu));
  alsoDrag(rolled, (() => {
    let x = 0;
    const t = tug(env, { line: () => [bead.position, new THREE.Vector3(1, 0, 0)], set: (k) => (bead.position.x = x + 0.05 * k), why: () => '铜珠滚到了地上，不碍事了。', sound: () => sfx.bead(0.3, 1) });
    return { ...t, onDragStart: (d: DragCtx) => ((x = bead.position.x), t.onDragStart!(d)) };
  })());

  let hopping = false;
  let hops = 0;
  const hop = () => {
    if (has(L4_FLAG.zhu) || hopping) return;
    hopping = true;
    void (async () => {
      await wait(0.06);
      sfx.bead(0.6, 2);
      let peak = 0.12;
      for (const d of [0.3, 0.16, 0.09]) {
        await tween(d, (k) => {
          if (!has(L4_FLAG.zhu)) bead.position.y = rest0.y + peak * 4 * k * (1 - k);
        }, ease.linear);
        peak *= 0.35;
      }
      if (has(L4_FLAG.zhu)) return; // 鼓紧跟着敲响了，珠子归 out 管
      bead.position.copy(rest0);
      hopping = false;
      if (hops++ === 0) hud.say('鼓一响，碗里的铜珠也跟着跳了一下，又落回碗里。', 5);
      else if (hops === 4) hud.say('手拍的声音闷，铜珠只跳得起这么一点。', 4);
    })();
  };
  /** 头一声鼓响：碗里的珠子先跟着鼓面蹦几下，镜头再凑近，看它跳出碗，铜舌一翘，底箱弹开。看完就回去 */
  const out = async () => {
    if (has(L4_FLAG.zhu)) return;
    state.set(L4_FLAG.zhu);
    hopping = true;
    await wait(0.06);
    hud.say('鼓一响，指南车底下那只碗里，铜珠震得直往上蹦。', 5);
    // 一下比一下高，在碗口上露出头来
    for (const [d, up] of [[0.22, 0.12], [0.28, 0.2], [0.34, 0.3]] as const) {
      sfx.bead(0.45 + up, 1);
      await tween(d, (k) => (bead.position.y = rest0.y + up * 4 * k * (1 - k)), ease.linear);
    }
    // 鼓声还在响：珠子一路颤着，等镜头到了才跳出来
    let there = false;
    void (async () => {
      sfx.bead(0.7, 3);
      for (let i = 0; !there; i++) await tween(0.09, (k) => {
        if (!there) bead.position.y = rest0.y + (0.03 + 0.012 * Math.min(i, 12)) * 4 * k * (1 - k);
      }, ease.linear);
    })();
    // 手还推着车：不抢他的手，等松开了再带他去看
    while (env.rolling()) await wait(0.05);
    await env.peek('zhu4', async () => {
      there = true;
      nest.updateWorldMatrix(true, false);
      const from = nest.localToWorld(rest0.clone());
      const dir = car.body.localToWorld(new THREE.Vector3(0, 0, -1)).sub(car.body.localToWorld(new THREE.Vector3())).normalize();
      // 车尾朝南、东、北、西，各有一处
      const goal = spots[dir.z > 0.7 ? 0 : dir.x > 0.7 ? 1 : dir.z < -0.7 ? 2 : 3];
      lay(from);
      const ground = goal.y;
      void (async () => {
        sfx.bead(1, 1);
        // 先往上蹦、越过碗沿，落地弹几下，滚到一边
        const legs: [number, number, number][] = [[0.55, 0.36, 0.2], [0.3, 0.64, 0.11], [0.2, 0.82, 0.035], [0.55, 1, 0]];
        let a = 0;
        for (const [d, b, up] of legs) {
          await tween(d, (k) => {
            bead.position.lerpVectors(from, goal, a + (b - a) * k);
            bead.position.y = (a === 0 ? from.y + (ground - from.y) * k * k : ground) + up * 4 * k * (1 - k);
            bead.rotation.x += 0.3;
          }, up ? ease.linear : ease.out);
          a = b;
          if (up) sfx.bead(up * 3 + 0.15, 1);
        }
      })();
      await wait(0.22);
      // 碗轻了，铜舌一翘，底箱弹出来
      void tween(0.28, (k) => car.setTongue(k), ease.outBack);
      sfx.latch();
      await wait(0.2);
      sfx.slide(0.35, 1);
      hud.say('珠子一走，铜舌翘了起来，底箱弹开了。', 5);
      await tween(0.5, (k) => car.setBox(k), ease.outBounce);
      sfx.knock4(0.8, 230);
      jolt(rig, 0.006, 0.2);
      await wait(0.35);
      // 同一把里小门也开了：从这儿直接过去，不先绕回原处
      await env.tail();
    }, 0.55);
  };

  return {
    hop,
    out,
    open,
    async shut() {
      // 从两车当中看：朝人的那扇门挡着底箱。先带上门，齿轮再滚回红布上，末了箱子推进去
      const left = MIDS.filter((g) => now.mid[g] === 'hand');
      if (ajar > 0.02) {
        await swing(0, 0.6);
        sfx.knock4(0.5, 260);
      }
      if (left.length) {
        for (const g of left) {
          now.mid[g] = 'box';
          inv.remove(g);
        }
        env.save();
        // 从人站的这一边滚进箱子
        await Promise.all(left.map((g, i) => drop(g, new THREE.Vector3(1.2 + 0.3 * i, 1.3, -1.9), 0.85)));
        await wait(0.25);
      }
      if (has(L4_FLAG.zhu)) {
        sfx.slide(0.3, 0.6);
        await tween(0.5, (k) => {
          car.setBox(boxK * (1 - k));
          car.setTongue(1 - k);
        }, ease.inOut);
        sfx.knock4(0.6, 260);
      }
    },
    tapBox: (d) => {
      const part = reach(env, d, 14);
      if (part) return part.onClick!(d);
      tapBox();
    },
    settle,
    update(dt) {
      if (swinging || env.sealed()) return;
      const to = wide(), d = to - ajar;
      if (Math.abs(d) < 0.002) return;
      const was = ajar;
      setDoors(Math.abs(d) < 0.01 ? to : ajar + d * (1 - Math.exp(-dt * 9)));
      if (ajar < 0.04 && was >= 0.04) sfx.knock4(0.35, 300);
    },
  };
}
export type { Gear };
