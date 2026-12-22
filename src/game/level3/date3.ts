import { instrument } from '../../ui/instrument';
import * as THREE from 'three';
import { tween, wait } from '../../engine/tween';
import { box, canvasTex, FONT_SEAL, hitMat, shadowed } from '../mats';
import type { L3Env } from './env3';
import { DATE_START, dateCheck, dateReading, GAN, jiazi, L3_FLAG, L3_SAVE, turnDate } from './logic';
import { D2, glyph, H2, TX, TZ, Y2B } from './xiaoyang';

/**
 * 五、顶层时牌：木阁二层正面，牌额「是夜」，日柱（六十甲子）、时干（十天干）两块翻板。
 * 点翻板上半往后翻一格、下半往前翻一格；按右边的「报」钮才验（诚实条件 5：错的那一盘卡住，对的那一盘松开，不说差几格）。
 */
export function setupDate(env: L3Env) {
  const { ctx, xy, has, active, busy } = env;
  const { state, input, hud, sfx, mats } = ctx;
  const root = xy.root;
  let d = (state.get<number[]>(L3_SAVE.date, [...DATE_START]) ?? [...DATE_START]).slice(0, 2);
  const can = () => active() && !has(L3_FLAG.date) && !busy.on;
  const FZ = TZ + D2 / 2 + 0.03;
  const Y = Y2B + 0.4;

  // ---- 两块翻板
  const sizes = [
    { w: 0.4, h: 0.28, x: TX - 0.16 },
    { w: 0.22, h: 0.28, x: TX + 0.25 },
  ];
  const plates = sizes.map((sz, i) => {
    const g = new THREE.Group();
    g.position.set(sz.x, Y, FZ);
    root.add(g);
    const frame = box(sz.w + 0.05, sz.h + 0.05, 0.02, mats.bronzeDark, 0.008);
    frame.position.z = -0.01;
    g.add(shadowed(frame));
    const flip = new THREE.Group();
    g.add(flip);
    const board = box(sz.w, sz.h, 0.025, mats.woodDark, 0.008);
    flip.add(shadowed(board));
    const c = document.createElement('canvas');
    c.width = i ? 128 : 256;
    c.height = 160;
    const tex = canvasTex(c);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(sz.w * 0.9, sz.h * 0.82),
      new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xe9be68, emissiveIntensity: 0.7, color: 0xe9be68, metalness: 0.9, roughness: 0.32, transparent: true, depthWrite: false }),
    );
    face.position.z = 0.0135;
    flip.add(face);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(sz.w + 0.04, sz.h + 0.06, 0.1), hitMat());
    g.add(hit);
    // 日、时各有一枚铜销。报对的那一盘落销，拨动该盘时收回。
    const catchPin = box(sz.w * .65, .016, .02, new THREE.MeshStandardMaterial({
      color: 0xe5bb73, emissive: 0xffb95a, emissiveIntensity: 1.9, metalness:.8, roughness:.33
    }), .005);
    catchPin.position.set(0, -.149, .013);
    catchPin.visible = has(L3_FLAG.date);
    g.add(catchPin);
    return { g, flip, catchPin, c, tex, hit, revision: 0, w: sz.w, h: sz.h };
  });
  const draw = (i: number) => {
    const p = plates[i];
    const g = p.c.getContext('2d')!;
    g.clearRect(0, 0, p.c.width, p.c.height);
    g.fillStyle = '#fff';
    g.font = `600 120px ${FONT_SEAL}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const t = i ? GAN[d[1]] : jiazi(d[0]);
    g.fillText(t, p.c.width / 2, p.c.height / 2 + 6);
    p.tex.needsUpdate = true;
  };
  draw(0);
  draw(1);
  // 牌下的小字：「日」「子时」（时支总是子：是夜、夜半）
  for (const [txt, x, w] of [
    ['日', sizes[0].x, 0.07],
    ['子时', sizes[1].x, 0.13],
  ] as const) {
    const t = glyph(txt, w, 0.065, { font: FONT_SEAL }, 0xcfa86a, 0.5);
    t.position.set(x, Y - 0.2, FZ + 0.003);
    root.add(t);
  }

  // ---- 「报」钮
  const knob = new THREE.Group();
  knob.position.set(TX + 0.47, Y - 0.04, FZ);
  root.add(knob);
  {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.062, 0.04, 24).rotateX(Math.PI / 2), mats.bronze);
    k.position.z = 0.02;
    knob.add(shadowed(k));
    const t = glyph('报', 0.072, 0.072, { font: FONT_SEAL }, 0x2a1808, 0);
    t.position.z = 0.041;
    knob.add(t);
  }
  const knobHit = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.12), hitMat());
  knobHit.position.copy(knob.position);
  root.add(knobHit);

  const save = () => state.set(L3_SAVE.date, d.slice());
  const flipTo = async (i: number, step: number) => {
    d = turnDate(d, i as 0 | 1, step);
    save();
    sfx.tick(0.8);
    const p = plates[i];
    const version = ++p.revision;
    p.catchPin.visible = false;
    const initial = p.flip.scale.y;
    await tween(.07, k => { if (version === p.revision) p.flip.scale.y = initial * (1 - k); });
    if (version !== p.revision) return;
    draw(i);
    await tween(.09, k => { if (version === p.revision) p.flip.scale.y = k; });
  };
  const quick = instrument(ctx, 'date-adjust', () => active() && ctx.rig.current.id === 'shipai' && !has(L3_FLAG.date));
  quick.watch(() => quick.show(dateReading(d)));
  quick.button('退十日', () => { if (can()) void flipTo(0, -10); });
  quick.button('进十日', () => { if (can()) void flipTo(0, 10); });
  let toldFlip = false;
  plates.forEach((p, i) => {
    let acc = 0;
    input.add(p.hit, {
      views: ['shipai'],
      cursor: 'ns-resize',
      enabled: can,
      // 往下拖一路翻过去（六十甲子一格一格点太慢）
      onDragStart: () => (acc = 0),
      onDrag: (c) => {
        acc += c.dy;
        while (acc > 26) {
          acc -= 26;
          void flipTo(i, 1);
        }
        while (acc < -26) {
          acc += 26;
          void flipTo(i, -1);
        }
      },
      onClick: (c) => {
        const centre = p.g.getWorldPosition(new THREE.Vector3());
        void flipTo(i, c.point.y >= centre.y ? 1 : -1);
        // 头一回点翻板时说一句两种翻法：冷玩里有人只点上半，一格一格点了二十多下
        if (!toldFlip) {
          toldFlip = true;
          hud.say('上半进一格，下半退一格。拖动可连翻，日柱还能十日一拨。', 4.5);
        }
      },
    });
  });

  const told = { n: 0 };
  input.add(knobHit, {
    views: ['shipai'],
    enabled: can,
    onClick: async () => {
      busy.on = true;
      const r = dateCheck(d);
      await tween(0.12, (k) => (knob.position.z = FZ - 0.02 * k));
      sfx.click();
      const ok = [r.day, r.stem];
      // 对的那一盘「松」：往里一沉；错的那一盘「卡」：左右一抖
      await Promise.all(
        plates.map((p, i) =>
          ok[i]
            ? tween(0.35, (k) => (p.flip.position.z = -0.012 * Math.sin(k * Math.PI * (r.both ? 0.5 : 1))))
            : tween(0.35, (k) => (p.flip.position.x = 0.012 * Math.sin(k * Math.PI * 6) * (1 - k))),
        ),
      );
      plates.forEach((p, i) => p.catchPin.visible = ok[i]);
      if (r.both) {
        plates.forEach((p) => (p.flip.position.z = -0.012));
        state.set(L3_FLAG.date);
        sfx.latch();
        await wait(0.3);
        sfx.bell(659.25, 0.12, 0, 3);
        sfx.solve();
        hud.say(`两块时牌一齐沉了下去：${dateReading(d)}。是夜。`, 6);
      } else {
        sfx.deny();
        await tween(0.12, (k) => (knob.position.z = FZ - 0.02 * (1 - k)));
        told.n++;
        const day = r.day ? '日柱那一盘松了一下' : '日柱那一盘卡住';
        const stem = r.stem ? '时干那一盘松了一下' : '时干那一盘卡住';
        hud.say(`按下去：${day}，${stem}。`, 3.5);
      }
      busy.on = false;
    },
  });

  // 读档
  if (has(L3_FLAG.date)) {
    plates.forEach((p) => (p.flip.position.z = -0.012));
    knob.position.z = FZ - 0.02;
  }

  return { view: new THREE.Vector3(TX + 0.08, Y2B + 0.42, TZ + D2 / 2), viewH: H2 };
}
