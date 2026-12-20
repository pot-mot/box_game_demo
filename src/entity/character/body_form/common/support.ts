export interface SupportDefinition {
    readonly joints: readonly string[]
    readonly contact?: readonly [number, number, number]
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
