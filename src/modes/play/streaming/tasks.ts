import {buildChunkMeshData} from '../../../entity/building_generator/render/chunk_mesher.ts'
import type {ChunkStore, ShapeStore} from '../../../entity/building_generator/grid/block_world.ts'
import {readRegion, freezeRegions, type GenerationBatch, type RegionSnapshot} from '../../../world'
import {regionCodec} from '../../../save_load/region_codec.ts'

export type Task = {readonly generation: number; readonly revision: number; readonly region: string} & (
    | {kind: 'decode'; snapshot: RegionSnapshot}
    | {kind: 'freeze'; batch: GenerationBatch}
    | {kind: 'mesh'; chunk: [number, number, number]; chunks: ChunkStore; shade?: boolean; shapes?: ShapeStore}
)

export const executeTask = async (task: Task) => {
    const {generation, revision, region, kind} = task
    const tag = {generation, revision, region}
    if (kind === 'decode') return {...tag, kind, records: await readRegion(task.snapshot, regionCodec)} as const
    if (kind === 'freeze') return {...tag, kind, world: await freezeRegions(task.batch, regionCodec)} as const
    const mesh = buildChunkMeshData(task.chunks, ...task.chunk, task.shade, task.shapes)
    return {...tag, kind, chunk: task.chunk, mesh: mesh && {
        positions: new Float32Array(mesh.positions), indices: new Uint32Array(mesh.indices),
        normals: new Float32Array(mesh.normals), colors: new Float32Array(mesh.colors),
        uvs: new Float32Array(mesh.uvs), groups: mesh.groups,
    }} as const
}

export type TaskResult = Awaited<ReturnType<typeof executeTask>>
