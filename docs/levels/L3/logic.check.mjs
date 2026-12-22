// 第三关纯逻辑自检（G2，G3 补进仓库）。仓库没有测试框架，直接跑：node docs/levels/L3/logic.check.mjs
const L = await import('../../../src/game/level3/logic.ts');
const ok=(c,m)=>{console.log((c?'✓ ':'✗ ')+m); if(!c) process.exitCode=1;};
// 八卦
ok(L.BAGUA.length===8 && L.TRIGRAM_LINES.every((l,i)=>l[0]*4+l[1]*2+l[2]===7-i),'先天次序 = 自下而上二进制倒序');
// gua
ok(L.hexLines(...L.GUA_TARGET).join('')==='100000','复 = 初爻阳其余阴');
ok(L.BAGUA[L.GUA_START[0]]==='离'&&L.BAGUA[L.GUA_START[1]]==='坎','开局离/坎');
// xiaoxi
const yang=L.XIAOXI.map(([u,l])=>L.hexLines(u,l));
const expect=['100000','110000','111000','111100','111110','111111','011111','001111','000111','000011','000001','000000'];
ok(yang.every((y,i)=>y.join('')===expect[i]),'十二消息卦爻画长消');
const fullName=(u,l)=>u===l?`${L.BAGUA[u]}为${L.XIANG[u]}`:null;
ok(L.XIAOXI.every(([u,l],i)=>{const n=L.XIAOXI_NAME[i]; return u===l? n===fullName(u,l) : n.startsWith(L.XIANG[u]+L.XIANG[l]);}),'卦牌全名和上下卦一致');
ok(L.XIAOXI_NAME[L.TAI]==='地天泰'&&L.ZHI[L.TAI]==='寅'&&L.ZHI_ALIAS[L.TAI]==='平旦','泰在寅·平旦');
ok(L.XIAOXI[L.FU].join()===L.GUA_TARGET.join(),'复和闸答案同卦');
ok([...L.TILE_POOL].sort((a,b)=>a-b).join()===[...Array(12).keys()].join(),'池底十二块各一');
ok(L.TILE_POOL.every((v,i)=>i===0||Math.abs(v-L.TILE_POOL[i-1])%11>1),'池底相邻两块不是长消相邻');
let seats=L.emptySeats(); for(const t of L.TILE_POOL) seats=L.placeTile(seats,t,t); ok(L.xiaoxiSolved(seats),'各归其辰 → 合门');
seats=L.placeTile(seats,0,1); ok(!L.xiaoxiSolved(seats)&&seats[0]===null&&seats[1]===0,'挪牌：原座空出');
// pots 提示第三档
let s=[...L.POT_START]; const seq=[['d'],[0,2],[0,1],['d'],[1,2],[0,1],['d'],[1,2]];
for(const m of seq){ s = m[0]==='d'? L.drainStar(s) : L.siphon(s,m[0],m[1]); if(!s) break; }
ok(s&&L.potsSolved(s),'平水提示序列可解 → '+s);
// 渴乌不动的三类原因（字幕用）：会流的不报；齐平 / 只差一格、源壶空、目标满
ok(L.siphonBlock([3,5,0],0,2)===null,'会流的不报原因');
ok(L.siphonBlock(L.POT_START,0,1)?.why==='level'&&L.siphonBlock(L.POT_START,0,1).gap===1,'日三月五：水面只差一格，不动');
ok(L.siphonBlock([0,5,2],0,2)?.why==='empty'&&L.siphonBlock([0,5,2],0,2).pot===0,'日壶空、够不着星壶：源壶空');
ok(L.siphonBlock([3,5,4],1,2)?.why==='full'&&L.siphonBlock([3,5,4],1,2).pot===2,'星壶满：目标满');
{ let all=true; for(let a=0;a<=6;a++)for(let b=0;b<=5;b++)for(let c=0;c<=4;c++)for(const [i,j] of L.POT_PAIRS){ const st=[a,b,c]; if((L.siphon(st,i,j)===null)!==(L.siphonBlock(st,i,j)!==null)) all=false; } ok(all,'siphonBlock 和 siphon 处处一致'); }
// sync 提示第三档
let y=L.SYNC_START; y=L.toggleLadder(y); y=L.toggleWeight(y); for(let i=0;i<3;i++) y=L.releaseOne(y);
ok(L.wheelChen(y)===0,'放三斗机轮到子'); y=L.toggleLadder(y); for(let i=0;i<4;i++) y=L.releaseOne(y); y=L.toggleLadder(y);
ok(L.syncSolved(y),'对时提示序列可解'); ok(L.ZHI[L.wheelChen(L.SYNC_START)]==='酉','开局机轮停在酉');
// date
ok(L.jiazi(L.SHUO_11)==='癸酉'&&L.jiazi(L.DATE_TARGET[0])==='丁亥'&&L.GAN[L.DATE_TARGET[1]]==='庚','癸酉朔+14=丁亥，时干庚');
ok(L.dateReading(L.DATE_TARGET)==='丁亥日 · 庚子时','时牌读数');
const c=L.dateCheck([L.DATE_TARGET[0],0]); ok(c.day&&!c.stem&&!c.both,'分盘反馈');
ok(L.turnDate([0,0],0,-1)[0]===59&&L.turnDate([0,9],1,1)[1]===0,'拨盘回绕');
// 读档、提示
const F=new Set(); const has=f=>F.has(f);
ok(!L.sceneFromFlags(has).tilesVisible,'闸开前卦牌不可见');
let last=''; for(const f of ['l3_poem','l3_gua','got_guapai','l3_pots','l3_sync','l3_diary','l3_xiaoxi','l3_calendar','l3_date']){ const h=L.hintsL3(has); ok(h.length>0&&h.join()!==last,'提示随进度换：'+h[0].slice(0,14)); last=h.join(); F.add(f);}
ok(L.sceneFromFlags(has).figureShown,'xiaoxi 后木人露出'); F.add('l3_finale'); ok(L.hintsL3(has).length===0,'结局无提示');
