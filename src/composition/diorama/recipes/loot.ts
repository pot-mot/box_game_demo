import type {ChestLootEntry} from '../../../entity/interactable/types.ts'

export type LootChestTier = 'rooftop' | 'tower' | 'vault' | 'boss'
export type LootEnemyRole = 'guard' | 'sniper' | 'key_guard' | 'boss'

export interface EnemyDropEntry {
    readonly defId: string
    readonly count: number
    readonly chance?: number
}

/** 轻量确定性 PRNG（mulberry32），确保同一种子生成的战利品可复现 */
export const createLootRng = (seed: number): (() => number) => {
    let state = seed >>> 0
    return () => {
        state = (state + 0x6d2b79f5) >>> 0
        let t = Math.imul(state ^ (state >>> 15), 1 | state)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

const MELEE_WEAPONS_LIGHT = [
    'weapon_short_sword',
    'weapon_long_sword',
    'weapon_shield_small',
    'weapon_shield_medium',
] as const

const MELEE_WEAPONS_HEAVY = [
    'weapon_heavy_sword',
    'weapon_spear',
    'weapon_war_hammer',
    'weapon_dual_axe',
    'weapon_shield_large',
] as const

const RANGED_WEAPONS = [
    'weapon_longbow',
    'weapon_crossbow',
    'weapon_shotgun',
    'weapon_staff',
    'weapon_magic_wand',
] as const

const THROWABLE_WEAPONS = [
    'weapon_throwing_axe',
    'weapon_grenade',
    'weapon_molotov',
    'weapon_throwing_dart',
] as const

const ARMOR_LIGHT = [
    'armor_cloth_cap',
    'armor_cloth_vest',
    'armor_cloth_bracers',
    'armor_cloth_pants',
    'armor_leather_cap',
    'armor_leather_armor',
    'armor_leather_bracers',
    'armor_leather_legs',
    'armor_swift_boots',
] as const

const ARMOR_MID = [
    'armor_iron_helmet',
    'armor_iron_plate',
    'armor_iron_bracers',
    'armor_iron_greaves',
    'armor_mage_hood',
    'armor_mage_robe',
    'armor_mage_wraps',
    'armor_mage_leggings',
    'armor_battle_bracers',
] as const

const ARMOR_HEAVY = [
    'armor_scale_helm',
    'armor_scale_mail',
    'armor_scale_bracers',
    'armor_scale_legs',
    'armor_stone_helm',
    'armor_stone_plate',
    'armor_stone_bracers',
    'armor_stone_legs',
    'armor_wind_boots',
] as const

const HUMANOID_LIMBS = [
    'limb_skeleton_head',
    'limb_skeleton_arms',
    'limb_skeleton_body',
    'limb_skeleton_legs',
    'limb_orc_head',
    'limb_orc_arms',
    'limb_orc_body',
    'limb_orc_legs',
    'limb_elf_head',
    'limb_elf_arms',
    'limb_elf_body',
    'limb_elf_legs',
] as const

const INTERACTIVE_BLOCKS = [
    'block_common',
    'block_destruction',
    'block_burning',
    'block_magnet',
    'block_elasticity',
    'block_water',
    'block_air',
    'block_force_field',
] as const

const pickOne = <T>(pool: readonly T[], rng: () => number): T =>
    pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]

const pushUnique = (out: ChestLootEntry[], seen: Set<string>, defId: string, count: number): void => {
    if (seen.has(defId)) return
    seen.add(defId)
    out.push({defId, count})
}

/** 按宝箱层级抽取 3~4 件不重复的战利品（覆盖武器、护甲、肢体、功能方块、投掷物与恢复药） */
export const rollChestLoot = (tier: LootChestTier, rng: () => number): ChestLootEntry[] => {
    const out: ChestLootEntry[] = []
    const seen = new Set<string>()
    switch (tier) {
        case 'rooftop': {
            const weaponId = pickOne(rng() < 0.65 ? RANGED_WEAPONS : THROWABLE_WEAPONS, rng)
            pushUnique(out, seen, weaponId, 1)
            pushUnique(out, seen, pickOne(rng() < 0.65 ? ARMOR_LIGHT : HUMANOID_LIMBS, rng), 1)
            if (rng() < 0.6) {
                pushUnique(out, seen, pickOne(INTERACTIVE_BLOCKS, rng), 1 + Math.floor(rng() * 2))
            }
            pushUnique(out, seen, 'consumable_flask', 1 + Math.floor(rng() * 2))
            break
        }
        case 'tower': {
            const weaponPool = rng() < 0.5 ? MELEE_WEAPONS_LIGHT : RANGED_WEAPONS
            pushUnique(out, seen, pickOne(weaponPool, rng), 1)
            pushUnique(out, seen, pickOne(rng() < 0.7 ? ARMOR_MID : HUMANOID_LIMBS, rng), 1)
            pushUnique(out, seen, pickOne(rng() < 0.55 ? INTERACTIVE_BLOCKS : THROWABLE_WEAPONS, rng), 1)
            pushUnique(out, seen, 'consumable_flask', 2)
            break
        }
        case 'vault': {
            pushUnique(out, seen, pickOne(MELEE_WEAPONS_HEAVY, rng), 1)
            pushUnique(out, seen, pickOne(ARMOR_MID, rng), 1)
            pushUnique(out, seen, pickOne(rng() < 0.5 ? HUMANOID_LIMBS : INTERACTIVE_BLOCKS, rng), 1)
            pushUnique(out, seen, 'consumable_flask', 2 + Math.floor(rng() * 2))
            break
        }
        case 'boss': {
            pushUnique(out, seen, pickOne(MELEE_WEAPONS_HEAVY, rng), 1)
            pushUnique(out, seen, pickOne(ARMOR_HEAVY, rng), 1)
            pushUnique(out, seen, pickOne(rng() < 0.5 ? RANGED_WEAPONS : HUMANOID_LIMBS, rng), 1)
            pushUnique(out, seen, 'consumable_flask', 3)
            break
        }
    }
    return out
}

/** 抽取地面拾取物（覆盖投掷物、近远程武器、护甲、肢体、功能方块、建材与恢复药） */
export const rollPickupItem = (rng: () => number): {defId: string; count: number} => {
    const roll = rng()
    if (roll < 0.2) return {defId: 'consumable_flask', count: 1 + Math.floor(rng() * 2)}
    if (roll < 0.34) return {defId: 'material_stone', count: 2 + Math.floor(rng() * 4)}
    if (roll < 0.5) return {defId: pickOne(THROWABLE_WEAPONS, rng), count: 1}
    if (roll < 0.65) return {defId: pickOne(INTERACTIVE_BLOCKS, rng), count: 1 + Math.floor(rng() * 2)}
    if (roll < 0.77) {
        const pool = rng() < 0.45 ? MELEE_WEAPONS_LIGHT : rng() < 0.75 ? RANGED_WEAPONS : MELEE_WEAPONS_HEAVY
        return {defId: pickOne(pool, rng), count: 1}
    }
    if (roll < 0.9) {
        const pool = rng() < 0.5 ? ARMOR_LIGHT : rng() < 0.85 ? ARMOR_MID : ARMOR_HEAVY
        return {defId: pickOne(pool, rng), count: 1}
    }
    return {defId: pickOne(HUMANOID_LIMBS, rng), count: 1}
}

/** 按敌人定位生成额外随机掉落（保留钥匙等必掉配置由调用方前置） */
export const rollEnemyBonusDrops = (role: LootEnemyRole, rng: () => number): readonly EnemyDropEntry[] => {
    switch (role) {
        case 'guard': {
            const pick = rollPickupItem(rng)
            return [{defId: pick.defId, count: pick.count, chance: 0.45}]
        }
        case 'sniper': {
            const defId = pickOne(rng() < 0.6 ? THROWABLE_WEAPONS : RANGED_WEAPONS, rng)
            return [{defId, count: 1, chance: 0.45}]
        }
        case 'key_guard': {
            const gear = pickOne(rng() < 0.5 ? MELEE_WEAPONS_HEAVY : ARMOR_MID, rng)
            return [
                {defId: gear, count: 1},
                {defId: pickOne(HUMANOID_LIMBS, rng), count: 1, chance: 0.55},
            ]
        }
        case 'boss': {
            return [
                {defId: pickOne(MELEE_WEAPONS_HEAVY, rng), count: 1},
                {defId: pickOne(ARMOR_HEAVY, rng), count: 1},
                {defId: pickOne(HUMANOID_LIMBS, rng), count: 1},
            ]
        }
    }
}
