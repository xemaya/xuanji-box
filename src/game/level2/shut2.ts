import * as THREE from 'three';
import { clamp, ease, tween, wait } from '../../engine/tween';
import { horn, Pile } from '../level3/craft3';
import { canvasTex } from '../mats';
import { HEAD, HS, PEARL, PEARL_R, SHUT } from './dragon2';
import { addPickup, isFar, padAt, padBox, turnHand, type L2Env } from './env2';
import { got, L2_FLAG } from './logic';
import { buildGou2, buildPearl, cyanMat } from './parts2';
import { BH, CY } from './size2';

const VIEW = 'armilShut';
/** 下颌合上多少（弧度）。没咬严：牙缝里看得见含着的铜钩 */
const CLOSED = 0.29;
/** 一档拧多少 */
const NOTCH = Math.PI / 4;
const NOTCHES = 5;
/** 拧一档，下巴张开几成 */
const SLACK = 0.21;

/** 四道细芒的一点铜光 */
function spark(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 26);
  gr.addColorStop(0, 'rgba(255,250,232,1)');
  gr.addColorStop(0.3, 'rgba(255,206,120,0.55)');
  gr.addColorStop(1, 'rgba(255,150,50,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  for (const [l, w] of [[62, 3.2], [40, 2.2]] as const)
    for (let i = 0; i < 2; i++) {
      g.save();
      g.translate(64, 64);
      g.rotate((i * Math.PI) / 2 + (l < 50 ? Math.PI / 4 : 0.12));
      const s = g.createLinearGradient(-l, 0, l, 0);
      s.addColorStop(0, 'rgba(255,190,90,0)');
      s.addColorStop(0.5, 'rgba(255,244,214,1)');
      s.addColorStop(1, 'rgba(255,190,90,0)');
      g.fillStyle = s;
      g.beginPath();
      g.ellipse(0, 0, l, w, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  return canvasTex(c);
}

/** 托座上蹭出来的几道亮痕，一道比一道短，朝着一个方向 */
function scuff(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3a2614';
  g.fillRect(0, 0, 512, 32);
  g.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const x = i * 43;
    const y = 6 + ((i * 7) % 20);
    const gr = g.createLinearGradient(x, 0, x + 70, 0);
    gr.addColorStop(0, 'rgba(255,214,140,0)');
    gr.addColorStop(1, 'rgba(255,226,160,0.95)');
    g.strokeStyle = gr;
    g.lineWidth = 2 + (i % 3);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 70, y);
    g.stroke();
  }
  return canvasTex(c);
}

/**
 * 闭着嘴的那条龙：爪里托的是青珠，牙缝里露着一截铜钩的尖。青珠一档一档拧到底（往哪边拧都行），嘴张开，舌头上搁着铜钩。
 * 珠子和下颌连着，一碰就看得出来：碰珠子，下巴跟着松一条缝；碰下巴，珠子跟着颤。
 * 它另一只爪子抓着环：银销一拽，盘子一震，它下巴就磕一下，牙缝里铜光一闪（knock）。远远看过去，那点铜光隔一会儿也闪一下。
 */
export function setupShut(env: L2Env) {
  const { ctx, has, active, busy, arm } = env;
  const { state, input, hud, sfx, rig, stage } = ctx;
  const { mats } = arm;
  const dragon = arm.dragons.all[SHUT];
  const jaw = arm.dragons.bend[0].jaw;
  const open = () => has(L2_FLAG.jaw);
  /** 拧到第几档，手里余着多少 */
  let notch = open() ? NOTCHES : 0;
  let spare = 0;
  let turn = notch * NOTCH;
  let shown = turn;
  let gaped = 0;
  jaw(open() ? 0 : CLOSED);

  // ---------- 青珠：底下一只带齿的铜座，拧一档，齿跳一格 ----------
  const pearl = new THREE.Group();
  pearl.position.set(...PEARL);
  dragon.add(pearl);
  const ball = buildPearl(mats, cyanMat(mats));
  pearl.add(ball);
  const p = new Pile();
  p.turned(mats.gold, [[0.05, -0.1], [0.074, -0.098], [0.08, -0.088], [0.074, -0.066], [0.05, -0.062]], [0, 0, 0], 'y', 28);
  for (let i = 0; i < 8; i++) {
    const a = i * NOTCH;
    p.block(mats.gold, [0.02, 0.02, 0.022], [Math.cos(a) * 0.082, -0.082, Math.sin(a) * 0.082], { rot: [0, -a, 0], c: 0.004 });
  }
  // 珠顶一枚小金钮：转了多少看得出
  p.turned(mats.gold, [[0, 0.088], [0.02, 0.088], [0.022, 0.095], [0.012, 0.102], [0, 0.104]], [0, 0, 0], 'y', 16);
  p.block(mats.gold, [0.075, 0.01, 0.012], [0.02, 0.0905, 0], { rot: [0, 0, -0.14], c: 0.003 });
  // 珠面上三道金线，从底下一直盘到顶：像螺纹，一看就是拧的
  for (let i = 0; i < 3; i++) {
    const pts: [number, number, number][] = [];
    for (let j = 0; j <= 28; j++) {
      const k = j / 28;
      const lat = -1.12 + 2.3 * k;
      const a = (i / 3) * Math.PI * 2 - k * 3.6;
      const r = PEARL_R + 0.001;
      pts.push([Math.cos(a) * Math.cos(lat) * r, Math.sin(lat) * r, Math.sin(a) * Math.cos(lat) * r]);
    }
    p.add(mats.gold, horn(pts, (k) => 0.0052 * Math.min(1, 0.35 + 3 * Math.min(k, 1 - k)), 44, 6));
  }
  p.build(pearl);
  // 托座外头一圈不动的箍，叫珠座蹭出几道亮痕
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.09, 0.03, 40, 1, true), new THREE.MeshStandardMaterial({ map: scuff(), metalness: 0.75, roughness: 0.38, side: THREE.DoubleSide }));
  seat.position.set(PEARL[0], PEARL[1] - 0.108, PEARL[2]);
  dragon.add(seat);
  const pad = padBox(0.34, 0.36, 0.34, [0, 0.02, 0], pearl);

  // ---------- 嘴里的铜钩：闭着嘴时，牙缝里露一截尖 ----------
  const headY = CY - BH - 0.062 - 0.152 * HS;
  const mouth = new THREE.Group();
  mouth.position.set(HEAD[0], headY, 0);
  mouth.scale.setScalar(HS);
  dragon.add(mouth);
  // 嘴里暗：钩子自己带一点光
  const bright = mats.gold.clone();
  bright.emissive = new THREE.Color(0xb8621c);
  bright.emissiveIntensity = 0.5;
  const hook = buildGou2({ ...mats, gold: bright });
  hook.scale.setScalar(0.74 / HS);
  /** 横在舌头上：0 含在嘴里，弯钩从牙缝里伸出一截；1 舌头把它顶出来，大半截伸在嘴外 */
  const IN = { p: new THREE.Vector3(0.19, -0.107, -0.143), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 1.31, 1.27)) };
  const OUT = { p: new THREE.Vector3(0.235, -0.13, -0.005), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 + 0.16, 0.5, -0.18)) };
  /** 咬着的时候硬拽钩尖：让出来一点 */
  let tug = 0;
  const lay = (k: number) => {
    hook.position.lerpVectors(IN.p, OUT.p, k);
    hook.position.x += 0.03 * tug;
    hook.quaternion.slerpQuaternions(IN.q, OUT.q, k);
  };
  lay(0);
  mouth.add(hook);
  hook.visible = !has(got('gou2'));
  addPickup(env, hook, 'gou2', { views: [VIEW], pad: 0.09, when: open });
  // 牙缝里的那点铜光
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: spark(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, fog: false, color: new THREE.Color(2.4, 1.9, 1.3) }));
  glow.name = 'copper-glint';
  glow.userData.fx = true;
  glow.visible = false;
  // 就在钩尖上，往嘴外头让出一点
  hook.updateMatrix();
  glow.position.set(0.094, 0.07, 0).applyMatrix4(hook.matrix).add(new THREE.Vector3(0.03, 0, 0));
  mouth.add(glow);
  if (open()) lay(1);
  const eye = new THREE.Vector3();
  const out = new THREE.Vector3();
  let glinting = false;
  /** 铜光一闪：远看近看都是一小点 */
  const glint = (sec = 0.75) => {
    if (glinting || open()) return;
    glow.getWorldPosition(eye);
    const d = eye.distanceTo(stage.camera.position);
    // 它背对着人的时候看不见牙缝
    out.set(1, 0, 0).transformDirection(dragon.matrixWorld);
    if (out.dot(eye.subVectors(stage.camera.position, eye).normalize()) < 0.05) return;
    glinting = true;
    const size = clamp(d * 0.058, 0.2, 0.8) / HS;
    glow.visible = true;
    void tween(sec, (k) => {
      const v = Math.sin(Math.PI * Math.min(1, k * 1.02)) ** 1.6;
      glow.scale.setScalar(Math.max(1e-3, size * v));
      (glow.material as THREE.SpriteMaterial).rotation = 0.5 * k;
    }).then(() => {
      glow.visible = false;
      glinting = false;
    });
  };

  /** 碰出来的那一下：珠子自己颤多少（弧度）、下颌松开几成 */
  let jig = 0;
  let gape = 0;
  const setJaw = () => {
    // 跟着手一点一点张开
    const k = SLACK * Math.abs(turn / NOTCH);
    jaw(CLOSED * (1 - Math.min(0.92, k + gape)));
  };
  let nudging = false;
  /** 碰着了：珠子一颤，下巴跟着松一条缝，里头的铜一亮，又合上 */
  const nudge = (power = 1) => {
    if (nudging || open()) return;
    nudging = true;
    sfx.tick(0.8);
    sfx.creak2(0.4, 0.6);
    void tween(1.25, (k) => {
      const up = Math.min(1, k / 0.22);
      const down = 1 - ease.inOut(clamp((k - 0.5) / 0.5, 0, 1));
      gape = 0.42 * power * ease.out(up) * down;
      jig = NOTCH * power * (0.42 * ease.out(up) * down + 0.05 * Math.sin(k * 46) * (1 - k));
      bright.emissiveIntensity = 0.5 + 1.6 * power * ease.out(up) * down;
    }).then(() => {
      nudging = false;
      jig = gape = 0;
      sfx.clunk(0.35);
    });
  };
  /** 盘子一震：下巴叫爪子带得一张，「嗒」地磕回去，铜光一闪 */
  env.knock = () => {
    if (nudging || open()) return;
    nudging = true;
    glint(0.9);
    let shut = false;
    void tween(0.8, (k) => {
      if (k < 0.3) gape = 0.62 * ease.out(k / 0.3);
      else if (k < 0.42) gape = 0.62 * (1 - ((k - 0.3) / 0.12) ** 2);
      else gape = 0.12 * Math.abs(Math.sin(((k - 0.42) / 0.58) * Math.PI * 2)) * (1 - k);
      if (k >= 0.42 && !shut) {
        shut = true;
        sfx.clunk(0.7);
        sfx.click(1.1);
      }
      jig = NOTCH * 0.16 * Math.sin(k * 40) * (1 - k);
    }).then(() => {
      nudging = false;
      jig = gape = 0;
    });
  };
  let toldTurn = false;
  let toldGap = false;
  const click = async (d: number) => {
    const more = Math.abs(notch + d) > Math.abs(notch);
    notch += d;
    sfx.gear(0.9);
    if (more && Math.abs(notch) < NOTCHES) {
      sfx.creak2(0.3 + 0.1 * Math.abs(notch), 0.6);
      glint(0.5);
    }
    if (Math.abs(notch) === 2 && more && !toldGap) {
      toldGap = true;
      hud.say('龙嘴跟着张开了一点。', 2.5);
    }
    if (Math.abs(notch) < NOTCHES) return;
    state.set(L2_FLAG.jaw);
    spare = 0;
    busy.on = true;
    sfx.latch();
    // 先咬紧一下，再弹开，上下颌一颤
    await tween(0.16, (k) => jaw(CLOSED * (0.12 + 0.33 * k)), ease.out);
    sfx.clunk(0.7);
    sfx.bell(392, 0.12, 0.05, 2.4);
    void rig.go('armilMouth', 1.1);
    await tween(0.95, (k) => jaw(CLOSED * 0.45 * (1 - k)), ease.outBack);
    await wait(0.15);
    // 舌头一顶，钩子滑出来半截
    sfx.glide(0.5, 1);
    await tween(0.5, lay, ease.outBack);
    sfx.click(0.8);
    busy.on = false;
    hud.say('龙张开了嘴，松开了那只铜钩。', 4.5);
  };

  const hand = turnHand(stage.camera, 0.02);
  let held = false;
  let path = 0;
  let base = 0;
  input.add(pad, {
    name: '青珠',
    views: [VIEW],
    cursor: 'grab',
    enabled: () => active() && !open() && !busy.on,
    onDragStart: (c) => {
      hand.start(c, pearl);
      held = true;
      path = 0;
      base = turn;
      // 第一次碰到，它自己先动给人看
      if (!notch) nudge();
    },
    onDrag: (c) => {
      if (open() || busy.on) return;
      path += Math.hypot(c.dx, c.dy);
      // 往哪边拧都是拧：离开头越远，嘴张得越开
      spare = base + hand.feed(c) - notch * NOTCH;
      while (Math.abs(spare) >= NOTCH) {
        const d = Math.sign(spare);
        spare -= d * NOTCH;
        void click(d);
        if (open()) break;
      }
    },
    onDragEnd: (c) => {
      held = false;
      if (open() || c.click) return;
      // 松手落到最近的一档
      if (Math.abs(spare) > NOTCH * 0.4) {
        const d = Math.sign(spare);
        spare -= d * NOTCH;
        void click(d);
      }
      if (!notch && path > 24) hud.say('珠子转了一点，又弹回来了。再多拧一些。', 4);
    },
    onClick: () => {
      held = false;
      nudge();
      if (toldTurn) return;
      toldTurn = true;
      hud.say('青珠自己颤了一下，龙的下巴跟着松了一条缝。', 4.5);
    },
  });
  // 点龙嘴、掰龙嘴
  const mouthPad = padBox(0.46, 0.34, 0.38, [0.18, -0.06, 0], mouth);
  const tipPad = padBox(0.26, 0.26, 0.2, [0.05, 0.03, 0], hook);
  const shut = () => active() && !open() && !busy.on;
  const pry = () => {
    sfx.clunk(0.4);
    nudge(0.5);
    hud.say('牙咬着，牙缝里露着一截铜钩的尖。掰一下，它手里那颗青珠跟着颤。', 5);
  };
  input.add(mouthPad, {
    name: '闭着嘴的龙',
    views: [VIEW],
    enabled: shut,
    // 钩尖露在外头：点着它的地方让给它
    visibleAt: (ray) => padAt(tipPad, ray) === Infinity,
    onDragEnd: (c) => !c.click && !c.cancelled && pry(),
    onClick: pry,
  });
  // 点钩尖、拽钩尖
  let tugging = false;
  const slip = () => {
    const from = tug;
    sfx.tick(1);
    void tween(0.45, (k) => {
      if (tugging || open()) return;
      tug = from * Math.cos(k * Math.PI * 3) * (1 - k) ** 2;
      lay(0);
    });
    nudge(0.6);
    hud.say('铜钩叫牙咬得紧，拔不出来。它手里那颗青珠跟着一颤。', 4.5);
  };
  input.add(tipPad, {
    name: '牙缝里的铜钩',
    views: [VIEW],
    cursor: 'grab',
    enabled: shut,
    onDragStart: () => (tugging = true),
    onDrag: (c) => {
      tug = Math.tanh(Math.hypot(c.totalDx, c.totalDy) / 70);
      gape = 0.2 * tug;
      lay(0);
    },
    onDragEnd: (c) => {
      tugging = false;
      gape = 0;
      if (!c.click) slip();
    },
    onClick: () => {
      tug = 0.8;
      slip();
    },
  });
  env.ahead.push((ray) => (has(got('gou2')) ? Infinity : padAt(mouthPad, ray)));

  let next = 0;
  stage.onUpdate((dt, t) => {
    // 仪器平了、嘴还闭着：远远地看过去，牙缝里那点铜光隔一会儿闪一下
    if (t > next && active() && has(L2_FLAG.level) && !open() && !busy.on && !rig.busy && isFar(rig.current.id)) {
      if (next) glint(1.1);
      next = t + 5;
    }
    turn = notch * NOTCH + spare;
    if (!held && spare && !busy.on) spare = Math.abs(spare) < 0.004 ? 0 : spare * Math.exp(-dt * 11);
    const to = turn + (held && path > 10 ? 0 : jig);
    const g = open() ? 0 : gape;
    if (Math.abs(to - shown) < 1e-4 && g === gaped) return;
    shown += (to - shown) * (1 - Math.exp(-dt * 26));
    gaped = g;
    pearl.rotation.y = -shown;
    if (!open()) setJaw();
  });
  pearl.rotation.y = -shown;
}
