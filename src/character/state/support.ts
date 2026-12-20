/** 支撑求解的逐角色瞬态数据，不进入存档。 */
export interface CharacterSupportState {
    /** 展示场景中的临时曲线覆盖，生产角色缺省。 */
    preview?: {readonly index: number; readonly stance: number; readonly phase: number}
    readonly weights: Float32Array
    readonly locked: Uint8Array
    /** 当前支撑期已释放的水平锚点权重，摆动时清零。 */
    readonly release: Float32Array
    readonly anchorX: Float32Array
    readonly anchorY: Float32Array
    readonly anchorZ: Float32Array
    readonly surface: Float64Array
    readonly yaw: Float32Array
    bodyPitch: number
    bodyRoll: number
    bodyHeight: number
}

export const createCharacterSupportState = (count: number): CharacterSupportState => ({
    weights: new Float32Array(count),
    locked: new Uint8Array(count),
    release: new Float32Array(count),
    anchorX: new Float32Array(count),
    anchorY: new Float32Array(count),
    anchorZ: new Float32Array(count),
    surface: new Float64Array(count).fill(-1),
    yaw: new Float32Array(count),
    bodyPitch: 0,
    bodyRoll: 0,
    bodyHeight: 0,
})
