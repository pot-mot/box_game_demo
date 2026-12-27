/** 状态机状态名（仅名称，不包含任何运行时数据；数据统一存于 `CharacterState`） */
export const CHARACTER_STATES = ['idle', 'walking', 'sprinting', 'jumping', 'falling', 'flying', 'fast_flying', 'swimming', 'fast_swimming', 'floating', 'ascending', 'fast_ascending', 'descending', 'fast_descending', 'swim_jumping', 'ladder_mount', 'ladder_climb', 'ladder_dismount', 'attacking', 'air_attacking', 'swim_attacking', 'dying', 'rolling', 'flinching', 'interacting', 'drinking', 'knockdown', 'getting_up', 'blocking', 'guard_broken'] as const
export type CharacterStateName = typeof CHARACTER_STATES[number]

/** 攻击态（由攻击 clip / 段驱动，不属于基础状态采样器） */
export const ATTACK_STATES = ['attacking', 'air_attacking', 'swim_attacking'] as const satisfies readonly CharacterStateName[]
export type AttackState = typeof ATTACK_STATES[number]

const ATTACK_STATE_SET: ReadonlySet<CharacterStateName> = new Set(ATTACK_STATES)

export const isAttackState = (state: CharacterStateName): state is AttackState =>
    ATTACK_STATE_SET.has(state)

/** 由基础姿态采样器驱动的状态 */
export type BaseClipState = Exclude<CharacterStateName, AttackState>

export const BASE_CLIP_STATES: readonly BaseClipState[] =
    CHARACTER_STATES.filter((state): state is BaseClipState => !isAttackState(state))

export const WATER_MOVEMENT_STATES = [
    'floating', 'swimming', 'fast_swimming', 'ascending', 'fast_ascending', 'descending', 'fast_descending', 'swim_jumping',
] as const satisfies readonly BaseClipState[]
export type WaterMovementState = typeof WATER_MOVEMENT_STATES[number]
const WATER_MOVEMENTS: ReadonlySet<CharacterStateName> = new Set(WATER_MOVEMENT_STATES)
export const isWaterMovement = (state: CharacterStateName): state is WaterMovementState => WATER_MOVEMENTS.has(state)
export const isFastWaterMovement = (state: CharacterStateName): boolean =>
    state === 'fast_swimming' || state === 'fast_ascending' || state === 'fast_descending'
export const isHorizontalSwim = (state: CharacterStateName): boolean => state === 'swimming' || state === 'fast_swimming'
export const isFlight = (state: CharacterStateName): state is 'flying' | 'fast_flying' =>
    state === 'flying' || state === 'fast_flying'
