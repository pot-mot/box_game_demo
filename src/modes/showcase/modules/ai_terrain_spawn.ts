import {DEFAULT_CHARACTER_MAX_HEALTH} from '../../../character/combat/constants.ts'
import type {CharacterSaveConfig} from '../../../save_load/types.ts'
import type {CombatSubStrategy} from '../../../character/ai_strategy/types.ts'
import type {OriginSubStrategy} from '../../../character/ai_strategy/origin.ts'
import {HUMANOID_BODY_FORM} from '../../../entity/character/body_form/index.ts'
import {
    AI_CHARACTER_JUMP_HEIGHT,
    AI_CHARACTER_SPEED,
    AI_DEFAULT_FACTION_COUNT,
    AI_DEFAULT_FACTION_SIZE,
    AI_SPAWN_SPACING,
    AI_TEAM_SPAWN_RADIUS,
    AI_TERRAIN_CELL_SIZE,
    AI_TERRAIN_GRID_SIZE,
} from '../constants.ts'

interface UnitSpec {
    readonly weaponId: string
    readonly strategy: CombatSubStrategy
    readonly origin: OriginSubStrategy
}

/** 默认阵容混合近战与远程，并覆盖不同战斗和原点策略。 */
const DEFAULT_UNITS: readonly UnitSpec[] = [
    {weaponId: 'short_sword', strategy: 'aggressive', origin: 'resident'},
    {weaponId: 'war_hammer', strategy: 'aggressive', origin: 'fighter'},
    {weaponId: 'spear', strategy: 'tactical', origin: 'hunter'},
    {weaponId: 'longbow', strategy: 'tactical', origin: 'roamer'},
    {weaponId: 'staff', strategy: 'cowardly', origin: 'resident'},
]

export interface FactionSpawnRange {
    readonly min: number
    readonly max: number
}

export interface AiTerrainGeneration {
    readonly factions: readonly FactionSpawnRange[]
    readonly randomEquipment: boolean
    readonly randomLimbs: boolean
}

export const DEFAULT_FACTION_SPAWN_RANGE: FactionSpawnRange = {min: AI_DEFAULT_FACTION_SIZE, max: AI_DEFAULT_FACTION_SIZE}
export const DEFAULT_AI_TERRAIN_GENERATION: AiTerrainGeneration = {
    factions: Array.from({length: AI_DEFAULT_FACTION_COUNT}, () => DEFAULT_FACTION_SPAWN_RANGE),
    randomEquipment: true,
    randomLimbs: true,
}

const spawnPositions = (): {x: number; z: number}[] => {
    const extent = (AI_TERRAIN_GRID_SIZE - 1) * AI_TERRAIN_CELL_SIZE / 2 - AI_SPAWN_SPACING
    const limit = Math.floor(extent / AI_SPAWN_SPACING)
    const spots: {x: number; z: number}[] = []
    for (let x = -limit; x <= limit; x++) {
        /* 留出中央低墙所在的整列。 */
        if (x === 0) continue
        for (let z = -limit; z <= limit; z++) spots.push({x: x * AI_SPAWN_SPACING, z: z * AI_SPAWN_SPACING})
    }
    return spots
}

export const AI_TERRAIN_SPAWN_CAPACITY = spawnPositions().length
export const validFactionCount = (count: number | string): count is number =>
    typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 && count <= AI_TERRAIN_SPAWN_CAPACITY

export const validFactionSpawnRange = (min: number | string, max: number | string): boolean =>
    validFactionCount(min) && validFactionCount(max) && min <= max

interface AiTerrainSpawn {
    readonly x: number
    readonly z: number
    readonly config: CharacterSaveConfig
}

const armor = HUMANOID_BODY_FORM.armorPieces ?? []
const limbs = HUMANOID_BODY_FORM.limbPieces ?? []
const armorSlots = HUMANOID_BODY_FORM.equipSlots.filter(slot => slot.kind === 'armor')
const limbSlots = HUMANOID_BODY_FORM.equipSlots.filter(slot => slot.kind === 'limb')

/** 每个适用槽位独立抽取，空槽也是候选。 */
const rollParts = (
    slots: typeof armorSlots,
    pieces: readonly {slot: string; id: string}[],
    random: () => number,
): Record<string, string> => {
    const loadout: Record<string, string> = {}
    for (const slot of slots) {
        const options = pieces.filter(piece => piece.slot === slot.bodyPart)
        const piece = options[Math.floor(random() * (options.length + 1))]
        if (piece !== undefined) loadout[slot.bodyPart] = piece.id
    }
    return loadout
}

/** 完整校验后再规划生成，确保无效配置不会清空正在运行的战斗。 */
export const planAiTerrainSpawns = (
    generation: AiTerrainGeneration,
    random: () => number = Math.random,
): readonly AiTerrainSpawn[] | undefined => {
    const {factions, randomEquipment, randomLimbs} = generation
    if (!validFactionCount(factions.length) || factions.some(({min, max}) => !validFactionSpawnRange(min, max))) return undefined
    if (factions.reduce((sum, range) => sum + range.max, 0) > AI_TERRAIN_SPAWN_CAPACITY) return undefined

    const available = spawnPositions()
    const spawns: AiTerrainSpawn[] = []
    const weapons = HUMANOID_BODY_FORM.weapons
    /* 每次生成随机旋转阵营初始方位，保持各阵营均匀分布 */
    const baseAngle = random() * Math.PI * 2
    for (const [faction, range] of factions.entries()) {
        const count = range.min + Math.floor(random() * (range.max - range.min + 1))
        if (count === 0) continue
        const angle = baseAngle + faction * 2 * Math.PI / factions.length
        const centerX = Math.cos(angle) * AI_TEAM_SPAWN_RADIUS
        const centerZ = Math.sin(angle) * AI_TEAM_SPAWN_RADIUS
        const distanceSq = ({x, z}: {x: number; z: number}): number => (x - centerX) ** 2 + (z - centerZ) ** 2
        available.sort((a, b) => distanceSq(a) - distanceSq(b))
        for (const [index, spot] of available.splice(0, count).entries()) {
            const unit = DEFAULT_UNITS[index % DEFAULT_UNITS.length]
            const mainHand = randomEquipment ? weapons[Math.floor(random() * weapons.length)].id : unit.weaponId
            spawns.push({
                ...spot,
                config: {
                    speed: AI_CHARACTER_SPEED,
                    jumpHeight: AI_CHARACTER_JUMP_HEIGHT,
                    scale: 1,
                    equipment: {
                        weapon: {main_hand: mainHand},
                        armor: randomEquipment ? rollParts(armorSlots, armor, random) : {},
                        limb: randomLimbs ? rollParts(limbSlots, limbs, random) : {},
                    },
                    tendency: {tendencyId: 'hostileExceptSelf'},
                    faction,
                    maxHealth: DEFAULT_CHARACTER_MAX_HEALTH,
                    combatStrategy: unit.strategy,
                    peaceStrategy: 'patrol',
                    originStrategy: unit.origin,
                    isPlayer: false,
                    navEnabled: true,
                },
            })
        }
    }
    return spawns
}
