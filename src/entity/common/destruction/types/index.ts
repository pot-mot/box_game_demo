import type {SurfaceMaterialId} from '../../../../render/materials/ids.ts'

export interface FragmentData {
    renderVertices: Float32Array
    renderIndices: number[]
    hullVertices: { x: number; y: number; z: number }[]
    hullFaces: number[][]
    centroid: [number, number, number]
    massRatio: number
    boxSize: [number, number, number]
}

/**
 * 碎片接收端：可破坏实体碎裂时把碎片数据交给它生成碎片实体。
 * 由 `fragment` 实体系统实现并注入，使产生碎片的实体不必直接依赖 `fragment` 包。
 */
export interface FragmentSink {
    add: (
        data: FragmentData,
        label: string,
        pos: { x: number; y: number; z: number },
        quat: { x: number; y: number; z: number; w: number },
        impulse?: { x: number; y: number; z: number },
        material?: SurfaceMaterialId,
    ) => unknown
}
