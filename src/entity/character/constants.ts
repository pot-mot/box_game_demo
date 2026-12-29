import {movementDefaults} from '../../character/movement.ts'
import {DEFAULT_JUMP_HEIGHT} from '../../character/state_machine/constants.ts'
/** 角色配置默认值（供 schema .default() 引用） */
export const CHARACTER_CONFIG_DEFAULTS = {
    ...movementDefaults(),
    jumpHeight: DEFAULT_JUMP_HEIGHT,
    scale: 1,
}

export const CHARACTER_COLLISION_GROUP = 1
export const CHARACTER_COLLISION_MASK = -1
