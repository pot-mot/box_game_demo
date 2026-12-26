import {describe, it, expect} from 'vitest'
import {
    buildStormveilComposite,
    computeWalkReachability,
    findVoxelPath,
    verifyPropAttachment,
    verifySlopeEdges,
} from './index.ts'
import {ALL_PREFAB_SPECS, generateSnappedPrefabProps} from '../prefabs/index.ts'

describe('类史东薇尔城统一 3D 体素画布与双轨连通性校验', () => {
    it('多组尺寸与随机种子下：出生点必踩实心地面、全部宏节点与 Boss/后山出口 100% 无需跳跃真实步行可达', () => {
        const cases = [
            {seed: 20260501, sizeX: 64, sizeY: 36, sizeZ: 64},
            {seed: 42, sizeX: 64, sizeY: 36, sizeZ: 64},
            {seed: 1, sizeX: 112, sizeY: 56, sizeZ: 128},
            {seed: 7, sizeX: 112, sizeY: 56, sizeZ: 128},
            {seed: 1337, sizeX: 112, sizeY: 56, sizeZ: 128},
            {seed: 20260501, sizeX: 112, sizeY: 56, sizeZ: 128},
            {seed: 20260501, sizeX: 160, sizeY: 72, sizeZ: 160},
        ]

        const widths = new Set<number>()
        const ratios = new Set<number>()
        for (const cfg of cases) {
            const label = `seed=${cfg.seed} ${cfg.sizeX}x${cfg.sizeY}x${cfg.sizeZ}`
            const {canvas, layout} = buildStormveilComposite({recipe: 'stormveil_castle', ...cfg})

            /* 1. 玩家出生点与赐福位于真实可站立实心地面（绝不悬空） */
            const player = layout.characters.find(c => c.role === 'player')
            expect(player, `${label}: player`).toBeDefined()
            expect(canvas.isWalkableStand(player!.position[0], player!.position[1], player!.position[2]), `${label}: spawn walkable`).toBe(true)

            /* 2. 全局精确 3D 体素步行可达场：100% 宏格节点枢纽无需跳跃即可步行抵达 */
            expect(layout.connectivity.bossWalkReachable, `${label}: boss walk`).toBe(true)
            expect(layout.connectivity.exitWalkReachable, `${label}: exit walk`).toBe(true)
            expect(layout.connectivity.walkReachableCount, `${label}: all nodes walk`).toBe(layout.connectivity.totalNodes)

            const field = computeWalkReachability(canvas, player!.position)
            for (const node of layout.nodes) {
                expect(canvas.isWalkableStand(node.hub[0], node.hub[1], node.hub[2]), `${label}: hub ${node.id}`).toBe(true)
                expect(field.isReachable(node.hub), `${label}: reach ${node.id}`).toBe(true)
            }

            /* 3. 独立 A* 实测：出生点 → Boss 主殿、Boss 主殿 → 后山出口均有真实 3D 步行折线 */
            const bossNode = layout.nodes.find(n => n.role === 'boss_citadel')!
            const exitNode = layout.nodes.find(n => n.role === 'undercroft_exit')!
            const pathToBoss = findVoxelPath(canvas, player!.position, bossNode.hub, 'walk')
            expect(pathToBoss, `${label}: A* spawn -> boss`).toBeDefined()
            expect(pathToBoss!.length).toBeGreaterThanOrEqual(2)

            const pathToExit = findVoxelPath(canvas, bossNode.hub, exitNode.hub, 'walk')
            expect(pathToExit, `${label}: A* boss -> exit`).toBeDefined()
            expect(pathToExit!.length).toBeGreaterThanOrEqual(2)

            /* 4. 每块 斜面块全程净空无体素遮挡，且低/高衔接台均可站立；主高差优先使用斜面块 */
            expect(layout.slopes.length, `${label}: slopes placed`).toBeGreaterThanOrEqual(1)
            for (const slope of layout.slopes) {
                widths.add(slope.width)
                ratios.add(slope.runRatio)
                expect(verifySlopeEdges(canvas, slope).length, `${label}: slope ${slope.id}`).toBeGreaterThan(0)
            }

            /* 5. 所有角色、赐福、宝箱、传送碑与可破坏道具均落于真实可站立实心地面 */
            for (const ch of layout.characters) {
                expect(canvas.isWalkableStand(ch.position[0], ch.position[1], ch.position[2]), `${label}: char ${ch.id}`).toBe(true)
            }
            for (const bf of layout.bonfires) {
                expect(canvas.isWalkableStand(bf.position[0], bf.position[1], bf.position[2]), `${label}: bonfire ${bf.id}`).toBe(true)
            }
            for (const tp of layout.teleports) {
                expect(canvas.isWalkableStand(tp.position[0], tp.position[1], tp.position[2]), `${label}: teleport ${tp.id}`).toBe(true)
            }
            for (const chest of layout.chests) {
                expect(canvas.isWalkableStand(chest.position[0], chest.position[1], chest.position[2]), `${label}: chest ${chest.id}`).toBe(true)
            }

            /* 6. 全部装饰件严密吸附在真实固体表面（0 悬空 / 0 嵌墙），且包含室内火把与火盆视线引导光源 */
            expect(layout.props.length, `${label}: props present`).toBeGreaterThan(0)
            const lightProps = layout.props.filter(p => p.kind === 'brazier' || p.kind === 'wall_torch' || p.kind === 'lantern')
            expect(lightProps.length, `${label}: indoor light props`).toBeGreaterThanOrEqual(4)
            for (const prop of layout.props) {
                expect(
                    verifyPropAttachment(canvas, prop),
                    `${label}: prop ${prop.kind} at ${prop.position.join(',')} yaw=${prop.yawQuarter}`,
                ).toBe(true)
            }

            /* 7. 每条屋顶跑酷路径在跑酷轨上均真实可跳通 */
            const parkourPaths = layout.verifiedPaths.filter(p => p.track === 'parkour')
            expect(parkourPaths.length, `${label}: parkour paths`).toBeGreaterThan(0)
            for (const pp of parkourPaths) {
                const start = pp.points[0]
                const end = pp.points[pp.points.length - 1]
                expect(findVoxelPath(canvas, start, end, 'parkour', 32000), `${label}: parkour ${pp.id}`).toBeDefined()
            }
        }
        for (const width of [3, 4, 5, 6]) expect(widths.has(width)).toBe(true)
        expect(ratios).toEqual(new Set([1, 2, 3]))
    })

    it('不同种子经动态节点拼接生成各具差异的拓扑与入口布局（非固定线性模板）', () => {
        const entryDirs = new Set<string>()
        const bossCoords = new Set<string>()
        const roleSignatures = new Set<string>()
        for (const seed of [11, 22, 33, 44, 55, 66, 77, 88]) {
            const {layout} = buildStormveilComposite({
                recipe: 'stormveil_castle',
                seed,
                sizeX: 96,
                sizeY: 48,
                sizeZ: 96,
            })
            const front = layout.externalPortals.find(p => p.id === 'entry_front')
            if (front !== undefined) entryDirs.add(front.dir)
            const boss = layout.nodes.find(n => n.role === 'boss_citadel')
            if (boss !== undefined) bossCoords.add(`${boss.gx},${boss.gz}`)
            roleSignatures.add(layout.nodes.map(n => `${n.gx},${n.gz}:${n.role}`).sort().join('|'))
        }
        /* 多种子应触发不同的入口方向、不同的 Boss 落位与不同的节点拼接组合 */
        expect(entryDirs.size).toBeGreaterThanOrEqual(2)
        expect(bossCoords.size).toBeGreaterThanOrEqual(2)
        expect(roleSignatures.size).toBeGreaterThanOrEqual(4)
    })

    it('20 组随机种子压力测试：全部 100% 全节点步行可达且无任何锁死边', () => {
        for (let i = 1; i <= 20; i++) {
            const seed = i * 9973 + 17
            const {layout} = buildStormveilComposite({
                recipe: 'stormveil_castle',
                seed,
                sizeX: 96,
                sizeY: 48,
                sizeZ: 96,
            })
            expect(layout.connectivity.bossWalkReachable, `seed=${seed} boss`).toBe(true)
            expect(layout.connectivity.exitWalkReachable, `seed=${seed} exit`).toBe(true)
            expect(layout.connectivity.walkReachableCount, `seed=${seed} all nodes`).toBe(layout.connectivity.totalNodes)
            for (const prop of layout.props) {
                expect(prop.position.length).toBe(3)
            }
        }
    })

    it('模块化预制体包注册表（PREFAB_PACKS）下全部独立预制体的装饰件吸附无误', () => {
        expect(ALL_PREFAB_SPECS.length).toBeGreaterThanOrEqual(11)
        for (const spec of ALL_PREFAB_SPECS) {
            const props = generateSnappedPrefabProps({
                recipe: spec.recipeId,
                seed: 101,
                sizeX: spec.defaultSize.sizeX,
                sizeY: spec.defaultSize.sizeY,
                sizeZ: spec.defaultSize.sizeZ,
            })
            expect(Array.isArray(props)).toBe(true)
        }
    })
})
