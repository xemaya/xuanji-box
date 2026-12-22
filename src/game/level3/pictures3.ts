/**
 * 报时轮上的十二幅小画（画布现画）：从满月当头起，一个时辰一幅。
 * 0 满月当头，1、2 月往西落，3 日出，4、5 日升，6 日当头，7、8 日往西落，9 日落，10、11 月出东边往上走。
 * 面朝南看：东在左，西在右。
 */
export function hourPicture(i: number, px = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d')!;
  const R = px / 2;
  g.save();
  g.beginPath();
  g.arc(R, R, R, 0, Math.PI * 2);
  g.clip();

  const day = i >= 4 && i <= 8;
  const edge = i === 3 || i === 9;
  const sky = g.createLinearGradient(0, 0, 0, px * 0.8);
  if (day) {
    sky.addColorStop(0, '#5f9fb4');
    sky.addColorStop(1, '#d8dcb4');
  } else if (edge) {
    sky.addColorStop(0, i === 3 ? '#4a6a8c' : '#3c3a66');
    sky.addColorStop(0.55, '#c98a5c');
    sky.addColorStop(1, '#f3b866');
  } else {
    sky.addColorStop(0, '#0c1a38');
    sky.addColorStop(1, i === 2 ? '#5a5a78' : i === 10 ? '#4a3f66' : '#1f3a5e');
  }
  g.fillStyle = sky;
  g.fillRect(0, 0, px, px);

  // 日月走的那道弧：6 时在正上方，3、9 时在山脊上
  const isSun = i >= 3 && i <= 9;
  const k = isSun ? (i - 3) / 6 : ((i + 3) % 12) / 6; // 0 东边地平 … 0.5 当头 … 1 西边地平
  const a = Math.PI * (1 - k);
  const x = R + Math.cos(a) * px * 0.33;
  const y = px * 0.7 - Math.sin(a) * px * 0.42;
  const r = px * (isSun ? 0.13 : 0.15);
  const glow = g.createRadialGradient(x, y, r * 0.6, x, y, r * 2.6);
  glow.addColorStop(0, isSun ? 'rgba(255,190,90,0.75)' : 'rgba(210,230,255,0.55)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, px, px);
  g.fillStyle = isSun ? '#e8502a' : '#fff6d8';
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  // 夜里几点星
  if (!isSun) {
    g.fillStyle = 'rgba(255,250,225,0.9)';
    for (let n = 0; n < 9; n++) {
      const sx = px * (0.14 + 0.72 * Math.abs(Math.sin(n * 12.9 + i)));
      const sy = px * (0.12 + 0.4 * Math.abs(Math.sin(n * 4.7 + i * 2)));
      if (Math.hypot(sx - x, sy - y) < r * 1.6) continue;
      g.beginPath();
      g.arc(sx, sy, px * 0.009, 0, Math.PI * 2);
      g.fill();
    }
  }
  // 远山两重：日月从山后头出来
  const ridge = (base: number, amp: number, seed: number, col: string) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, px);
    for (let s = 0; s <= 24; s++) {
      const u = s / 24;
      g.lineTo(u * px, px * (base - amp * Math.abs(Math.sin(u * 5.2 + seed)) - amp * 0.4 * Math.sin(u * 13 + seed * 3)));
    }
    g.lineTo(px, px);
    g.fill();
  };
  ridge(0.76, 0.07, 0.6, day ? '#4d7f78' : edge ? '#5c4a58' : '#1c3048');
  ridge(0.9, 0.09, 2.1, day ? '#2c5a50' : edge ? '#2c2430' : '#0c1a28');
  g.restore();
  return c;
}
