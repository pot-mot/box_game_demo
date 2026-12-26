import {describe, it, expect} from 'vitest'
import {buildStormveilComposite} from './index.ts'

describe('城堡生成多种子压力验证', () => {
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
        expect(roleSignatures.size).toBeGreaterThan(1)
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
})
