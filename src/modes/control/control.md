# 操作方案（玩家主控 / 纯摄像机）

玩家相机换原点时同步平移跟随点、聚焦点与锁定过渡的最后瞄准点。相机自身由场景统一平移。

> 全部具备操作能力的模式统一收敛为**两套共享方案**，实现集中在 `src/modes/control/`。
> 新增模式时按其是否主控一个角色选择其一，不得再另写相机 / 移动逻辑。

## 约定

- 所有具备操作能力的模式只归入两套共享方案：**玩家主控** `createPlayerControl`（`player_control.ts`：play、showcase 含玩家子模块；`WASD` 相对相机移动 + `roll` 翻滚 + 空格跳跃 + 第三人称环绕，可选攻击/锁定/聚焦，**不提供右键平移**）与**纯摄像机** `createCameraControl`（`camera_control.ts`：edit / bone_edit / showcase 相机类模块 / play 无玩家兜底；`WASD`+`Z/X` 自由飞行 + `boost` 加速 + 左键旋转 + 右键 `mouse_pan` 平移 + 滚轮缩放 + 可选聚焦/跟随）。
- **玩家主控的跟随点不做 EMA 平滑**：`getTarget` 返回角色渲染插值位置（滞后一拍），相机直接跟随；仅聚焦进出过渡、滚轮距离、锁定转向保留平滑。纯摄像机方案不变。
- **第三人称物理防穿模**：`PlayerControlOptions.resolveCameraDistance` 由游玩与展示模式注入 `physics/camera_collision.ts` 的 `createCameraCollisionResolver`（`castShape(Ball)` 球扫防穿模，在 `toi <= probeRadius` 时用中心 `castRay` 复核消除贴墙噪声与狭缝误触发）。独立维护 `collisionDistance`（不改写逻辑 `distance`）：**旋转撞墙时**按 `yaw` / `pitch` 分别二分贴边拦住不继续转入墙体（保持当前距角色距离，俯仰与反向旋转自由）；水平撞墙后继续用力拖拽超过 `PLAYER_CAMERA_WALL_PUSH_THRESHOLD` 时允许按 `PLAYER_CAMERA_WALL_PUSH_SHRINK_PER_PX` 缓慢缩近（下限 `CAMERA_COLLISION_MIN_DISTANCE = 0.9m`）以便在窄廊转身。`update(dt)` 始终对安全距离施加下限 `CAMERA_COLLISION_MIN_DISTANCE = 0.9m`（保证任何窄缝/门框/矮顶/死角下镜头都不钻进角色模型），遇遮挡时按 `PLAYER_CAMERA_COLLISION_PULL_IN_FACTOR` 高速平滑拉近（避免瞬时擦边单帧闪跳）；解除遮挡先等待 `PLAYER_CAMERA_COLLISION_RECOVER_DELAY` 防抖延迟，再以 `PLAYER_CAMERA_COLLISION_RECOVER_FACTOR` 指数收敛并受 `PLAYER_CAMERA_COLLISION_MAX_RECOVER_SPEED` 限速平滑恢复；`focusTo` 聚焦模式下不启用避障截断。
- 新增模式按其是否主控角色选用其一，**不得另写相机/移动逻辑**；`free_flight.ts` 为自由飞行。
- `roll` 与 `boost` 默认均绑定 `Shift`，分属两套方案，运行时不会同时消费。

## 陷阱

- 编辑模式**默认**滚轮 = 相机缩放、右键 = 相机平移；地形雕刻启用后**仅**关闭相机缩放、保留旋转 / 平移（见 `src/entity/terrain/terrain.md`）。
- 画布上的点击聚焦命中时消费 mouseup，玩家主控在窗口收到该事件时取消本次攻击蓄力，避免聚焦时误攻击。
- 玩家主控**不提供右键平移**（play 右键 = 重击）。
- 纯摄像机的键盘自由飞行读取输入注册表动作：焦点位于输入框 / select 等交互控件时不移动（注册表 `focusin` 会清空按键，避免原生下拉吞 `keyup` 后相机持续飞行）。
- 相机拖拽 `dragging` 在 `mouseup` / 窗口 `blur` / 页面隐藏时复位：在窗口外或原生弹层上松开鼠标收不到 `mouseup` 时，不能残留拖拽状态。

## 方案总览

| 方案 | 模块 | 适用模式 |
|------|------|----------|
| **玩家主控** | `control/player_control.ts` `createPlayerControl` | play、diorama_play（游玩态）、showcase/交互物、showcase/背包 |
| **纯摄像机** | `control/camera_control.ts` `createCameraControl` | edit、bone_edit、diorama_play（全局预览态）、showcase/动作·外观·AI 地形·地形·图鉴、play 无玩家兜底 |

### 行为矩阵

| 操作 | 玩家主控 | 纯摄像机 |
|------|----------|----------|
| 移动 | WASD（相对相机水平） | WASD + Z/X 自由飞行 |
| `roll`（默认 Shift） | 短按松开**翻滚**；按住超过阈值直接进入**跑步**（本次不翻滚） | — |
| `boost`（默认 Shift） | — | 按住**加速**自由飞行 |
| 跳跃 | 空格；窗口内双击切换**飞行** | — |
| 飞行升降 | `Z` / `X`（仅飞行状态消费） | — |
| 左键拖拽 | 旋转视角 | 旋转视角 |
| 右键拖拽 | 无平移（play 右键 = 重击） | `mouse_pan` 平移 |
| 滚轮 | 缩放；多个交互目标时切换目标 | 缩放（可 `setZoomEnabled(false)` 让位） |
| 可选 | 攻击 / 锁定 / 点击聚焦 / 交互 | `focusTo` / `setFollow` / 点击聚焦 |

## 输入动作

- `roll`：玩家主控翻滚 + 跑步保持，由 `createPlayerControl().move()` 读取；按住超过 `PLAYER_ROLL_SPRINT_HOLD_THRESHOLD`（0.3s）直接跑步，短按松开才触发翻滚。
- `jump`：玩家主控跳跃；同一按键在 `PLAYER_FLY_DOUBLE_TAP_WINDOW` 内再次按下产生飞行切换边沿（角色 `flightEnabled` 为真时生效）。
- `move_up` / `move_down`：`Z` / `X`，玩家主控在飞行状态作为升降意图；纯摄像机方案仍用于自由飞行升降。
- `boost`：纯摄像机自由飞行加速（`applyKeyboardFreeFlight` / `applyFreeFlightMovement` 每帧读取）；持续按住移动键时还会按 `FREE_FLIGHT_ACCEL_DURATION`（2s）从 `1×` 平滑渐进加速至 `FREE_FLIGHT_MAX_SPEED_MULTIPLIER`（`4×`），松开/失焦/禁用后重置回 `1×`。
- 二者默认均绑定 `Shift`，但分属不同方案，运行时不会同时消费。
- `mouse_pan`：所有纯摄像机模式（含 edit / bone_edit）共用，默认右键。

## 盾牌：短按盾击 / 长按格挡

- 复用既有攻击键（主手盾 = 轻 / 重击键皆可长按格挡；副手盾 = 仅重击键），不新增输入动作。**短按**（< `block.holdThreshold` ≈ 0.25s）松开 = 盾击；**长按** = 进入 `blocking` 格挡。主手盾双键并存时仅认先按下的盾键，另一盾键的按下 / 松开均被忽略（避免互相覆盖致松手误出招）。
- 路由在 `world.ts`（非本模块相机逻辑）：`beginPlayerAttackHold` / `endPlayerAttackHold(key, held)` / `cancelPlayerAttackHold(key)`；`modes/play/index.ts` 的两个 cancel 回调已扩参传 key。`move()` 每帧仍经 `characterSystem.setPlayerMove()` 注入移动；格挡意图 `blockHeld` 由 `world.ts` 计算并注入 `stateMachine.setInput(..., block)`。启发与判定见 [`physics.md`](../../entity/character/physics/physics.md)、状态见 [`state_machine.md`](../../character/state_machine/state_machine.md)。

## 玩家主控 API

```ts
const control = createPlayerControl(camera, domElement, {
    getTarget,            // () => Vector3 | undefined；无目标时退化为自由飞行
    move,                 // (dx, dz, jump, forwardX, forwardZ, roll) => void（写角色）
    cycleAttackModule?,       // 攻击模组切换回调
    combat?,              // 攻击 / 蓄力回调（play）
    lock?,                // 镜头锁定回调（play）
    pointerActions,       // MOUSE_ACTIONS_BY_MODE.<mode>
    initialYaw / initialPitch / initialDistance,
    signal?,              // 释放监听
})
control.move()            // 每帧、角色状态机更新前：读移动输入
control.update(dt)        // 每帧、角色同步后：更新相机
control.focusTo(pos, d?) / control.isFocused()   // 可选聚焦
```

## 纯摄像机 API

```ts
const camera = createCameraControl(camera, domElement, {
    pointerActions,
    keyboardFreeFlight?,  // 缺省 true
    panEnabled?,          // 缺省 true
    zoomEnabled?,         // 缺省 true（edit 地形雕刻勾选时置 false）
    signal?,
})
camera.update(dt)         // 每帧
camera.setOrientation(yaw, pitch)   // 未聚焦时保持相机位置（第一人称）
camera.setEnabled(v) / camera.setZoomEnabled(v)
camera.focusTo / setFollow / setDistance / getYaw
```

## 编辑模式地形雕刻

- 未勾选：滚轮 = 相机缩放、右键 = 相机平移（与其它纯摄像机模式一致）。
- 选中地形后出现「地形雕刻」面板；勾选「启用（滚轮雕刻）」后滚轮升降地形，**仅**关闭相机滚轮缩放，保留旋转 / 平移。
- 实现：`entity/terrain/base/edit/sculpt.ts`（滚轮雕刻）+ `entity/terrain/base/ui/sculpt_panel.ts`（勾选面板），选中变化即自动关闭。

## 文件索引

| 文件 | 职责 |
|------|------|
| `modes/control/constants.ts` | 纯摄像机 / 玩家相机常量（灵敏度、距离范围、加速倍率等） |
| `modes/control/free_flight.ts` | 第一人称自由飞行移动（含 `boost` 加速） |
| `modes/control/camera_control.ts` | 纯摄像机控制器（自由飞行 + 旋转 / 平移 / 缩放 + 聚焦 / 跟随） |
| `modes/control/player_control.ts` | 玩家主控控制器（移动 + 翻滚 + 跳跃 + 第三人称相机 + 可选战斗 / 锁定 / 聚焦） |
