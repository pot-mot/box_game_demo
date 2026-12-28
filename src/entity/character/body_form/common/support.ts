export interface SupportDefinition {
    readonly joints: readonly string[]
    readonly contact?: readonly [number, number, number]
    /** 沿前向从接触中心到后缘、前缘的距离。声明后支撑链在战斗判定前按地形校正。 */
    readonly sole?: readonly [heel: number, toe: number]
    /** 与末端共用父关节但不应跟随贴地旋转的旁支。 */
    readonly preserveBranches?: readonly string[]
    readonly walk: number
    readonly run: number
    readonly stance: number
    readonly sprintStance?: number
    /** 原始比例下，接触点相对锚点开始松开的水平距离（米）。 */
    readonly holdDistance?: number
    /** 长支撑步态可在旧锚点完全退出后就地重新支撑。 */
    readonly replant?: boolean
    readonly bend: number
}
