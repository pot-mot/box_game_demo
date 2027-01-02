import type {BuildingConfig} from '../../entity/building_generator/validation.ts'
import type {VoxelShapeCode} from '../../entity/building_generator/grid/block_shape.ts'
import {generateBuilding, type BlockWriter} from '../../entity/building_generator/generators/structures.ts'
import {getStormveilSegmentProps} from '../../entity/building_generator/generators/stormveil_castle/index.ts'
import type {BuildingGeneratorContext, BuildingProp} from '../../entity/building_generator/types/index.ts'
import type {SurfaceMaterialId} from '../../render/materials/ids.ts'
import type {DioramaOwner} from '../../types/ownership_store.ts'
import {hasErrors} from '../../composition/diorama/blueprint.ts'
import {canMaterialize, solveDioramaPlan, type DioramaPlan, type Footprint} from '../../composition/diorama/plan.ts'
import {generatePopulation} from '../../composition/diorama/population.ts'
import {
    materializeNonBuildingNode,
    materializePopulationSpawn,
    resolveConnectionSpec,
} from '../../composition/diorama/materialize.ts'
import type {DioramaBlueprint, DioramaPorts} from '../../composition/diorama/types.ts'

/** 建筑生成期的一次体素写入 / 清除操作 */
export interface BuildingBlockOp {
    readonly x: number
    readonly y: number
    readonly z: number
    /** 省略 = 清除 */
    readonly material?: SurfaceMaterialId
    /** 省略 = 标准立方体 */
    readonly shape?: VoxelShapeCode
}

/** 逐步生成耗时估算结果 */
export interface StepGenerationEstimate {
    readonly totalSteps: number
    readonly totalSeconds: number
}

/** 拉取式逐步生成流：按需推进指定数量操作，避免为每个体素预分配闭包 */
export interface StepGenerationStream {
    readonly total: number
    readonly advance: (count: number) => number
}

/** 分阶段逐步生成单元 */
export type GenerationStage =
    | {readonly kind: 'blocks'; readonly ensureWorld: () => number; readonly ops: readonly BuildingBlockOp[]}
    | {readonly kind: 'props'; readonly ensureWorld: () => number; readonly items: readonly BuildingProp[]}
    | {readonly kind: 'action'; readonly run: () => void}

/** 箱庭流式逐步生成规划结果 */
export interface DioramaStepPlan {
    readonly stream: StepGenerationStream
    readonly bounds?: Footprint
}

/** 捕获一次完整建筑生成的操作序列，供展示模式单步回放 */
export const captureBuildingOps = (config: BuildingConfig): BuildingBlockOp[] => {
    const ops: BuildingBlockOp[] = []
    const writer: BlockWriter = {
        set: (x, y, z, material, shape) => {
            ops.push(shape !== undefined ? {x, y, z, material, shape} : {x, y, z, material})
        },
        clear: (x, y, z) => { ops.push({x, y, z}) },
    }
    generateBuilding(config, writer)
    return ops
}

/** 基于分阶段数据创建拉取式流（props 按批次调用 placeProps，避免逐个重建网格） */
export const createStepStream = (
    building: BuildingGeneratorContext,
    stages: readonly GenerationStage[],
): StepGenerationStream => {
    let total = 0
    for (const stage of stages) {
        total += stage.kind === 'blocks' ? stage.ops.length : stage.kind === 'props' ? stage.items.length : 1
    }
    let stageIndex = 0
    let itemIndex = 0

    const advance = (count: number): number => {
        let remaining = Math.max(0, Math.floor(count))
        let done = 0
        while (remaining > 0 && stageIndex < stages.length) {
            const stage = stages[stageIndex]
            if (stage.kind === 'blocks') {
                const take = Math.min(remaining, stage.ops.length - itemIndex)
                if (take > 0) {
                    const worldId = stage.ensureWorld()
                    for (let i = 0; i < take; i++) {
                        const op = stage.ops[itemIndex + i]
                        building.setBlock(worldId, op.x, op.y, op.z, op.material, op.shape)
                    }
                    itemIndex += take
                    remaining -= take
                    done += take
                }
                if (itemIndex >= stage.ops.length) {
                    stageIndex++
                    itemIndex = 0
                }
            } else if (stage.kind === 'props') {
                const take = Math.min(remaining, stage.items.length - itemIndex)
                if (take > 0) {
                    const worldId = stage.ensureWorld()
                    building.placeProps(worldId, stage.items.slice(itemIndex, itemIndex + take))
                    itemIndex += take
                    remaining -= take
                    done += take
                }
                if (itemIndex >= stage.items.length) {
                    stageIndex++
                    itemIndex = 0
                }
            } else {
                stage.run()
                stageIndex++
                itemIndex = 0
                remaining -= 1
                done += 1
            }
        }
        return done
    }

    return {total, advance}
}

/** 依据总操作数、每步块数与每秒步数估算总步数与总耗时 */
export const estimateStepGeneration = (
    totalOps: number,
    opsPerStep: number,
    stepsPerSec: number,
): StepGenerationEstimate => {
    const safeTotal = Math.max(0, Math.floor(totalOps))
    if (safeTotal === 0) return {totalSteps: 0, totalSeconds: 0}
    const safeOps = Math.max(1, Math.floor(opsPerStep) || 1)
    const safeRate = Number.isFinite(stepsPerSec) && stepsPerSec > 0 ? stepsPerSec : 1
    const totalSteps = Math.ceil(safeTotal / safeOps)
    return {totalSteps, totalSeconds: totalSteps / safeRate}
}

/** 格式化逐步生成总耗时 */
export const formatStepDuration = (
    seconds: number,
    labels: {readonly seconds: string; readonly minutes: string},
): string => {
    const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0)
    if (safe < 60) return `${safe.toFixed(1)} ${labels.seconds}`
    const mins = Math.floor(safe / 60)
    const rem = safe - mins * 60
    return `${mins} ${labels.minutes} ${rem.toFixed(1)} ${labels.seconds}`
}

const emptyStream = (building: BuildingGeneratorContext): StepGenerationStream =>
    createStepStream(building, [])

/** 取箱庭内建筑足迹的合并包围盒（排除海床/水域等大范围环境节点），无建筑时回退整体 bounds */
export const buildingBoundsOf = (plan: DioramaPlan): Footprint => {
    let minX = Infinity
    let minY = Infinity
    let minZ = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    let maxZ = -Infinity
    for (const fp of plan.footprints) {
        if (!plan.buildings.has(fp.nodeId)) continue
        minX = Math.min(minX, fp.minX)
        minY = Math.min(minY, fp.minY)
        minZ = Math.min(minZ, fp.minZ)
        maxX = Math.max(maxX, fp.maxX)
        maxY = Math.max(maxY, fp.maxY)
        maxZ = Math.max(maxZ, fp.maxZ)
    }
    if (!Number.isFinite(minX)) return plan.bounds
    return {nodeId: '', minX, minY, minZ, maxX, maxY, maxZ}
}

/** 规划完整箱庭的流式逐步生成序列（复用 materialize.ts 共享装配逻辑，所有实体均登记 ownership） */
export const prepareDioramaStepStream = (
    blueprint: DioramaBlueprint,
    ports: DioramaPorts,
    dioramaId: string,
): DioramaStepPlan => {
    const plan = solveDioramaPlan(blueprint, {x: 0, y: 0, z: 0}, 0)
    const bounds = buildingBoundsOf(plan)
    if (!canMaterialize(plan)) return {stream: emptyStream(ports.building), bounds}

    const population = generatePopulation(
        blueprint,
        plan,
        ports.terrain === undefined
            ? undefined
            : (x, z, refY) => ports.terrain?.getHeightAt(x, z, refY),
    )
    if (hasErrors(population.diagnostics)) return {stream: emptyStream(ports.building), bounds}

    const stages: GenerationStage[] = []
    const worldIds = new Map<string, number>()
    const ownerOf = (nodeId: string): DioramaOwner => ({dioramaId, nodeId})

    for (const planned of plan.nodes) {
        if (planned.node.kind === 'terrain' && ports.terrain !== undefined) {
            stages.push({kind: 'action', run: () => { materializeNonBuildingNode(ports, planned, ownerOf) }})
        }
    }

    for (const planned of plan.nodes) {
        const {node} = planned
        if (node.kind !== 'building') continue
        const blockOps = captureBuildingOps(node.config)
        const segProps: BuildingProp[] = node.config.recipe === 'stormveil_segment'
            ? getStormveilSegmentProps(node.config).map(prop => ({
                kind: prop.kind,
                material: prop.material,
                position: [prop.position[0], prop.position[1], prop.position[2]],
                yawQuarter: prop.yawQuarter,
            }))
            : []
        const ensureWorld = (): number => {
            const existing = worldIds.get(node.nodeId)
            if (existing !== undefined) return existing
            const world = ports.building.add(node.config, planned.origin.x, planned.origin.y, planned.origin.z, planned.yawQuarter, true)
            world.owner = ownerOf(node.nodeId)
            ports.ownership.set({type: 'building_generator', runtimeId: world.id}, ownerOf(node.nodeId))
            worldIds.set(node.nodeId, world.id)
            return world.id
        }
        if (blockOps.length === 0 && segProps.length === 0) {
            stages.push({kind: 'action', run: () => { ensureWorld() }})
        }
        if (blockOps.length > 0) stages.push({kind: 'blocks', ensureWorld, ops: blockOps})
        if (segProps.length > 0) stages.push({kind: 'props', ensureWorld, items: segProps})
    }

    for (const connection of plan.connections) {
        const hostPlan = plan.buildings.get(connection.hostNodeId)
        if (hostPlan === undefined) continue
        const resolved = resolveConnectionSpec(connection, hostPlan)
        if ('warning' in resolved) continue
        stages.push({
            kind: 'action',
            run: () => {
                const hostWorldId = worldIds.get(connection.hostNodeId)
                if (hostWorldId !== undefined) ports.building.stampStructure(hostWorldId, resolved.spec)
            },
        })
    }

    for (const planned of plan.nodes) {
        if ((planned.node.kind === 'area' && ports.area !== undefined)
            || (planned.node.kind === 'slope_block' && ports.slopeBlock !== undefined)) {
            stages.push({kind: 'action', run: () => { materializeNonBuildingNode(ports, planned, ownerOf) }})
        }
    }

    for (const spawn of population.spawns) {
        stages.push({
            kind: 'action',
            run: () => { materializePopulationSpawn(ports, spawn, ownerOf, worldIds) },
        })
    }

    return {stream: createStepStream(ports.building, stages), bounds}
}
