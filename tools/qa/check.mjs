import { CHAPTERS } from '../../src/game/chapters.ts';
for (const chapter of CHAPTERS) {
  console.log('\n' + chapter.label + ' · ' + chapter.name);
  await import(`../../docs/levels/L${chapter.n}/logic.check.mjs`);
}
console.log('\n连玩与读档');
await import('./campaign.mjs');
console.log('\n渲染');
await import('./render.mjs');
