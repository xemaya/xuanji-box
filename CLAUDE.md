# 璇玑匣 · 给 Claude 的工作约定

原创 3D 机关解谜，一关一件书斋器物。**质量目标：每一关达到第一关《璇玑匣》的水准。**
宁可停在关口说「还不够好」，也不要把已知有短板的关交出去。

## 做关卡（新做、重做、大改）

1. 先读上下文包，顺序见 [docs/WORKFLOW.md](docs/WORKFLOW.md) 第一节：WORKFLOW → METHOD → ART → WORLD → 上一关 HANDOFF → 本关 LOG。
2. 按 WORKFLOW 的关口走。**G1 设计、G3 垂直切片 + 美术、G5 验收这三道要停下来交给用户，用户点头才往下。**
3. 设计、决定、进度写进 `docs/levels/L<n>/`（LOG.md、DESIGN.md、spec.mjs），不要只留在对话里。
   对话被压缩过（出现摘要）之后，先重读本关 LOG.md 和 DESIGN.md，以文件为准。
4. 新的一关从一个新 session 开始。用 `/goal` 时目标只写到下一道关口（`/goal 做到 G1 关口`）。
5. 门槛：`npm run solve -- L<n>` 全过（思考量）；`npm run shots -- L<n>` 越界有理由、对照图用户看过（画面）。
   修试玩反馈只降摩擦，不降思考量（METHOD 三）。

## 风格边界（用户定的）

- 主角器物是铜、木、玉的古代器物；**不做纸质书机关**（原第四关《卧游》因此砍掉，见 `docs/levels/cut-L4-woyou/`）。
- 画面以第一关为基准：夜里书斋、暗室局部光、暖烛冷月（docs/ART.md）。每关至少 3 张新 AI 贴图。
- 原创谜题，不复刻任何现有游戏的关卡、角色、美术。

## 规矩

- 用中文回复。
- 只在用户要求时提交、推送。
- 这是公开仓库：不写机器名、用户路径、邮箱、IP。出图机器用环境变量（README「美术」）。
- 出图服务器（上一级目录 `4090/AGENTS.md`）：只用指定的两张卡，不自动扩卡。
- 不改上一级的 `games` 仓库。
- 交付前照 docs/ACCEPTANCE.md 验收；交付时把浏览器停在上一关通关的存档上，方便用户冷启动试玩。

## 常用命令

```bash
npm run dev                 # http://localhost:5183 （?play 跳过标题，挂上 window.__xj 验收工具）
npm run build               # 类型检查 + 构建
npm run solve               # 各关思考量对照表；加关卡名看详细报告与门槛
npm run shots -- L<n>       # 截图对第一关基准的统计与对照图
```
