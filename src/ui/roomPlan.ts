import { CHAPTERS, type Chapter } from '../game/chapters';

/** 东西按书斋内的方位标在图上。每处只在走到它以后落笔；终章回到原来的书案。 */
const desks = [
  [50, 43, '匣', 'M3 9L16 4L29 9V25L16 30L3 25ZM3 9L16 14L29 9M16 14V30M6 17L12 19M21 18L25 17'],
  [79, 40, '浑仪', 'M4 15a12 12 0 1 0 24 0a12 12 0 1 0-24 0M4 15H28M8 6L24 24M9 28H23M16 3C8 8 8 21 16 27C24 21 24 8 16 3Z'],
  [21, 40, '仪象台', 'M3 10L11 4L19 10ZM6 10V27H16V10M6 17H16M20 22a5 5 0 1 0 10 0a5 5 0 1 0-10 0M25 17V27M20 22H30M19 13H28V17'],
  [
    79,
    70,
    '指南车',
    'M3 16H24V23H3ZM23 18L30 14M4 24a3 3 0 1 0 6 0a3 3 0 1 0-6 0M17 24a3 3 0 1 0 6 0a3 3 0 1 0-6 0M10 16L13 9L16 16M13 9H22M11 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  ],
  [50, 80, '镜案', 'M2 24H30M5 24V29M27 24V29M7 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M9 18L23 6M16 21V24'],
  [50, 15, '钟磬', 'M2 5H30M5 5V28M27 5V28M11 5V11M9 11H13L15 22H7ZM21 5V10M19 10H23L24 18H18Z'],
  [21, 70, '铜人', 'M6 6H26M12 7L13 12H19L20 7M3 13L11 17L16 15L22 17L28 12M12 17L8 27H24L20 17M16 15V27'],
] as const;

export function drawPlan(here: Chapter, select: (n: number) => void) {
  const plan = document.createElement('div');
  plan.className = 'room-plan';
  plan.innerHTML = `<svg viewBox="0 0 400 350" aria-hidden="true" preserveAspectRatio="none" fill="none" stroke="currentColor">
    <rect x="4" y="4" width="392" height="342"/><rect x="9" y="9" width="382" height="332"/>
    <path d="M10 33h18V10M372 10v23h18M10 317h18v23M390 317h-18v23M64 12h60M276 12h60M64 338h60M276 338h60"/>
    <circle cx="200" cy="151" r="71" opacity=".36"/><path d="M13 151H387M200 13V337" stroke-dasharray="4 7" opacity=".32"/>
    <polyline points="${CHAPTERS.slice(0, here.n)
      .map((ch) => {
        const [x, y] = desks[(ch.n - 1) % 7];
        return `${x * 4},${y * 3.5}`;
      })
      .join(' ')}" stroke-dasharray="1 6" stroke-width="2.3" stroke-linecap="round"/>
  </svg><i>北</i><i>东</i><i>南</i><i>西</i>`;
  desks.slice(0, here.n).forEach(([x, y, name, path], i) => {
    const b = document.createElement('button');
    b.style.left = x + '%';
    b.style.top = y + '%';
    const current = (here.n - 1) % 7 === i;
    b.innerHTML = `<svg viewBox="0 0 32 32" width="30" height="30" stroke="currentColor" fill="none" stroke-width="1.4" stroke-linejoin="round"><path d="${path}"/></svg>${name}`;
    b.title = CHAPTERS[i].place + ' · ' + name;
    b.classList.toggle('here', current);
    b.onclick = () => select(i + 1);
    plan.append(b);
  });
  return plan;
}
