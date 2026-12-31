# 角色物理与装配

角色实体的物理世界装配、子系统编排、碰撞 / 受击子块同步、盾遮挡体、移动支撑携带与渲染插值（`src/entity/character/physics/`）。

## 约定

- 空中攻击由 `alignAirStrike` 读取目标脚底与中心偏移，调用 `alignAirStrikeToGround` 计算下落速度。展示模式无目标时可传入平地基准复用该计算，游玩模式仍要求实际目标。

- 梯身中途上梯按当前脚底高度横向贴梯。攀爬中主动松开时原位恢复重力，后续由下落状态接管。

- 角色受到正伤害时清除未完成的饮用请求。人形饮用道具由外观模型根据状态显隐，随副手腕与惯用手切换挂点。

- `air.ts` 从实际支撑面采样腾空峰值、落差和离台时间。重力与阻尼只作用于角色刚体，蹬水抬升保留标准重力。普通走跑通过 `step_up.ts` 验证低台阶上表面和全身净空再抬升角色；非蹬水、非水中跳跃上升段在碰撞解算后若未命中头顶天花板则保留预期 `vy`（不瞬移、不强制清零水平速度），下降段差一点时以受限的向上速度分步滑越台沿（薄平台额外补一次半球中段探测）。

- 角色朝向连续累积，姿态步使用 `yawDelta` 求相邻帧转速与倒地翻身转角，跨圈时不产生额外转动。

- `updateCharacterConfig` 先按体形解析整套装备或逐手修改，再按最终重量决定是否提交。加载现有超重组合时保留装备，后续允许逐步减重。

- 创建战斗组件前统一解析体形基础值与显式生命上限，新角色满血，读档保留当前生命（包括零）。体力由角色状态按配置初始化。

- 普通和加速水平游泳共用俯泳根姿态，直立升降和蹬水回正。蹬水动画按跳高对应的上升时间播放。根姿态从当前倾角逐步过渡，无历史时从直立起步。倾斜和回正各约 0.24 秒，碰撞节点与模型同步。

- 主控锁定偏航与镜头输入分别传递。无锁近战每段起手在身体朝向 ±60°、2.5 倍体形缩放距离内选最近可见敌人，发力时冻结方向，收招时恢复锁定跟踪。物理步按运动方向积分人形步相，并由前向速度变化与落地前垂速驱动惯性。近战反馈仅将涉及主控的命中通知相机。

- **进出战斗**：AI 实际运行且选择有效战斗目标时标记双方，停用 AI 或切为主控后旧目标不再续期。受击回调标记双方，所有弹丸结算完后按未缩放物理步推进战斗状态。持握按进出边沿自动调整，保留 Ctrl 手动环切。
- **首击**：输入预检使用收起前的有效武器模组。消费输入时先换挂点，同步进入攻击链。自动切换保留段冷却，出招可中止尚未完成的换挂点动画。无收纳模组的体形保持原有攻击模组。

### 子系统装配（`world.ts`）

`world.ts` 保留 `CharacterEntitySystem`、`setupCharacterEntities` 与物理步顺序；每个世界只装配一次各子系统，依赖经 `Pick` 限定，子系统不反向导入入口：

| 模块 | 职责 |
|---|---|
| `character_registry.ts` | 场景与物理句柄、角色索引、外观与调试资源、接触跟踪和列表 |
| `lifecycle.ts` | 生成、读档、删除（删除通知先于资源释放），绑定 `onDamageTaken` / `onDeath` |
| `configuration.ts` | 变换、属性、装备与攻击模组编辑、体形热切换（缩放与换体形共用线框刷新） |
| `player_input.ts` | 玩家输入采样、盾键与蓄力路由、状态机注入（含 `swimLift`）、步末脉冲复位 |
| `ai_bridge.ts` | AI 激活与策略、导航与视线感知、意图过滤（玩家锁敌复用视线检查器） |
| `ground_contact.ts` | 步前移动支撑携带、地面接触、环境场与步末水平分离 |
| `collider_sync.ts` | 基础与装备碰撞体重建、节点同步、受击块世界化 |
| `combat_step.ts` | 顿帧、计时、翻滚伤害、命中事件、执行器与弹丸推进（按世界隔离）；AI 远程释放复核三维射程、俯仰角与遮挡 |
| `pose_step.ts` | 动画参数与采样、朝向与根姿态、碰撞同步、枪口和刀光采样 |
| `render_sync.ts` | 真实位置与插值、选中状态、调试显示（`setDebugFocusedOnly`）、玩家标记与列表刷新 |
| `equipment_runtime.ts` | 武器槽解析、武器运行时、装备扩展碰撞体与受击箱收集、装备外观同步（纯函数） |
| `collider_desc.ts` | 体形碰撞布局与装备扩展的 Rapier `ColliderDesc`、`originToCenterY`（纯函数） |
| `panel_labels.ts` | 列表行 / 状态 / 阵营徽标文案 |
| `shield_collider.ts` | 盾遮挡体无父刚体 sensor 与 `ownerByHandle` 反查表 |

### 物理步顺序与渲染插值

1. 步前宿主调用 `applySupportCarry`；物理步进后 `syncTrueTransforms()` 写真实位置，再调 `fixedUpdate`（与编辑模式 `update` 共用）。
2. 仅游玩会话启用玩家参与的命中队列。应用上一步的命中队列，按角色积分顿帧后的逻辑步长。关闭会话清空队列与剩余顿帧。世界物理和弹丸保持原步长。清理接触对并重建射线查询索引。
3. 逐个存活角色推进计时与地面检测，按玩家优先选择输入源；状态机更新后叠加环境速度，再处理翻滚、姿态、受击块与碰撞节点。**盾遮挡体须在攻击执行器之前同步**。
4. 全部角色更新后分离重叠角色、清除输入脉冲、推进弹丸、倒序移除死亡角色、刷新列表，最后由宿主 `captureRenderState()`。

- **真实变换与插值分离**：碰撞同步必须读真实变换；渲染帧 `syncPositions(alpha)` 按滞后一拍插值（`render_interpolation.ts`），相机 / HUD 取 `getPlayerRenderPosition()`，不得直接读 `body.translation()`。
- **输入边沿锁存**：跳跃 / 翻滚由渲染帧采样，`setPlayerMove` 内锁存 OR 至下一物理步消费。
- **休眠与换原点**：`setDormant` 在固定步边界禁用非玩家刚体、外观与盾牌传感器，跳过携带、逻辑、姿态预算与插值，恢复时同步盾牌并重置插值；存档与 `shiftOrigin` 仍遍历全部角色。`shiftOrigin` 转发至状态、AI、输入、轨迹与执行器（默认地面和无刚体锚点用绝对坐标，支撑体锁脚锚点保留局部坐标，梯子端点与受击块同步迁移）。
- **调试聚焦**：`setDebugFocusedOnly` 将已启用的调试类别限制到当前选中角色，与选中线框独立。

### 碰撞体、受击块与盾牌

- 体形与装备扩展碰撞体统一零摩擦、`Min` 合并规则，避免顶墙下落变慢（移动平台仍由 `applySupportCarry` 携带）。
- 物理碰撞体由 `BodyForm.skeleton.colliderLayout` 声明（人形为上/下半身双半胶囊），改 `scale` 或换体形时重建。`syncCollidersFromNodes` 按相对模型根变换写局部偏移/旋转（排除展示根姿势，叠加偏航并抵消刚体旋转）；俯卧前倾仅对 `uprightRoot !== false` 体形施加。区域重叠采样取刚体全部碰撞体世界 AABB 并集。
- 受击子块（`refreshHurtBlocks`）仅基于关节矩阵与 `BodyForm.skeleton.hurtProfile` 世界化，不读取外观几何。
- **盾键路由**（`player_input.ts`）：主手盾轻 / 重击键皆可长按格挡（短按盾击），副手盾仅重击键长按格挡（无攻击）；满足持盾条件时将 `block` 注入状态机。
- **盾遮挡体**（`shield_collider.ts`）：无父刚体的 sensor，类别 `shield`、mask 0，仅 `blocking && guard > 0 && !isDead` 启用，按脚底 + `cover` 偏移与偏航同步。

### 运行时支撑分层

`pose_step.ts` 在动画前恢复基础姿态，完成朝向后求身体适配，再同步碰撞、受击块和枪口；盾牌、攻击与弹丸使用游戏姿态。`world.ts` 在角色分离与弹丸后求视觉肢体并还原游戏姿态。渲染插值仅读前后两步可视关节，传送、换形与缩放时销毁历史。

## 兽形姿态同步

物理步延后外观顶点变形，碰撞与受击同步直接使用当前骨骼。通行支撑体保持根节点相对位置，空袭收腿时仍保留落地空间。

- 物理步仅按受击定义刷新所需关节与祖先，切换模型或受击表时重建路径。碰撞体共享当步根逆矩阵。AI 推挤和着地检测通过碰撞体索引查询接触，着地检测在读取流形之前排除其他角色。

角色生命周期从第二个角色加入时安装场景实例化回调，角色减少到不足两个时释放实例并还原原有回调。实例矩阵只用于绘制，不参与碰撞、受击或骨骼求解。

## 陷阱

- **手动移动后须重置插值**：手动修改 `body.setTranslation` / `setRotation` 后调用 `resetRenderState(id)`，避免从旧位置滑行。
- **配置必须深克隆**：`spawnEntity` 必须克隆传入 `config`（含 `bodyState` / `stamina` 嵌套）；禁止将 `DEFAULT_CHARACTER_CONFIG` 或快照直接引用为 `state.config`，否则面板修改会污染模板与既有角色。
- **编辑模式插值时序**：`add()` / `setBodyForm()` / `setTransform()` 会初始化插值历史；编辑执行时须按 `syncTrueTransforms()` → `update(dt)` → `captureRenderState()` → `syncPositions()` 推进，漏调 `captureRenderState()` 会导致模型定格在旧位姿。
- **移动平台载客禁止 `setNextKinematicTranslation`**：多子步下运动学体会将整帧位移压进首个子步顶撞乘客。平台必须 `setTranslation` 瞬移并在 `SharedWorld.movingSupports` 注册差分速度；`checkGround` 记录真实接触支撑刚体 handle（不含土狼时间），由 `applySupportCarry(dt)` 步前位置携带（不叠加速度，对所有角色生效）。
- 地面接触法线查询与碰撞类别标注红线见根 `AGENTS.md` 与 [`src/physics/physics.md`](../../../physics/physics.md)。

## 关联

- 共享物理：[`src/physics/physics.md`](../../../physics/physics.md)
- AI 与弹丸：[`src/entity/character/ai/ai.md`](../ai/ai.md)、[`src/entity/character/projectile/projectile.md`](../projectile/projectile.md)
- 姿态处理与战斗：[`src/entity/character/pose_processing/pose_processing.md`](../pose_processing/pose_processing.md)、[`src/character/combat/combat.md`](../../../character/combat/combat.md)

自动跨阶在台面采样点向上检查当前体形的完整站立高度，防止迈步屈膝暂时降低头部碰撞体时误过低顶。

攻击命中窗按角色战斗组件和武器槽分别记录，避免多人同帧出招时互相开关判定。双持副手刀光跟随副手命中窗，可延续至主手收招阶段。

### 人型空中攻击落地

空中停止累积地面步态相位。带水平速度落地时，根据上一帧两脚沿朝向的投影确定前脚，并考虑惯用手镜像，从该脚的支撑期开始恢复步态。走跑切换只更换腿部采样，不重置攻击段与事件进度。

起跳上升时忽略残留接触对，避免重新获得地面宽限。人型移动攻击与空袭触地后允许低速跨阶，仍检查实际支撑、台面高度、站立净空与扫掠路径。

姿态更新完成后，用当前攻击武器和动画返回的阶段同步投掷物手持副本。离开攻击状态时阶段为空，模型恢复本次隐藏的副本。
