# 无限箱庭世界与分片存档设计方案

> 状态：**设计草案（尚未实现）**
> 关联文档：[`diorama.md`](diorama.md) · [`stormveil_diorama.md`](stormveil_diorama.md) · [`../../src/save_load/save_load.md`](../../src/save_load/save_load.md) · [`../../src/entity/building_generator/building_generator.md`](../../src/entity/building_generator/building_generator.md)

## 1. 设计目标与产品决策

面向「可拓展至 `10000 × 10000` 及更大尺度」的开放箱庭世界，确定以下核心设计约束：

1. **世界形态（高密度节点网）**：不是稀疏的空旷大地图，也不是纯粹通过传送门跳图的孤立房间，而是由高密度主题箱庭节点组成的连续世界；相邻节点之间保留 **30 ~ 100 m** 缓冲带（森林、悬崖、河谷、遗迹残垣、营地）。
2. **主题与连通性（强主题、强连通、零孤岛）**：
   - 每个核心节点保持手工设计级结构感（主路、捷径、钥匙门、屋顶跑酷、Boss 房）；
   - **永远不出现死胡同或必须依赖传送才能离开的孤岛**；
   - 群系采用**渐进式过渡**（如：城邦 → 灰烬原 → 沼泽 → 雪山）。
3. **世界演化与持久化（永久死亡 + 离屏持久新刷怪点）**：
   - 被击杀的怪物**永久消失**；
   - 当玩家暂时离开且不在视野/加载半径内时，缓冲带可生成**随机新刷怪点/营地**；
   - 新增刷怪点**永久写入存档**，只有玩家将其清剿才算永久清除。
4. **存档模型（分片式、永不丢档）**：
   - 采用按区域（Region）分片存储，避免单一巨型 JSON 拖垮内存与序列化；
   - **已生成区域永久固化，未生成区域使用新算法**；
   - 单个分片损坏只跳过该区域并提示，不影响整个存档可用性。
5. **视觉与性能红线**：
   - 延续项目「**不使用低分辨率体素 LOD 降级**」约定：近处全细节渲染，远处直接卸载；
   - 远景边缘由低成本连续地形高度场与群系大气雾过渡。

---

## 2. 世界结构：「宏观节点网 + 缓冲带缝合」

世界按宏单元切分为 **Region（区域）**，建议单 Region 边长为 `256 m`（即 `16 × 16` 个体素 chunk，每个 chunk `16 × 16 × 16`，`1 格 = 1 m`）：

```mermaid
flowchart LR
    subgraph R0["Region (rx, rz)"]
        N0["核心箱庭节点\n(64~176m)"]
    end
    subgraph Seam["缓冲带 (30~100m)"]
        B["森林 / 河谷 / 悬崖 / 营地\n+ 道路与桥梁缝合\n+ 新刷怪点锚点"]
    end
    subgraph R1["Region (rx+1, rz)"]
        N1["核心箱庭节点\n(新或旧 generatorVersion)"]
    end
    N0 ---|"Socket 出口"| B ---|"Socket 出口"| N1
```

### 2.1 核心节点（Node）
- 占据 Region 中央区域（例如 `64 ~ 176 m`，直接复用现有 `STORMVEIL_SIZE_BOUNDS` 及后续配方）。
- 生成时确定性声明对外接口 **Socket（出口契约）**：

```ts
export interface RegionSocket {
    readonly id: string
    readonly side: 'north' | 'south' | 'east' | 'west'
    /** 相对 Region 局部坐标系的世界坐标（米） */
    readonly x: number
    readonly y: number
    readonly z: number
    /** 出口朝向与路面宽度（供缓冲带无缝衔接） */
    readonly facing: 'north' | 'south' | 'east' | 'west'
    readonly width: number
}
```

### 2.2 缓冲带（Buffer Seam）
- 位于节点外围与 Region 边界之间，天然留出 **30 ~ 100 m** 缓冲空间，同时承担三重职责：
  1. **探索节奏与景观过渡**：承载森林、河谷、悬崖、残垣与临时营地；
  2. **跨版本接缝缝合**：连接相邻两个 Region 已固化的 `RegionSocket`（自动铺设道路、桥梁、阶梯或坡道），确保旧版本节点与新版本节点之间不会出现断路或半截墙；
  3. **动态遭遇载体**：作为 `dynamicCamps`（新刷怪点/营地/随机事件）的合法生成锚点区。

### 2.3 零孤岛保证
- 宏观层使用确定性图生成（保证每个 Region 至少有 2 条可步行 Socket 通向相邻 Region，形成主干回路而非树状死胡同）。
- 若某个新生成节点与已固化邻居的 Socket 高度差过大，缓冲带缝合器负责生成阶梯/坡道/桥塔完成步行连通校验。

### 2.4 渐进式群系（Biome）
- 由低频确定性噪声 / Voronoi 宏图决定每个 Region 的主导群系（如 `citadel`、`ashland`、`swamp`、`snowfield`）。
- 缓冲带依据两端群系权重插值地表材质、植被/道具、光照氛围与敌人池，避免生硬拼贴。

---

## 3. 分片式存档与「永不丢档」模型

不再将整个世界序列化为单文件全量快照，而是拆分为**总索引 + 区域分片**两层（本地推荐 `IndexedDB` 持久化，导出分享时打包为目录/归档）：

### 3.1 `manifest.json`（总索引，体积保持数十 KB）
- `formatVersion`：存档容器格式版本
- `worldSeed`：世界根种子
- `latestGeneratorVersion`：当前客户端使用的最新生成算法版本
- `player`：玩家全局坐标（逻辑世界坐标，不受 Floating Origin 影响）、朝向、状态、装备与背包
- `knownTeleports` / `activeSavePoint`：已解锁传送点与复活锚点
- `regions`：已探索/已固化 Region 的轻量索引表（`rx, rz -> { generatorVersion, exploredAt, dirty }`）

### 3.2 `regions/{rx}_{rz}.shard`（按 Region 按需读写）
仅当玩家进入、固化或修改该 Region 时才会创建并落盘；未探索区域占用 **0 字节**：

```ts
export interface RegionShardData {
    readonly formatVersion: number
    readonly rx: number
    readonly rz: number
    /** 该区域首次固化时的生成算法版本（用于确定性重建基础几何） */
    readonly generatorVersion: number
    /** 节点类型与参数快照（确保旧节点即使算法升级也保持一致） */
    readonly nodeRecipeId: string
    readonly nodeSeed: number
    readonly nodeSize: {readonly sizeX: number; readonly sizeY: number; readonly sizeZ: number}
    /** 固化的对外出口契约（供相邻新算法 Region 缝合） */
    readonly sockets: readonly RegionSocket[]
    /** 玩家对体素方块的增删改 diff（按 chunkKey 稀疏记录） */
    readonly voxelDiffs: Readonly<Record<string, readonly unknown[]>>
    /** 交互物状态（门开关、宝箱是否开启、机关状态等） */
    readonly interactableStates: Readonly<Record<string, unknown>>
    /** 永久死亡实体稳定 ID 集合（如 "r_3_-1:castle:guard_04"） */
    readonly deadEntityIds: readonly string[]
    /** 持久新增的随机刷怪点/营地 */
    readonly dynamicCamps: readonly DynamicCampRecord[]
    /** 该区域内遗留的掉落物快照 */
    readonly worldItems: readonly unknown[]
}
```

### 3.3 算法升级兼容性策略（方案 B）
1. **已生成区域永久固化**：`manifest.regions` 已记录的 Region 一旦固化，后续永远按其自身保存的 `generatorVersion` + `nodeParams` 重建基础几何，再叠加 `voxelDiffs`、`interactableStates`、`deadEntityIds` 与 `dynamicCamps`。
2. **未生成区域采用新算法**：玩家首次踏入新 Region 时，使用客户端当前的 `latestGeneratorVersion` 生成，并读取周围已固化邻居的 `sockets` 在缓冲带完成无缝缝合。
3. **契约稳定与容错**：
   - 跨版本仅需维持 `RegionSocket` 契约与旧 shard 校验迁移逻辑的向后兼容；
   - 单个 shard 解析失败或损坏时，沿用现有 `save_load` 的容错原则，按 Region 粒度跳过并弹出提示，不导致整档无法进入。

---

## 4. 敌人永久死亡与离屏持久新刷怪点

### 4.1 永久死亡（Tombstone）
- 所有静态生成的敌人使用**确定性稳定 ID**（例如 `r_${rx}_${rz}:${nodeId}:${spawnKey}`），而非运行时自增 ID。
- 击杀时将该 ID 写入所属 Region shard 的 `deadEntityIds`（并标记 shard 为脏待异步落盘）。
- 下次加载该 Region 时，生成逻辑直接跳过位于 `deadEntityIds` 中的实体。

### 4.2 离屏持久新刷怪点（`dynamicCamps`）
```ts
export interface DynamicCampRecord {
    readonly campId: string
    readonly x: number
    readonly y: number
    readonly z: number
    readonly campType: string
    readonly entityIds: readonly string[]
    /** 营地内全部敌人被清除后置为 true，不再刷新 */
    readonly cleared: boolean
    readonly spawnedAtGameTime: number
}
```
- **触发条件**：仅当某个**已探索、但当前不在玩家加载/视线半径内**的 Region 缓冲带满足冷却/数量上限条件时，在预先校验过的合法平地锚点生成。
- **不会贴脸刷怪**：严格禁止在当前激活渲染半径或玩家视线锥内生成新营地。
- **持久化与清除**：生成后立即写入该 Region 的 `dynamicCamps`；单只怪被杀仍记入 `deadEntityIds`，当营地全部成员死亡时标记 `cleared = true` 永久清除。

---

## 5. 运行时渲染、物理与大坐标约束

1. **Web Worker 异步建块池**：
   - 将体素节点生成、缓冲带缝合、`buildChunkMeshData` 贪心网格与 Rapier trimesh 顶点/索引构建移至 Worker Pool（通过 `Transferable ArrayBuffer` 零拷贝回传）；
   - 主线程仅负责创建 `BufferGeometry` 与挂载 Rapier collider，每帧严控构建预算，消除跨块卡顿。
2. **浮动原点（Floating Origin）**：
   - 在 `10000 × 10000` 尺度下，`float32` 渲染顶点、阴影贴图与物理接触点在距原点 `> 4096 m` 后可能出现明显抖动；
   - 运行时以玩家所在区域锚点作为渲染/物理原点，每当玩家偏离超过阈值（如 `1024 m`），统一平移场景与物理体并累加 `originOffset`；存档始终保存 `originOffset + localPos` 的真实世界坐标。
3. **物理与 AI 流式休眠**：
   - 复用现有 `PHYSICS_CHUNK_RADIUS = 2`（玩家周围 `32 m` 生成 trimesh 碰撞体）；
   - AI 实体、交互物与掉落物按 Region/chunk 激活与休眠，离开激活半径后回写轻量状态并释放引擎对象，保证超大世界下内存与 CPU 恒定有界。
4. **远景呈现**：
   - 近处保持全细节体素网格（`RENDER_CHUNK_RADIUS` 范围），不做低分辨率体素 LOD；
   - 视野边缘使用低成本连续高度场远景 + 群系大气雾自然过渡。

---

## 6. 建议分阶段落地路线（MVP）

| 阶段 | 目标 | 核心产出 |
|---|---|---|
| **阶段 1** | 异步建块解锁更大单体箱庭 | 将 `chunk_mesher` 与建筑体素生成迁入 Web Worker 池 |
| **阶段 2** | Region 分片存档原型 | `manifest` + `regions/{rx}_{rz}.shard`（IndexedDB 持久化 + 导出/导入兼容层） |
| **阶段 3** | Socket 契约与缓冲带缝合 | 先让 2 ~ 3 个相邻 Region 联通，验证「老版本固化节点 + 新版本节点」无缝缝合与零孤岛校验 |
| **阶段 4** | 永久死亡与离屏营地 | 稳定实体 ID、`deadEntityIds` 与 `dynamicCamps` 调度持久化 |
| **阶段 5** | 超大世界精度与远景 | Floating Origin 浮动原点、实体流式休眠、连续远景高度场与群系雾效 |
