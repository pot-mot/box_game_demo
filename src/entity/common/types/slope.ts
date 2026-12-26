/** 每升高一格的水平格数，按从缓到陡排列。 */
export const SLOPE_RUN_RATIOS = [3, 2, 1] as const
export type SlopeRunRatio = typeof SLOPE_RUN_RATIOS[number]

export const slopeFootprint = (size: number, axis: 'x' | 'z', runRatio: SlopeRunRatio = 1, width = size) => ({
    spanX: axis === 'x' ? size * runRatio : width,
    spanZ: axis === 'z' ? size * runRatio : width,
})
