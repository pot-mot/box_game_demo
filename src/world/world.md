# 世界规划、分片与坐标（world/）

纯数据世界层：负责浮动原点、空间规划、共享边界、分片快照/差量、分级调度、区域演化与持久化端口；不依赖 Three.js、Rapier、DOM 或具体存储适配器，也不反向依赖实体或组合层。

## 约定

- **三类坐标与分片粒度**：`coordinates/` 的 `createWorldCoordinates` 为每个独立世界维护 `worldOrigin` 与只读 `originRevision`，区分世界坐标（`worldPosition`）、分片局部坐标（`splitWorld` / `joinWorld`）和运行时局部坐标（`toRuntime` / `toWorld`）。默认分片边长 256 m，X/Z 向下取整（左闭右开，负坐标一致），Y 不切分；方向、速度与父子相对位置不平移。
- **浮动原点切换**：`rebaseIfNeeded` 默认水平距离达 1024 m 时就近对齐整区锚点；传送可传入世界目标预调原点（不直接传送角色）。平移端口在发布新原点前同步执行，禁止重入与步进；异常会阻止发布，但已执行的引擎修改不能自动回滚，调用方须停止模拟并重建该世界。依赖运行时坐标的缓存须在 `originRevision` 变化时失效。
- **多对多空间规划**：`planning/`（`planWorld`）将关卡 `Node`、路径 `Connection`、空间分片 `Region` 与体素块 `Chunk`（16³ m）解耦。节点 `bounds` 为世界 X/Z 半开矩形，`anchor` 为世界锚点，出口相对锚点，`via` 使用世界折点；禁止以区号推断节点身份。按编号排序，输入顺序不影响结果。
- **连接与可达性**：`Connection` 可经 `via` 折线跨多区，必须绕开四区公共顶点；同一连接不可反复穿过同一边界（需拆分编号）。主节点必须可往返，支路可标 `minor`，河流不提供通行。默认校验出口宽度、净空、坡度、钥匙顺序与路径几何；实际障碍检测经 `canTraverse` 注入，不可通行则整批拒绝。
- **共享边界与扩展**：`connection/boundary.ts` 的 `boundaryId` 由世界 ID 与规范化相邻区对组成，边界只在 `plan.boundaries` 存一份，两侧按 ID 引用；沿另一水平轴正向采样（含端点，相邻边共用角点）。`frontier` 在外围预留未探索出口；`extendRegions` 保留既有节点、边界与已探索快照，禁止覆盖已固化边界或重叠旧预留。
- **基础快照与差量**：`region/snapshot.ts` 的 `freezeRegions` 在内存中将元数据（范围、规划引用、探索状态、来源、版本与块目录）及独立压缩的基础记录（几何、实体定义、跨区引用、地形、体素）组装为不可变快照，全部成功才返回。`readRegion` 按键校验目录与版本并合并最新差量；`diffRecords` 仅用于同范围完整集合，`applyChanges` 接受局部更新（删除用显式 `delete`）；`compactRegion` 压实为新基础与空差量，旧快照不变。
- **分级调度**：`streaming/` 的 `planDemand` 合并玩家、追击者、平台、乘客、弹丸与传送目标的世界坐标申请，按最高等级、距离、区号排序，并结合上次层级提供退出滞回。`createRegionStream` 在固定步边界消费需求（默认最多驻留 49 项、并发读 3 项、写回 2 项、每步切换 6 项）；进入 `cached` 同步截取状态并解除活动引用，脏数据写回确认前保留，重入复用同一份数据。失败经 `error` 读取并由 `retry` 恢复，取消读取按请求身份丢弃，外部提交后用 `invalidate` 使干净缓存失效。
- **持久化端口**：`persistence/` 定义单世界 `WorldStore`。`read` 返回同一提交号下的键值、版本与损坏键集合（分页按字符串键升序，游标为最后版本键，后续页传 `atCommit`；删除后版本保留）。一次游戏操作使用稳定操作 ID 与完整 `WorldBatch`（每键带预期版本，首次为 0，依赖只读记录时加 `expectedCommit`）。`createWriteBuffer` 每世界独立持有；写失败时 `paused` 提示暂停新增任务，`canUnload` 为假时禁止卸载，用原操作 ID 重试，`snapshot()` 可取未提交值。
- **区域状态与离屏演化**：`simulation/` 维护独立于驻留层级的区域状态（`hostile` / `cleared` / `safe` / `contested`）。仅探索过且完全离开激活与可见范围的区域经 `setExposure` 安排离屏事件，重新暴露取消未兑现事件且不绕过冷却。`advanceSimulation` 每次仅处理一个区域，按种子、区号与事件序号选择稳定未用锚点（默认间隔 300 游戏秒、建营/死亡冷却 600 游戏秒、上限 2 活跃营地、每批最多 8 事件、2 ms 软预算）；出生键与营地编号禁止使用运行时自增值。

## 陷阱

- **冲突严禁改版本重放**：事务冲突必须重读并重算；跨区迁移必须同批更新两区与归属，拾取同批更新地面与背包。
- **已探索区不可被扩展改写**：不同配方的高度采样器不能重写已锁定边界，未预留的已固化边界不自动开口。
- **损坏不得自动重生**：`readRegion` 遇到损坏、非法编码或版本冲突必须上报，禁止静默当作未生成区覆盖。
- **超预算必要需求保持未就绪**：`createRegionStream` 达到预算上限时，调用方必须限制玩家移动或等待碰撞就绪，不得强行进入未准备区。
- **平移不扩展世界**：浮动原点仅调整活跃坐标系，不会生成新地图或卸载实体。

## 关联

- 待实施阶段与设计背景（设计记录）：[`docs/design/infinite_world.md`](../../docs/design/infinite_world.md)
- 模式层装配：[`src/modes/play/play.md`](../modes/play/play.md)
- 存储适配器与编解码：[`src/save_load/save_load.md`](../save_load/save_load.md)
