# 战斗运行时（character/combat/）

战斗结算契约：伤害类别与固定减伤、免疫判定、冲击力与韧性分派、盾格挡资源及受击子块命中检定。

## 约定

- 装备汇总同时计算跳高倍率、额外跳跃次数与坠落伤害倍率。坠落结算更新生命和死亡流程，跳过战斗防御、无敌帧与仇恨。

- `combat.load` 保存当前装备重量、上限及对应档位。装配时按装备表重算，攻击段、伤害、格挡与体力费用不读取负重倍率。

- 普通角色生命上限由 `DEFAULT_CHARACTER_MAX_HEALTH` 定义，武器类型不改变初始生命。特殊敌人或自定义配置可显式指定上限。

- **战斗状态**：`engagement.ts` 在物理步末消费受击、命中和有效 AI 目标信号，攻击动作期间持续续期。双方均可进入战斗，单纯玩家锁定不产生信号。无信号满 5 秒退出，角色顿帧不延长等待。由 `combat.engagementRemaining > 0` 判定，镜头不另行计时。
- **成功格挡**：近战和弹丸盾拦截向伤害事件写入 `blocked`。通过免疫检查后才按次扣体力，独立于实际扣血和格挡槽。
- 默认翻滚前 20% 可受击，后 80% 无敌。相对朝向的攻击冲量使用动画参数中的实际朝向，避免使用未随转身旋转的物理胶囊。

- **执行器契约**：`executor.ts` 仅声明接口。每套角色系统在 `entity/character/physics/combat_step.ts` 装配近战与远程执行器，攻击结束、武器类型切换或角色删除时由接收起手的同一执行器收尾。
- **必填伤害事件字段**：`DamageEvent`（见 `damage.ts`）的 `damageType`、`impact`、`poiseDamage` 为必填，新增伤害路径漏填即编译报错。`damageType` 为武器固有属性（近战/远程直取武器，爆炸继承所属武器）。`hitHurtBlocks` 记录命中子块 id 列表，并随 `onDeath` 透传。
- **伤害结算顺序**：`applyDamage`（见 `damage.ts`）内依次执行：免疫短路 → `damageModifiers` → 按 `damageType` 固定减伤（`reduceByDefense`，见 `defense.ts`：`amount < MIN_DAMAGE` 保持原值，否则 `max(MIN_DAMAGE, amount - defense)`）。`baseAmount` 保持原始伤害，`finalAmount` 为实际扣血。
- **免疫判定**：`isDamageImmune(target)`（见 `damage.ts`）同时检查翻滚无敌 `invincibleTimer` 与倒地/起身无敌 `hitImmunityTimer`；命中时短路，不扣血、不触发受击/死亡回调。
- **冲击力与受击效果**：等级与辅助函数见 `impact.ts`（`IMPACT_LEVELS`、`impactRank`、`downgradeImpact`、`WEAK_FLINCH_RECEPTIVE_STATES`、`isWeakFlinchReceptive`）。冲击力与物理击退（`knockbackForce`）解耦。
  - `entity/character/combat/lifecycle.ts` 的 `onDamageTaken` 先按 `poiseDamage` 扣韧并重置 `poiseRegenDelayTimer`，再在 `health > 0` 时按序分派：`knockdown` 或 `poise <= 0` → `pendingKnockdown`；`heavy` 且无 `flinchImmunityTimer` → 强硬直（打断攻击）；`medium` 且无免疫且当前状态 `isWeakFlinchReceptive` → 弱硬直（不打断承诺动作）；`light` → 仅扣韧。
  - `WEAK_FLINCH_RECEPTIVE_STATES` 当前包含 `idle` / `walking` / `sprinting` / `jumping` / `falling` / `flying` / `fast_flying` / 全部水中移动态（`WATER_MOVEMENT_STATES`） / `interacting` / `drinking`。
- **韧性与数值汇总**：`combat_step.ts` 的 `tickTimers` 在 `poiseRegenDelayTimer <= 0` 后按 `poiseRegenPerSec` 回充韧性至 `poiseMax`，并递减 `hitImmunityTimer`。`setCombatEquipment`（见 `types.ts`）统一重算 `defense`、`attackBonus`、`moveSpeedMultiplier`（`= baseMoveSpeedMultiplier × 装备移速乘数之积`）与 `poiseMax`（并 clamp `poise`）。
- **盾格挡资源（guard）**：字段见 `types.ts`（`block`、`guard`、`blocking`、`blockHeld`）。`guardMaxOf(c)` 取 `c.block?.guardMax ?? 0`；`updateShieldBlock(c, holdMode?)` 解析盾来源（主手盾优先，其次副手盾）并 clamp `guard`：`holdMode === 'sheathed'` 时清空 `c.block` 与 `guard`，`holdMode === 'two_handed'` 时副手盾不计入格挡。装备或攻击模组变更后必须调用。`guard` 在 `guardRegenDelayTimer <= 0` 后由 `tickTimers` 按 `guardRegenPerSec` 回充。
- **格挡减免**：近战 / 子弹命中举盾目标时，伤害乘 `blockDamageMultiplier`，非 `knockdown` 冲击降一级（`downgradeImpact`），削韧乘 `poiseMultiplier`，扣除 `guard`，击退乘 `blockKnockbackMultiplier`；`knockdown` 击穿格挡不降级。爆炸 / AOE 无视盾。
- **受击子块（hurt blocks）**：领域模型见 `character/hurt_blocks.ts`（`HurtShape` / `HurtBlock` / `HurtBlockProfile` / `worldizeHurtBlock`）。`collider_sync.ts` 每步同步世界坐标至 `state.hurtBlocks`。命中检定优先用子块（无子块时回退旧身体盒）：近战用 `entity/character/combat/shapes.ts` 的 `obbIntersectsHurt`，远程 / 爆炸用 `character/combat/shapes.ts` 的 `pointIntersectsHurt` / `sphereIntersectsHurt`。
- **常量来源**：`MIN_DAMAGE`、`DEFAULT_POISE_*`、`DYING_*`、`GET_UP_*` 等见 `constants.ts`；阶段与硬直时长见 `attack_phases.ts`。

近战先在武器局部三轴上保守排除远离的受击块。盒保留 SAT 投影容差，柱覆盖半高与端部半径。通过初筛后仍逐块执行原精检，返回全部命中 ID。SAT 投影工作区仅供同步调用。

## 陷阱

- **禁止重复减伤或加攻**：攻击加成只在生成 `DamageEvent` 前的攻击侧计算；防御减伤只在 `applyDamage` 内执行一次。
- **新增伤害路径不得绕过 `isDamageImmune`**：近战 / 远程 / 爆炸三条路径也必须用它跳过击退与命中反馈（近战不写 `attackedTargets` / 不调 `onHit`，远程穿透不消耗，爆炸跳过该目标）。
- **翻滚与死亡根旋转**：全身体根旋转由 `pose_step.ts` 合成，基础 clip 不写根关节自转，否则会绕脚底划圈或沉入地面。
- **破防归属**：`guard <= 0` 触发 `guard_broken` 由状态机全局分支处理，不在本模块触发。
- **倒地/起身无敌**：状态机在倒地与起身期间忽略 `pendingFlinch` / `pendingKnockdown`，击退与伤害均免疫。

## 关联

- 护甲与装备数值汇总：[`../armor/armor.md`](../armor/armor.md)
- 武器与攻击链：[`../weapon/weapon.md`](../weapon/weapon.md)
- 状态机与破防 / 倒地：[`../state_machine/state_machine.md`](../state_machine/state_machine.md)
- 弹丸判定：[`../../entity/character/projectile/projectile.md`](../../entity/character/projectile/projectile.md)
- 近战执行器：[`../../entity/character/combat/melee_executor.ts`](../../entity/character/combat/melee_executor.ts)

## 命中顿帧

仅在游玩模式下，攻击者或受击者为玩家时才触发近战顿帧。展示模式和 NPC 之间的战斗不受影响。战斗组件按角色保存 hitstopDuration 和 hitstopRemaining。攻击者每段首次命中触发一次，各受击者独立触发。同一步多次命中取最长时长，下一物理步统一生效。前 60% 以 5% 速度推进，后 40% 平滑恢复。时长见 [武器配置](../weapon/weapon.md)。
