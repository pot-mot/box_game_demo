# box-demo

> 项目定位：一个追求相对轻量设计的游戏项目。
> 代码、文档、测试与验收一律按生产标准执行——禁止以「demo / 原型 / 先跑起来再说」为由降低质量要求。

基于 Three.js + rapier3d-compat 的游戏项目：物理交互沙盒 + 角色动作战斗 + 编辑 / 游玩 / 展示 / 骨骼动画四套模式。

> **改动任一模块前，先读该模块根目录下的**同名文档**（如 `src/physics/physics.md`；子文档在其子目录，如 `src/entity/character/body_form/humanoid/skeleton_animation/attack_clips/docs/`）。见文末[模块文档索引](#模块文档索引)。按需惰性加载，不要预读全部。** 本文件只保留全局、跨模块、必须每次在场的规则。

## 命令

- `pnpm dev` — 启动 Vite 开发服务器
- `pnpm build` — `tsc && vite build`（必须先检查类型再打包）
- `pnpm preview` — 预览构建产物
- `pnpm type-check` — `tsc --noEmit` 仅类型检查
- `pnpm test` — `vitest run` 默认单元测试（`logic` Node 纯逻辑组 + `scene` happy-dom 场景组，不含压力与性能套件）
- `pnpm test:stress` — 独立运行 `*.stress.test.ts` 长时间模拟、大规模参数遍历与多种子生成压力测试
- `pnpm test:perf` — 独立运行 `*.perf.test.ts` 与姿态处理性能测试
- `pnpm verify` — 默认全量测试 + 构建 + 架构检查（共享底层与大范围收尾验收入口）
- `pnpm benchmark:gameplay` — 独立临时 Chrome 测量单人、双人、20 人同体形和混合体形战斗，见[基线](docs/design/gameplay/performance.md)
- `pnpm benchmark:diorama` — 测量箱庭蓝图、体素、全量网格与编码压缩，见[基线](docs/design/diorama_performance_baseline.md)
- `pnpm benchmark:stream` — 测量 3×3 区调度、Worker 网格任务、驻留缓冲与回收
- `pnpm benchmark:world --check` — 万米往返、跨版本扩展、远景、存储增长及[参考机预算](docs/design/world_performance_baseline.md)，异机采样去掉 `--check`
- `pnpm benchmark:world:browser` — 独立临时 Chrome 实测大世界堆峰值、IndexedDB 配额与事务中断恢复
- 存档测试默认读取受版本控制的 `src/save_load/fixtures/`，个人目录另用 `pnpm vitest run src/save_load/saved_files.test.ts --mode local-saves` 检查。
- `pnpm check:architecture` — 依赖检查覆盖 TypeScript 与 Vue 单文件组件的普通脚本和 `script setup`。
- `pnpm vitest run <测试文件>` — 只跑指定单元测试（开发期首选）
- `pnpm export:humanoid-rig [文件.json]` — 导出人形 V2 静止骨架、部位和挂点，省略路径时写入标准输出
- `pnpm bake:support-hands` — 重新生成人形双手共持支撑手离线烘焙数据（修改 `pose_fns` / 武器网格 / 基础状态时长 / 近战攻速后必须运行）
- `pnpm format:attack-clips` — 压缩人形攻击作者数据的 `times` / 每关节 `joints` / `positions` 数组为单行

## 测试与验证

### 测试取舍

1. **每个新增测试都必须能够说明其保护的长期行为契约。** 若正常调整游戏设计、美术表现、内容配置或平衡参数就会导致测试失败，则原则上禁止编写该测试。
2. **修复 Bug 不自动要求新增测试。** 先检查已有覆盖。已有测试足以覆盖，或问题本身属于视觉表现、参数调整时，可以不新增测试。仅为尚未覆盖的长期行为或值得防止复发的机制缺陷补测试。
3. **迭代过程中禁止新增低价值测试。** 禁止固定断言具体姿势、运动轨迹、动作幅度与频率、造型、颜色、展示布局、UI 标签层级与样式类名、内容数量和一次性调参结果。视觉效果通过展示模式、动作预览或实际游玩验收。临时调试检查不纳入常规测试。
4. **压力与性能测试独立。** 长时间模拟、大规模参数遍历及多种子压力测试放入 `*.stress.test.ts`，性能预算放入 `*.perf.test.ts` 或基准脚本，禁止混入默认测试。默认套件保留代表性场景和独立的边界条件。
5. 保留动画进度连续性、采样与插值、根关节隔离、命中事件、碰撞、装备挂载与资源释放等约束。用输入输出关系、配置推导或合成数据验证机制，避免复制当前资产和配置作为预期值。
6. 共享机制在所属模块集中验证。多体形、武器和装备优先遍历注册数据验证通用契约。相同流程用参数化用例或共享场景，保留有独立行为差异的边界条件。
7. 测试失败时先核对行为契约。契约仍有效则修复回归，契约已变更则改写或删除失效断言。禁止仅为通过验收更新预期值或放宽阈值。

### 验证范围

**非必要不重复运行全量测试。** 验证遵循「最小充分」原则：

1. **日常开发迭代期** — 只跑 `pnpm type-check` 加与本次改动直接相关的用例（`pnpm vitest run src/xxx/yyy.test.ts`），不跑全量；纯动作、造型与 UI 视觉调整走展示模式 / 实际游玩人工验收，无需新增自动化测试。
2. **默认全量与构建** — 改动落在共享底层（`physics/`、`render/`、`input/`、`save_load/`、`main.ts` 的单 RAF 链路）、跨分包重构、或删除/重命名被广泛引用的导出时运行 `pnpm test`；涉及构建配置、依赖或入口链路时追加 `pnpm build`（汇总验收用 `pnpm verify`）。
3. **压力与性能独立执行** — `pnpm test:stress` 与 `pnpm test:perf` 仅在改动对应的模拟、生成、批量校验或性能路径时单独执行，不随日常改动反复运行。
4. **禁止重复验证** — 同一份改动已经通过对应验证后，不得为「再确认一次」重跑同一套全量测试；后续改动只做受影响的增量验证。

## 工程标准

1. **无占位实现** — 不提交 TODO、空实现或调试用 `console.log`；未完成的能力要么不合并，要么在对应模块文档中记录设计方案。
2. **改动完整** — 功能改动须同步维护类型、相关模块的同名文档及根 AGENTS.md 中受影响的结构和约定。按「测试取舍」评估覆盖缺口，选择自动化测试或人工验收，并说明实际验证范围。
3. **兼容性** — 存档格式（`save_load/`）与本地存储（如键位绑定 `localStorage`）变更必须考虑旧数据：校验层需安全回退到默认值，不得抛错崩溃。**无法解析的单个实体元素按元素粒度跳过**（`parseSaveData` 返回 `skipped: {index, type, reason}[]`，仅结构性失败才抛错），并经 `ui/components/message_dialog.ts` 的 `showSkippedEntitiesNotice` 弹出对话框列出全部被跳过的 `index + type`；禁止因单元素非法而整档失败。见 [`src/save_load/save_load.md`](src/save_load/save_load.md)。
4. **性能** — 帧内逻辑避免无谓分配（复用向量与临时对象），更新路径中禁止创建 DOM；纹理、材质、几何体按需单例复用。
5. **玩家可读性** — 面向玩家的 UI 文案、代码注释与文档一律中文；标识符沿用既有英文命名习惯。物品描述仅写玩家可感知的外观、来历或用途，禁止开发术语、实现说明和界面操作指引。**UI 文案禁止硬编码**：Vue 组件经 `src/i18n/vue.ts` 的 `useI18n()` 取用，非 Vue 逻辑经 `src/i18n/` 的 `translate`（详见 [`docs/i18n.md`](docs/i18n.md)）；数据名称经 `weaponDisplayName` / `armorPieceDisplayName` / `itemDisplayName` 等映射，序列化字段（如骨架关节名）不改数据、仅显示层翻译。
6. **UI 风格统一** — 全部模式 / 面板 / HUD 遵循 [`docs/ui/ui_style_guide.md`](docs/ui/ui_style_guide.md)；样式按 `src/assets/theme.css`（`--dc-*` 令牌与工具类）、`src/assets/components.css`（通用 `.dc-*` 组件类）与各 `.vue` 的 `<style scoped>`（组件私有样式）三层组织（**禁止硬编码颜色/字体/圆角/间距**），功能滚动容器统一 `scrollbar-gutter:stable`（`.dc-scroll`），装饰用 SVG 图标（`src/ui/icons/Icon.vue`，**禁止 Unicode/emoji 图标**）；编码规则见 [`docs/ui/css_style_guide.md`](docs/ui/css_style_guide.md)。修改存量 UI 必须保留既有 `id` / 语义类名 / `data-*` / i18n 文案（兼容已有交互与样式）。详见 [`src/ui/ui.md`](src/ui/ui.md)。

## 规范

### 类型系统

1. **严格类型** — 禁止使用 `any`，启用 `noUnusedLocals`、`noUnusedParameters`。
2. **`null`/`undefined`** — 优先使用 `undefined`，严格区分两者，禁止 `==`/`!=`，一律用 `===`/`!==`。
3. **`readonly`** — 尽可能使用 `const` 显式声明常量，针对类型，尽可能使用 `DeepReadonly`。
4. **禁止不安全类型断言** — 严禁使用 `as any`、`as unknown as Xxx` 等旁路类型系统的不安全转换。安全的 `as` 用法仅限：
   - `as const` 常量断言
   - DOM 事件目标窄化（`e.target as HTMLElement`、`e.target as Node`）
   - material 窄化（需配合 `instanceof` 守卫）
   - `JSON.parse()` 返回 `as unknown`（用于给校验层，但不得裸用 `as Xxx`）
   - **判别式 Map 访问** — `Map<Key, BaseType>` 的值运行时是不同类型子类时，用泛型映射类型 `Record<Key, SubType>` 配合 `as` 做一次集中窄化，避免散落 `as any`：
     ```ts
     type SourceMap = {
         'type_a': ContextA
         'type_b': ContextB
     }
     const getSource = <K extends KeyType>(key: K): SourceMap[K] | undefined =>
         map.get(key) as SourceMap[K] | undefined
     ```
5. **两阶段初始化** — 禁止使用 `undefined as unknown as Xxx` 在对象字面量中占位再覆盖属性。工厂函数无法在构造阶段提供完整对象时，将返回类型定为 `Omit<FullType, 'panel'>`，由调用方通过 `{ ...partial, panel: createPanel(partial) }` 组装。
6. **枚举** — 禁止 `enum`，用常量 + 索引类型推导：
   ```ts
   const EnumType_CONTANTS = ['A', 'B'] as const
   type EnumType = typeof EnumType_CONTANTS[number]
   ```
   保证运行时也能取到枚举值，以便于类型检查。
   **子集必须 `satisfies` 父联合** — 当常量数组是某个既有联合类型的子集 / 特化（如状态子集、预设键子集、某类文案键）时，必须在**常量表达式**上追加 `satisfies readonly 父类型[]`，让父子漂移在编译期暴露；`satisfies` 只能修饰值表达式，禁止写在类型别名上。类型专用父类型用 `import type` 引入（必要时内联 `type`）：
   ```ts
   import type {ParentUnion} from './parent.ts'
   const SPECIAL_VALUES = ['A', 'B'] as const satisfies readonly ParentUnion[]
   type SpecialValue = typeof SPECIAL_VALUES[number]
   ```

### 代码风格

1. **缩进** — 4 个空格。
2. **函数风格** — 拒绝非必要的 `class`、`function` 声明、`this`，尽可能使用 `const` 箭头函数，包括导出函数。
3. **注释语言** — 所有注释必须使用中文。

### Import / Export

1. **`verbatimModuleSyntax`** — 类型专用的 import 必须用 `import type`。若同模块同时需要值和类型，使用内联修饰符：`import {Value, type SomeType} from 'module'`。（`tsconfig.json` 启用 `noUnusedLocals` / `noUnusedParameters` / `erasableSyntaxOnly` / `verbatimModuleSyntax`。）
2. **`import type` + `as`** — 类型冲突时用 `import type {Material as ThreeMaterial} from 'three'`，值类型冲突时用 `import {Material as ThreeMaterial}` 并额外使用 `type` 修饰符。
3. **路径后缀** — import 路径除 `xxx/index.ts` 可省略外，必须包含 `.ts` 扩展名。
4. **命名导出** — 禁止 `export default`，全部使用命名导出。

## 架构规则

1. **分包原则** — 代码按 `character/`（角色领域模型）、`entity/`（实体实现）、`composition/`（组合层，当前为 `diorama` 箱庭）、`modes/`（游戏模式）、`physics/`（共享物理）、`render/`（渲染管线）、`input/`（输入注册表）、`i18n/`（国际化，叶子包，不依赖其它 `src/` 包）、`ui/`（面板）、`save_load/`（存档）分包。禁止循环依赖。
2. **依赖方向** — `character/` 是独立领域层，不依赖 `entity/`。`entity/character/` 依赖 `character/`。各 entity 之间不相互引用（含测试，`check_architecture.mjs` 强制）：共享契约 / 工具只放 `entity/common/`（`common/` 不得依赖任何具体 entity）；需要联动时由调用方（`main.ts` / `modes/`）注入接口，跨 entity 组合测试放 `src/test_integration/`。**唯一例外**：`entity/character/` 可引用通用骨架层 `entity/skeleton/`；`entity/skeleton/` 保持与人形无关，人形定义与外观装配由 `entity/character/` 提供并经 `SkeletonPreset` 注入，不得反向引用 `entity/character/`）。`composition/` 可依赖 `entity/` 的公开上下文接口；`entity/` 禁止反向依赖 `composition/`；`save_load/` 只以 `import type` 引用组合层类型。
3. **单 RAF 循环** — 所有帧驱动逻辑集中在 `main.ts` 的 `tick()` 中，禁止自行启动 RAF。渲染帧只负责按累加器决定本帧执行几个 **固定 1/60 物理步**（`physics/fixed_step.ts` 的 `createFixedStepClock`，不追赶、超限丢欠账）；play / 展示模式的状态机 / 计时器 / 动画在物理步内按 `FIXED_TIME_STEP` 推进，渲染帧再按 `alpha` 做**滞后一拍插值**（`physics/render_interpolation.ts`）；编辑模式 Execute 保持原有变速步进语义。子系统 updater 分为每渲染帧（输入 / 相机 / HUD，头顶状态条在相机更新后投影至 Vue 界面层）与每物理步（游戏逻辑）两类。
4. **常量集中** — 各分包的 magic number 必须提取到对应的 `constants.ts`，禁止散落在函数体内。
5. **状态机驱动角色** — `entity/character/physics/world.ts` 保留物理步编排，play / 展示模式在 `syncTrueTransforms()` 写入真实位置后按固定步推进，角色顿帧只缩放角色逻辑的 `dt`。`stateMachine.update(dt, entity)`（编辑模式由 `tick` 按渲染 delta 调用）→ 状态直接操作 `entity.body`（`setLinvel` 等）→ 动画与碰撞同步 → 渲染帧 `syncPositions(alpha)` 写插值后的可视变换。输入注入链路：`input/` 注册表动作抽象（`getInputRegistry()`）→ `modes/control/player_control.ts` 的 `move()` 每渲染帧读取动作并调用 `characterSystem.setPlayerMove()`（跳跃与蹬水锁存首次按下边沿，地面短按松开翻滚，空中按下登记落地卸力，忽略长按重复事件，游泳和飞行共用升降键，水平游泳、上浮、下潜、飞行各有普通和加速状态，蹬水为独立单次动作）→ `physics/player_input.ts` 与 `physics/ai_bridge.ts` 分别将玩家和 AI 意图转成 `stateMachine.setInput()`，不直接调 move/jump。详见 [`src/character/state_machine/state_machine.md`](src/character/state_machine/state_machine.md)。
6. **两套操作方案** — 所有具备操作能力的模式只归入 `modes/control/` 的两套共享方案（玩家主控 `createPlayerControl` / 纯摄像机 `createCameraControl`），新增模式不得另写相机/移动逻辑。展示模式的可操控角色与游玩模式共用 `setupPlayPlayer` 和多目标交互选择，镜头只淡出登记的独立物体，建筑体块拦截镜头环绕但不淡出也不触发镜头缩放，范围内交互物与掉落物统一列出，仅激活选中目标；背包展示与游玩模式共用实体丢弃、拾取、实时角色属性栏、消耗品快捷栏和饮用结算。详见 [`src/modes/control/control.md`](src/modes/control/control.md)。
7. **惯用手 canonical 右撇子** — 骨架与全部动作数据（含存档姿势）恒定表示右撇子（主手 = 解剖右 = `-X`、副手/支撑手 = 解剖左 = `+X`）；左撇子（`CharacterConfig.handedness = 'left'`）只是**取用时镜像**视图：clip 经 `skeleton/anim/mirror.ts` 的 `mirrorClip` 派生（缓存键含 handedness，逐帧零开销）、武器/护甲/肢体挂点与网格（`scale.x=-1`）随 `mainHandSide`/`offHandSide` 切换、支撑手烘焙侧换到相反侧。**禁止**新增左撇子专有动作数据或按「屏幕左右」写死关节映射。见 [`src/character/weapon/weapon.md`](src/character/weapon/weapon.md) 与 [`src/entity/character/appearance/appearance.md`](src/entity/character/appearance/appearance.md)。
8. **body_form 五子包** — 每个体形拥有 `state/`（静态 `base` + 具体 `CharacterState` 实现 + 装备槽/bodyState/动画状态时长）、`skeleton/`（唯一关节/碰撞/受击节点）、`skeleton_animation/`（动画组合/模组/叶子烘焙）、`appearance/`（mesh/材质/外观/装备外观）、`equipment/`（limb/armor/weapon 模组）。静态体形定义统一叫 `BodyForm.base`（原 `state`）；运行时角色数据只存在于 `CharacterState`。`skeleton` 与 `State` 分别是骨架/碰撞/受击与数值/运行数据的**唯一真源**：碰撞/受击箱以骨架数据为基础，只允许装备通过声明式数组**扩展**（禁止读取 appearance 几何）；装备不增删骨骼节点、不修改动画；动画不能增删骨骼节点；父级可经 `connectJoint` 显式重连（禁止自环 / 后代挂到祖先）。
9. **武器按体形分包** — 每个武器**只属于一种体形**（`WeaponModelConfig.formId`），数据声明在 `body_form/<form>/equipment/weapons.ts`（只复用 `appearance/weapon_mesh.ts` 的网格生成器）；体形 `BodyForm.weapons` 暴露其武器表，`body_form/index.ts` 装配时经 `catalog.ts` 的 `registerFormWeapons` 注册。**禁止**跨体形直接复用武器条目；切体形一律按新体形 `defaultWeaponLoadout` 回填全部武器槽。天然武器同样是装备槽中的近战武器，可写入角色装备存档。见 [`src/character/weapon/weapon.md`](src/character/weapon/weapon.md) 与 [`src/entity/character/body_form/body_form.md`](src/entity/character/body_form/body_form.md)。
10. **state 单一真源** — `character/state` 声明基础接口，每个 `body_form/<form>/state` 实现具体 state。state 是角色**唯一权威数据存储**：属性、装备、全部计时器、状态机信息、物理量、AI、交互、环境、动画参数与动画当前信息都只存于 state。Rapier / Three 等引擎句柄放在 `CharacterRuntime`，不得进入 state。`CharacterEntity` 只保留 state、引擎句柄与状态机逻辑对象，不得再暴露游戏数据访问器；一律 `entity.state.*`。详见 [`docs/design/character_state.md`](docs/design/character_state.md)。
11. **动画组合 + 进度控制** — 所有体形、所有骨骼动画统一为动画组合树；子组合权重只在引用边，边可带每关节权重；normal 贡献按有效权重归一化加权平均，additive 在归一化后叠加；叶子可为烘焙 clip。组合**不得**持有时间/时长/倍速，只用 progress；绝对时间与倍速只由动作/运行时在根驱动。动作模组必须覆盖其声明要控制的全部 joints 且节点内权重 1；与移动/跳跃共存由父组合按关节分配权重。持握是跨状态常驻组合。详见 [`docs/design/animation_composition.md`](docs/design/animation_composition.md)。

### Vue 响应式边界

- 全页只由 `src/modes/router.ts` 创建一个 Vue 应用，Vue Router 使用哈希路由管理启动页和各模式。面板由 `mountVue` 通过统一的 `PanelOutlet` 传送，读取新挂载子节点前等待 `nextTick`。路由离开时终止会话，清理场景、监听器、物理世界和面板，返回启动页不得刷新网页或销毁页面级主渲染器。

1. **普通变量优先**。无需驱动 UI 更新的数据禁止响应式化，包括仅用于暂存、计算、缓存或向业务层转交的数据。
2. **UI 状态统一使用 `ref`**。需要驱动界面更新的可变状态统一用 `ref` 整体管理，派生值可用 `computed`。保留合理的共享关系、对象身份和更新粒度。
3. **允许 UI 与业务层共享数据**。UI 可以直接读取业务对象，也可以向业务方法传递响应式对象。业务层保持框架无关，不依赖 Vue 管理状态。仅在导出、持久化、深拷贝、Worker 传输等边界按目标接口要求处理数据，禁止为形式统一而复制对象。见 [UI 模块](src/ui/ui.md)。

## 高危红线（跨模块，必须遵守）

这些规则漏了会引发跨模块、难定位的故障，故始终在场；细节见对应模块文档。

- **浮动原点** — 游玩与箱庭游玩共用 `src/modes/play/scene_origin.ts` 装配。新增绝对坐标根、逻辑位置缓存或入档位置时，必须同步检查换原点和存档往返。子节点、局部锚点、速度与方向不得重复平移。存档只使用世界坐标。

- **允许受限运行时 IK** — 动画组合树只求值基础动作和支撑意图，双手持握继续离线烘焙。运行时 IK 仅通过统一姿态任务执行，声明关节、作用域、优先级及预算。身体修正可影响战斗，视觉肢体修正不得影响逻辑、物理根或下步过渡快照。编辑器节点 IK 和生产任务分离。见 [贴地设计](docs/design/character_grounding.md)。
- **每帧瞬态施力 / 单一步进器** — Rapier `addForce` 不在 `step` 后自动清除。任何自建 `SharedWorld` 必须逐物理子步 `clearAllForces`；**独立持世界一律经 `physics/fixed_step.ts` 的 `createFixedStepStepper`**，严禁手写 `world.step` / `eventBus.drain` 子步循环（曾因漏清力导致角色跳跃后无限升空）。见 [`src/physics/physics.md`](src/physics/physics.md)。
- **地面接触法线** — 必须经 `physics/contact_tracking.ts` 的 `queryColliderContacts` 取，禁止直接用 `Collider.contactCollider`（同时接触地面与箱/交互物会返回被污染法线）。
- **角色主碰撞体是胶囊（禁用平底 cuboid 触地）**；补形碰撞体可用横胶囊 / 悬空盒（平底 cuboid 跨 trimesh 棱线会被幽灵法线卡死）；地形一律 `RAPIER.ColliderDesc.trimesh`；**heightfield 与 `FIX_INTERNAL_EDGES` 禁用**。
- **碰撞类别 fail-closed** — 新增碰撞体必须显式 `setCollisionGroups` 并用 `physics/collision_category.ts` 的 `categoryCollisionGroups(group, mask, category)` 标注类别；未声明者 membership 全 1 会被解析为 `ground` 并挡下子弹。
- **AI 与玩家视线** — AI 发现目标与玩家索敌均使用球形距离并检查遮挡。AI 发现目标排除以角色背向为轴、开口 90° 的圆锥盲区，保持目标与全向重选跳过朝向限制；失视调查只使用 `CharacterState.ai` 中最后可见位置快照（运行期不入档）。远程弹丸在 release 阶段再次检查实际发射起点到目标中心的遮挡。玩家索敌使用以相机世界位置为顶点、沿画面中心的三维射线（含俯仰及主控构图偏移）、开口 120° 的圆锥，逐个过滤锁定点遮挡并复用角色系统 Rapier 查询。
- **攻击模组由武器槽决定** — Ctrl 切换的可用模组来自角色全部武器槽当前装备（含天然默认）；禁止按体形硬编码模组列表。人形 `holdMode` 只是模组的人形握持语义，不是跨体形选择器。
- **攻击箱 / 检测箱数组** — 武器攻击箱与 AI 检测箱均为数组，每项显式绑定 `jointId` + 局部坐标 + 旋转；`AttackSegment.hitMountJointIds` 仅作关节子集过滤。天然武器攻击箱写在武器数据中，禁止写入体型基础模型或受击块。
- **存档兼容** — 启动页向模式传递普通存档对象，避免 Vue 深层代理进入实体恢复流程。改存档结构必须同步 `save_load/types.ts` / `validation.ts` / `serialize.ts`，可选字段旧档缺失一律安全回退默认、未知 id 安全丢弃，不得抛错。见 [`src/save_load/save_load.md`](src/save_load/save_load.md)。
- **箱庭只经公开端口** — 组合层不得直接操作其它实体内部：生成 / 删除 / 变换子实体一律经实体公开上下文；建筑世界归属按运行时 world id 记录。读档时箱庭只恢复蓝图与根变换（`materialize=false`），子实体以显式存档为准，禁止自动重生。见 [`src/composition/diorama/diorama.md`](src/composition/diorama/diorama.md)。
- **state 唯一权威** — 角色游戏数据只能存在 `CharacterState`；禁止在 `CharacterEntity`、动画、骨骼、战斗、AI 中另存副本。引擎句柄只在 `CharacterRuntime`。动画系统只写 `state.animation.current`，不得回写参数。见 [`docs/design/character_state.md`](docs/design/character_state.md)。
- **动画组合禁止时间与整身变体** — 动画组合只能使用 progress，禁止出现时间/时长/倍速；禁止整身离散变体烘焙（falling 档、盾臂、武器类、持握模式、支撑手合并）与播放倍速步态。所有体形共用组合树，动作按关节权重与移动/跳跃共存。见 [`docs/design/animation_composition.md`](docs/design/animation_composition.md)。
- **状态过渡根关节** — `snapshotJoints` / `applyJointBlend` 禁止包含或混合 `root` 根关节：根位移由物理 body / 展示根姿态管理，根旋转由世界朝向管理。把根纳入快照会与位置同步互相拉扯，编辑模式连续战斗时表现为模型闪回出生点 / 原地抖动；所有体形与动作共用同一快照函数。见 [`src/entity/character/appearance/appearance.md`](src/entity/character/appearance/appearance.md)。

## 项目结构

建模、修形、蒙皮或美术验收前，先读[建模实施手册](docs/design/gameplay/modeling_workflow.md)。给其他实施者派单时一并提供手册路径、允许修改的对象与本轮停止条件。实施者须亲自查看阶段自检拼图，默认只向使用者展示一张成品合图。

Blender 源工程按体形存放在 `blender/character/<form>/`，导出工具放在 `scripts/blender/`。运行时只读取体形外观包内的导出数据。

```
src/
├── world/                       # 世界坐标、规划与共享边界、分片事务、分级调度、区域状态与离屏演化；仅依赖自身和通用类型，save_load 仅引用其类型，实体与组合层不反向依赖
├── types/                       # 通用类型定义
├── physics/                     # 共享物理世界（rapier3d-compat）
├── render/                      # Three.js 渲染（宿主统一调整画布尺寸，各场景通过 bindViewport 同步相机，materials/ 为基础表面材质库，lighting.ts 管理可切换光照与阴影，effect_programs.ts 预编译特效程序，faceted_geometry.ts 生成低多面体截面）
├── input/                       # 输入注册表（键盘 + 鼠标动作抽象、绑定、操作设置面板）
├── i18n/                        # 国际化（强类型文案表 MainLocale + 领域片段 locales/）
├── skeleton/                    # 骨骼领域层（关节树 / IK / 组合动画）
├── character/                   # 角色领域模型（战斗状态统一驱动持握、玩家构图与地面跑步消耗）：state / ai_strategy / interaction / weapon / combat / armor / state_machine / handedness
├── entity/
│   ├── slope_block/             # 预制斜面块（宽高独立，升高与水平长度比 1:1、1:2、1:3，静态 trimesh）
│   ├── character/               # 角色实体（body_form/common + 体形分包 / appearance / pose_processing / combat / projectile / physics / ai / combat_vfx / ui）
│   ├── skeleton/                # 通用骨架实体与编辑可视化（人形无关，预设外部注入）
│   ├── interactable/            # 交互物实体系统（行为 + 信号联动 + 可破坏 + 网格 + 编辑面板）
│   ├── item/                    # 掉落物实体（固定传感器，装配层注入真实物品模型，固定步漂浮与自转，拾取经交互）
│   ├── building_generator/      # 建筑生成器（体素 / 结构原语 / 分块面剔除渲染 / 距离卸载 / trimesh 物理）
│   ├── common/                  # entity 共享契约与工具（EntityInfoSource / PanelContext / 事件发射器 / 线框 / mesh_builder / 碎裂几何），不依赖任何具体 entity
│   ├── box/ fragment/ area/ terrain/   # 统一箱子（可组合特性）/ 碎片 / 区域（几何+材质+物理场）/ Trimesh 地形
├── inventory/                   # 背包与物品领域模型（items 目录显式开放堆叠 / 容器转移优先合并同类堆，放不下的余数留在原位 / 详情按钮与拖拽共用旋转规则，grid 旋转占格与 UI 裁剪共用 / 装备预检与实际装配共用负重规则（只计已装备槽位，按换装后的组合判断） / 存档转换）
├── composition/                 # 组合层：diorama 箱庭（蓝图 / 布局 / 人口 / 归属 / 场景装配）
├── modes/                       # control / bone_edit / edit / play / showcase
├── ui/                          # 面板（相机HUD、属性面板、列表侧栏、设置）
├── save_load/                   # 单地图存档序列化 / 反序列化、世界分片存储适配器（内存与 IndexedDB）
├── assets/
└── main.ts
```

正式人形由 `scripts/blender/export_humanoid_base.py` 合并原身体与 V2 头颈、发型。展示模式的 V2 全身关节预览通过 `scripts/blender/export_humanoid_preview.py` 单独导出。展示模式由启动屏进入（各模式共享页面级渲染器与单 RAF 循环，可返回启动屏），详见 [`src/modes/showcase/showcase.md`](src/modes/showcase/showcase.md)。

编辑模式与「AI 与复杂地形」展示共用实体侧栏，其中显示控制和实体列表均可折叠。调试显示范围可限制到当前选中角色，展示聚焦使用只读详情卡。

## 模块文档索引

每个模块只有一份以模块命名的文档，位于模块根目录（子主题文档在其子目录，如武器动作 `src/entity/character/body_form/humanoid/skeleton_animation/attack_clips/docs/`）。**跨模块不变量只写在本文件（下「架构规则」「高危红线」）；模块文档只写该模块特有内容，不重复全局规则。**

| 模块 / 主题 | 文档 | 何时读 |
|---|---|---|
| 物理（shared） | [`src/physics/physics.md`](src/physics/physics.md) | 碰撞体、力、接触、步进 |
| 渲染 | [`src/render/render.md`](src/render/render.md) | 材质/纹理单例、角色统一材质库、拾取、颜色常量 |
| 角色渲染调试 | [`src/entity/character/render/render.md`](src/entity/character/render/render.md) | 碰撞/攻击/受击/检测/视线调试可视化、模式复用 |
| 输入 | [`src/input/input.md`](src/input/input.md) | 键位/鼠标绑定、新增输入动作 |
| 存档 | [`src/save_load/save_load.md`](src/save_load/save_load.md) | 存档结构/版本/兼容 |
| UI 面板 | [`src/ui/ui.md`](src/ui/ui.md) | 面板样式、图标、迁移 |
| 角色领域（lock_point/faction/原型/惯用手） | [`src/character/character.md`](src/character/character.md) | 锁定点、阵营、惯用手 |
| 角色状态（模块） | [`src/character/state/state.md`](src/character/state/state.md) | state 子域、所有权 |
| 武器 | [`src/character/weapon/weapon.md`](src/character/weapon/weapon.md) | 武器类/模型、攻击模组、攻击段、蓄力、空中攻击、动作 |
| 战斗运行时 | [`src/character/combat/combat.md`](src/character/combat/combat.md) | 伤害类别、防御、无敌帧 |
| 体力 | [`src/character/stamina/stamina.md`](src/character/stamina/stamina.md) | 体力配置、最后一次透支、格挡受击、战斗跑步 / 加速游泳 / 加速攀爬 / 飞行资源 |
| 护甲 / 肢体 | [`src/character/armor/armor.md`](src/character/armor/armor.md) | 护甲槽位、防御/加成 |
| 装备模型 | [`src/character/equipment/types.ts`](src/character/equipment/types.ts) | `EquipSlotDef` / `EquipmentDef` / `EquipmentState` / `kind:bodyPart` 槽位键 |
| 交互领域 | [`src/character/interaction/interaction.md`](src/character/interaction/interaction.md) | 交互类型层、时长 |
| 状态机 | [`src/character/state_machine/state_machine.md`](src/character/state_machine/state_machine.md) | 新增状态、死亡/翻滚/倒地起身、攻击段、空中攻击 |
| 骨骼动画 | [`src/skeleton/skeleton.md`](src/skeleton/skeleton.md) | 骨骼/IK/组合动画 |
| 动画组合（权威） | [`docs/design/animation_composition.md`](docs/design/animation_composition.md) | 组合树/进度/权重/additive/叶子/事件/参数 |
| 角色状态（权威） | [`docs/design/character_state.md`](docs/design/character_state.md) | state 单一真源、子域、所有权、命名、迁移 |
| 动画组合（实现） | [`src/entity/character/body_form/common/skeleton_animation/progress_composition.ts`](src/entity/character/body_form/common/skeleton_animation/progress_composition.ts) | 进度式组合求值、normal/additive、层级权重、事件 |
| 通用体形进度动画 | [`src/entity/character/body_form/common/skeleton_animation/progress_creature.ts`](src/entity/character/body_form/common/skeleton_animation/progress_creature.ts) | wolf/horse/wyvern 基础/攻击组合树、步态速度、转向瞄准、falling 收腿 |
| 角色 AI | [`src/entity/character/ai/ai.md`](src/entity/character/ai/ai.md) | 寻路索敌、导航避障、朝向 |
| 方块人外观（共享工具） | [`src/entity/character/appearance/appearance.md`](src/entity/character/appearance/appearance.md) | 跨体形网格构建器、武器网格、桥接 |
| 人形分包 | [`src/entity/character/body_form/humanoid/humanoid.md`](src/entity/character/body_form/humanoid/humanoid.md) | 人形骨架、人型基础模型导出与肘膝蒙皮、进度组合树、支撑手烘焙 |
| 体形计划 | [`src/entity/character/body_form/body_form.md`](src/entity/character/body_form/body_form.md) | 基础模组（骨架/碰撞布局/受击子块/装备槽/武器策略）、运行时切换 |
| 弹丸 | [`src/entity/character/projectile/projectile.md`](src/entity/character/projectile/projectile.md) | 弹丸物理/视觉/对象池 |
| 角色物理 | [`src/entity/character/physics/physics.md`](src/entity/character/physics/physics.md) | body/mesh 同步、移动平台载客 |
| 角色战斗特效 | [`src/entity/character/combat_vfx/combat_vfx.md`](src/entity/character/combat_vfx/combat_vfx.md) | 受击/无敌材质效果 |
| 建筑 | [`src/entity/building_generator/building_generator.md`](src/entity/building_generator/building_generator.md) | 体素、渲染、物理、笔刷、结构原语 |
| 交互物 | [`src/entity/interactable/interactable.md`](src/entity/interactable/interactable.md) | 交互物行为、信号、可破坏 |
| 掉落物 | [`src/entity/item/item.md`](src/entity/item/item.md) | 掉落物拾取 |
| 箱子 | [`src/entity/box/box.md`](src/entity/box/box.md) | 统一箱子、可组合特性、预设 |
| entity 共享层 | [`src/entity/common/common.md`](src/entity/common/common.md) | 跨 entity 共享契约、跨包依赖规则 |
| 区域 | [`src/entity/area/area.md`](src/entity/area/area.md) | 几何/视觉材质/物理场、角色环境通道 |
| 地形 | [`src/entity/terrain/terrain.md`](src/entity/terrain/terrain.md) | Trimesh 地形、雕刻 |
| 背包 | [`src/inventory/inventory.md`](src/inventory/inventory.md) | 游玩与展示共用的背包/装备 UI、三维物品缩略图、主循环驱动的详情悬停旋转与持久化 |
| 箱庭组合层 | [`src/composition/diorama/diorama.md`](src/composition/diorama/diorama.md) | 蓝图 / 布局 / 人口 / 归属 / 编辑生成 |
| 预制斜面块 | [`src/entity/slope_block/slope_block.md`](src/entity/slope_block/slope_block.md) | 斜面块几何 / 物理 / 编辑 / 存档 |
| 操作方案 | [`src/modes/control/control.md`](src/modes/control/control.md) | 相机/移动、翻滚/加速 |
| 游玩模式 | [`src/modes/play/play.md`](src/modes/play/play.md) | 第三人称、锁定、箱庭子系统 |
| 编辑模式 | [`src/modes/edit/edit.md`](src/modes/edit/edit.md) | 指针、执行面板、雕刻 |
| 展示模式 | [`src/modes/showcase/showcase.md`](src/modes/showcase/showcase.md) | 子模块框架与注册 |
| 骨骼动画编辑 | [`src/modes/bone_edit/bone_edit.md`](src/modes/bone_edit/bone_edit.md) | 轨道编辑、体形切换、导入导出 |
| 全局 UI 风格 | [`docs/ui/ui_style_guide.md`](docs/ui/ui_style_guide.md)、[`docs/ui/css_style_guide.md`](docs/ui/css_style_guide.md) | 任何面板/HUD |
| 全局 i18n | [`docs/i18n.md`](docs/i18n.md) | 文案 |
| 全局动作规范 | [`docs/bone_animation/动作设计规范.md`](docs/bone_animation/动作设计规范.md) | 调动作 |
| 世界 | [`src/world/world.md`](src/world/world.md) | 空间规划、共享边界、生成固化与差量、换原点统一入口 |
| 无限箱庭世界 | [`docs/design/infinite_world.md`](docs/design/infinite_world.md) | 群系、远景、大尺度压力验收与第七阶段分片世界游玩接入方案 |
| 姿态处理 | [`src/entity/character/pose_processing/pose_processing.md`](src/entity/character/pose_processing/pose_processing.md) | 支撑意图、关节求解、锁脚、视觉分级 |
| 角色贴地、运行时 IK 与非人形碰撞（实施中） | [`docs/design/character_grounding.md`](docs/design/character_grounding.md) | 调整姿态分层、支撑肢体、碰撞布局与运行时 IK 规范前 |

> 文档状态标记：`当前实现`（默认，描述现状）/ `设计记录`（可能未实现）。已完成的执行计划与旧设计不再保留在活跃索引中。

**扩展 AI 功能时**：阅读 [`src/entity/character/ai/ai.md`](src/entity/character/ai/ai.md) → 按"新增 AI 功能指南"章节操作 → 更新配置表 → 添加测试 → 同步更新文档。
