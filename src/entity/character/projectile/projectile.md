# 弹丸系统

远程武器的弹丸物理、视觉构建、轨迹、对象池与命中 / 爆炸特效（`src/entity/character/projectile/`）。开火时机与方向由 `combat/ranged_executor.ts` 决定，范围伤害结算走 `character/combat/explosion.ts`。

## 约定

- **职责边界**：`ranged_executor.ts` 仅负责开火门控、瞄准方向与散布；弹丸生命周期、制导、碰撞扫描、视觉与特效归本分包。参数集中于 `constants.ts`。
- **数据驱动视觉**：视觉规格由 `character/weapon/projectile_visual.ts` 的 `ProjectileVisualSpec` 声明并写入 `RangedWeaponClassConfig.projectile`。`mesh.ts` 按签名分桶池化视觉实例（投掷物签名含完整 mesh 参数，`arrow` / `bolt` / `bullet` 共享单例几何与材质，朝向支持 `velocity` / `physics` / `none`）。轨迹见 `trail.ts`，特效见 `impact_effect.ts`。
- **对象池**（`pool.ts`）：弹丸记录与刚体、视觉实例、特效槽位全部池化复用；`dispose` 连同借出中实例一并摘场景并释放资源。
- **局部光源**：弹头、魔法球与龙息、激光、雷电、燃烧瓶借出时登记局部光源，回收时注销；命中与爆炸闪光随核心亮度衰减。光源由场景统一限额。
- **浮动原点与流式预加载**：`shiftOrigin` 保留弹丸速度与生命周期，平移上一扫掠起点、可视根、轨迹采样、已生成带状网格与命中特效根（刚体由共享物理层统一平移）。`visitFlights` 仅遍历在飞弹丸，将当前刚体位置与线速度交给模式层预测分片碰撞需求。
- **玩家远程攻击**：九种人型远程武器均以锁定点或画面中心射线命中点为目标，偏轴构图与锁定共用反投影射线，场景接触点按球半径沿法线外移。释放时从实际挂点按蓄力初速、重力和高差取低抛解，抛掷物超过可达距离按初速和存活时间限制落点，平射超程保留目标方向。无场景命中时，抛掷物取前方远处地面，平射武器取视线上的有效射程点。地形、移动和上身瞄准完成后才采样发射点，台沿与矮墙仍可拦截弹丸。大地面盒按球底与顶面交点校正接触时刻。展示台以武器理想距离演示，AI 按可见目标预测相遇点，以未蓄力的基础初速解算高差。魔杖制导按剩余飞行时间预测目标横向位移。AI 弹丸保留发射时的目标 ID，目标死亡或移除后不自动改追其他角色，玩家自由施法仍选择附近敌人。
- **蓄力缩放**：`ProjectileSpawn.charge`（0~1，缺省不缩放）按武器 `charge.maxChargeMultiplier` 线性缩放伤害，按 `ProjectileChargeCurve` 区间缩放初速与生命期；调参覆写顺序为武器模板 → 单武器配置 → 角色面板。
- **调试线框**：展示模式（`modes/showcase/projectile.ts`）与编辑模式预览均只表示弹丸命中体积（半径 `PROJECTILE_RADIUS`），不参与真实伤害结算。

## 陷阱

- **发射阶段在 `release`**：远程动画起手即瞄准位，弹丸于 `release` 阶段生成，不依赖遗留 `hitbox_on/off` 事件。
- **逐弹重力缩放**：降低弹丸重力必须使用 `RigidBodyDesc.setGravityScale`（取武器固有属性 `RangedWeaponConfig.projectileGravityScale`，缺省 `DEFAULT_PROJECTILE_GRAVITY_SCALE`），禁止修改世界重力 `GRAVITY`；该字段不可被存档或面板覆写。
- **在飞弹丸识别**：空闲刚体以 `setEnabled(false)` 留在世界中复用；测试或外部统计「在飞弹丸」必须只计**启用中**的 sensor 刚体。
- **盾格挡拦截与宽容半径补扫**：角色命中为宽容半径判定（`PROJECTILE_HIT_RADIUS`），场景命中为 `castShape` 位移扫描（`maxToi = 1`）。`getShieldOwner`（由 `physics/shield_collider.ts` 提供）在角色命中前沿位移做 `shield` 类别扫描；因盾体距角色原点远小于宽容半径，命中举盾目标时须再沿「弹丸 → 身体中心」补扫一次盾体。拦截成功的伤害事件带 `blocked`，由受击回调统一扣除体力。爆炸弹丸（`explosionRadius > 0`）无视盾判定。
- **冲击力与削韧透传**：`ProjectileSpawn` / `Projectile` 携带 `impact` / `poiseDamage`（爆炸另带 `explosionImpact` / `explosionPoise`），结算时必须透传给 `DamageEvent` / `applyExplosionDamage`。

## 扩展指南

- **新增远程武器**：在 `character/weapon/ranged_weapon.ts` 的 `RANGED_WEAPON_CLASSES` 添加类并声明 `projectile` 与 `projectileGravityScale`，在 `ranged_attacks.ts` 补段规格（见 [`weapon.md`](../../../character/weapon/weapon.md)）。
- **新增弹丸视觉 `kind`**：加入 `projectile_visual.ts` 的 `PROJECTILE_VISUAL_KINDS` → 在 `projectile/mesh.ts` 的 `buildVisual` 补构建器（共享几何 / 材质优先，必要时补 `visualSignature`）→ 补 `mesh.test.ts`。
- **新增爆炸风格**：加入 `EXPLOSION_STYLES` → 在 `impact_effect.ts` 的 `STYLE_COLORS` 与 `activate` 分支补表现。

## 关联

- 武器与战斗：[`src/character/weapon/weapon.md`](../../../character/weapon/weapon.md)、[`src/character/combat/combat.md`](../../../character/combat/combat.md)
- 碰撞类别与盾遮挡体：[`src/physics/physics.md`](../../../physics/physics.md)、[`src/entity/character/physics/physics.md`](../physics/physics.md)
- 投掷物网格复用：[`src/entity/character/appearance/appearance.md`](../appearance/appearance.md)
