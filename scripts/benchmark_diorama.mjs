import {cpus} from 'node:os'
import {gzipSync} from 'node:zlib'
import {createStormveilBlueprint, STORMVEIL_SIZE_BOUNDS} from '../src/composition/diorama/recipes/stormveil/index.ts'
import {generateBuilding} from '../src/entity/building_generator/generators/structures.ts'
import {parseChunkKey, setBlock} from '../src/entity/building_generator/grid/block_world.ts'
import {encodeWorldChunks} from '../src/entity/building_generator/grid/world_codec.ts'
import {buildChunkMeshData} from '../src/entity/building_generator/render/chunk_mesher.ts'
import {SURFACE_MATERIAL_INDEX} from '../src/render/materials/index.ts'

const seed = 42
const repetitions = 5
const measure = size => {
    global.gc()
    const start = performance.now()
    const blueprint = createStormveilBlueprint(seed, size)
    const planned = performance.now()
    const stores = []
    for (const node of blueprint.nodes) {
        if (node.kind !== 'building') continue
        const store = new Map()
        generateBuilding(node.config, {
            set: (x, y, z, material) => setBlock(store, x, y, z, SURFACE_MATERIAL_INDEX[material]),
            clear: (x, y, z) => setBlock(store, x, y, z, 0),
        })
        stores.push(store)
    }
    const generated = performance.now()
    let triangles = 0
    let voxelBytes = 0
    for (const store of stores) {
        for (const [key, data] of store) {
            voxelBytes += data.byteLength
            const mesh = buildChunkMeshData(store, ...parseChunkKey(key), true)
            if (mesh) triangles += mesh.indices.length / 3
        }
    }
    const meshed = performance.now()
    const json = Buffer.from(JSON.stringify({blueprint, buildings: stores.map(encodeWorldChunks)}))
    const encoded = performance.now()
    const gzip = gzipSync(json)
    const compressed = performance.now()
    if (!triangles || !voxelBytes) throw new Error('箱庭未生成建筑网格')
    return {
        blueprintMs: planned - start, voxelMs: generated - planned, meshMs: meshed - generated,
        encodeMs: encoded - meshed, gzipMs: compressed - encoded, totalMs: compressed - start,
        voxelBytes, triangles, jsonBytes: json.length, gzipBytes: gzip.length,
    }
}

process.stdout.write(JSON.stringify({cpu: cpus()[0].model, node: process.version, seed, repetitions}) + '\n')
for (const [name, size] of Object.entries(STORMVEIL_SIZE_BOUNDS)) {
    const cold = measure(size)
    const samples = Array.from({length: repetitions}, () => measure(size))
    const median = Object.fromEntries(Object.keys(samples[0]).map(key => {
        const values = samples.map(sample => sample[key]).sort((a, b) => a - b)
        return [key, Number(values[Math.floor(values.length / 2)].toFixed(2))]
    }))
    process.stdout.write(JSON.stringify({name, size, cold, median}) + '\n')
}
