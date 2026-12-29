# 骨骼动画领域（skeleton/）

提供体形无关的骨架数据结构、节点连接、编辑器节点 IK、运行时数学 IK 与剪辑镜像工具。

## 约定

- **基础构件**：`bone.ts` / `joint.ts` / `ik.ts` / `transition.ts`；剪辑镜像工具在 `anim/mirror.ts`（`mirrorClip`）。
- **骨架定义契约**：必须同时声明 `joints`（父子层级）与 `bones`（连接段）；生物骨骼段由 `src/entity/character/body_form/common/creature_runtime/skeleton_bones.ts` 按关节静止位置生成。
- **父级重连**：`connectJoint(parent, child)` 在 `child` 已有父级时先自动断开旧连接再挂到新父级；禁止自环，`parent` 不得是 `child` 的祖先/后代。重连只改层级，不改局部变换；避免在高频路径调用。
- **编辑器节点 IK 与生产 IK 分离**：
  - 节点 IK 配置在末端关节 `SkeletonJoint.ik?: {solver: 'ccd' | 'fabrik', chainDepth: number}`，`resolveIkChain(end, chainDepth)` 默认回溯 2 段，`solveIkChain` 按 solver 分发到 CCD / FABRIK。**仅骨骼编辑器 Gizmo 拖拽调用**。
  - 生产运行时贴地通过独立的纯数学求解器 `src/skeleton/runtime_ik/`（`limb_solver.ts`）执行，不依赖角色或 Rapier，也不读取编辑器目标。启用 `alignDistal` 时，三段链先按足底朝向定位倒数第二个关节，在可达范围内解析求解前两段，否则回退到原有迭代求解。
- **骨骼动画组合**：所有体形运行时统一使用 `src/entity/character/body_form/common/skeleton_animation/progress_composition.ts` 求值进度组合树（规范见 [`docs/design/animation_composition.md`](../../docs/design/animation_composition.md)）。
  - 人形：`humanoid/skeleton_animation/progress_graph.ts` 与 `progress_system.ts`；攻击作者数据位于 `src/entity/character/body_form/humanoid/skeleton_animation/attack_clips/`，支撑手双轨来自 `clips/generated/`。
  - 狼 / 马 / 飞龙：`common/skeleton_animation/progress_creature.ts`。
- **编辑器预设注入**：`src/entity/skeleton/world.ts` 仅接收 `SkeletonPresetSource`；体形定义与外观由 `src/entity/character/skeleton/form_preset.ts` 注入，骨骼实体层不得反向依赖具体体形。

- 运行时支撑链按父子连续性装配，求解从末端一次刷新整条祖先路径。FK 每次更新先收集非零 roll 骨段，保留修改和多段重合时的声明顺序。

## 陷阱

- 高频运行期路径不得频繁调用 `connectJoint` 重连层级。
- 编辑器 `previewClip` 仅服务骨骼编辑器动作库预览，禁止作为运行时第二条播放通路。

## 关联

- 全局动作设计规范：[`docs/bone_animation/动作设计规范.md`](../../docs/bone_animation/动作设计规范.md)
- 动画组合权威规范：[`docs/design/animation_composition.md`](../../docs/design/animation_composition.md)
- 姿态处理：[`src/entity/character/pose_processing/pose_processing.md`](../entity/character/pose_processing/pose_processing.md)

短末节的三段支撑链在接近最大伸展时，逐渐将末节朝向转至根到目标的方向，减少固定蹄朝向与迭代回退交替造成的膝关节跳变。

三段贴地链的中段长于近端时，目标靠近翼根会使腕部逐渐向肘外侧展开，给翼肘保留折叠空间，减少在解析解与迭代解之间的突跳。
