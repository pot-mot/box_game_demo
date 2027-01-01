import {DEFAULT_JUMP_HEIGHT} from '../character/state_machine/constants.ts'
import {DEFAULT_CHARACTER_MAX_HEALTH} from '../character/combat/constants.ts'
import type {CharacterAddConfig} from '../composition/diorama/types.ts'

/** 跨场景集成测试共用的带装备玩家。 */
export const TEST_PLAYER_CONFIG: CharacterAddConfig = {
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
