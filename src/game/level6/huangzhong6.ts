import * as THREE from 'three';
import { canvasTex, FONT_SEAL, type Mats } from '../mats';
import { FONT_LI } from './bells6';
import { l6Image, useL6Tex } from './tex6';

/**
 * 黄钟管：师父的律管，九寸铜管。结局从候气案心升起，可以拿到眼前看（ART 二：奖励物细节预算全场最高）。
 * - 管身是一张按 UV 对位的画布（颜色 + 凹凸 + 自发光 + 粗糙度）：管口一道回纹带、两道弦纹，正面错金「黄钟」，
 *   右侧一行阴刻隶书「黄钟之管 长九寸 空围九分」（《汉书·律历志》孟康注：黄钟长九寸，围九分），管脚两道弦纹。
 * - 管口、管脚车出一道圆唇，管里看得见内壁（黑），壁厚看得出来。
 * 场景里（候气案心）和拿到眼前用同一个模型。尺寸：长 2.1，外径 0.16，内径 0.115（场景单位）。
 */
export const HZ_LEN = 2.1;
const R_OUT = 0.16;
const R_IN = 0.115;

const W = 1024;
const H = 2048;

/** 回纹带：一行连续的方回纹（凹线），x0…x1、y0…y1 */
function leiBand(g: CanvasRenderingContext2D, y0: number, y1: number) {
  const h = y1 - y0;
  const s = h;
  g.lineWidth = h * 0.11;
  g.lineCap = 'square';
  for (let x = 0; x < W + s; x += s) {
    const cx = x + s / 2;
    const cy = y0 + h / 2;
    const r = s * 0.36;
    g.beginPath();
    // 一个方回：从外往里绕两圈
    g.moveTo(cx - r, cy + r);
    g.lineTo(cx - r, cy - r);
    g.lineTo(cx + r, cy - r);
    g.lineTo(cx + r, cy + r * 0.5);
    g.lineTo(cx - r * 0.45, cy + r * 0.5);
    g.lineTo(cx - r * 0.45, cy - r * 0.35);
    g.lineTo(cx + r * 0.3, cy - r * 0.35);
    g.lineTo(cx + r * 0.3, cy + r * 0.05);
    g.stroke();
    // 和下一个回之间一道连线
    g.beginPath();
    g.moveTo(cx - r, cy + r);
    g.lineTo(cx - r - (s - 2 * r), cy + r);
    g.stroke();
  }
}

function surface(relief?: CanvasImageSource): { color: HTMLCanvasElement; bump: HTMLCanvasElement; glow: HTMLCanvasElement; rough: HTMLCanvasElement; metal: HTMLCanvasElement } {
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return c;
  };
  const color = mk();
  const bump = mk();
  const glow = mk();
  const rough = mk();
  // 金属度：锈、旧色的地方是一层壳（不是金属），只有磨亮的地方是铜（G5 美术第五轮：上半截一根抛光新黄铜）
  const metal = mk();
  const mg = metal.getContext('2d')!;
  mg.fillStyle = '#fff';
  mg.fillRect(0, 0, W, H);
  const cg = color.getContext('2d')!;
  const bg = bump.getContext('2d')!;
  const gg = glow.getContext('2d')!;
  const rg = rough.getContext('2d')!;
  // 粗糙度（材质 roughness 1，这张图就是实际值）：铜面 0.5；锈、旧色那几块 0.7 上下、不是金属；错金 0.37
  // 0.37 一整根像抛光的新黄铜（第二轮、第五轮），整根 0.56 又发闷（第三轮之后）——所以按地方分开
  rg.fillStyle = '#808080';
  rg.fillRect(0, 0, W, H);

  // ---- 铜底：暖褐铜，竖着几道车削后磨出的亮痕，几块发暗的旧锈，零星绿锈
  cg.fillStyle = '#7a5428';
  cg.fillRect(0, 0, W, H);
  for (let i = 0; i < 2200; i++) {
    const v = Math.random();
    cg.fillStyle = v < 0.5 ? `rgba(40,24,10,${0.05 + Math.random() * 0.08})` : `rgba(196,150,84,${0.04 + Math.random() * 0.07})`;
    const r = 2 + Math.random() * 10;
    cg.beginPath();
    cg.arc(Math.random() * W, Math.random() * H, r, 0, Math.PI * 2);
    cg.fill();
  }
  // 车削纹：一圈圈很细的横纹（管是车出来的）
  for (let y = 0; y < H; y += 3) {
    cg.fillStyle = `rgba(${Math.random() < 0.5 ? '230,190,120' : '30,18,8'},${0.015 + Math.random() * 0.02})`;
    cg.fillRect(0, y, W, 1);
  }
  // 手摸得多的地方（正面中段）磨亮一点
  {
    const gr = cg.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, 'rgba(255,220,150,0)');
    gr.addColorStop(0.5, 'rgba(255,214,140,0.04)');
    gr.addColorStop(1, 'rgba(255,220,150,0)');
    cg.fillStyle = gr;
    cg.fillRect(0, H * 0.3, W, H * 0.4);
  }
  // 旧锈：几片发暗，少许绿锈落在弦纹、字口边
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const r = 20 + Math.random() * 70;
    const gr = cg.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(36,26,14,0.22)');
    gr.addColorStop(1, 'rgba(36,26,14,0)');
    cg.fillStyle = gr;
    cg.fillRect(x - r, y - r, r * 2, r * 2);
    shell(x, y, r, 0.5);
  }
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * W;
    const y = Math.random() < 0.5 ? H * (0.02 + Math.random() * 0.12) : H * (0.86 + Math.random() * 0.12);
    const r = 6 + Math.random() * 22;
    const gr = cg.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(70,112,86,0.4)');
    gr.addColorStop(1, 'rgba(70,112,86,0)');
    cg.fillStyle = gr;
    cg.fillRect(x - r, y - r, r * 2, r * 2);
  }

  /** 同一处的锈壳：糙一点、不是金属（k 0…1 是轻重） */
  function shell(x: number, y: number, r: number, k: number) {
    for (const [g, c] of [
      [rg, `rgba(190,190,190,${0.8 * k})`],
      [mg, `rgba(120,120,120,${0.8 * k})`],
    ] as [CanvasRenderingContext2D, string][]) {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, c);
      gr.addColorStop(1, c.replace(/[\d.]+\)$/, '0)'));
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  // ---- 凹凸底：中灰
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, W, H);
  gg.fillStyle = '#000';
  gg.fillRect(0, 0, W, H);

  /** 一道弦纹：凸起的一圈细棱，两边各一道细凹线 */
  const xian = (y: number) => {
    bg.fillStyle = '#3a3a3a';
    bg.fillRect(0, y - 9, W, 3);
    bg.fillRect(0, y + 6, W, 3);
    bg.fillStyle = '#c8c8c8';
    bg.fillRect(0, y - 4, W, 8);
    cg.fillStyle = 'rgba(30,18,8,0.55)';
    cg.fillRect(0, y - 9, W, 3);
    cg.fillRect(0, y + 6, W, 3);
    cg.fillStyle = 'rgba(214,168,96,0.4)';
    cg.fillRect(0, y - 3, W, 5);
  };
  // 管口：两道弦纹夹一道回纹带
  xian(70);
  xian(250);
  bg.strokeStyle = '#363636';
  leiBand(bg, 104, 216);
  cg.strokeStyle = 'rgba(26,16,6,0.7)';
  leiBand(cg, 104, 216);
  // 管脚：两道弦纹
  xian(H - 150);
  xian(H - 70);
  // 下段一圈浮雕带（AI 铜浮雕 l6_bell，和钟鼓部同一套云纹）：拿到眼前转着看有东西可看（G5 美术第一轮）
  if (relief) {
    const y0 = H * 0.6;
    const y1 = H * 0.84;
    xian(y0 - 22);
    xian(y1 + 22);
    const strip = document.createElement('canvas');
    strip.width = W;
    strip.height = Math.round(y1 - y0);
    const sg0 = strip.getContext('2d')!;
    sg0.filter = 'grayscale(1) contrast(1.4)';
    sg0.drawImage(relief, 0, 0, 1024, 1024 * (strip.height / W), 0, 0, W, strip.height);
    bg.drawImage(strip, 0, y0);
    // 颜色：凹处压黑、凸处磨亮
    cg.save();
    cg.globalCompositeOperation = 'multiply';
    cg.globalAlpha = 0.55;
    cg.drawImage(strip, 0, y0);
    cg.restore();
    cg.save();
    cg.globalCompositeOperation = 'soft-light';
    cg.globalAlpha = 0.5;
    cg.drawImage(strip, 0, y0);
    cg.restore();
  }
  // 刻度：九寸，每寸一道长刻、每分一道短刻（黄钟之管定度：度量衡都从这一根起），在「黄钟」左侧竖着一行
  {
    // 原来在 -240（差不多正侧面），拿到眼前看不见（G5 美术第三轮：「没有刻度」）
    const x0 = W * 0.5 - 118;
    const top = H * 0.08;
    const bot = H * 0.92;
    const cun = (bot - top) / 9;
    for (let k = 0; k <= 90; k++) {
      const y = top + (cun / 10) * k;
      const major = k % 10 === 0;
      const half = k % 5 === 0;
      const len = major ? 46 : half ? 30 : 18;
      for (const [g, st] of [
        [bg, '#3a3a3a'],
        [cg, 'rgba(24,14,6,0.72)'],
      ] as [CanvasRenderingContext2D, string][]) {
        g.fillStyle = st;
        g.fillRect(x0 - len, y - (major ? 2.5 : 1.5), len, major ? 5 : 3);
      }
      // 每寸一点错金
      if (major) {
        cg.fillStyle = '#8f6c36';
        cg.beginPath();
        cg.arc(x0 - len - 12, y, 6, 0, Math.PI * 2);
        cg.fill();
        rg.fillStyle = '#868686';
        rg.beginPath();
        rg.arc(x0 - len - 12, y, 6, 0, Math.PI * 2);
        rg.fill();
      }
    }
    for (const [g, st] of [
      [bg, '#3a3a3a'],
      [cg, 'rgba(24,14,6,0.72)'],
    ] as [CanvasRenderingContext2D, string][]) {
      g.fillStyle = st;
      g.fillRect(x0, top, 3, bot - top);
    }
  }
  // 两道铸缝：合范浇出来的管，左右各一道细棱
  for (const x of [W * 0.25, W * 0.75]) {
    bg.fillStyle = '#a2a2a2';
    bg.fillRect(x - 2, 0, 4, H);
    cg.fillStyle = 'rgba(214,170,104,0.25)';
    cg.fillRect(x - 1, 0, 2, H);
  }
  // 锈：弦纹、字口、浮雕带的凹处积一层黑褐，带一点绿
  // 大片的旧色：几块发暗的褐、几块磨亮的（手摸的地方），整根不是一个颜色
  for (let i = 0; i < 28; i++) {
    const x = Math.random() * W;
    const y = H * (0.05 + Math.random() * 0.9);
    const r = 90 + Math.random() * 180;
    const gr = cg.createRadialGradient(x, y, 0, x, y, r);
    const dark = Math.random() < 0.72;
    gr.addColorStop(0, dark ? 'rgba(30,20,9,0.44)' : 'rgba(150,118,70,0.2)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    cg.fillStyle = gr;
    cg.fillRect(x - r, y - r, r * 2, r * 2);
    if (dark) shell(x, y, r * 0.8, 0.55);
  }
  // 弦纹、回纹的槽里积着绿锈
  cg.save();
  cg.globalCompositeOperation = 'source-atop';
  for (const y of [70, 250, H - 150, H - 70, H * 0.6 - 22, H * 0.84 + 22]) {
    cg.fillStyle = 'rgba(64,104,80,0.5)';
    cg.fillRect(0, y - 11, W, 6);
    cg.fillRect(0, y + 5, W, 6);
  }
  // 浮雕带凹处一层青绿锈
  if (relief) {
    cg.globalCompositeOperation = 'multiply';
    cg.fillStyle = 'rgba(150,190,160,0.26)';
    cg.fillRect(0, H * 0.6, W, H * 0.24);
  }
  cg.restore();
  // 锈斑整根都有（原来只在下段，中段是一大片光面——G5 美术第二轮）
  for (let i = 0; i < 110; i++) {
    const x = Math.random() * W;
    const y = H * (0.04 + Math.random() * 0.92);
    const r = 10 + Math.random() * 34;
    const gr = cg.createRadialGradient(x, y, 0, x, y, r);
    const green = Math.random() < 0.4;
    gr.addColorStop(0, green ? 'rgba(62,98,74,0.46)' : 'rgba(28,18,8,0.3)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    cg.fillStyle = gr;
    cg.fillRect(x - r, y - r, r * 2, r * 2);
    shell(x, y, r, green ? 0.9 : 0.6);
  }
  // 上半截、管脚铺一层和浮雕带同源的旧色：AI 铜浮雕糊开当斑驳（凹处暗、凸处亮的那种不匀），
  // 再细细一层当铸面的砂眼——上下是同一根老铜，不是下段老铜接一截新黄铜（G5 美术第五轮、主 session）
  if (relief) {
    const y0 = H * 0.6 - 40;
    const y1 = H * 0.84 + 40;
    const spans: [number, number][] = [
      [0, y0],
      [y1, H],
    ];
    const gray = document.createElement('canvas');
    gray.width = 1024;
    gray.height = 1024;
    const gx = gray.getContext('2d')!;
    gx.filter = 'grayscale(1) contrast(2.2)';
    gx.drawImage(relief, 0, 0, 1024, 1024);
    for (const [a, b] of spans) {
      cg.save();
      cg.beginPath();
      cg.rect(0, a, W, b - a);
      cg.clip();
      // 大斑：放大、糊开，压暗
      cg.globalCompositeOperation = 'multiply';
      cg.globalAlpha = 0.6;
      cg.filter = 'blur(18px)';
      for (let yy = a - 200, k = 0; yy < b; yy += 1400, k++) cg.drawImage(gray, k % 2 ? -600 : 0, yy, W * 2.2, 1600);
      // 细的砂眼：原尺寸、柔光
      cg.globalCompositeOperation = 'soft-light';
      cg.globalAlpha = 0.3;
      cg.filter = 'blur(1.5px)';
      for (let yy = a, k = 0; yy < b; yy += W * 0.6, k++) cg.drawImage(gray, 0, (k * 300) % 1024, 1024, 614, 0, yy, W, W * 0.6);
      cg.restore();
      // 几片大的青灰锈，压在斑驳上（和浮雕带凹处那层锈同一个色）
      for (let i = 0; i < (b - a) / 90; i++) {
        const x = Math.random() * W;
        const y = a + Math.random() * (b - a);
        const r = 50 + Math.random() * 130;
        const gr = cg.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(74,104,84,0.38)');
        gr.addColorStop(0.6, 'rgba(74,104,84,0.16)');
        gr.addColorStop(1, 'rgba(74,104,84,0)');
        cg.fillStyle = gr;
        cg.fillRect(x - r, y - r, r * 2, r * 2);
        shell(x, y, r * 0.8, 0.7);
      }
      // 凹凸：同一层砂眼，淡淡的，让高光碎一点
      bg.save();
      bg.beginPath();
      bg.rect(0, a, W, b - a);
      bg.clip();
      bg.globalAlpha = 0.16;
      bg.filter = 'blur(1.5px)';
      for (let yy = a, k = 0; yy < b; yy += W * 0.6, k++) bg.drawImage(gray, 0, (k * 300) % 1024, 1024, 614, 0, yy, W, W * 0.6);
      bg.restore();
    }
  }

  // ---- 正面错金「黄钟」：字口一圈暗槽，金面微鼓，笔画自己发一点光
  // G5 美术第三轮：原来是加粗、凸起、发光的电脑字，像商标标签——改成和管面齐平的嵌金，小一号，给两边的刻度、铭文让地方
  const em = 200;
  const cx = W * 0.5;
  for (const [i, ch] of [...'黄钟'].entries()) {
    const cy = H * 0.22 + i * em * 1.1;
    for (const g of [cg, bg, gg, rg]) {
      g.font = `${em}px ${FONT_SEAL}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
    }
    cg.strokeStyle = 'rgba(30,18,6,0.9)';
    cg.lineWidth = 9;
    cg.strokeText(ch, cx, cy);
    cg.fillStyle = '#8f6c36';
    cg.fillText(ch, cx, cy);
    // 凹凸：只有嵌槽一圈细缝，金面和铜面齐平
    bg.strokeStyle = '#3a3a3a';
    bg.lineWidth = 9;
    bg.strokeText(ch, cx, cy);
    bg.fillStyle = '#848484';
    bg.fillText(ch, cx, cy);
    rg.fillStyle = '#868686'; // 金面和铜面差不多糙、颜色压一档（第五轮：周围暗下去以后，光的错金又成了发光字）
    rg.fillText(ch, cx, cy);
  }
  // 「黄钟」下面一颗错金的十二角星：十二律隔八相生连成的那颗，缺最后一角（和结局案上的灰星是同一个形）
  {
    const ex = W * 0.5;
    const ey = H * 0.22 + 2 * em * 1.1 + 40;
    const er = 84;
    const pt = (i: number): [number, number] => [ex + Math.sin((i / 12) * Math.PI * 2) * er, ey - Math.cos((i / 12) * Math.PI * 2) * er];
    const order = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
    const path = (g: CanvasRenderingContext2D) => {
      g.beginPath();
      order.forEach((lu, k) => {
        const [x, y] = pt(lu);
        if (k) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
    };
    for (const [g, st, lw] of [
      [bg, '#3a3a3a', 8],
      [cg, 'rgba(30,18,6,0.85)', 8],
      [cg, '#8f6c36', 3.6],
      [bg, '#848484', 3],
      [rg, '#868686', 3.6],
    ] as [CanvasRenderingContext2D, string, number][]) {
      g.strokeStyle = st;
      g.lineWidth = lw;
      g.lineJoin = 'miter';
      path(g);
      g.stroke();
    }
    // 仲吕往黄钟那一道：只走一半，几粒金点散开
    const [ax, ay] = pt(5);
    const [bx, by] = pt(0);
    for (let k = 1; k <= 6; k++) {
      const t = (k / 6) * 0.5;
      cg.fillStyle = `rgba(185,140,72,${1 - k / 7})`;
      cg.beginPath();
      cg.arc(ax + (bx - ax) * t, ay + (by - ay) * t, 3.2 - k * 0.3, 0, Math.PI * 2);
      cg.fill();
    }
    for (let i = 0; i < 12; i++) {
      const [x, y] = pt(i);
      cg.fillStyle = '#8f6c36';
      cg.beginPath();
      cg.arc(x, y, 5, 0, Math.PI * 2);
      cg.fill();
    }
  }

  // ---- 右侧一行阴刻隶书（竖排，从上往下）
  // 原来一行在 +250（正侧面），拿到眼前看不见；改成两行挪到右前方（G5 美术第三轮：「没有成段的铭文」）
  const px = 58;
  for (const [line, lx] of [
    ['黄钟之管　长九寸　空围九分', W * 0.5 + 122],
    ['三分损益　隔八相生', W * 0.5 + 186],
  ] as [string, number][]) {
    let y = H * 0.15;
    for (const ch of line) {
      if (ch !== '　') {
        // 刀口下沿一道亮、槽里深褐：读得出是刻进去的
        const jx = lx + (Math.random() - 0.5) * 2;
        for (const [g, fill, dy] of [
          [cg, 'rgba(232,192,124,0.3)', 2.5],
          [cg, 'rgba(18,10,4,0.92)', 0],
          [bg, '#303030', 0],
        ] as [CanvasRenderingContext2D, string, number][]) {
          g.font = `${px}px ${FONT_LI}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillStyle = fill;
          g.fillText(ch, jx, y + dy);
        }
      }
      y += px * 1.14;
    }
  }
  // 凹凸画布糊一点，刻线有斜坡
  const soft = document.createElement('canvas');
  soft.width = W;
  soft.height = H;
  const sg = soft.getContext('2d')!;
  sg.filter = 'blur(1.6px)';
  sg.drawImage(bump, 0, 0);
  return { color, bump: soft, glow, rough, metal };
}

/** 管口斜切：管口一圈顶点按方位往下挪，+x 那边最高、-x 那边低 SLANT */
const SLANT = 0.11;
function slant(geo: THREE.BufferGeometry, yTop: number): void {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < yTop - 0.06) continue;
    const th = Math.atan2(p.getX(i), p.getZ(i));
    p.setY(i, y - (SLANT * (1 - Math.cos(th - Math.PI / 2))) / 2);
  }
  p.needsUpdate = true;
}

/** 管口、管脚的圆唇：从外壁翻到内壁 */
function lipGeometry(top: boolean): THREE.LatheGeometry {
  const s = top ? 1 : -1;
  const y0 = top ? HZ_LEN : 0;
  const pts = [
    [R_OUT, y0 - s * 0.02],
    [R_OUT + 0.01, y0],
    [R_OUT + 0.006, y0 + s * 0.022],
    [(R_OUT + R_IN) / 2, y0 + s * 0.032],
    [R_IN + 0.004, y0 + s * 0.022],
    [R_IN, y0],
    [R_IN, y0 - s * 0.03],
  ].map(([r, yy]) => new THREE.Vector2(r, yy));
  if (!top) pts.reverse();
  return new THREE.LatheGeometry(pts, 48);
}

export function buildHuangzhong(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const s = surface();
  const bump = canvasTex(s.bump);
  bump.colorSpace = THREE.NoColorSpace;
  const rough = canvasTex(s.rough);
  rough.colorSpace = THREE.NoColorSpace;
  const metal = canvasTex(s.metal);
  metal.colorSpace = THREE.NoColorSpace;
  const body = new THREE.MeshStandardMaterial({
    map: canvasTex(s.color),
    bumpMap: bump,
    bumpScale: 1.4,
    roughnessMap: rough,
    roughness: 1,
    metalnessMap: metal,
    metalness: 1,
    // 拿到眼前那盏灯很亮：铜色往暖褐压，不然整根成了新黄铜
    // 加了浮雕带、锈以后整根暗了一档（拿到眼前那张平均亮度跌出第一关的范围），乘子提回来
    // 第四轮：整根是均匀的新金色，像镀金口红管——乘子回到 0.92，亮度靠拿到眼前那盏补光（items6）和结局的光柱给
    color: new THREE.Color(0.92, 0.77, 0.6),
    emissive: 0x9a6a24,
    emissiveMap: canvasTex(s.glow),
    // 错金不发光（G5 美术第二轮、第三轮：发光的「黄钟」像界面标签）
    emissiveIntensity: 0,
    // 环境反射提一档：做旧以后整根发闷，结局机位里比钟还暗，认不出是奖励（G5 美术第三轮）
    envMapIntensity: mats.bronze.envMapIntensity * 1.2,
  });
  // AI 浮雕到了：重画一遍管身（加下段浮雕带）
  void l6Image('l6_bell').then((img) => {
    if (!img) return;
    const s2 = surface(img);
    body.map = canvasTex(s2.color);
    const b2 = canvasTex(s2.bump);
    b2.colorSpace = THREE.NoColorSpace;
    body.bumpMap = b2;
    body.emissiveMap = canvasTex(s2.glow);
    const r2 = canvasTex(s2.rough);
    r2.colorSpace = THREE.NoColorSpace;
    body.roughnessMap = r2;
    const m2 = canvasTex(s2.metal);
    m2.colorSpace = THREE.NoColorSpace;
    body.metalnessMap = m2;
    body.needsUpdate = true;
  });
  // 管口斜切一刀（吹口），管脚一道厚箍：两头不一样，不再是一根直圆筒（G5 美术第三轮：像弹壳、画筒）
  const outerGeo = new THREE.CylinderGeometry(R_OUT, R_OUT, HZ_LEN, 64, 1, true, -Math.PI, Math.PI * 2);
  slant(outerGeo, HZ_LEN / 2);
  const outer = new THREE.Mesh(outerGeo, body);
  outer.position.y = HZ_LEN / 2;
  g.add(outer);
  // 唇：铜，比管身亮一点（车削面）
  const lipMat = mats.bronze.clone();
  // 暗一档：原来唇、箍迎着眼前那盏灯发白，像塑料盖子（G5 美术第二轮、第四轮自查）
  lipMat.color = new THREE.Color(0.72, 0.56, 0.38);
  lipMat.roughness = 0.6;
  for (const top of [true, false]) {
    const lg = lipGeometry(top);
    if (top) slant(lg, HZ_LEN);
    g.add(new THREE.Mesh(lg, lipMat));
  }
  // 管脚箍：铸出来的，铺钟那张 AI 铜浮雕（第四轮：素面车削件像铝）
  const footMat = mats.bronze.clone();
  footMat.color = new THREE.Color(0.62, 0.48, 0.32);
  footMat.roughness = 0.6;
  useL6Tex(footMat, 'l6_bell', { repeat: [3, 1], bump: 1.2 });
  g.add(
    new THREE.Mesh(
      new THREE.LatheGeometry(
        (
          [
            [R_IN + 0.01, -0.004],
            [R_OUT + 0.018, -0.004],
            [R_OUT + 0.027, 0.012],
            [R_OUT + 0.027, 0.1],
            [R_OUT + 0.022, 0.122],
            [R_OUT, 0.142],
          ] as [number, number][]
        ).map(([r, y]) => new THREE.Vector2(r, y)),
        48,
      ),
      footMat,
    ),
  );
  // 内壁：暗，往里越来越黑
  const boreGeo = new THREE.CylinderGeometry(R_IN, R_IN, HZ_LEN, 32, 1, true);
  slant(boreGeo, HZ_LEN / 2);
  const bore = new THREE.Mesh(
    boreGeo,
    new THREE.MeshStandardMaterial({ color: 0x24180c, roughness: 0.8, metalness: 0.6, side: THREE.BackSide }),
  );
  bore.position.y = HZ_LEN / 2;
  g.add(bore);
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return g;
}
