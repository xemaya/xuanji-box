# L8 《尘封》终章交接

（2026-12-24 按「修好它」这一版新写，已跟到第三轮，也是最后一轮。后面没有关了，这份写给改前面几关、改公用文件的人。）

## 开局要什么

- 物品：`lens`（透光镜）、`muxin`（木心）。物品栏每次进场照记录重算（`level8.ts` 的 `carry()`），不认存档里原来写的。
- 前面七关都算修好：`passage(ctx, 8, 'an8', …)` 进场，第七关已经日落，本关自己换成夜里（`night8.ts` 的 `begin()`）。
- 要的把手：`ctx.relics[2..7]` 六件信物；`ctx.l1Drawer`（第一关正面，`set` 和钥匙的转轴 `key`）；`ctx.seals.reseal`；`ctx.box`、匣脚 `feet`；
  `ctx.l4.night8`、`ctx.l5.show8`、`ctx.l6.night8 / dormant / hz / sun`、`ctx.l7.dormant / figure`。

## 对信物的要求（改前面几关的信物时看）

| 件 | 谁交的 | 机位 | 本关怎么用 |
|---|---|---|---|
| 火珠 `zhu8` | 第二关浑仪 | `yi8` | 装在匣底东面 |
| 画片 `yue8` | 第三关水钟 | `xy8` | 西面圆盘底下 |
| 齿轮 `chi8` | 第四关指南车 | `che8` | 正面左 |
| 玉鸟 `niao8` | 第五关镜奁 | `jing8` | 北面莲花心 |
| 金钉 `ding8` | 第六关钟架 | `zhong8` | 正面右 |
| 护心镜 `jing8` | 第七关铜人 | `ren8` | 正面当中 |

- 本关读 `view`、`near`、`hit`、`name`、`part`，调 `hand / settle / act / play / lamp`。
- **`hand(h)`（2026-12-24 第二轮加）：取信物要用一次那一关学会的一手。** 第二到六关各在自己的 `relicN.ts` 里写：`h.add(物件, 交互)` 登记点区（只在它跟前、还没出信物时才接）；
  做对了叫 `h.right()`，终章接着叫 `act()`，四秒内把信物递出来；做的是别的，叫 `h.answer(演一小下, 一句话)`；`hand` 返回的函数管「点在它身上别处」。
  没有 `hand` 的（铜人）点哪儿都算，直接 `act()`。
- 点区一律新建看不见的盒子，不要拿别关已经登记过的物件：`input.add` 一个物件只记一份，会把原来那一关的盖掉。推车的点区把底箱罩在里头，靠 `visibleAt` 让开。
- `hit` 是**信物藏着的地方**（到了跟前亮的那一处），不是要动的把手。
- **浑仪三道环共用一套手势**（第三轮，`relic2.ts`）：抓外环、中环都带着内环走；`shine` 是该转的那一圈上走的光，玩家动过手就收。
- 齿轮有大有小：`LEFT.g` 到玩家拿到手才定，`trips8` 拿的时候叫 `env.seats.fit()` 换邻轮、换物品名。
- 物品栏里的模型由各关 `parts*.ts` 的 `build` 出，大小要塞得进座子：换了模型，看一眼 `seats8.ts` 里那一件的比例和朝向。`logic.check.mjs` 核物品栏的名字和 `SEATS` 里的一致。
- 护心镜边上那颗亮珠是本关加的（`seats8.ts` 的 `pearled`）：座上那面、铜人递过来的那面、物品栏里那面都挂了一颗。第七关换模型的话，看一眼它还在不在镜边正上头。
- 护心镜、木心在铜人身上的位置取自 `ctx.l7.figure().fig`。
- `play(true)` 要能一直循环，`play(false)` 自己收住。满屋一起动时六件一起开。

## 存档

- `l8_start`、`l8_feng`、`l8_finale` 沿用旧名。六件信物各三枚：`l8_act_<件>`（递出来了）、`got_<件>`、`l8_on_<件>`（装上）。其余见 `logic.ts` 的 `L8_FLAG`、`L8_SAVE`。
- `migrateL8` 换旧档：停在旧玩法半路的从这一关开头做起，镜子和木心都在手里；通了关的补齐全部记录，仍算通关。
- 演到一半关掉：匣子升起、信物递出、合匣、点灯，都在开演时记下，读档落到演完的样子。满屋一起动例外：没走完一圈就关掉，读档从头再演。看过一圈、还没合匣的，读档停在 `xing8`。
- 齿轮转到一半存在 `l8_gear_at`（圈，−1.25～1.25，正负是两个方向；第二轮只有正数，照读）。
- 星图转到一半存在 `l8_sky_at`（度，起始 112；第二轮是 31，存着的旧角度照读），读档停在 `wang8`；对上了记 `l8_star`。`main.ts` 的 `homes` 里这两处都写了。第一版里看过满屋动、没有 `l8_star` 的档，`migrateL8` 补上。

## 能复用的东西

- **一缕光绕着器物走**（`env8.ts` 的 `Orbit8`）：`around(中心, 半径)` 摆好，`on` 管亮灭。静音也看得出是哪一件。
- **给一件器物描冷边**（`dust8.ts` 的 `man`）：中心写死在 `MAN`，铜人挪了地方要跟着改。
- **远处小件不画**（`show8.ts` 开头）：每帧照物件大小和距离算，小到两三个像素的不画。整间书斋一起入画时省一半。
- **影子轮流更新**（`show8.ts` 的 `sparse`）：几盏灯一帧更新一盏。
- **点哪面到哪面**（`level8.ts` 的 `facing()`）：四面都有点区的器物，只认朝着人的面，射线不会穿到背后。
- **直着飞过去**（`show8.ts` 的 `fly`、`hop`）：`rig.go` 是绕着目标转的，从低头看到仰头会穿过匣子；直着插位置、另转目光就不会。
- **拖到头再拖就换面**（`rig.onEdge`）：公用能力，环视拖到头还在拖时报多出来的角度；本关在四面近景里用，别关没接。
- **凸出来的先缩进去**（`works8.ts` 的 `proud`）：两件套着滑动，外头那层经过之前把凸的收回去。

## 动过的共用文件

- `src/engine/audio.ts`：新增 `rise8 bird8 answer8 box8 moon8`，旧的没动。
- `src/engine/rig.ts`：新增 `onEdge`（默认空，旧行为不变）。`src/game/ctx.ts`：`Relic.hand`、`RelicHand`。
- 第二、三、四、五、六关的 `relicN.ts` 和它们在 `levelN.ts` 里的接线（第四关只动了 `relic4.ts`）；第六关 `xin6.ts` 去掉只有旧取法用的 `ding`。
- `src/game/puzzles/front.ts`、`src/game/ctx.ts`：`l1Drawer` 去掉只有旧第八关用的 `pad`、`at`，加 `key`。
- `src/game/chapters.ts`（行记五条）、`src/main.ts`（`homes` 里本关一项）、`tools/qa/walk.py`、`tools/qa/campaign.mjs`、`tools/solver/mechs.mjs`、`art/prompts.tsv`、`art/process.py`：本关的几行。

## 清掉的

旧第八关留在别关里的把手都删了：`ctx.l1.seal`（`puzzles/top.ts`）、`ctx.l3.run / chime / gate` 和报时木人的 `nod`（第三关）、`level5/logic.ts` 的镜座坐标（`L5_DESK`、`SEATS`、`L5_SUN` 等，案面四边改名 `EDGE`）。
