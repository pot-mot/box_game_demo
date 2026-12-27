# 体力（character/stamina/）

角色级体力资源的领域契约：基础配置解析、装备/武器乘区汇总、扣除时机、恢复延迟与防抖重入。

## 约定

- 额外空中跳跃每次使用普通跳跃费用。落地卸力按普通翻滚费用和冷却判定。

- **唯一权威**：当前体力、上限、有效消耗/恢复与恢复延迟计时仅存于 `entity.state.stamina`（类型见 `types.ts`）；禁止在实体、状态机或面板另存副本。
- **基础配置**：`CharacterConfig.stamina` 保存面板可编辑基础值（缺省逐项回退 `constants.ts`：`DEFAULT_STAMINA_MAX`、`DEFAULT_STAMINA_REGEN_DELAY`、`DEFAULT_STAMINA_REGEN_PER_SEC`、`DEFAULT_STAMINA_ENTRY_COST`、`DEFAULT_STAMINA_DRAIN_PER_SEC`）。
- **装备与武器修正**：`EquipmentStats.stamina` 与武器类 `stamina` 均为 `StaminaModifierSet` 乘区（1 = 无修正），逐项相乘。装备变更后由世界层调用 `runtime.ts` 的 `refreshStaminaProfile` 重算，保留当前体力与延迟计时。
- **默认预算**：上限 100，恢复延迟 0.8 秒、每秒恢复 20。普通攻击和跳跃各 5、翻滚 10、战斗跑步每秒 5。飞行每秒 4，保留原先约 25 秒的普通飞行时长。显式配置按原绝对值读取。
- **扣除与恢复时机**：
  - 一次性动作（攻击段、翻滚、跳跃）在进入时扣除（攻击连段每入新段扣一次）；剩余值大于零即可透支一次，扣至零后必须恢复正值才能再次支付。零费用动作不受限制。
  - 探索地面跑步无体力门槛，按行走恢复，战斗跑步和飞行按固定物理步扣除。战斗跑步 / 格挡耗尽退出后需恢复至上限的 `STAMINA_SUSTAINED_ENTRY_MIN_RATIO`（当前 `0.1`）才可再次进入；飞行需重新双击。
  - 举盾默认不持续扣费，延迟后按一半速度恢复。每次实际拦截消耗 10 乘格挡装备倍率，耗尽时本次拦截生效，后续命中不再减伤。原有非零举盾每秒费用仍可单独配置，与拦截费用并存。
  - 加速游泳复用跑步的每秒消耗和装备修正，普通游泳与漂浮可恢复体力，加速上浮和加速下潜同样按跑步费率消耗体力。加速可持续至耗尽，重新加速沿用 10% 门槛。
  - `fast_flying` 按普通飞行有效费率乘 `FAST_FLIGHT_DRAIN_MULTIPLIER`（2 倍）扣费。仅按加速键悬停按普通费率结算。
  - 任何扣除都重置恢复延迟；延迟结束后按有效每秒恢复速率恢复。
- **面板与存档**：数值按 `结果 | (基础值 + 加值) × 逐项乘区` 展示，乘区逐项列出武器与装备名；当前体力为可编辑「当前值」。旧存档缺 `stamina` / `flightEnabled` 时安全回退默认（满体力、不可飞行）。

## 陷阱

- **扣除与退出同帧**：游泳在确认继续游动后结算，其余状态每物理步先 `updateStamina` 再检查转换，确保体力归零当帧触发退出，不多扣一帧。
- **禁止逐帧重汇总**：装备修正只在装备 / 武器 / 体形 / 基础配置变化时调用 `refreshStaminaProfile` 重算。

## 关联

- 角色状态唯一真源：[`../state/state.md`](../state/state.md)
- 装备与护甲数值：[`../armor/armor.md`](../armor/armor.md)
- 武器体力修正：[`../weapon/weapon.md`](../weapon/weapon.md)
