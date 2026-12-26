# 动画组合权威规范

> 状态：**权威规范（强制执行）**。`AGENTS.md`、模块文档与实现不得与之冲突。

定义所有体形骨骼动画的统一数据流、进度映射、权重归一化与求值顺序。

## 核心定义

- **组合（Composition / Graph）**：由若干引用边（层）组成的动画节点，可嵌套。
- **层（Layer）**：引用子组合或叶子，声明进度区间 `[from, to]`、权重 `weight`、每关节权重 `jointWeights` 与 `normal | additive` 模式。
- **叶子（Leaf）**：实际产出关节贡献的节点，可为烘焙 clip 或程序化采样器。
- **进度（Progress）**：归一化 `[0, 1]`，组合唯一的运行期时间语义。
- **覆盖（Coverage）**：叶子声明控制的关节集合；未覆盖关节不产生贡献。
- **rest**：骨架静止姿态，作为未覆盖关节与 additive 增量的基准。

## 强制约定

1. **统一组合树**：所有 `body_form`（humanoid / wolf / horse / wyvern）的基础态、攻击、持握、盾、双手、支撑手、受击、呼吸、瞄准、死亡、倒地/起身、游泳、飞行等统一为动画组合树。
2. **单动画也是组合**：单动画表达为单叶子组合，不保留独立整身播放旁路。
3. **组合无时间**：组合与图结构禁止出现 `time` / `duration` / `speed` / `timeScale` 字段；绝对时间与倍速只由根进度驱动器持有。
4. **进度驱动与任意 seek**：子进度 = `clamp((parent - from) / (to - from))`（支持 `progressScale` / `repeat`，仍属进度空间）。相同 `progress + params` 必须得到逐位一致的姿态与事件，禁止依赖帧序累加。
5. **权重只在引用边**：子组合权重与 `jointWeights`（含 `(params) => number` 动态绑定）只写在引用边上，范围 0–1；有效权重 = 根到叶路径上所有层权重乘积 × `jointWeight`。
6. **normal 归一化**：normal 叶子贡献按有效权重累加后除以有效权重总和；总和为 0 或无人覆盖时回退 `rest`。
7. **additive 后叠加**：不参与 normal 归一化；增量 = 相对 `rest` 的差值，在 normal 归一化之后按根到叶、层声明顺序确定性叠加（旋转四元数复合，位置相加），同样受路径权重与 `jointWeights` 缩放。
8. **动作自包含**：动作模组对声明要控制的全部 `joints` 提供完整贡献（节点内权重 1），不得依赖 `rest` 回填；与移动/跳跃共存由父组合在引用边上分配关节权重。
9. **持握常驻**：持握是跨状态常驻组合，瞬态默认仍参与权重（除非显式置 0）。
10. **叶子可烘焙**：clip 自身的 `duration` 仅用于内部 `progress → 采样时间` 换算；对外只暴露 progress，事件阈值使用 progress。
11. **参数只读**：速度、转向角速度、瞄准方向、蓄力、持握语义、盾臂、武器类、惯用手等由 `character/state` 的 `animation.params` 提供，动画系统只读消费，输出快照写入 `state.animation.current`。
12. **组合与环境适配分离**：组合树只输出基础姿态与支撑意图，持握仍离线烘焙；战斗身体适配与视觉 IK 经独立的[姿态处理阶段](character_grounding.md)执行。
13. **热路径零分配**：运行期预展开组合计划并复用数组/向量，缓存键含版本/骨架签名/惯用手/武器类等结构参数，禁止每帧创建 `Map` 或重建组合对象。

## 求值顺序

1. 从根组合按 `progress` 展开活跃叶子贡献列表（可预扁平化缓存）。
2. 按关节收集 normal 贡献并归一化；无贡献关节回退 `rest`。
3. 按确定顺序叠加 additive 贡献。
4. 输出 `SkeletonPose`（禁止将视觉 IK 回写进组合或过渡快照）。

## 进度与事件

- 走跑和水平游泳按水平速度累加根进度，飞行、直立上浮和下潜按各自周期累加，同组变速保留归一化相位；攻击：取 `attackTotalProgress`；状态：取 `stateTime / stateDuration`；蓄力：取 `attackCharge × windupFraction`。
- 循环由运行时 wrap，非循环 clamp；跨 wrap 时必须正确查询区间事件阈值（`leafEventsInRange`）。

## 陷阱 / 禁止项

- 禁止在组合中引入时间、时长、倍速字段，或用播放倍速代替步态参数。
- 禁止整身离散变体烘焙（falling 档、盾臂变体、武器类整身、持握整身、支撑手合并进整身）。
- 禁止在动作内部硬编码上下半身权重，或用 `rest` 回填稀疏 clip 充当常规组合。
- 禁止在组合节点中执行 IK、聚合环境目标或把视觉修正写入过渡快照。
- 禁止新增第二条动画数据通路、旁路播放器或按体形 id 分支。

## 实现与关联

- 核心类型与求值：[`progress_composition.ts`](../../src/entity/character/body_form/common/skeleton_animation/progress_composition.ts)（`evaluateProgressComposition`、`leafEventsInRange`）
- clip 叶子适配：[`progress_clip_leaf.ts`](../../src/entity/character/body_form/common/skeleton_animation/progress_clip_leaf.ts)（`createProgressClipLeaf`）
- 人形组合与运行时：`src/entity/character/body_form/humanoid/skeleton_animation/progress_graph.ts`、`progress_system.ts`
- 通用生物组合与运行时：[`progress_creature.ts`](../../src/entity/character/body_form/common/skeleton_animation/progress_creature.ts)
- 姿态处理：[`src/entity/character/pose_processing/pose_processing.md`](../../src/entity/character/pose_processing/pose_processing.md)
