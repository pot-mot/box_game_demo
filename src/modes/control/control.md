# 操作方案（`modes/control/`）

所有具备操作能力的模式统一收敛为两套共享方案：**玩家主控** `createPlayerControl` 与**纯摄像机** `createCameraControl`。新增模式按是否主控角色选择其一，禁止另写相机或移动逻辑。

## 约定

- 空中按下翻滚键立即登记落地卸力，松开不重复触发。地面短按松开翻滚与长按加速沿用共享输入路由。

- **适用范围**：
  - 玩家主控（`player_control.ts`）：`play`、`showcase/interactables`、`showcase/inventory`。
  - 纯摄像机（`camera_control.ts`）：`edit`、`showcase` 其余子模块、`play` 无玩家兜底。
  - 自由飞行底层：`free_flight.ts`；常量集中于 `constants.ts`。
- **行为契约**：
  - 玩家主控：`WASD` 相对相机水平移动、`roll`（默认 `Shift`）短按松开翻滚 / 长按超 `PLAYER_ROLL_SPRINT_HOLD_THRESHOLD`（`0.3s`）进入跑步、加速游泳或加速飞行、`jump`（空格）跳跃且窗口内双击切换飞行、`Z`/`X`（`move_up`/`move_down`）控制飞行升降和水中上浮 / 下潜。游泳时 `WASD` 只控制水平移动，镜头俯仰不影响游动方向，原地升降各有普通和加速动作，保持直立，空格点按蹬水约为地面跳高的一半，长按不连跳。左键拖拽旋转视角、滚轮缩放（多交互目标时切换目标）；可选攻击 / 锁定 / 点击聚焦 / 交互。**不提供右键平移**。
  - 纯摄像机：`WASD` + `Z`/`X` 自由飞行（`boost` 默认 `Shift` 加速，持续按住移动键在 `FREE_FLIGHT_ACCEL_DURATION` 内从 `1×` 平滑升至 `FREE_FLIGHT_MAX_SPEED_MULTIPLIER`）、左键拖拽旋转、右键 `mouse_pan` 平移、滚轮缩放（可 `setZoomEnabled(false)` 让位）、可选 `focusTo` / `setFollow` / 点击聚焦。
  - `roll` 与 `boost` 默认同绑 `Shift`，分属两套方案，运行时不并发消费。
  - 梯上沿用长按跑步的输入，停步不消耗体力。自由镜头与无主控角色的兜底镜头共用 `advanceFreeFlightSpeed`。普通和按住加速的速度上限分别为 4× 和 12×。从静止移动均由 1× 起步，按下或松开加速键从当前速度过渡，停止移动后重置。
- **触屏镜头**：两套控制器共用 `camera_touch.ts`。单指超过点击阈值后转向，双指捏合按触点间距比缩放，自由镜头还会按双指中心位移平移。继续遵守聚焦、碰撞、锁定目标及旋转和缩放门控。画布轻触保留点击，拖动及多指手势阻止兼容鼠标点击。切换触点数量时重新采样，切屏、失焦、取消时清空手势。
- **玩家构图**：`framing.ts` 用等尺寸偏轴视窗将身体中心放在距左 40%、距顶 70% 的位置，不改变相机位置、环绕半径和视野大小。点击聚焦时平滑回中，取消聚焦后恢复偏移，失去主控或退出时清除偏移。根据站姿高度、默认俯角与固定 FOV 反算距离。默认占高 20%，滚轮限制 10%～50%。进入战斗约 2 秒过渡至 30%，战中滚轮优先，角色战斗状态结束即开始恢复探索设置，镜头不重复计时。无角色时自由飞行，明确指定距离的展示场景保留原距离控制。
- **跟随与转向**：插值后水平短缓动，垂直过滤普通跳跃，长落差与传送重新跟进。换原点同步移动跟随点、聚焦点与锁定点缓存。输入变化时仅向前 ±60° 可触发自动对齐，记录世界航向以免斜跑自旋。手动转镜立即取消，最近 0.2 秒内的输入变化不触发对齐。
- **锁定构图**：以玩家为环绕中心，按实际投影矩阵检查画面中心水平 60%、垂直 40% 死区，分别计算各方向的可用空间。玩家位于死区下沿时，低于下沿的目标只触发俯仰修正。超出时先尝试拉远至多 1.5 倍，仍越界才转动相应轴。锁定时限制跟随滞后以优先保留玩家。
- **建筑止转**：`resolveOrbitTravel` 只约束环绕角度。`orbit_collision.ts` 将水平和俯仰圆弧分段，沿弦扫球，首个碰撞点前留出间隙。手动转动和自动构图共用，持续拖动不因建筑缩近。自由飞行和点击聚焦不使用该约束。
- **地形防穿模**：`PlayerControlOptions.resolveCameraDistance` 供指定距离的展示模式注入 `physics/camera_collision.ts` 的 `createCameraCollisionResolver`，只对地面和地形生效（`castShape(Ball)` 球扫 + `toi <= probeRadius` 时中心 `castRay` 复核）。独立维护 `collisionDistance`（不改逻辑 `distance`），下限 `CAMERA_COLLISION_MIN_DISTANCE`（`0.9m`）；旋转撞墙按 `yaw` / `pitch` 二分贴边拦截，水平撞墙继续用力拖拽超阈值时允许缓慢缩近；解除遮挡先等防抖延迟再限速指数恢复；`focusTo` 聚焦模式下不启用避障截断。
- **盾牌短按 / 长按路由**：复用攻击键（主手盾轻重击键皆可长按格挡；副手盾仅重击键），短按松开出盾击、长按进 `blocking`。路由在 `entity/character/physics/world.ts` 的 `beginPlayerAttackHold` / `endPlayerAttackHold` / `cancelPlayerAttackHold`，本模块仅通过回调转发。
- **API 入口**：见 `player_control.ts` 的 `createPlayerControl` / `PlayerControlOptions` 与 `camera_control.ts` 的 `createCameraControl` / `CameraControlOptions`。

## 陷阱

- 编辑模式地形雕刻启用时仅调用 `setZoomEnabled(false)` 关闭缩放，保留旋转与平移（见 [terrain.md](../../entity/terrain/terrain.md)）。
- 画布点击聚焦命中时消费 `mouseup`，玩家主控收到该事件必须取消本次攻击蓄力，防止聚焦误出招。
- 玩家主控不得提供右键平移（`play` 右键为重击）。
- 纯摄像机键盘自由飞行在焦点位于输入 / `select` 等控件时暂停移动（输入注册表 `focusin` 清空按键，避免原生下拉吞 `keyup` 导致持续飞行）。
- 相机拖拽状态 `dragging` 必须在 `mouseup` / 窗口 `blur` / 页面隐藏时复位，防止失焦后残留拖拽。

## 自由飞行触控 UI

`CameraTouch.vue` 在移动端（`@media (pointer: coarse)`）为非控制玩家视角提供左下摇杆与右下上升 / 下降 / 加速按钮，通过 `free_flight.ts` 的 `createFreeFlightTouch` 与键盘输入合并并夹紧至 `[-1, 1]`。覆盖两类入口：

- **纯摄像机**（`createCameraControl`，`keyboardFreeFlight = true`）：编辑模式与展示模式的未聚焦自由飞行视图（`actions`、`catalog`、`terrain`）。进入聚焦（`focusTo`）、启用跟随（`setFollow`）或禁用控制器（`setEnabled(false)`）时自动隐藏并清空输入。
- **无玩家兜底**（`createPlayerControl` 且 `getTarget()` 返回 `undefined`）：游玩模式无主控角色时显示，恢复目标后隐藏并清空输入。

`CameraTouch.vue` 根容器保持 `pointer-events: none`，仅摇杆和按钮响应触点，避免阻断画布单指转镜与双指缩放平移。在编辑模式下自动抬高避开底栏并在打开实体列表 / 属性抽屉时隐藏；在展示模式目录与地形/建筑子模块中按横竖屏避让侧边或底部面板；`BrushPanel.vue` 与 `SculptPanel.vue` 在触屏端移至左上空区，`CatalogPanel.vue` 保持高于触控层以确保详情弹窗不被遮挡。

## 关联

- [input.md](../../input/input.md) — 输入动作定义与默认绑定
- [physics.md](../../entity/character/physics/physics.md) — 格挡与玩家输入桥接
- [state_machine.md](../../character/state_machine/state_machine.md) — 角色状态机
- [edit.md](../edit/edit.md) — 编辑模式地形雕刻联动

## 玩家触控输入

`player_touch.ts` 记录摇杆连续方向、加速保持与单次跳跃，`createPlayerControl` 按相机水平基准合并键盘与摇杆方向。按住加速不模拟翻滚。攻击以触点编号区分按下、释放和取消，复用轻重击回调。`PlayerTouch.vue` 分别捕获摇杆、加速与攻击触点，场景画布只处理在画布开始的转镜与缩放。失焦、转屏、失去触点或面板卸载时清理对应输入，不触发补发攻击。

翻滚与切换攻击模组在移动采样时消费，锁定在相机更新时消费，沿用键鼠的动作限制和索敌逻辑。升降按触点编号保持，方向与键盘合并后限制在 -1 到 1。飞行和游泳共用该输入，双向同时按住抵消。离开相应状态时释放升降，避免按钮消失后残留输入。纯竖直移动也可以同时按住加速。
