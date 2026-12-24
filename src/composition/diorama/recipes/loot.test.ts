import {describe, expect, it} from 'vitest'
import {findItemDef} from '../../../inventory/items.ts'
import {createLootRng, rollChestLoot, rollEnemyBonusDrops, rollPickupItem, type LootChestTier, type LootEnemyRole} from './loot.ts'
import {createStormveilBlueprint, STORMVEIL_SIZE_BOUNDS} from './stormveil/index.ts'

const checkValidItem = (defId: string, count: number): void => {
    const def = findItemDef(defId)
    expect(def, `unknown item defId: ${defId}`).toBeDefined()
    expect(count).toBeGreaterThanOrEqual(1)
    expect(count).toBeLessThanOrEqual(def!.maxStack)
}

describe('箱庭随机战利品池', () => {
    it('全部宝箱层级、地面拾取物与敌人额外掉落均为目录内有效物品且数量不超堆叠上限', () => {
        const rng = createLootRng(123456)
        const tiers: readonly LootChestTier[] = ['rooftop', 'tower', 'vault', 'boss']
        const roles: readonly LootEnemyRole[] = ['guard', 'sniper', 'key_guard', 'boss']
        const seen = new Set<string>()

        for (let i = 0; i < 50; i++) {
            for (const tier of tiers) {
                const chest = rollChestLoot(tier, rng)
                expect(chest.length).toBeGreaterThanOrEqual(3)
                for (const entry of chest) {
                    checkValidItem(entry.defId, entry.count)
                    seen.add(entry.defId)
                }
            }
            const pickup = rollPickupItem(rng)
            checkValidItem(pickup.defId, pickup.count)
            seen.add(pickup.defId)

            for (const role of roles) {
                for (const drop of rollEnemyBonusDrops(role, rng)) {
                    checkValidItem(drop.defId, drop.count)
                    seen.add(drop.defId)
                }
            }
        }
        expect(seen.size).toBeGreaterThanOrEqual(40)
    })

    it('史东薇尔多组种子生成涵盖武器/护甲/肢体/方块/消耗品的多样物品', () => {
        const seen = new Set<string>()
        const categories = new Set<string>()
        for (const seed of [11, 29, 77, 131, 257]) {
            const bp = createStormveilBlueprint(seed, STORMVEIL_SIZE_BOUNDS.min)
            for (const rule of bp.population) {
                if (rule.kind === 'item') {
                    seen.add(rule.defId)
                    const def = findItemDef(rule.defId)
                    if (def !== undefined) categories.add(def.category)
                } else if (rule.kind === 'interactable' && rule.config.kind === 'chest') {
                    for (const entry of rule.config.initialLoot ?? []) {
                        seen.add(entry.defId)
                        const def = findItemDef(entry.defId)
                        if (def !== undefined) categories.add(def.category)
                    }
                } else if (rule.kind === 'character') {
                    for (const drop of rule.config.drops ?? []) {
                        seen.add(drop.defId)
                        const def = findItemDef(drop.defId)
                        if (def !== undefined) categories.add(def.category)
                    }
                }
            }
        }
        expect(seen.size).toBeGreaterThanOrEqual(15)
        expect(categories.has('weapon')).toBe(true)
        expect(categories.has('armor')).toBe(true)
        expect(categories.has('limb')).toBe(true)
        expect(categories.has('block')).toBe(true)
        expect(categories.has('consumable')).toBe(true)
    })
})
