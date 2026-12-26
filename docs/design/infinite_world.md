# 无限箱庭世界

第六阶段的群系、远景和压力测试已完成。运行契约见下方模块文档，负载、实测值和预算见[世界压力基线](world_performance_baseline.md)。

## 实际游玩接入范围

普通游玩和箱庭第三人称会话使用单地图实体、浮动原点、局部休眠、按需网格与碰撞、地形远景和区域演化。启动页和保存菜单读写单地图 JSON，箱庭专属入口按配方新建场景。

当前没有从菜单创建或继续分片世界的流程。规划和扩展、按区固化、IndexedDB 检查点、跨区迁移及 `createPlayStream` 已有独立接口和测试，尚未串成随玩家移动生成新区、装卸完整分片、提交差量并重进恢复的游玩闭环。压测中的驻留上限仅适用于分片调度器。

## 设计约束与验收

- **目标尺度**：面向 `10000 × 10000 m` 及更大尺度的连续探索；核心箱庭节点间预留 30～100 m 的自然或遗迹过渡带，允许大型连续建筑跨区。
- **群系过渡**：由低频噪声或宏观分区决定群系，沿过渡带插值地表材质、植被、氛围与敌人池；新算法只生成未固化内容，必须尊重已有节点与已锁定边界。
- **远景** 共边逐点保留，地形内部简化，植被随父级换原点。单地图继续保留原有高度和完整碰撞。
- **压力验收** 运行 `pnpm benchmark:world --check` 检查万米往返、换原点、跨版本扩展、回执和删除版本的增长与裁剪、资源回收及参考机预算。运行 `pnpm benchmark:world:browser` 检查 Chrome 下的跨区主路接续、JS 堆峰值、IndexedDB 配额与强杀恢复。
- **回归入口** 为 `src/world/planning/biome.test.ts`、`src/test_integration/play_origin.test.ts`、`world_storage.test.ts` 及 `region_content.test.ts`。覆盖共边、换原点、旧存档恢复、版本冲突和扩展出口。

## 关联

- 世界模块现行契约：[`src/world/world.md`](../../src/world/world.md)
- 游玩模式装配：[`src/modes/play/play.md`](../../src/modes/play/play.md)
- 存档与分片存储：[`src/save_load/save_load.md`](../../src/save_load/save_load.md)
- 箱庭模块：[`src/composition/diorama/diorama.md`](../../src/composition/diorama/diorama.md)
- 建筑系统：[`src/entity/building_generator/building_generator.md`](../../src/entity/building_generator/building_generator.md)
- 性能基线：[`diorama_performance_baseline.md`](diorama_performance_baseline.md)
