# 箱庭游玩模式（modes/diorama_play）

第三人称会话与普通游玩共用浮动原点。退出会话时同步回到零原点，确保预览路径、俯瞰目标与重建蓝图使用同一坐标系。导出时编辑和游玩相机均转换为世界位置。

独立于编辑模式与普通游玩模式的箱庭专属入口（启动屏「箱庭游玩」按钮，`GameMode = 'diorama_play'`）。进入即以干净世界加载类史东薇尔城开箱即玩原型，不读取旧编辑存档缓存。

## 核心能力

- **全局预览（`overview`）**：复用 `modes/control/camera_control.ts`（`createCameraControl`，最大观察距离 `260m`），自动对准箱庭 3D 中心与高空俯瞰角，支持 `WASDZX` 自由飞行、左键旋转、右键平移与滚轮缩放。顶部提供「连通路径」开关（`path_overlay.ts`），可视化经真实 3D 体素双轨寻路验证的四类折线（青 = 主路步行 / 黄 = 屋顶跑酷 / 橙 = 锁钥路径 / 洋红 = 捷径回环）。
- **第三人称游玩（`play`）**：直接复用普通 Play 模式的标准第三人称跟踪游玩会话（`setupPlayMode` + `setupHakoniwa`，无独立第一人称或哑开关分支，玩家外观全程可见），固定 1/60 物理步推进，完整接入战斗、跳跃、翻滚、梯子攀爬、单向门、锁钥门、宝箱、背包、地图/传送点、赐福、水体浮力与风暴风场、可破坏/燃烧物理块及 Boss 掉落钥匙闭环。
- **切换严格互斥回收资产**：
  - 切入 `play` 时立即 `dispose()` 预览态 3D 连通路径叠加层全部几何/材质并 `abort()` 预览相机监听；
  - 切回 `overview` 时立即 `dispose()` Play 模式控制器（含 Play HUD、调试 HUD、死亡界面、头顶血条贴图/精灵、索敌标点、`InputRegistry` 监听）与 `hakoniwa`（背包 / 容器 / 地图面板），禁用 AI 并清理瞬态子弹与碎裂碎片。
- **导出标准存档**：顶部提供「导出存档」按钮，将当前箱庭蓝图及全部地形/水风区域/建筑/斜面块/物理箱/交互物/掉落物/角色导出为标准 v23 JSON 存档（同步写入 `modeInfo.edit` 与 `modeInfo.play` 相机信息并更新缓存），可直接导入编辑模式或游玩模式继续编辑与游玩。
- **多风格、多生成方式扩展**：经 `findDioramaRecipe(recipeId)` 多态接入各配方（`stormveil` / `dungeon` / `fortress` 及未来新增风格），自动读取 `sizeBounds` 与 `getVerifiedPaths`。

## 文件

- `index.ts`：`setupDioramaPlayMode` 装配入口、全局预览 ↔ 第三人称游玩互斥生命周期回收与重生编排。
- `path_overlay.ts`：真实 3D 体素双轨连通路径折线与枢纽标点调试叠加层。
- `DioramaPlayPanel.vue`：左上角悬浮切换栏（含「导出存档」「连通路径」图例与可折叠配置抽屉）。
- `diorama_play.test.ts`：原型加载、第三人称游玩、切换严格回收资产、导出存档与按尺寸重生单测。
