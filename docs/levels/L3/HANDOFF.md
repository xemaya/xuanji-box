# L3 《水运》→ L4 交接

（2026-12-08 按重做后的《水运》重写。第三关停在 G5，等用户试玩；G6 的其余收尾项见 `LOG.md` 的关口表。
旧版《漏刻》的交接作废：`moonSpot`、`applyLight`、`clepsydra.ts`、机位 `dawnStay` 都已删掉。）

## 下一关从什么状态开局

- **结局**：抽出止轮签，枢轮一斗一斗地走，司辰机轮子 → 丑 → 寅；到寅，木人在阁门前的台上举起泰卦（地天泰，三阳开泰），晨钟三响。
  镜头拉到全景 `dawn3`，十秒里天亮：窗棂发白，晨光的光斑落在举牌的木人身上，烛灭。字幕完了停在 `dawnStay3`（自由环绕），
  标题「水 运」，按钮「留 在 这 个 清 晨」。实现在 `src/game/level3/finale3.ts`。
- **世界**：清晨。`applyDawn(1)` 把 `room.mood` 推到天亮的调子（补光、半球光、环境光调高，主光略压，月光压低，烛灭，四壁回暖），
  调色终道 `uWarm = 1`、暗角减轻；晨光是 `sunSpot`（带窗棂图案的 `SpotLight.map`）加一道加色光柱 `sunShaft`。
- **小样停在结局**：止轮签抽掉了，机轮停在寅，木人举着泰牌；天池空着，星壶在准线，卦牌在机轮的牌座上。
- **第四关接的是「天亮」**：WORLD 定的第四关是指南车、清晨开局，第三关的结局不用改。
- **「进入下一关」的入口现在没有**（第三关是目前的最后一关）。第四关开工时要接上这几处：
  - 挂 `ctx.startL4`（照 `level3.ts` 的 `ctx.startL3`：淡出、立 `l4_start`、`hud.clearEnded()`、`ctx.l3?.dormant()`、自己的 `carry()`）；
  - `finale3.ts` 的 `hud.ending(…)` 加 `next`，`hud.setEnded()` 传下一关按钮（照第二关 `level2.ts` 的 `nextLevel`）；
  - `level3.ts` 读档那一句 `if (has(L3_FLAG.finale)) fin.restore()` 要加上「`l4_start` 未立」，否则第四关的存档一刷新又被摆回第三关的结局
    （第二关的写法：`l2_finale` 已立、`l3_start` 未立才 `finale(true)`）；
  - `main.ts` 的 `ended`、`home`、`hud.onHint` 现在只认到第三关（`l3_finale` 一律当已通关），加上 `l4_start`。

## 带过去的物品

- **留在物品栏的**：`lens`（透光镜）、`chaoben`（钞本：历日、日录、五鼠遁歌诀）。
- **卦牌 `guapai`**：摆进漆盘时就用掉了（`xiaoxi3.ts` 里 `inv.use`），正常通关时不在物品栏。第三关的 `carry()` 让它留着，只是为了中途读档。
- **第四关的 `carry()` 负责清掉** `chaoben`（万一还有 `guapai` 也一起清），只留 `lens` 和第四关自己要的。
  第三关读档时的 `carry()` 只在 `l4_start` 未立时才跑（`level3.ts` 末尾），不会把第四关的东西筛掉。
- 透光镜在第三关的用法：镜照木阁楹柱读出《冬至吟》、镜照钞本日录读出冬至那一条隐墨（和第一关的信同一种墨）。
  仍是「镜下才有的东西」；「迎光视之，背纹透壁」的承光投影没做，留给第五关（透光镜本身）。

## 留下的把手（`ctx.l3`）

| 把手 | 作用 | 下一关该不该用 |
|---|---|---|
| `ctx.l3.dormant()` | 收起第三关：小样的两盏补光（`lamp`、`rim`）关掉，机位覆盖清掉，小样回到一件安静的陈设。晨光（`sunSpot`、`room.mood`、`uWarm`）**不动**，留不留由第四关定。和 `ctx.l1`、`ctx.l2` 的 `dormant` 一个用法 | 第四关进场时调用 |
| `room.mood` + `room.applyMood()` | 夜色之外的那层调子；结局停在 `applyDawn(1)` 的天亮状态 | 第四关要「清晨」就从这个状态起；要换成别的时刻，自己改 `mood` 和 `uWarm` |
| `room.props` | 书斋陈设。卷轴在第三关建场时从案右（`room.ts` 建在 (6.6, 0.9)）挪到了案左后角 (-8.3, -4.3)（`level3.ts`「案右的那卷书挡着小样的座」），每一关都在那儿 | WORLD 的第四关方案要把它铺开当车要走的路线，从这个位置拿 |

## 伏笔

- **结局台词**：「烛早就短了。窗棂发白，第一缕晨光照上案面。」第四关在清晨开局，直接接上。
- **小样顶台空着**，正对高几上的大浑仪：留给第十关「仪象台带动浑仪」。浑仪、浑象、报刻层、夜漏更点层都砍了（DESIGN「器物」）；
  升水轮作为机关砍了，只留日壶右边一只「升水」摇把，用来把三壶复原。
- **钞本还在手里**：师父的历日（十二个月的朔日、中气，卷首「日以夜半为始」）、日录、五鼠遁。后面要干支、历法的关可以回来翻它。
- **师父的日录**：「十一月十五日，冬至。夜半，小样初成，月轮当空，圆如此镜」——和第二关客星是同一夜。
- **易卦已经揭开**：先天八卦（砚屏）、十二消息卦。第七关（地动仪，八方、八卦）可以接。

## 存档

- flag 前缀 `l3_`，另有物品 flag `got_chaoben`、`got_guapai`；全表见 `src/game/level3/logic.ts` 的 `L3_FLAG`（flag）、`L3_SAVE`（机关的中间态：
  `l3_gua_at`、`l3_pots_at`、`l3_sync_at`、`l3_seats`、`l3_date_at`）、`L3_ITEM`（`chaoben`、`guapai`）。
- `l3_start`、`l3_finale` 沿用旧版《漏刻》的名字（`main.ts`、第二关结局都认它们）。
- **存档版本 3**（`src/game/ctx.ts` 的 `SAVE_VERSION`）：读到 v < 3 的存档时，删掉旧《漏刻》的 flag（`l3_spout`、`l3_pin`、`l3_seg*`、`got_seg*`、`l3_t`）
  和物品 `seg2`、`seg3`；旧漏刻通关留下的 `l3_finale`（存档里没有新版的 `l3_date`）也删掉。`l3_start` 保留，玩家从新第三关开局玩起，前两关的进度不动。
- 读档：第三关的 `carry()` 只在 `l4_start` 未立时才跑；`l3_finale` 已立就摆成结局（第四关要补「`l4_start` 未立」的守卫，见上）。

## 动过的共用文件

- `src/ui/hud.ts`：笺里的隐墨语法 `⟦…⟧`（不举镜完全看不见，镜下才显）；原有的 `{字}` 是平时看得见、举镜发光。
- `src/game/inventory.ts`：`readers`，物件自己的打开方式（钞本是带页签的几页）。
- `src/game/items.ts`：`chaoben`、`guapai`。
- `src/ui/style.css`：钞本页签（触屏、窄屏下至少 44 px 高）；透光镜按钮 `z-index` 抬到 11，信笺盖不住它。
- `src/main.ts`：`hud.onHint` 在 `l3_start` 之后调 `hints3`。
- `src/game/ctx.ts`：`SAVE_VERSION` 3 的迁移、`ctx.l3`。

## 能复用的东西

- **窗棂晨光**（`finale3.ts`）：`latticeTex()` 窗棂格子图、`sunSpot`（`SpotLight.map` 要 `castShadow = true` 才生效）、`shaftMat` 加色光柱、
  `applyDawn(k)` 从夜到清晨的过渡。用户夸过旧版桌上月光移动的效果，这一套就是从那里沿用下来的（LESSONS 七b·6、7）。
  `applyDawn` 现在是 `setupFinale` 里的局部函数，要复用先提出来。
- **翻板手势**：点上半 / 下半翻一格，按住往下拖一路翻（卦轮、时牌、天关连放都是这一个手势），每格一声。
- **提交才验的反馈**：按钮、合门才验；错了只是顶住、合不上、卡住，不给方向（天池闸、阁门、时牌分盘）。
- **机关模型**：平水 `fluid3`（family `fluid`，连通器、往上流）、对时 `sync3`（family `clutch`），在 `tools/solver/mechs.mjs`。
- **纯逻辑自检**：`node docs/levels/L3/logic.check.mjs`（31 条 ✓）。
- **竖屏**：`level3.ts` 的 `WIDE` 表，横向铺开的机位竖屏时退远 1.15–1.5 倍。

## 之后不用的

- 卦牌（在机轮的牌座上）、天池（放空了）、止轮签（抽掉了）、钞本（第四关清掉）。
- 小样上的机位 `xy`、`water`、`gate`、`tianchi`、`pots`、`esc`、`ge`、`men`、`muren`、`shipai`，案头的 `fuxi`：只属于第三关。
- 旧版漏刻留在 `room.ts` 里的东西：`mood.burn`（烛烧短）现在没有关卡在用；`room.weight`（铜镇尺）的注释还写着「它是漏箭的一截」，重做后没用上。
