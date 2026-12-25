import * as THREE from 'three';
import { ease, tween } from '../../engine/tween';
import { addRemark, hidden, isFar, padBox, padMat, walkTo, type L2Env } from './env2';

/**
 * 站在远处绕着看的时候，不归手管的几处：外头那几道架子（地平环、子午环、卯酉环），和书案上的旧东西。
 * 架子拖着会抖一下、说一句，镜头照样跟着手转；点着它们，和点在空处一样，点哪儿凑近哪儿。
 */
export function setupFar(env: L2Env) {
  const { ctx, active, busy, arm } = env;
  const { input, hud, sfx, rig, stage } = ctx;
  const hoops = arm.sphere.children.filter((o) => o !== arm.axis);
  env.quake = (v) => {
    for (const o of hoops) o.rotation.y = 0.011 * v;
  };

  // 真环面太密，每动一下鼠标都量一遍不值当：照着它们摆三只粗圆环
  const pads = new THREE.Group();
  arm.sphere.add(pads);
  const torus = (r: number, t: number, flat: number, turn: (g: THREE.BufferGeometry) => void) => {
    const g = new THREE.TorusGeometry(r, t, 6, 40).scale(1, 1, flat);
    turn(g);
    pads.add(new THREE.Mesh(g, padMat()));
  };
  torus(2.26, 0.19, 0.4, (g) => g.rotateX(Math.PI / 2));
  torus(2.23, 0.1, 1.2, (g) => g.rotateY(Math.PI / 2));
  torus(2.25, 0.06, 1, () => {});
  let mine = false;
  let shook = false;
  let told = -99;
  const shake = () => {
    if (shook) return;
    shook = true;
    sfx.clunk(0.3);
    void tween(0.55, (k) => env.quake(Math.sin(k * Math.PI * 7) * (1 - k) ** 1.6), ease.linear);
    if (stage.time - told < 20) return;
    told = stage.time;
    hud.say('外头这几道环是架子，铸死的，转不动。', 3.5);
  };
  input.add(pads, {
    name: '外架',
    views: ['armil'],
    cursor: '',
    fallback: true,
    enabled: () => active() && !busy.on && isFar(rig.current.id),
    onDragStart: (c) => {
      mine = !hidden(env, c);
      shook = false;
    },
    onDrag: (c) => {
      rig.orbit(c.dx, c.dy);
      if (mine) shake();
    },
    onClick: (c) => {
      if (!walkTo(env, c)) shake();
    },
  });

  // ---------- 书案上：都是上一关的旧东西 ----------
  const scene = stage.scene;
  const here = () => isFar(rig.current.id);
  addRemark(env, '笔砚', ['armil'], padBox(2.5, 0.6, 1.3, [-2.9, 0.2, 3.9], scene as unknown as THREE.Object3D), '师父的笔砚，搁在书案上。眼下用不着。', here);
  addRemark(env, '旧书', ['armil'], padBox(2.2, 0.6, 1.7, [-5.85, 0.28, 2.55], scene as unknown as THREE.Object3D), '三册旧书，讲的是历法和漏刻。眼下用不着。', here);
  addRemark(env, '匣子', ['armil'], padBox(4.5, 3.5, 3.5, [0, 1.75, 0], scene as unknown as THREE.Object3D), '匣子已经打开过了，璇玑就是从里头取出来的。', here);
}
