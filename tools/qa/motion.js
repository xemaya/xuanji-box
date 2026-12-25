// 由 perf.py 在独立页面中调用。使用真实 rAF，绝不手动推进 tick / step。
async function measureMotion({ action, seconds }) {
  const { ctx: C, THREE: T } = window.__xj;
  const { stage: s, rig, input } = C;
  const { renderer, canvas } = s;
  const { info } = renderer;
  const raf = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())));
  const W = innerWidth, H = innerHeight;
  const views = { bolt: 'front', screw: 'armilBase', bead: 'you5', ring: 'yao7' };
  const names = { screw: '「子」头的螺柱', bead: '沟里的铜珠', ring: '玉环' };
  const view = views[action];
  if (view) rig.snap(view);
  // 先等机位就绪，测量从首次按下开始，包含首次见到新材质的开销。
  const since = await raf();
  while (performance.now() - since < 600 || rig.busy || input.locked) {
    if (performance.now() - since > 10000) throw Error('等待机位超时');
    await raf();
  }
  const wheel = !view && rig.current.orbit === false;
  const drag = !wheel;
  let x, y, item;
  if (view) {
    item = input.targets.find(o => {
      const ia = o.userData.ia;
      if (!ia?.onDrag || !input.viewActive(ia)) return false;
      if (names[action] ? ia.name !== names[action] : !ia.views?.includes(view)) return false;
      for (let p = o; p; p = p.parent) if (!p.visible) return false;
      return true;
    });
    if (!item) throw Error('找不到机关 ' + view);
    const ndc = new T.Box3().setFromObject(item).getCenter(new T.Vector3()).project(s.camera);
    x = W * (1 + ndc.x) / 2;
    y = H * (1 - ndc.y) / 2;
  } else if (drag) {
    // 从空白处按下，避开道具和画面两侧按钮。
    for (const [a, b] of [[.22, .22], [.72, .3], [.2, .47], [.3, .72], [.67, .17]]) {
      x = W * a;
      y = H * b;
      input.setRay({ clientX: x, clientY: y }, s.camera);
      if (!input.pick()) break;
    }
  }
  const pointer = (type, dx = 0, dy = 0) => canvas.dispatchEvent(new PointerEvent(type, {
    pointerId: 51, pointerType: 'mouse', bubbles: true, buttons: 1, clientX: x + dx, clientY: y + dy,
  }));
  const rows = [];
  // 螺柱松手才记进存档，看柱头转没转
  const world = () => (item ? item.userData.knob ?? item : s.camera).matrixWorld;
  const base = world().clone();
  const initial = wheel ? rig.dist : rig.yaw;
  const auto = info.autoReset;
  const samples = s.composer.readBuffer.samples;
  const initialWidth = canvas.width, initialHeight = canvas.height;
  const programs = info.programs.length;
  let change = 0;
  try {
    const start = await raf();
    let prev = start;
    info.autoReset = false;
    if (drag) pointer('pointerdown');
    if (item && input.down?.ia !== item.userData.ia) throw Error('指针没有命中 ' + view);
    while (prev - start < seconds * 1000) {
      const t = (prev - start) / 1000;
      const phi = 2.65 * (1 - Math.cos(t * 3.1));
      info.reset();
      const frame = s.frames;
      if (action === 'bolt') pointer('pointermove', Math.sign(x - W / 2) * H * .037 * (1 - Math.cos(6 * t)), 0);
      else if (action === 'screw') pointer('pointermove', 52 * (Math.cos(phi) - 1), 52 * Math.sin(phi));
      else if (action === 'bead') pointer('pointermove', 0, -H * .1 * (1 - Math.cos(3 * t)));
      else if (action === 'ring') pointer('pointermove', W * .02 * Math.sin(3.3 * t), H * .012 * (1 - Math.cos(4 * t)));
      else if (wheel) canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -8 * Math.cos(3 * t), cancelable: true }));
      else if (drag) pointer('pointermove', Math.min(W * .14, 86) * Math.sin(2.4 * t), H * .06 * Math.sin(3.4 * t));
      const now = await raf();
      if (s.frames !== frame + 1) throw Error('测量期间没有正常出帧');
      if (canvas.width !== initialWidth || canvas.height !== initialHeight || samples !== s.composer.readBuffer.samples)
        throw Error('操作中重建了画布或改变了抗锯齿模式');
      const diff = item ? Number(!base.equals(world())) : Math.abs(initial - (wheel ? rig.dist : rig.yaw));
      change = Math.max(change, diff);
      rows.push({ ms: now - prev, calls: info.render.calls, triangles: info.render.triangles, programs: info.programs.length,
        pixels: Math.floor(s.composer.readBuffer.width) * Math.floor(s.composer.readBuffer.height),
        samples: s.composer.readBuffer.samples, view: rig.current.id });
      prev = now;
    }
  } finally {
    info.autoReset = auto;
    if (drag) pointer('pointercancel');
  }
  if (!change) throw Error('操作没有改变机位或物体 ' + action);
  return { action: wheel ? 'zoom' : action, view: rig.current.id, programs, rows };
}
