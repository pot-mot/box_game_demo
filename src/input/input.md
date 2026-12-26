# 输入（`input/`）

统一的键盘与鼠标动作注册表，负责动作绑定、模式隔离、持久化与键位设置面板。

## 约定

- 默认键位与按模式生效的鼠标动作定义于 `constants.ts`（`DEFAULT_BINDINGS`、`MOUSE_ACTIONS_BY_MODE`：编辑为旋转 / 生成物体；游玩为旋转 / 轻击 / 重击 / 锁定；展示为旋转 / 平移 / 聚焦）。
- 玩家交互目标切换动作 `interaction_prev` / `interaction_next` 默认绑定 `ArrowUp` / `ArrowDown`，可独立改键，与编辑模式生成类型切换分属不同模式。
- 新增输入动作必须同步 `INPUT_ACTIONS` / `ACTION_LABELS` / `ACTION_GROUPS` / `DEFAULT_BINDINGS` 与 `registry.test.ts` 的 `EXPECTED_DEFAULTS`（类型穷尽编译校验）。

## 陷阱

- **交互控件焦点隔离**：`keydown` 目标为 `INPUT` / `TEXTAREA` / `SELECT` / `contentEditable` 时注册表完全让位（`Escape` 例外）；输入法组合（`isComposing`）期间忽略。`BUTTON` / `A` 仅让位空格 / 回车，方向键与字母键仍驱动游戏。**`focusin` 进入输入控件、窗口 `blur` 与页面隐藏时均立即清空 `activeKeys`**，防止原生 `<select>` 吞掉 `keyup` 造成持续运动。
- 改默认键位或鼠标绑定必须同步 `registry.test.ts` 的 `EXPECTED_DEFAULTS`。
- `localStorage` 与导入文件中已有动作的绑定不会被新默认值覆盖；缺失动作由校验层按默认值补齐，旧数据非法时安全回退不抛错。

## 关联

- [control.md](../modes/control/control.md) — 玩家主控与纯摄像机消费方
