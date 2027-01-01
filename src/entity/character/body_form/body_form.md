# 体形计划（entity/character/body_form/）

管理所有角色体形（`humanoid` / `wolf` / `horse` / `wyvern`）的注册、五子包隔离、通用动画运行时与运行时切换契约。

## 约定

- 四体形水平游泳以各自默认行走速度乘游泳系数为划水基准。实际速度驱动每步相位增量，水平加速不再额外缩短片段。直立升降按独立周期播放。梯上四体形共用横档相位，停步保持、逆行倒放。

- 狼、马、飞龙的腿甲按髋、膝分件挂载。肢体换色仍沿用髋部的连续网格，新增挂点只用于护甲。逐关节武器的首件保留自己的局部旋转。狼的口部旋转由装备控制，运行时在动画与混合后恢复，切换爪刃时剑尖向后收纳。飞龙的翼刃通过爪背护手固定，左右独立挂载，双爪重击同时解除两侧支撑。下颌绕后移的铰点张合，口部挂点与受击块随之运动。
- 马的头颈随步态俯仰，飞龙的颈部由肩、颈、头共同驱动连续截面。兽形护甲通过 `armor_kit.shell` 在挂点局部合并同材质的静态甲片。
- 通行碰撞保留足组支撑，受击柱通过 `common/creature_runtime/hurt.ts` 从局部端点或父子关节构造，并随关节矩阵更新。校准范围见[四体形同场记录](../../../../docs/design/gameplay/forms.md)。

- 非人形饮用共用抬颈、仰头、复位的时间曲线，各自使用所属体形的头颈关节。

- 人形与生物转向层均以 `yawDelta` 计算世界瞄准方位相对身体的最短偏角，同向时头颈不受累计圈数影响。

- 装备定义显式提供重量，天然武器与肢体当前为零。非人形肢体预设通过 `creatureLimbIdentity` 与背包共用单件名称。切换体形后按留存装备与新武器槽重算负重。

- 现有四种体形的普通角色共用战斗模块的默认生命上限。

所有体形由 `common/skeleton_animation/locomotion_progress.ts` 在物理步累加归一化周期进度。走跑、飞行、水平游泳、上浮、下潜各自共享组内的快慢动作相位。水平动作按实际速度推进，飞行与垂直动作按各自周期推进。变速只影响当前步的增量，离开对应动作组后重新起步。编辑器仍可按指定进度直接采样。

- **BodyForm 注册单元**（字段见 `common/types.ts`，注册表见 `index.ts` 的 `BODY_FORMS`）：
  - `bodyFormOf(id)` 对未知或缺失 id 安全回退人形（存档容错）；`isKnownBodyFormId` 供校验。
  - `CharacterConfig.bodyFormId?` 缺省为 `humanoid`；`bodyState?` 存不透明体形状态（通用 `attackModule`；人形额外解释 `handedness`）。
  - `uprightRoot` 缺省 `true`；狼/马/飞龙为 `false`（游泳/死亡/倒地/起身不叠加向地面根旋转）。
  - `editor` 声明骨骼编辑器能力（`weaponControl` / `handedness`），编辑器禁止按体形 id 硬编码。
- **per-form 五子包红线**（详见根 `AGENTS.md` 架构规则）：
  - 体形专有骨架、外观、`state/form_base.ts`、`state/runtime.ts`、`equip_slots.ts`、`equipment/`、`pose_fns.ts`、`clips` 均落在 `body_form/<form>/`。
  - 禁止用体形 id 分支把不同体形塞进人形动画代码；世界主循环只消费 `BodyForm.animation.createSystem(...)` 与 `createModel`。
- **已注册体形**：
  - `humanoid`：见 [`humanoid/humanoid.md`](humanoid/humanoid.md)。默认 `{main_hand:'unarmed', off_hand:'unarmed'}`。
  - `wolf`：四足；口含短/长剑横向咬持；撕咬轻 1–2、口含剑轻 1–3，重击单段蓄力。
  - `horse`：四足高腿长颈；默认 `horse_iron_hoof`（前踢 / 后踹 / 蓄力践踏）。
  - `wyvern`：双足 + 双翼；行走/奔跑翼与对角后腿同步前后摆，飞行上下振翅（上挥收拢、下挥展开）；天然 `wyvern_claw` 五段爪击，重击经独立 `breath` 装备槽（火球/雷电/激光）。
- **通用生物运行时**（`common/`）：
  - `creature_runtime/model.ts`：`createCreatureModel` / `createCreatureAppearance`，装备外观由 `spec.equipmentAppearance` 注入。
  - `creature_runtime/sweep.ts`：切面放样构建器（角、耳、翼根、毛束；腿、颈与尾部由多节骨骼驱动连续截面。驱动节点须位于网格挂点的子树内，装配时绑定父子链，更新时按顺序相乘局部矩阵。狼的外展由髋骨定位，脚掌、爪甲和支撑共用足骨坐标；放样部件初始姿态与其余兽形纹理密度一致，变形沿用初始 UV）。
  - `creature_runtime/armor_kit.ts`：低多边形锻造器（按狼/马/飞龙解剖区分分片护板/束带/背脊/尖刺/翼根甲/尾刃）。
  - `creature_runtime/equipment.ts`：生物装备外观公共装配器。
  - `skeleton_animation/progress_composition.ts` / `progress_clip_leaf.ts` / `progress_creature.ts`：进度组合树求值、clip 叶子与生物动画运行时。
  - `skeleton_animation/authored_attack.ts`：跨体形作者攻击数据格式与编译器。
  - `common/base.ts`：`resolveBodyFormBase` 计算基础属性 + 装备的最终数值。
- **循环动画接缝**：`loop = true` 的 pose 函数必须用 `creature_runtime/gait.ts` 的 `cyclePhase(t, total)` 归一化相位，周期项一律经 `loopSin` / `loopBreath`（及 `loopTail` / `earWave`）并以整数 `cycles` 驱动，保证烘焙 clip 首尾帧严格相等（回归见 `common/skeleton_animation/creature_loop.test.ts`）。非循环状态继续使用 `freeTail` / `freeEar`。
- **装备槽、挂载与物理扩展**：
  - 槽位表在各体形 `state/equip_slots.ts` 声明，经 `common/equipment.ts` 的 `buildEquipmentModules` 与 `validateEquipmentModules` 在装配期校验（缺失或不一致 fail loudly）。
  - 槽位 `mountJointIds` 为允许关节白名单；单件装备或天然多肢体武器可用 `mounts` 逐关节声明模型/偏移/旋转/缩放（缺省由白名单派生）。
  - 装备可声明 `colliders` / `hurtBoxes` 扩展（绑定 `jointId` + 形状 + 局部 offset/rotation；碰撞体显式声明 `category`，缺省 `character`）。换装、切体形、scale 变更时重建，逐帧仅同步关节世界变换。
  - 非人形基础部件装配时按法线做物体空间三向投影 UV（`CREATURE_SURFACE_TILE_SIZE`）；非人形肢体按槽位通过 `limbTint` 替换材质。各部件归属最近的肢体挂点，挂点必须存在于该体形骨架中。
  - 武器按体形分包（规则见根 `AGENTS.md` 架构规则）；切体形一律按新体形 `defaultWeaponLoadout` 回填全部武器槽。
  - 兽形外观细节：马躯干与颈共用连续网格、虹膜边缘少量暖白眼白、鬃毛侧垂、马尾分束；狼腿外展、后肢沿跗部转折、狼尾蓬松深尖；飞龙双眼贴颅面朝前、头角后弯、尾鳍自末节尾轴长出、腕爪与膝跗独立连接。
- **碰撞布局与支撑**：
  - 主碰撞体（`colliderLayout[0]`）为足底胶囊（狼/马前后各一组保持腹下通道；飞龙翼根/尾根补形随游戏骨架）。躯干用横胶囊/盒，头部随颈/头关节，`groundCollider` 挂 `root` 不随俯仰摆动。
  - `skeleton/support.ts` 声明支撑链（近端至接触端、局部接触偏移、弯曲方向、相位偏移、支撑比例、`holdDistance` 与可选 `replant`），经 `skeleton.support` 注册。天然武器命中挂点占用的链让出支撑控制。
- **运行时切换**（`world.setBodyForm(id, planId)`）：未知或同体形返回 `false`；否则重设 `bodyFormId`、武器槽按 `defaultWeaponLoadout` 回填、护甲/肢体按新槽位及 `allowedBodyFormIds` 过滤、重建最终数值/模型/动画/受击子块/碰撞体、重装外观与材质效果，并按 `centerOffsetY` 保持脚底不动重定位。

## 兽形网格

连续放样的相邻截面共享顶点，埋入足部和翼腕的末端可用 `openEnd` 省略端盖。`common/creature_runtime/interior.ts` 在装配时按关节检查刚性部件。仅剔除三个顶点都严格落在同一封闭凸体内的三角形。按不可变部件表缓存结果，裁剪前复制共享几何。随后按挂点、材质、颜色和索引类型合并静态部件，保留换色边界。动态放样、翼膜和可拆装备独立更新。

- 四体形按挂点和材质参数合并同槽甲片，颜色由线性顶点色保留。动态放样与翼膜复用索引和法线缓冲，按面积累加法线，在归一化时同时求挂点包围半径。各动画实例独占姿态转换工作区，按帧清空有效关节映射。

同挂点合并后登记兽形刚性部件和四体形静态甲片，供渲染层跨角色实例化。翼膜和多关节动态放样保留独立顶点缓冲。

## 陷阱

- 非人形骨架必须自带上/下（或等价）碰撞节点，否则 `syncCollidersFromNodes` 会跳过更新导致碰撞体停留在初始位置。
- 受击块尺寸只来自 `skeleton.hurtProfile` 并随 `config.scale` 缩放，禁止读取外观部件几何。
- 生物攻击姿态/clip 缓存必须按段 `id` / `moduleId` 判别（狼嘴/爪/口含剑、马蹄、龙爪/吐息各用独立 clip）。
- 循环状态直接用绝对时间 `t` 采样三角函数会导致首尾帧不一致、循环跳变。
- 每个槽位至少需要一件可装备物品（`contracts.test.ts` 校验）。

## 关联

- 人形分包：[`humanoid/humanoid.md`](humanoid/humanoid.md)
- 共享外观工具：[`../appearance/appearance.md`](../appearance/appearance.md)
- 姿态处理：[`../pose_processing/pose_processing.md`](../pose_processing/pose_processing.md)
- 角色状态规范：[`docs/design/character_state.md`](../../../../docs/design/character_state.md)

狼的躯干、肩胯和四肢加厚，护甲、受击区与躯干碰撞半径同步调整。天然爪击与爪刃共用前扑和后踢，口含剑使用独立的挥砍轨道。双足飞龙走跑按速度和模型缩放推进步态，疾跑支撑占周期的 44%。飞行由肩到肘再到翼指依次换向，回翼内收。翼击与撕咬在蓄势到打击之间连续过渡。

四体形的地面步态参数放在各自的 `skeleton/support.ts`。步幅按原始比例下同一只脚连续两次落地的距离计算，随速度与缩放调整。马常步按左后、左前、右后、右前顺序落蹄，奔跑使用右领肢四拍疾驰，后蹄依次蹬伸，前蹄依次承重，末段腾空。

地面走跑按每周期 120 个采样间隔烘焙。体形默认速度对应各自的标称步幅，变速时同步调整步幅和步频。人型常步包含双脚同时接地的换重阶段，跑步有短暂腾空。基础模型的腿部蒙皮使用髋、膝、足三根骨骼，靴筒跟随小腿，鞋底和包头跟随足骨。

兽形通过各支撑链的 `swingProfile` 区分前后肢的前送、抬高、收腿时机和足尖俯仰。马疾驰以一次腾空对应一次躯干起伏，狼奔跑时左右爪错拍，双足飞龙的翼爪比后爪抬得低。

马的铁蹄按前踢、后蹬、腾起下踏与空中蹬伸分别调度移重和收腿。狼的轻咬改变咬入侧和高度，含剑重击以躯干带颈部横扫，爪刃比天然爪更外展。飞龙的翼刃采用更宽的扫击，天然爪保留咬击与甩尾，吐息按模组调整后坐和张颚。

### 攻击节奏与发力

- 人型近战通过作者时间栅格控制速度，转髋先于肩、肘和武器出锋。挥击区间加密关键帧，区间内线性采样位置、球面插值旋转，避免每对相邻帧重复缓动。远程在释放点对准，随后表现后坐或随挥。更改时长时同步武器配置、作者时间、命中事件和支撑手烘焙。
- 三种兽形的公式攻击按 60 Hz 烘焙。马前后踢分开两侧伸展时机，重踏由肩背吸收落地冲击。狼转体早于含剑横扫，爪刃延后翻腕，扑咬先送胸再闭颌。双足飞龙翼根带动翼爪，尾扫结束保留小幅回摆，吐息后坐随类型变化。
- 地面与空中近战段时长倍率由各体形装备表提供。马蹄为 1.55，狼撕咬、天然爪、口含短剑、爪刃、口含长剑依次为 1.21、1.17、1.23、1.31、1.45。龙翼刃和天然爪分别为 1.59 和 1.45。

## 人型连段惯性

调用方仅将可直接衔接的下一段作为 `queuedAttack` 传入。下一段从戒备位重新蓄力时保留当前段收招，避免预演抬手后又回落。

[combo_motion.ts](humanoid/skeleton_animation/combo_motion.ts) 仅在同链已预输入时混合下一段起势。长剑、战斧、战锤分别从整段的 68%、72%、74% 开始，预演约 15%、13%、10.5% 的下一段。晚输入按实际准备时间减小混合量。切段后在新段 35% 前消化提前量，根位移、刀光与命中窗口仍按实际事件时钟推进。中断或蓄力时清空预演。
