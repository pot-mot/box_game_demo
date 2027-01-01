import type {CombatSubStrategy} from '../../character/ai_strategy/types.ts'
import type {OriginSubStrategy} from '../../character/ai_strategy/origin.ts'

/** WASD 每帧移动步长 */
export const MOVE_STEP = 0.04
/** 右键生成箱子时与相机的距离 */
export const SPAWN_DIST = 4
/** 指针按下/抬起超过此像素视为拖拽而非点击 */
export const CLICK_THRESHOLD = 5
/** 地形雕刻笔刷半径（格点数） */
export const BRUSH_RADIUS = 2
/** 地形雕刻笔刷强度（每次点击高度变化量） */
export const BRUSH_STRENGTH = 0.3
/** 变换 Gizmo 缩放系数（根据相机距离调整视觉大小） */
export const GIZMO_SCALE_FACTOR = 0.15

/** 乱斗生成上限、阵列间距与角色初始参数。 */
export const BRAWL_SPAWN_CAPACITY = 100
export const BRAWL_DEFAULT_FACTION_COUNT = 2
export const BRAWL_DEFAULT_FACTION_SIZE = 5
export const BRAWL_DEFAULT_SPACING = 2.5
export const BRAWL_TEAM_RADIUS = 8
export const BRAWL_DEFAULT_SPEED = 4
export const BRAWL_DEFAULT_SCALE = 1

interface UnitSpec {
    readonly strategy: CombatSubStrategy
    readonly origin: OriginSubStrategy
}

/** 默认阵容覆盖不同战斗和原点策略。 */
export const BRAWL_UNITS: readonly UnitSpec[] = [
    {strategy: 'aggressive', origin: 'resident'},
    {strategy: 'aggressive', origin: 'fighter'},
    {strategy: 'tactical', origin: 'hunter'},
    {strategy: 'tactical', origin: 'roamer'},
    {strategy: 'cowardly', origin: 'resident'},
]
