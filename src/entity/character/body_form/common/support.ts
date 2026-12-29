export interface SupportDefinition {
    readonly joints: readonly string[]
    readonly contact?: readonly [number, number, number]
    /** 沿前向从接触中心到后缘、前缘的距离。声明后支撑链在战斗判定前按地形校正。 */
    readonly sole?: readonly [heel: number, toe: number]
    /** 与末端共用父关节但不应跟随贴地旋转的旁支。 */
    readonly preserveBranches?: readonly string[]
    readonly walk: number
    readonly run: number
    /** 摆动中点前送量（周期比例）、抬高倍率、前段偏重与足尖收折角（弧度）。 */
    readonly swingProfile?: {readonly advance: number; readonly height: number; readonly bias: number; readonly curl: number}
    readonly stance: number
    readonly sprintStance?: number
    /** 原始比例下，接触点相对锚点开始松开的水平距离（米）。 */
    readonly holdDistance?: number
    /** 长支撑步态可在旧锚点完全退出后就地重新支撑。 */
    readonly replant?: boolean
    readonly bend: number
}

/** 原始体形同一足两次触地之间的距离与摆动净空，单位为米。 */
export interface GroundGait {
    /** 腿接近伸直时预留的屈膝余量（米）。 */
    readonly reachMargin?: number
    /** 双足走跑时同步平移脊柱根与两侧髋关节。 */
    readonly pelvis?: boolean
    readonly walking: {readonly speed: number; readonly stride: number; readonly lift: number}
    readonly sprinting: {readonly speed: number; readonly stride: number; readonly lift: number}
}

/** 一个完整走跑周期的采样间隔数，循环首尾另保留重合的端点。 */
export const GAIT_SAMPLES = 120
