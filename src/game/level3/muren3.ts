import * as THREE from 'three';
import { ease, tween } from '../../engine/tween';
import { box, canvasTex, shadowed } from '../mats';
import { Pile } from './craft3';
import { addPickup, padBox, padMat, type L3Env } from './env3';
import { L3_FLAG } from './logic';
import { buildBing, dryStock } from './parts3';
import { hourPicture } from './pictures3';
import { D1, H1, PL, TX, TZ } from './size3';

/** 站在门的左半边，不挡画轮红框那一侧 */
const STAND = TX - 0.33;

/** 旋转体（轴朝上），点是 [半径, 高] */
function lathePts(pts: [number, number][], mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 24), mat);
}

/**
 * 报时木人：站在阁门前的一只小转盘上，开局脸朝里。日出那一幅画走到金针底下，画片边上的铜拨子顶起针后的铜舌，
 * 他转过身来，捧着的牌背面朝外，上头别着闸柄。走到天亮他把牌举起来、翻过来：一轮日出。
 * 第八关每报一个时辰，他把牌放下一半又举回去（nod）。
 */
export function setupMuren(env: L3Env) {
  const { ctx, xy, active, busy } = env;
  const { input, hud, sfx, mats, rig } = ctx;
  const { has } = env;
  const root = xy.root;
  const FZ = D1 / 2;
  const wood = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.37, 0.22), roughness: 0.6 });

  const figure = new THREE.Group();
  figure.position.set(STAND, PL + 0.14, TZ + FZ + 0.2);
  figure.scale.setScalar(1.3);
  root.add(figure);
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  const placard = new THREE.Group();
  {
    // 宋人报时木人：圆领袍、宽袖、金带，头戴展脚幞头
    const robe = new THREE.MeshStandardMaterial({ color: 0x23324a, roughness: 0.72 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xd2a77a, roughness: 0.55 });
    const ink = new THREE.MeshStandardMaterial({ color: 0x120c08, roughness: 0.6 });
    const body = lathePts(
      [
        [0.0, 0],
        [0.105, 0],
        [0.1, 0.06],
        [0.075, 0.2],
        [0.07, 0.26],
        [0.05, 0.3],
        [0.0, 0.305],
      ],
      robe,
    );
    figure.add(shadowed(body));
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.008, 6, 24).rotateX(Math.PI / 2), mats.gold);
    belt.position.y = 0.2;
    figure.add(belt);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 6, 18).rotateX(Math.PI / 2), robe);
    collar.position.y = 0.305;
    figure.add(collar);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.03, 10), skin);
    neck.position.y = 0.315;
    figure.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 14), skin);
    head.scale.set(0.92, 1.08, 0.95);
    head.position.y = 0.365;
    figure.add(shadowed(head));
    // 眉眼：两道墨
    for (const sx of [-1, 1]) {
      const eye = box(0.016, 0.004, 0.004, ink);
      eye.position.set(sx * 0.017, 0.372, 0.042);
      figure.add(eye);
    }
    // 展脚幞头：方顶 + 两根平伸的长脚
    const cap = box(0.075, 0.05, 0.07, ink, 0.012);
    cap.position.y = 0.415;
    figure.add(cap);
    const capTop = box(0.05, 0.03, 0.05, ink, 0.01);
    capTop.position.set(0, 0.445, -0.01);
    figure.add(capTop);
    const wing = box(0.32, 0.008, 0.012, ink);
    wing.position.set(0, 0.425, -0.03);
    figure.add(wing);
    for (const [g, sx] of [
      [armL, -1],
      [armR, 1],
    ] as const) {
      g.position.set(sx * 0.075, 0.28, 0);
      // 宽袖：上窄下宽
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.04, 0.15, 10), robe);
      sleeve.position.y = -0.075;
      g.add(sleeve);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), skin);
      hand.position.y = -0.155;
      g.add(hand);
      g.rotation.x = -0.9;
      figure.add(g);
    }
    placard.position.set(0, 0.2, 0.09);
    figure.add(placard);
    const pb = box(0.11, 0.17, 0.012, mats.woodDark, 0.004);
    placard.add(shadowed(pb));
    const front = box(0.1, 0.16, 0.004, wood, 0.002);
    front.position.z = 0.006;
    placard.add(front);
    const tex = canvasTex(hourPicture(3));
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.046, 28), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.7 }));
    face.position.set(0, 0.02, 0.0085);
    placard.add(face);
    placard.rotation.y = Math.PI; // 画朝里，背面朝外
  }
  // ---- 脚下的转盘，和从金针通下来的机括：一根细铜杆贴着门柱
  {
    const st = dryStock(mats);
    const p = new Pile();
    const y = PL + 0.12;
    const z = TZ + FZ + 0.2;
    p.turned(st.cast, [[0, 0], [0.2, 0], [0.205, 0.006], [0.2, 0.014], [0.17, 0.02], [0, 0.02]], [STAND, y, z], 'y', 36);
    p.hoop(mats.gold, 0.176, 0.005, [STAND, y + 0.019, z], 'y', 40, 6);
    // 门楣底下一道横杆，从针后头走到左柱，再一根竖杆下到转盘
    const px = TX - 0.6;
    const top = PL + 0.12 + H1 - 0.235;
    p.rod(st.cast, 0.0095, TX - 0.02 - px, [(TX - 0.02 + px) / 2, top, TZ + FZ + 0.05], 'x', 8);
    p.rod(st.cast, 0.0095, top - y - 0.02, [px, (top + y + 0.02) / 2, TZ + FZ + 0.05], 'y', 8);
    for (const [bx, by] of [[px, top], [px, y + 0.05]]) p.ball(mats.gold, 0.02, [bx, by, TZ + FZ + 0.05]);
    p.block(st.cast, [0.14, 0.014, 0.02], [px + 0.07, y + 0.03, TZ + FZ + 0.07], { rot: [0, -0.7, 0], c: 0.003 });
    p.build(root);
  }
  // ---- 牌背上别着的闸柄
  const bing = buildBing(mats);
  bing.scale.setScalar(0.62);
  bing.position.set(0.0, -0.075, -0.034);
  bing.rotation.set(0, Math.PI, 0.32);
  placard.add(bing);
  figure.rotation.y = has(L3_FLAG.man) ? 0 : Math.PI;
  addPickup(env, bing, 'bing3', {
    views: ['esc', 'muren'],
    when: () => has(L3_FLAG.man),
    onPick: () => hud.say('闸柄拿到了。它的套口是方的。', 3.5),
  });
  padBox(0.42, 0.5, 0.3, [0, 0.09, 0], bing);

  const hit = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.54, 0.3), padMat());
  hit.position.set(0, 0.25, 0.0);
  figure.add(hit);
  input.add(hit, {
    name: '木人',
    views: ['esc', 'muren'],
    fallback: true,
    enabled: () => active() && !busy.on,
    onClick: () => {
      sfx.tick(0.5);
      if (rig.current.id === 'esc') void rig.go('muren', 0.9);
      hud.say(has(L3_FLAG.man) ? '小木人捧着一块牌，在等天亮。' : '小木人脸朝里站着，怀里抱着东西，手扳不动他。他脚下的转盘连着一根铜杆，通到上头的金针。', 5);
    },
  });

  return {
    /** 举牌那一刻凑近看的地方 */
    at: new THREE.Vector3(STAND + 0.2, PL + 0.12 + 0.74, TZ + FZ + 0.2),
    /** 日出走到针下：转盘带着他转过身来 */
    turn: async () => {
      sfx.latch();
      await tween(1.3, (k) => (figure.rotation.y = Math.PI * (1 - k)), ease.haul);
      sfx.clunk(0.4);
    },
    /** 结局：木人举牌、翻过来 */
    raise: async () => {
      await tween(1.4, (k) => {
        armL.rotation.x = armR.rotation.x = -0.9 - 2.0 * k;
        placard.position.y = 0.2 + 0.32 * k;
        placard.rotation.y = Math.PI * (1 - k);
      }, ease.inOut);
    },
    setRaised: () => {
      figure.rotation.y = 0;
      bing.visible = false;
      armL.rotation.x = armR.rotation.x = -2.9;
      placard.position.y = 0.52;
      placard.rotation.y = 0;
    },
    /** 第八关的把手（只在 l8_start 以后调）：举着的牌放下一半又举回去，报一个时辰 */
    nod: async () => {
      const dip = (k: number) => {
        armL.rotation.x = armR.rotation.x = -2.9 + 1.0 * k;
        placard.position.y = 0.52 - 0.16 * k;
      };
      await tween(0.35, dip, ease.inOut);
      await tween(0.45, (k) => dip(1 - k), ease.inOut);
    },
  };
}
