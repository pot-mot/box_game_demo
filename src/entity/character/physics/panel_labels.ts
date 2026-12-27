import {translate, type StringLocaleKey} from '../../../i18n/index.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import type {TendencyId} from '../../../character/faction.ts'
import type {CharacterStateName} from '../../../character/state_machine/types.ts'
import type {CombatSubStrategy, PeaceSubStrategy, OriginSubStrategy} from '../../../character/ai_strategy/types.ts'
import type {AIContext, CombatState, PeaceState} from '../ai/types.ts'
import {weaponDisplayName} from '../../../character/weapon/catalog.ts'
import {SELECT_PALETTE} from '../appearance/constants.ts'

/* 角色列表行 / 状态 / 阵营徽标文案（无闭包状态：AI 上下文由调用方传入） */

/** 根据阵营取 badge 颜色 */
export const factionBadgeColor = (faction: number, isPlayer: boolean): string => {
    if (isPlayer) return '#ffaa00'
    const p = SELECT_PALETTE(faction)
    const r = (p.bodyColor >> 16) & 0xff
    const g = (p.bodyColor >> 8) & 0xff
    const b = p.bodyColor & 0xff
    return `rgb(${r},${g},${b})`
}

/** 角色 FSM 状态 → 本地化键 */
const CHARACTER_STATE_KEYS: Record<CharacterStateName, StringLocaleKey> = {
    idle: 'entity.state.idle',
    walking: 'entity.state.walking',
    sprinting: 'entity.state.sprinting',
    jumping: 'entity.state.jumping',
    falling: 'entity.state.falling',
    flying: 'entity.state.flying',
    fast_flying: 'entity.state.fast_flying',
    swimming: 'entity.state.swimming',
    fast_swimming: 'entity.state.fast_swimming',
    ascending: 'entity.state.ascending',
    fast_ascending: 'entity.state.fast_ascending',
    descending: 'entity.state.descending',
    fast_descending: 'entity.state.fast_descending',
    swim_jumping: 'entity.state.swim_jumping',
    floating: 'entity.state.floating',
    ladder_mount: 'entity.state.ladder_mount',
    ladder_climb: 'entity.state.ladder_climb',
    ladder_dismount: 'entity.state.ladder_dismount',
    attacking: 'entity.state.attacking',
    air_attacking: 'entity.state.air_attacking',
    swim_attacking: 'entity.state.swim_attacking',
    dying: 'entity.state.dying',
    rolling: 'entity.state.rolling',
    flinching: 'entity.state.flinching',
    interacting: 'entity.state.interacting',
    drinking: 'entity.state.drinking',
    knockdown: 'entity.state.knockdown',
    getting_up: 'entity.state.getting_up',
    blocking: 'entity.state.blocking',
    guard_broken: 'entity.state.guard_broken',
}

/** AI 战斗层状态 → 本地化键 */
const COMBAT_STATE_KEYS: Record<CombatState, StringLocaleKey> = {
    chase: 'entity.ai.combat.chase',
    approach: 'entity.ai.combat.approach',
    volley: 'entity.ai.combat.volley',
    kite: 'entity.ai.combat.kite',
    attack: 'entity.ai.combat.attack',
    flee: 'entity.ai.combat.flee',
    inactive: 'entity.ai.combat.inactive',
}

/** AI 和平层状态 → 本地化键 */
const PEACE_STATE_KEYS: Record<PeaceState, StringLocaleKey> = {
    patrol: 'entity.ai.peace.patrol',
    build: 'entity.ai.peace.build',
}

/** 列表行当前状态文本：角色 FSM 状态；AI 激活时追加 AI 双层 FSM（和平/战斗层:子状态）；死亡显示「已死亡」 */
export const stateLabelOf = (ch: CharacterEntity, ai?: AIContext): string => {
    if (ch.state.combat.isDead) return translate('entity.state.dead')
    const state = translate(CHARACTER_STATE_KEYS[ch.stateMachine.currentState])
    if (ai === undefined) return state
    return ai.activeFsm === 'combat'
        ? `${state}|${translate('entity.ai.combat')}:${translate(COMBAT_STATE_KEYS[ai.combatState])}`
        : `${state}|${translate('entity.ai.peace')}:${translate(PEACE_STATE_KEYS[ai.peaceState])}`
}

/** 攻击倾向 → 列表行文案键 */
const TENDENCY_LABEL_KEYS: Record<TendencyId, StringLocaleKey> = {
    hostileAll: 'character.tendency.hostile_all',
    hostileExceptSelf: 'character.tendency.hostile_except_self',
    hostileTo: 'character.tendency.hostile_to',
    hostileExcept: 'character.tendency.hostile_except',
    pacifist: 'character.tendency.pacifist',
}
/** 和平 / 战斗 / 原点策略 → 列表行文案键 */
const PEACE_STRATEGY_LABEL_KEYS: Record<PeaceSubStrategy, StringLocaleKey> = {
    patrol: 'character.peace.patrol',
    build: 'character.peace.build',
}
const COMBAT_STRATEGY_LABEL_KEYS: Record<CombatSubStrategy, StringLocaleKey> = {
    tactical: 'character.combat.tactical',
    aggressive: 'character.combat.aggressive',
    cowardly: 'character.combat.cowardly',
}
const ORIGIN_STRATEGY_LABEL_KEYS: Record<OriginSubStrategy, StringLocaleKey> = {
    resident: 'character.origin.resident',
    fighter: 'character.origin.fighter',
    hunter: 'character.origin.hunter',
    roamer: 'character.origin.roamer',
}

/** 单条角色列表行文本（武器名 / 倾向 / 三层 AI 策略；语言切换后由 element_list 按需重算） */
export const characterRowText = (ch: CharacterEntity, ai: AIContext | undefined): string => {
    const playerPrefix = ch.state.identity.isPlayer ? translate('entity.player_prefix') : ''
    const weapon = ch.state.combat.weapon
    const weaponName = weaponDisplayName(weapon)
    const tendency = translate(TENDENCY_LABEL_KEYS[ch.state.combat.tendencyConfig.tendencyId])
    const peace = translate(PEACE_STRATEGY_LABEL_KEYS[ch.state.ai.peaceStrategy])
    const combat = translate(COMBAT_STRATEGY_LABEL_KEYS[ch.state.ai.combatStrategy])
    const origin = translate(ORIGIN_STRATEGY_LABEL_KEYS[ch.state.ai.originStrategy])
    return `${playerPrefix}#${ch.state.identity.id}  HP:${ch.state.combat.health}/${ch.state.combat.maxHealth}  ${weaponName}  ${tendency} | ${peace} | ${combat} | ${origin}  [${stateLabelOf(ch, ai)}]`
}
