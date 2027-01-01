# 存档格式与兼容（save_load/）

单地图存档的序列化、反序列化、Zod 校验、逐元素跳过、本地缓存以及世界分片存储适配器。改存档结构必须同步 `types.ts`、`validation.ts` 与 `serialize.ts`。

## 约定

- 背包 `consumableSlots` 可选，最多保存 8 个目录 ID，旧档和无效绑定回退空槽。旧恢复药 ID 对应中回复药，继续恢复 20 点生命。

- 物品占格调整后，旧背包与箱子保持原有尺寸和合法格位。受影响的物品以实例字段 `legacyFootprint` 记录旧占格，缺失字段按旧档读取，显式 `false` 使用当前目录。

- 缺失的角色跳跃高度采用 1.25 格，存档和蓝图中的显式跳高保持原值。多段跳和坠落减伤随装备恢复，腾空过程不入档。

- 角色近战 AI 可选 `aiMeleePause`（非负秒数）与 `aiResumeRatio`（0～1）。缺失或非法时分别回退到 0.6 秒和 0.3，显式零值保留。

- 角色配置可选 `loadCapacity`（有限正数），缺失或无效时回退默认上限。总重量和档位不入档，恢复后按装备目录重算，不丢弃超重装备。

- 角色缺失生命上限时采用普通角色默认值，缺失当前生命时按解析后的上限回满，显式当前值（包括零）原样保留。

- **单地图版本**：当前 `SAVE_FORMAT_VERSION = 24`（唯一真源见 `src/save_load/types.ts`）。核心原则：所有新增可选字段缺失时安全回退默认，未知 id 安全丢弃，绝不抛错。
- **游玩坐标边界**：`play_coordinates.ts` 负责游玩读写边界的双向转换；导出与存档点只写世界坐标，不存偏移字段。读取时先确定玩家/相机附近原点再创建刚体，建筑根、箱庭根、实体位置与箱子碰撞点按绝对位置处理；其他模式不受影响。
- **逐元素跳过**：`parseSaveData(input)` 先用壳 schema 校验顶层结构（非对象或 `entities` 缺失/非数组仍抛错），再逐个 `safeParse` 返回 `{data, skipped}`（`SkippedEntity` 含 `index` / `type` / `reason`）。`validateSaveData(input)` 为只取 `data` 的包装；`loadCachedSaveData()` 与 `promptLoadFile()` 返回 `ParsedSaveData`。非空 `skipped` 由调用方经 `ui/components/message_dialog.ts` 的 `showSkippedEntitiesNotice` 弹窗列出（启动屏已弹窗时 `main.ts` 不重复弹窗）。
- **分片存储适配器**：`world_storage/` 提供 `createMemoryWorldStore(id)` 与 `openIndexedWorldStore(id)`（按世界独立开库，退出调 `close()`）。同一读写事务维护数据、版本、提交号、操作回执、上次提交前原值与损坏隔离表。`commit` 幂等重试返回原提交号，错误 `name` 区分 `conflict` / `quota` / `write` / `invalid` / `corrupt`。读取先校验键、版本与内容，损坏键排除且拒绝覆盖；恢复按预期提交号核对整批备份并撤销最近一次写入（首次发布无前版，更早损坏不能局部回退）。
- **分片容器与编解码**：`world_storage/schema.ts` 校验 v1 世界归档与分片（与单地图 `SAVE_FORMAT_VERSION` 独立）；同世界导入覆盖需匹配当前提交号。`region_codec.ts` 提供独立 gzip + Base64 分块编码（解压按目录长度限流）。当前手动保存与存档点仍使用单地图格式。
- **测试与样本**：`saved_files.test.ts` 默认校验 `fixtures/` 中的受控样本（含旧版样本）；加 `--mode local-saves` 可检查本机 `saved/*.json`（要求版本不高于当前、无跳过实体、角色装备分层）。
- **localStorage 键**：存档缓存 `box_demo_save`（`cache.ts`，读取走 `parseSaveData`）；重生点 `box_demo_respawn`（`{x, y, z, facing}`，非有限数值忽略）；键位绑定由 `input/` 维护。

### 单地图版本演进

| 版本 | 变更摘要 |
|---|---|
| v4 | character 可选基础防御 `defense` 与护甲 `armor` |
| v5 | character 可选额外锁定点 `lockPoints` |
| v6 | character 可选副手 `offhand` 与持握 `holdMode` |
| v7 | character 可选肢体 `limb`；新增 `building_generator` 建筑实体 |
| v8 | 新增 `interactable` / `item` 实体；`modeInfo.play` 新增 `inventory`、`teleports` |
| v9 | character 可选韧性/倒地属性（`poiseMax` / `poiseRegenDelay` / `poiseRegenPerSec` / `knockdownDuration` / `getUpDuration`） |
| v10 | character 可选惯用手 `handedness`（缺省 `'right'`） |
| v11 | character 可选行为原点策略 `originStrategy` / `originInterval` / `chaseLeashRadius` |
| v12 | character 可选基础攻击加成 `baseAttack`（缺省 0/0） |
| v13 | 5 种箱子变体合并为统一 `box` 实体（旧 `box/*` 作为未知类型逐元素跳过）；碎片补 `material`，`destructible` 补 `fragmentCount` |
| v14 | `area/water` 统一为 `area` 实体（旧 `area/water` 作为未知类型逐元素跳过） |
| v15 | character 可选 AI 举盾窗口 `aiBlockDuration` 与冷却 `aiBlockCooldown`（正数，缺省 `0.4` / `1.2`） |
| v16 | character 可选体形计划 `bodyFormId`（未知回退 `humanoid`） |
| v17 | character 可选吐息模组 `breathModuleId`（未知视为未装备） |
| v18 | character 改用 `bodyFormId + bodyState + equipment`（limb/weapon/armor 分层），移除旧顶层装备/持握/惯用手字段 |
| v19 | `bodyState` 使用 `attackModule`；天然武器写入角色装备槽，缺失/非法回填体形天然默认 |
| v20 | character 可选飞行开关 `flightEnabled`、体力 `stamina`、AI 开关 `aiEnabled`（缺省 `true`） |
| v21 | 新增 `diorama` 实体（蓝图 + 根变换）；各可保存实体及建筑世界增加可选 `owner` |
| v22 | 新增 `slope_block` 预制斜面块实体（可带 `owner`） |
| v23 | 交互物新增单向门/锁钥门/梯子/宝箱预置战利品与 `unlocked`；角色补 `drops`；箱庭蓝图补 `size` / `externalPortals` / `slope_block` 节点 |
| v24 | 角色补可选 `spawnId`；`modeInfo.play.simulation` 保存游戏时钟、种子、区域威胁、永久死亡、营地与事件游标；死亡掉落已处理的非玩家角色不再写入游玩存档，读档排除已死亡或重复出生键（编辑模式保留已有键） |

实体结构定义统一见 `src/save_load/types.ts`（`SavableBox` / `SavableArea` / `SavableInteractable` / `SavableItem` / `SavableDiorama` / `SavableSlopeBlock` / `SavableCharacter` / `ModeInfoJSON`）。

## 陷阱

- **启动页存档保持普通对象** 文件导入和本地缓存解析后，只有显示状态需要响应式更新。不要将存档放进 Vue 深响应式容器。区域配置和箱庭蓝图恢复时使用 `structuredClone`，嵌套代理会导致加载失败。
- **斜面块** 的实体与蓝图节点共用可选宽度 `width`（缺失或非法时等于高度）和坡度 `runRatio`，允许 1、2、3，缺失或非法按 1:1 恢复。
- **已解锁传送点** 统一读写 `modeInfo.play.teleports`。旧导出的 `knownTeleports` 是当次状态，校验通过时优先于缓存中的旧列表。

- **建筑与集合校验不得抛错**：建筑存档使用显式 `palette` + 每 chunk RLE(Base64)，`worlds` / `chunks` / `palette` 非法输入一律 `.catch([])` 回退，未知材质 id 解码为空。
- **交互物 `breakableBy` 默认保底**：缺失/非法回退 `['melee', 'roll']`，避免对象永久无敌；`channel` 与 `name` 允许空串。
- **箱庭归属与读档不重生**：`owner` 必须在各 zod schema 显式声明（否则会被剥离），非法 `owner` 仅丢弃归属、保留实体；归属索引键为 `{type, runtimeId}`，建筑世界用运行时 world id。读档时 `diorama.add(..., materialize=false)` 只恢复蓝图与根变换，子实体以显式条目恢复。
- **背包与传送点位置**：存于 `modeInfo.play`，保存时由 `main.ts` 合并 `hakoniwa.getSaveData()`；字段非法 `.catch(undefined)` 回退。
- **分片维护** IndexedDB 写事务使用严格持久化。仅在检查点确认旧请求已结清后调用 `store.prune(expectedCommit, through)`。它在同一事务中移除截至该版本的回执和删除版本，保留最近写入的回执与撤销数据，推进提交号。首次裁剪后所有新写入必须携带重读的 `expectedCommit`，旧请求无法复活已删除键。已裁剪操作失去幂等回执，禁止换提交号重放。维护会扫描版本和回执表，禁止逐帧调用。
- **模拟数据回退语义**：`modeInfo.play.simulation` 非法时回退为未登记，但合法显式角色继续加载；旧档首次游玩自动登记出生键。

## 关联

- 背包存档与数量截断：[`src/inventory/inventory.md`](../inventory/inventory.md)
- 世界持久化端口：[`src/world/world.md`](../world/world.md)
- 箱庭归属契约：[`src/composition/diorama/diorama.md`](../composition/diorama/diorama.md)

编辑模式导出以载入世界为基线，重置快照时同步还原背包归属。新建或更换玩家不继承原玩家的背包，地图传送点与模拟进度保留。箱庭和乱斗生成器仅追加实体，保留当前世界的模式信息、背包归属和出生标识。

角色和箱庭角色规则分别保存 `speed` 与 `sprintSpeed`。旧档未填写的速度从体形默认值补齐，未知体形沿用人型默认值。
