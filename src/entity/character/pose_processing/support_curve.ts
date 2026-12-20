import {WEIGHT_EDGE} from './constants.ts'

/** 周期支撑曲线。预览和运行时共用同一个进度采样器。 */
export const sampleSupport = (phase: number, stance: number): number =>
    Math.max(0, Math.min(1, phase / WEIGHT_EDGE, (stance - phase) / WEIGHT_EDGE))
