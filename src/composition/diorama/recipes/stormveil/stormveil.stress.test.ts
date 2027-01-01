import {describe, it, expect} from 'vitest'
import {solveDioramaPlan} from '../../plan.ts'
import {STORMVEIL_SIZE_BOUNDS, createStormveilBlueprint, solveStormveilCompositeLayout} from './index.ts'

describe('城堡箱庭多种子压力验证', () => {
    it('多组随机种子均生成无 3D 重叠冲突且融合地形/水域/风场/物理箱/掉落物与完整玩法闭环的城堡', () => {
        let kickLadderSeeds = 0
        for (const seed of [1, 7, 19, 42, 73, 128, 314, 512, 999, 1337, 8888, 20260501]) {
            const bp = createStormveilBlueprint(seed, STORMVEIL_SIZE_BOUNDS.defaultSize)
            const plan = solveDioramaPlan(bp)
            expect(plan.diagnostics.filter(d => d.severity === 'error')).toEqual([])
            /* 多系统融合：地形 + 水体与风场区域 + 建筑（含体素坡道） + 可破坏/燃烧物理箱 + 拾取掉落物 */
            expect(bp.nodes.some(n => n.kind === 'terrain')).toBe(true)
            expect(bp.nodes.some(n => n.kind === 'area' && n.config.material === 'water')).toBe(true)
            expect(bp.nodes.some(n => n.kind === 'area' && n.config.fields.wind !== undefined)).toBe(true)
            expect(bp.population.some(r => r.kind === 'box')).toBe(true)
            expect(bp.population.some(r => r.kind === 'item')).toBe(true)
            /* 保留多处赐福、单向门、锁钥门、宝箱与 Boss 掉落密道钥匙 */
            const player = bp.population.find(r => r.kind === 'character' && r.config.isPlayer)
            expect(player).toBeUndefined()
            const boss = bp.population.find(r => r.kind === 'character' && r.config.drops?.some(d => d.defId === 'key_stormveil_undercroft'))
            expect(boss).toBeDefined()
            const oneWay = bp.population.find(r => r.kind === 'interactable' && (r.config.kind === 'push_door_single' || r.config.kind === 'push_door_double') && r.config.oneWaySide !== undefined)
            expect(oneWay).toBeDefined()
            const lockedUndercroft = bp.population.find(r => r.kind === 'interactable' && (r.config.kind === 'push_door_single' || r.config.kind === 'push_door_double') && r.config.requiredKeyId === 'key_stormveil_undercroft')
            expect(lockedUndercroft).toBeDefined()
            /* 每个种子均须存在垂直交通（体素坡道/梯子/升降梯），踢落梯不强制每图必有 */
            const layout = solveStormveilCompositeLayout(seed, STORMVEIL_SIZE_BOUNDS.defaultSize)
            const hasVertical = layout.slopes.length > 0
                || bp.population.some(r => r.kind === 'interactable' && (r.config.kind === 'ladder' || r.config.kind === 'elevator'))
            expect(hasVertical).toBe(true)
            if (bp.population.some(r => r.kind === 'interactable' && r.config.kind === 'ladder' && r.config.initiallyDeployed === false)) {
                kickLadderSeeds++
            }
            const lootChests = bp.population.filter(r => r.kind === 'interactable' && r.config.kind === 'chest' && (r.config.initialLoot?.length ?? 0) > 0)
            expect(lootChests.length).toBeGreaterThan(0)
            expect(bp.externalPortals?.some(p => p.id === 'entry_front' && p.role === 'entry')).toBe(true)
            expect(bp.externalPortals?.some(p => p.id === 'exit_rear_lower' && p.role === 'exit_lower' && p.targetHint === 'lake_basin')).toBe(true)
        }
        expect(kickLadderSeeds).toBeGreaterThan(0)
    })
})
