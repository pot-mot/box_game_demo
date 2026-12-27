import {DEFAULT_JUMP_HEIGHT} from '../../../../character/state_machine/constants.ts'
import {DEFAULT_CHARACTER_MAX_HEALTH} from '../../../../character/combat/constants.ts'
import type {CharacterAddConfig, DioramaSizeBounds} from '../../types.ts'

/** 类史东薇尔城三轴尺寸限制（1 格 = 1 米） */
export const STORMVEIL_SIZE_BOUNDS: DioramaSizeBounds = {
    min: {sizeX: 64, sizeY: 36, sizeZ: 64},
    defaultSize: {sizeX: 112, sizeY: 56, sizeZ: 128},
    max: {sizeX: 176, sizeY: 80, sizeZ: 176},
}

/** 玩家开箱即玩初始角色配置 */
export const STORMVEIL_PLAYER_CONFIG: CharacterAddConfig = {
    speed: 4.5,
    jumpHeight: DEFAULT_JUMP_HEIGHT,
    scale: 1,
    bodyFormId: 'humanoid',
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 1,
    maxHealth: DEFAULT_CHARACTER_MAX_HEALTH,
    defense: {physical: 2, magic: 1},
    equipment: {
        limb: {},
        weapon: {main_hand: 'long_sword', off_hand: 'shield_medium'},
        armor: {head: 'iron_helmet', chest: 'leather_armor', legs: 'iron_greaves'},
    },
    isPlayer: true,
    navEnabled: false,
    aiEnabled: false,
}

/** 守城士兵（巡逻 / 伏击） */
export const stormveilGuardConfig = (strategy: 'tactical' | 'aggressive' = 'tactical'): CharacterAddConfig => ({
    speed: 3.4,
    jumpHeight: DEFAULT_JUMP_HEIGHT,
    scale: 1,
    bodyFormId: 'humanoid',
    peaceStrategy: 'patrol',
    combatStrategy: strategy,
    originStrategy: 'resident',
    chaseLeashRadius: 16,
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 2,
    maxHealth: DEFAULT_CHARACTER_MAX_HEALTH,
    equipment: {
        limb: {},
        weapon: {main_hand: 'spear', off_hand: 'shield_small'},
        armor: {head: 'iron_helmet', chest: 'leather_armor'},
    },
    isPlayer: false,
    navEnabled: true,
    aiEnabled: true,
})

/** 城墙 / 屋顶远程弩手 */
export const stormveilSniperConfig = (): CharacterAddConfig => ({
    speed: 3.0,
    jumpHeight: DEFAULT_JUMP_HEIGHT,
    scale: 1,
    bodyFormId: 'humanoid',
    peaceStrategy: 'patrol',
    combatStrategy: 'tactical',
    originStrategy: 'resident',
    chaseLeashRadius: 12,
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 2,
    maxHealth: DEFAULT_CHARACTER_MAX_HEALTH,
    equipment: {
        limb: {},
        weapon: {main_hand: 'crossbow'},
        armor: {head: 'cloth_cap', chest: 'leather_armor'},
    },
    isPlayer: false,
    navEnabled: true,
    aiEnabled: true,
})

/** 持钥匙精英骑士（击杀必掉指定钥匙） */
export const stormveilKeyGuardConfig = (keyDefId: string): CharacterAddConfig => ({
    speed: 3.6,
    jumpHeight: 1.9,
    scale: 1.12,
    bodyFormId: 'humanoid',
    peaceStrategy: 'patrol',
    combatStrategy: 'aggressive',
    originStrategy: 'resident',
    chaseLeashRadius: 18,
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 2,
    maxHealth: 150,
    defense: {physical: 4, magic: 2},
    equipment: {
        limb: {},
        weapon: {main_hand: 'heavy_sword'},
        armor: {head: 'iron_helmet', chest: 'iron_plate', arms: 'iron_bracers', legs: 'iron_greaves'},
    },
    drops: [
        {defId: keyDefId, count: 1},
        {defId: 'consumable_flask', count: 2},
    ],
    isPlayer: false,
    navEnabled: true,
    aiEnabled: true,
})

/** 王座主殿 Boss（击败必掉王座密道钥匙，开启后山地下出口） */
export const stormveilBossConfig = (): CharacterAddConfig => ({
    speed: 3.8,
    jumpHeight: 2.0,
    scale: 1.35,
    bodyFormId: 'humanoid',
    peaceStrategy: 'patrol',
    combatStrategy: 'aggressive',
    originStrategy: 'resident',
    chaseLeashRadius: 24,
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 2,
    maxHealth: 360,
    defense: {physical: 6, magic: 4},
    baseAttack: {physical: 6, magic: 0},
    poiseMax: 90,
    equipment: {
        limb: {},
        weapon: {main_hand: 'dual_axe', off_hand: 'war_hammer'},
        armor: {head: 'iron_helmet', chest: 'iron_plate', arms: 'battle_bracers', legs: 'iron_greaves'},
    },
    drops: [
        {defId: 'key_stormveil_undercroft', count: 1},
        {defId: 'consumable_flask_large', count: 3},
    ],
    isPlayer: false,
    navEnabled: true,
    aiEnabled: true,
})
