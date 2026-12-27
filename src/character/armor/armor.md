# 装备与防御（character/armor/）

护甲与肢体组件的领域层：跨体形装备预设注册、槽位/体形校验、数值汇总（防御、攻击加成、移速、韧性、体力修正）与面板逐项公式拆解。

## 约定

- 特殊装备可声明跳高倍率、额外跳跃次数和坠落减伤。疾风靴当前提供一次空中再跳和 50% 坠落减伤。

- 每件护甲和肢体显式声明 `weight`，替换身体部件当前为零。装备固有移速乘数先独立汇总，负重分档在实际移动时另行应用。

- **共用结构**：护甲与肢体复用泛型 `EquipPieceConfig<S, M>`（见 `types.ts`），数值汇总统一在 `catalog.ts` 的 `resolveEquipmentPieces` / `equipmentDefenseOf` / `equipmentAttackOf` / `equipmentMoveSpeedOf` / `equipmentPoiseOf` 完成。
- **跨体形槽位**：槽位由各体形 `body_form/<form>/state/equip_slots.ts` 声明；`catalog.ts` 按 `EquipmentState`（`kind:bodyPart`）动态遍历，`allowedBodyFormIds` 缺省表示全适用。预设归属各自体形 `body_form/<form>/equipment/armor.ts` / `limb.ts`，装配时经 `registerArmorPresets` / `registerLimbPresets` 注册；装备模组由 `body_form/common/equipment.ts` 按槽位批量生成。
- **非人形单槽位肢体**：配色元数据见 `creature_limbs.ts`（`CreatureLimbSet`）。整套配色名仅用于套装展示，单件预设与物品按体形、颜色、部位共用独立文案，生成预设时统一校验动态文案键。`LimbMeshConfig.race` 省略，仅用 `color` 替换该槽位挂载关节子树内原始部件的材质，不叠加额外网格。
- **人形外观与材质**：低多面体拼装与材质推导见 `entity/character/appearance/armor_mesh.ts`（`ArmorMeshConfig.material?` 缺省按形状推导）；厚度按材质系数缩放（`appearance/constants.ts` 的 `armorThicknessOf`）。护甲名键见 `catalog.ts` 的 `ARMOR_NAME_KEYS`（`piece.nameKey` 优先），每件预设对应 `inventory/items.ts` 物品定义与图标。
- **顶替与隐藏**：护甲通过 `ArmorMeshConfig.hideBodyParts`（语义部位名 `ARMOR_BODY_PARTS`，映射在 `appearance/armor_mesh.ts`）声明要顶替的基础部位；肢体默认 `replace`（恒顶替对应部位，无需声明 `hideBodyParts`）。`appearance/model.ts` 共用 `refreshHiddenBodyParts` 统一计算「当前护甲 + 当前肢体」隐藏集合。
- **逐关节挂载与物理扩展**：槽位 `mountJointIds` 为允许挂载关节白名单；单件可用 `mounts` 为各关节独立声明 `mesh` / `offset` / `rotation` / `scale`（缺省按白名单派生）。装备可用 `colliders` / `hurtBoxes` 声明扩展碰撞箱 / 受击箱（缺省视为空数组），换装 / 切体形 / `scale` 变更时重建，逐帧仅同步关节世界变换；碰撞类别规则见根 `AGENTS.md`。
- **数值重算与移速入口**：`setCombatEquipment`（见 `character/combat/types.ts`）统一重算 `defense`、`attackBonus`、`moveSpeedMultiplier`（含 `baseMoveSpeedMultiplier`）与 `poiseMax`。攻击加成仅在与武器 `damageType` 匹配时在攻击侧计入伤害；防御只在 `applyDamage` 内按类别固定减伤。状态机移速统一读取 `moveSpeedOf(entity)`（见 `character/types.ts`），面板基础配置不得预乘装备系数。
- **面板与公式拆解**：逐项来源经 `catalog.ts` 的 `defenseTermsOf` / `attackTermsOf` / `poiseTermsOf` / `moveSpeedTermsOf` / `staminaDrainTermsOf` / `staminaEntryTermsOf` / `staminaRegenTermsOf` 提供 `StatTerm[]`（仅非零 / 非 1 项，名称已本地化），与运行时共用同一校验口径。体形切换时下拉与预览按目标体形过滤。
- **阵营色与存档**：阵营主色唯一入口见 `entity/character/appearance/constants.ts` 的 `factionColorOf`；换阵营调用 `model.recolor` 会重建已装备肢体外观。存档中 `defense`、`baseAttack`、`armor`、`limb` 为可选字段（见 `save_load/types.ts`）。

## 陷阱

- **领域层禁止写死关节 id**：护甲 / 肢体数据只使用槽位名与 `ARMOR_BODY_PARTS` 语义名，关节映射归属 `appearance/`。
- **纯视觉子节点**：默认护甲 / 肢体件不建碰撞体、不进 `getMeshes()`，不影响受击箱 / 视线 / 导航（除非显式声明 `colliders` / `hurtBoxes`）。
- **躯干护甲顶缘与宽度**：顶面必须高出身体对应部件顶面至少 `ARMOR_TOP_OVERLAP`（`appearance/constants.ts`），且宽深 ≥ 身体尺寸，避免共面 z-fighting 或躯干穿出。
- **浅覆盖件勿声明 `hideBodyParts`**：会露出底下空缺。
- **存档容错与对称提交**：未知 id、槽位/体形不匹配或非法字段一律安全回退空槽 / 零档案，不得抛错（肢体空槽 = 默认人类肢体）。面板 `refreshFullConfig` 与 `onApply` 字段集合必须对称，防止只改一项清空其余槽位。
- **惯用手镜像**：`ArmorMeshConfig` / `LimbMeshConfig` 不感知 `handedness`，镜像由 `appearance/model.ts` 统一按 `scale.x = -1` 处理。
- **数值护栏（人形预设）**：护甲四件满配逐类别防御 ≤ 9、单件攻击加成 ≤ 2；肢体单件逐类别防御 ≤ 2、攻击加成 ≤ 1。超限前应先审视减伤公式（最小 1 点保底会让轻武器对重甲只剩 1 点）。
- **生命周期**：护甲 / 肢体几何、材质与种族脸部 `CanvasTexture` 必须经 `mesh_builder` 登记并在换装 / `dispose` 时清理。

## 扩展指南

- 新增体形护甲 / 肢体时，同步补齐：体形槽位表（`equip_slots.ts`）、预设数据（`equipment/armor.ts` / `limb.ts`）、装备模组、物品定义（`inventory/items.ts`）与外观风格。
- *设计记录*（未实现）：元素类别细分（扩展 `DAMAGE_TYPES`）、套装加成、护甲耐久与品质掉落、击退抗性、AI 依据目标防御/移速选武器。

## 关联

- 伤害类别、防御减伤与冲击/韧性：[`../combat/combat.md`](../combat/combat.md)
- 武器与攻击加成：[`../weapon/weapon.md`](../weapon/weapon.md)
- 体力修正：[`../stamina/stamina.md`](../stamina/stamina.md)
- 角色外观与材质：[`../../entity/character/appearance/appearance.md`](../../entity/character/appearance/appearance.md)
- 存档格式与兼容：[`../../save_load/save_load.md`](../../save_load/save_load.md)
