import * as THREE from 'three';
import { type DragCtx, rayOnPlane } from '../../engine/interact';
import { wait } from '../../engine/tween';
import { addRemark, type L7Env, NEAR } from './env7';
import { ARM } from './limbs7';
import { holding, homeL7, L7_FLAG, whole } from './logic';
import { pad, V } from './shell7';

/**
 * 两条胳膊、两副肩甲。漆屏上印着一个舞姿，谁头一眼都会去掰它的胳膊：从哪儿看、什么时候捏住，都跟着手抬起来一点，
 * 越抬越沉，松手垂回去磕一声。远处点一下，人就走到那只手跟前。
 */
export function setupArm(env: L7Env, palm: (c: DragCtx) => void) {
  const { ctx, fig, moves, has, on, busy } = env;
  const { input, hud, sfx, rig, inv, stage } = ctx;

  const say = (who: 'L' | 'R') => {
    if (has(L7_FLAG.wu)) return '它停在这一下，胳膊动也不动。';
    if (whole(has)) return who === 'L' ? '左臂站定了，笛子攥得稳稳的。' : '右臂沉得很，像在等人托一把。';
    if (who === 'R' && holding(has)) return '右臂反在背后，勾着背板的边。';
    return on('pi7') ? '胳膊现在听它自己的，不听你的。' : '胳膊僵着，提起来又垂下去。';
  };
  /** 看这条胳膊该站在哪儿 */
  const spot = (who: 'L' | 'R') => (whole(has) ? homeL7(has) : who === 'L' ? 'bi7' : holding(has) ? 'bei7' : 'shou7');

  const grab = V(0, 0, 0);
  const n = V(0, 0, 0);
  const from = V(0, 0, 0);
  const to = V(0, 0, 0);
  /** 世界坐标 → 这条胳膊的肩为原点 */
  const local = (who: 'L' | 'R', w: THREE.Vector3) => {
    const root = fig.arms[who].root;
    root.updateWorldMatrix(true, false);
    return root.worldToLocal(w).sub(V(ARM.x, ARM.y, 0));
  };
  for (const who of ['L', 'R'] as const)
    fig.armHits[who].forEach((hit, i) => {
      let held = false;
      input.add(hit, {
        name: who === 'L' ? '左臂' : '右臂', views: ['hall7'], fallback: true, visibleAt: env.clear, cursor: 'grab',
        enabled: () => has(L7_FLAG.start) && !busy.on && !has(L7_FLAG.xin) && !has('l8_start'),
        onDragStart: (c) => {
          held = !moves.swinging(who);
          grab.copy(c.point);
          from.copy(local(who, c.point.clone()));
        },
        onDrag: (c) => {
          // 手指走到哪儿，抓着的那一点就想跟到哪儿：在它原来那么深的地方，正对着镜头的一面上找
          if (!held || !rayOnPlane(c.ray, grab, stage.camera.getWorldDirection(n), to)) return;
          moves.lead(who, from, local(who, to));
        },
        onDragEnd: (c) => {
          if (c.click || !held) return;
          void moves.letGo(who);
          env.stir();
          hud.say(say(who), 3.5);
        },
        onClick: (c) => {
          const here = rig.current.id;
          const go = spot(who);
          // 扇子递到右臂上，就是要它拿着
          if (who === 'R' && inv.held === 'shan7' && here === go) return palm(c);
          const far = here !== go && (i > 0 || !NEAR.includes(here));
          if (far && env.bring(go, who === 'R' ? 'shan7' : undefined)) return;
          if (!moves.swinging(who)) void moves.shrug(who).then(env.stir);
          hud.say(say(who), 3.5);
          if (far) void wait(0.25).then(() => rig.go(go));
        },
      });
    });

  for (const who of ['L', 'R'] as const)
    addRemark(env, '肩甲', NEAR, pad(new THREE.SphereGeometry(0.34, 12, 8), fig.arms[who].seat, V(ARM.x + 0.04, ARM.y + 0.04, 0)), () => '肩上的铜甲当的一声，几片活甲跟着晃了晃。', {
      sound: () => sfx.bell(who === 'L' ? 392 : 349, 0.09, 0, 1.1),
      sway: (x, y) => moves.nudge(who, 0.7 * x, 0.7 * y),
    });
}
