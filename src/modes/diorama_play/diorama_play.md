# 箱庭游玩模式（`modes/diorama_play/`）

独立于编辑与普通游玩模式的箱庭专属入口（`GameMode = 'diorama_play'`）：进入即以干净世界加载箱庭原型，不读取旧编辑存档缓存。

## 约定

- **两种视图状态**（入口 `index.ts` 的 `setupDioramaPlayMode`，UI 为 `DioramaPlayPanel.vue`）：
  - **全局预览（`overview`）**：复用 `createCameraControl`（最大观察距离 `260m`），对准箱庭 3D 中心高空俯瞰；提供「连通路径」叠加层开关（`path_overlay.ts`），绘制经 3D 体素双轨寻路验证的四类折线（青 = 主路步行 / 黄 = 屋顶跑酷 / 橙 = 锁钥路径 / 洋红 = 捷径回环）。
  - **第三人称游玩（`play`）**：复用普通 Play 的 `setupPlayMode` + `setupHakoniwa`（固定 `1/60` 步进），完整接入战斗、交互、背包、地图、水风区域、可破坏物与 Boss 掉落闭环。
- **浮动原点**：第三人称会话与普通游玩共用浮动原点。退出会话时同步回到零原点，确保预览路径、俯瞰目标与重建蓝图使用同一坐标系；导出存档时编辑与游玩相机均转换为世界坐标。
- **导出存档**：全局预览和第三人称均从右上角「设置 → 保存世界」操作。触控游玩时点地图图标返回预览，再调整配方。将当前箱庭蓝图及全部实体导出为当前标准 JSON 存档（见 [save_load.md](../../save_load/save_load.md) 的 `SAVE_FORMAT_VERSION`），同步写入 `modeInfo.edit` 与 `modeInfo.play` 相机信息并更新缓存。
- **多配方接入**：经 `findDioramaRecipe(recipeId)` 多态读取各配方的 `sizeBounds` 与 `getVerifiedPaths`。

## 陷阱

- **切换必须严格互斥回收资产**：
  - 切入 `play` 时立即 `dispose()` `path_overlay.ts` 全部几何 / 材质并 `abort()` 预览相机监听。
  - 切回 `overview` 时立即 `dispose()` Play 控制器（HUD、调试 HUD、死亡界面、Vue 头顶状态条、索敌标点、`InputRegistry` 监听）与 `hakoniwa`（背包 / 容器 / 地图面板），禁用 AI 并清理瞬态子弹与碎裂碎片。
- **独立导出** 箱庭导出不继承其他地图的缓存进度。第三人称会话写入当前背包、传送点与区域演化，预览导出只使用当前场景和相机。

## 关联

- [diorama.md](../../composition/diorama/diorama.md) — 箱庭组合层设计
- [control.md](../control/control.md) — 预览与游玩操作方案
- [save_load.md](../../save_load/save_load.md) — 存档版本与导出格式
