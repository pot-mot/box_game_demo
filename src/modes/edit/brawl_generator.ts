import {DEFAULT_CHARACTER_MAX_HEALTH} from '../../character/combat/constants.ts'
import {DEFAULT_JUMP_HEIGHT} from '../../character/state_machine/constants.ts'
import {
    BRAWL_DEFAULT_FACTION_COUNT, BRAWL_DEFAULT_FACTION_SIZE, BRAWL_DEFAULT_SCALE, BRAWL_DEFAULT_SPACING,
    BRAWL_DEFAULT_SPEED, BRAWL_SPAWN_CAPACITY, BRAWL_TEAM_RADIUS, BRAWL_UNITS,
} from './constants.ts'
import {BODY_FORM_IDS, bodyFormOf} from '../../entity/character/body_form/index.ts'
import type {CharacterSaveConfig} from '../../save_load/types.ts'

export interface FactionSpawnRange {
    readonly min: number
    readonly max: number
}

export interface BrawlGenerationConfig {
    readonly factions: readonly FactionSpawnRange[]
    readonly randomEquipment: boolean
    readonly randomLimbs: boolean
    readonly randomBodyForm: boolean
}

export const DEFAULT_BRAWL_FACTION_RANGE: FactionSpawnRange = {
    min: BRAWL_DEFAULT_FACTION_SIZE,
    max: BRAWL_DEFAULT_FACTION_SIZE,
}

export const DEFAULT_BRAWL_GENERATION: BrawlGenerationConfig = {
    factions: Array.from({length: BRAWL_DEFAULT_FACTION_COUNT}, () => DEFAULT_BRAWL_FACTION_RANGE),
    randomEquipment: true,
    randomLimbs: true,
    randomBodyForm: false,
}

export const validBrawlCount = (count: number | string): count is number =>
    typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 && count <= BRAWL_SPAWN_CAPACITY

export const validBrawlRange = (min: number | string, max: number | string): boolean =>
    validBrawlCount(min) && validBrawlCount(max) && min <= max

export interface BrawlSpawnEntry {
    readonly x: number
    readonly y: number
    readonly z: number
    readonly config: CharacterSaveConfig
}

/** 每个适用槽位独立抽取，空槽也是候选。 */
const rollParts = (
    slots: readonly {readonly bodyPart: string}[],
    pieces: readonly {readonly slot: string; readonly id: string}[],
    random: () => number,
): Record<string, string> => {
    const loadout: Record<string, string> = {}
    for (const slot of slots) {
        const options = pieces.filter(piece => piece.slot === slot.bodyPart)
        if (options.length === 0) continue
        const piece = options[Math.floor(random() * (options.length + 1))]
        if (piece !== undefined) loadout[slot.bodyPart] = piece.id
    }
    return loadout
}

/** 围绕给定中心点生成随机阵营角色（支持随机体型 / 装备 / 肢体）。 */
export const planBrawlSpawns = (
    generation: BrawlGenerationConfig,
    originX: number,
    originY: number,
    originZ: number,
    random: () => number = Math.random,
): readonly BrawlSpawnEntry[] | undefined => {
    const {factions, randomEquipment, randomLimbs, randomBodyForm} = generation
    if (!validBrawlCount(factions.length) || factions.some(({min, max}) => !validBrawlRange(min, max))) return undefined
    if (factions.reduce((sum, range) => sum + range.max, 0) > BRAWL_SPAWN_CAPACITY) return undefined

    const spawns: BrawlSpawnEntry[] = []
    const baseAngle = random() * Math.PI * 2
    for (const [faction, range] of factions.entries()) {
        const count = range.min + Math.floor(random() * (range.max - range.min + 1))
        if (count === 0) continue
        const angle = baseAngle + faction * 2 * Math.PI / Math.max(1, factions.length)
        const centerX = originX + Math.cos(angle) * BRAWL_TEAM_RADIUS
        const centerZ = originZ + Math.sin(angle) * BRAWL_TEAM_RADIUS
        const cols = Math.max(1, Math.ceil(Math.sqrt(count)))
        for (let i = 0; i < count; i++) {
            const row = Math.floor(i / cols)
            const col = i % cols
            const x = centerX + (col - (cols - 1) / 2) * BRAWL_DEFAULT_SPACING
            const z = centerZ + (row - (Math.ceil(count / cols) - 1) / 2) * BRAWL_DEFAULT_SPACING
            const unit = BRAWL_UNITS[i % BRAWL_UNITS.length]
            const bodyFormId = randomBodyForm
                ? BODY_FORM_IDS[Math.floor(random() * BODY_FORM_IDS.length)]
                : 'humanoid'
            const form = bodyFormOf(bodyFormId)
            const weapon: Record<string, string> = {...form.defaultWeaponLoadout}
            if (randomEquipment) {
                for (const slot of form.equipSlots) {
                    if (slot.kind !== 'weapon') continue
                    const candidates = form.weapons.filter(entry => entry.equipBodyParts.includes(slot.bodyPart))
                    if (candidates.length) weapon[slot.bodyPart] = candidates[Math.floor(random() * candidates.length)].id
                }
            }
            const armorSlots = form.equipSlots.filter(slot => slot.kind === 'armor')
            const limbSlots = form.equipSlots.filter(slot => slot.kind === 'limb')
            const armorPieces = form.armorPieces ?? []
            const limbPieces = form.limbPieces ?? []
            spawns.push({
                x,
                y: originY,
                z,
                config: {
                    bodyFormId,
                    speed: BRAWL_DEFAULT_SPEED,
                    jumpHeight: DEFAULT_JUMP_HEIGHT,
                    scale: BRAWL_DEFAULT_SCALE,
                    equipment: {
                        weapon,
                        armor: randomEquipment ? rollParts(armorSlots, armorPieces, random) : {},
                        limb: randomLimbs ? rollParts(limbSlots, limbPieces, random) : {},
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
