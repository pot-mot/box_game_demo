# 无限箱庭世界（设计记录）

> **设计记录**：第一至第五阶段已实现，现行契约分别见 [`src/world/world.md`](../../src/world/world.md)、[`src/modes/play/play.md`](../../src/modes/play/play.md) 与 [`src/save_load/save_load.md`](../../src/save_load/save_load.md)。本页仅保留**第六阶段待实施**的设计意图与约束。

## 待实施：第六阶段（群系过渡、远景与大尺度压测）

- **目标尺度**：面向 `10000 × 10000 m` 及更大尺度的连续探索；核心箱庭节点间预留 30～100 m 的自然或遗迹过渡带，允许大型连续建筑跨区。
- **群系过渡**：由低频噪声或宏观分区决定群系，沿过渡带插值地表材质、植被、氛围与敌人池；新算法只生成未固化内容，必须尊重已有节点与已锁定边界。
- **大尺度验证范围**：
  - 万米往返、连续反复换原点与跨版本扩展（确认无漂移、无死路、旧边界不被重写）。
  - 真实浏览器环境下的 IndexedDB 配额压力、进程强杀恢复与大世界内存峰值实测（现有 `pnpm benchmark:stream` 仅测 Node 线程网格数组峰值）。
  - `world_storage/` 操作回执与删除版本的长时增长与裁剪策略。
  - 根据实测重新标定驻留上限、Worker 并发、每步切换与挂载预算。

## 关联

- 世界模块现行契约：[`src/world/world.md`](../../src/world/world.md)
- 游玩模式装配：[`src/modes/play/play.md`](../../src/modes/play/play.md)
- 存档与分片存储：[`src/save_load/save_load.md`](../../src/save_load/save_load.md)
- 箱庭模块：[`src/composition/diorama/diorama.md`](../../src/composition/diorama/diorama.md)
- 建筑系统：[`src/entity/building_generator/building_generator.md`](../../src/entity/building_generator/building_generator.md)
- 性能基线：[`diorama_performance_baseline.md`](diorama_performance_baseline.md)
