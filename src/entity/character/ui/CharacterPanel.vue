<script setup lang="ts">
import {DEFAULT_JUMP_HEIGHT} from '../../../character/state_machine/constants.ts'
import {DEFAULT_AI_MELEE_PAUSE, DEFAULT_AI_RESUME_RATIO} from '../../../character/ai_strategy/constants.ts'
import {computed, onMounted, ref, watch, type Ref} from 'vue'
import type {CharacterEntitySystem} from '../physics/world.ts'
import type {CharacterConfig, CharacterEntity} from '../../../character/types.ts'
import type {AttackConfig} from '../../../character/archetypes.ts'
import type {TendencyConfig, TendencyId} from '../../../character/faction.ts'
import type {WeaponConfig} from '../../../character/weapon/catalog.ts'
import {findWeaponLike, weaponDisplayName} from '../../../character/weapon/catalog.ts'
import {createWeaponRuntime, type WeaponRuntime} from '../../../character/weapon/weapon_runtime.ts'
import {resolveAttackModules} from '../../../character/combat/attack_modules.ts'
import {sheathedFallbackForPlan} from '../physics/equipment_runtime.ts'
import {HANDEDNESS, HANDEDNESS_LABELS, isHandedness} from '../../../character/handedness.ts'
import {segmentDisplayName} from '../../../character/weapon/attack_chain.ts'
import {equipBodyPartLabelKey} from '../../../character/equipment/types.ts'
import {
    armorPiecesOfSlot,
    attackTermsOf,
    defenseTermsOf,
    findArmorPreset,
    findLimbPreset,
    limbPiecesOfSlot,
    moveSpeedTermsOf,
    pieceAllowedForBodyForm,
    poiseTermsOf,
    resolveArmorLoadout,
    resolveLimbLoadout,
    staminaDrainTermsOf,
    staminaEntryTermsOf,
    staminaRegenTermsOf,
    type StatTerm,
} from '../../../character/armor/catalog.ts'
import type {ArmorLoadout, ArmorPieceConfig, LimbLoadout, LimbPieceConfig} from '../../../character/armor/types.ts'
import type {DefenseProfile} from '../../../character/combat/defense.ts'
import type {DamageType, DamageTypeProfile} from '../../../character/combat/damage_type.ts'
import {DAMAGE_TYPE_LABELS} from '../../../character/combat/damage_type.ts'
import {
    isCombatSubStrategy,
    isOriginSubStrategy,
    isPeaceSubStrategy,
    type BoxSpawnEntry,
} from '../../../character/ai_strategy/types.ts'
import {isBoxPresetId} from '../../../types/boxPreset.ts'
import type {LockPointConfig} from '../../../character/lock_point.ts'
import {resolveStaminaConfig} from '../../../character/stamina/runtime.ts'
import {
    DEFAULT_STAMINA_DRAIN_PER_SEC,
    DEFAULT_STAMINA_ENTRY_COST,
    DEFAULT_STAMINA_MAX,
    DEFAULT_STAMINA_REGEN_DELAY,
    DEFAULT_STAMINA_REGEN_PER_SEC,
} from '../../../character/stamina/constants.ts'
import type {StaminaConfig, StaminaDrainState, StaminaEntryAction} from '../../../character/stamina/types.ts'
import {movementDefaults} from '../../../character/movement.ts'
import {BODY_FORM_IDS, BODY_FORMS, bodyFormOf, type BodyForm} from '../body_form/index.ts'
import {humanoidBodyStateOf} from '../body_form/humanoid/state/body_state.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'
import EntityPanelShell from '../../../ui/components/EntityPanelShell.vue'
import Section from '../../../ui/components/Section.vue'
import NumberField from '../../../ui/components/NumberField.vue'
import ActionRow from '../../../ui/components/ActionRow.vue'
import StatFormulaRow from './StatFormulaRow.vue'
import AttackFieldsGroup from './AttackFieldsGroup.vue'
import LockPointsSection from './LockPointsSection.vue'
import AiStrategySection, {type AiFormModel} from './AiStrategySection.vue'
import {
    attackConfigFromFields,
    buildWeaponOptionGroups,
    createDefaultAttackFields,
    describeArmorPiece,
    describeWeapon,
    EQUIP_ROWS,
    equipmentLabelKey,
    fillAttackFieldsFromRuntime,
    fillAttackFieldsFromWeapon,
    formatNumber,
    primarySlotOf,
    rangedModeTags,
    TENDENCY_OPTIONS,
    type LockPointEditRow,
} from './helpers.ts'

const props = defineProps<{
    readonly ctx: Omit<CharacterEntitySystem, 'panel'>
    readonly liveTick: Ref<number>
}>()

const {locale, t} = useI18n()

const rootRef = ref<HTMLElement | null>(null)

/* 动态字段（逐帧刷新；编辑后标记为待应用） */
type DynamicKey = 'posX' | 'posY' | 'posZ' | 'facingDeg' | 'curHP' | 'curPoise' | 'curStamina'
const dirtyDynamic = new Set<DynamicKey>()
const markDirty = (key: DynamicKey): void => { dirtyDynamic.add(key) }

const posX = ref('0')
const posY = ref('0')
const posZ = ref('0')
const facingDeg = ref('0')

const bodyFormId = ref<string>(bodyFormOf(undefined).id)
const flightEnabled = ref(false)
const handedness = ref('right')

const faction = ref('0')
const tendencyId = ref<TendencyId>('hostileExceptSelf')
const targetFactions = ref('')

const mainWeaponId = ref('')
const offhandWeaponId = ref('')
const attackModuleId = ref('')
const extraWeapons = ref<Record<string, string>>({})

const mainAttackFields = ref(createDefaultAttackFields())
const offhandAttackFields = ref(createDefaultAttackFields())

const armorSelections = ref<Record<string, string>>({})
const limbSelections = ref<Record<string, string>>({})

/* 属性 / 韧性 / 体力 */
const curHP = ref('15')
const maxHP = ref('15')
const baseAtkPhys = ref('0')
const baseAtkMagic = ref('0')
const baseDefPhys = ref('0')
const baseDefMagic = ref('0')
const speed = ref(String(movementDefaults().speed))
const sprintSpeed = ref(String(movementDefaults().sprintSpeed))
const jumpH = ref(String(DEFAULT_JUMP_HEIGHT))
const scale = ref('1')

const curPoise = ref('20')
const poiseMax = ref('20')
const poiseRegenDelay = ref('1')
const poiseRegenRate = ref('8')
const knockdownDuration = ref('1.4')
const getUpDuration = ref('1.2')

const curStamina = ref('20')
const staminaMax = ref('20')
const staminaRegenRate = ref('2')
const staminaRegenDelay = ref('0.5')
const staminaDrain = ref<Record<StaminaDrainState, string>>({
    sprinting: '0.2',
    flying: '0.2',
    blocking: '0.2',
})
const staminaEntry = ref<Record<StaminaEntryAction, string>>({
    attack: '0.5',
    roll: '0.5',
    jump: '0.5',
})

const STAMINA_DRAIN_ROWS: ReadonlyArray<{readonly key: StaminaDrainState; readonly labelKey: StringLocaleKey}> = [
    {key: 'sprinting', labelKey: 'character.stamina_drain_sprinting'},
    {key: 'flying', labelKey: 'character.stamina_drain_flying'},
    {key: 'blocking', labelKey: 'character.stamina_drain_blocking'},
]

const STAMINA_ENTRY_ROWS: ReadonlyArray<{readonly key: StaminaEntryAction; readonly labelKey: StringLocaleKey}> = [
    {key: 'attack', labelKey: 'character.stamina_entry_attack'},
    {key: 'roll', labelKey: 'character.stamina_entry_roll'},
    {key: 'jump', labelKey: 'character.stamina_entry_jump'},
]

const lockPoints = ref<LockPointEditRow[]>([])

const aiModel = ref<AiFormModel>({
    isPlayer: false,
    peaceStrategy: 'patrol',
    combatStrategy: 'tactical',
    originStrategy: 'resident',
    originInterval: '20',
    chaseRadius: '20',
    aiBlockDuration: '0.4',
    aiBlockCooldown: '1.2',
    aiMeleePause: String(DEFAULT_AI_MELEE_PAUSE),
    aiResumePercent: String(DEFAULT_AI_RESUME_RATIO * 100),
    navEnabled: true,
    aiDisabled: false,
    buildInterval: '3',
    boxTypes: [],
})

const originCoordsText = ref('')
const activeSegmentLabel = ref('')

const getSelected = (): CharacterEntity | undefined => {
    const id = props.ctx.getSelectedId()
    if (id === undefined) return undefined
    return props.ctx.getAll().find(c => c.state.identity.id === id)
}

const currentForm = computed<BodyForm>(() => bodyFormOf(bodyFormId.value))
const primarySlot = computed(() => primarySlotOf(currentForm.value))
const hasOffhandSlot = computed(() =>
    currentForm.value.equipSlots.some(slot => slot.kind === 'weapon' && slot.bodyPart === 'off_hand'),
)

const mainWeapon = computed<WeaponConfig | undefined>(() =>
    mainWeaponId.value.length > 0 ? findWeaponLike(mainWeaponId.value) : undefined,
)
const offhandWeapon = computed<WeaponConfig | undefined>(() =>
    offhandWeaponId.value.length > 0 ? findWeaponLike(offhandWeaponId.value) : undefined,
)
const offhandDisabled = computed(() => mainWeapon.value !== undefined && mainWeapon.value.type === 'ranged')

const mainWeaponGroups = computed(() => {
    void locale.value
    return buildWeaponOptionGroups(currentForm.value, primarySlot.value)
})

const offhandWeaponGroups = computed(() => {
    void locale.value
    return buildWeaponOptionGroups(currentForm.value, 'off_hand')
})

const extraWeaponSlots = computed(() => {
    const form = currentForm.value
    const primary = primarySlot.value
    return form.equipSlots
        .filter(slot => slot.kind === 'weapon' && slot.bodyPart !== primary && slot.bodyPart !== 'off_hand')
        .map(slot => ({
            bodyPart: slot.bodyPart,
            labelKey: slot.nameKey ?? equipBodyPartLabelKey(slot.bodyPart),
            groups: buildWeaponOptionGroups(form, slot.bodyPart),
        }))
})

/** 按面板当前选中的全部武器槽解析可用攻击模组 */
const availableModules = computed(() => {
    void locale.value
    const form = currentForm.value
    const slots = new Map<string, WeaponRuntime>()
    const pSlot = primarySlotOf(form)
    if (pSlot !== undefined && mainWeaponId.value.length > 0) {
        slots.set(pSlot, createWeaponRuntime(mainWeaponId.value))
    }
    if (hasOffhandSlot.value && offhandWeaponId.value.length > 0) {
        slots.set('off_hand', createWeaponRuntime(offhandWeaponId.value))
    }
    for (const slot of extraWeaponSlots.value) {
        const wId = extraWeapons.value[slot.bodyPart]
        if (wId !== undefined && wId.length > 0) slots.set(slot.bodyPart, createWeaponRuntime(wId))
    }
    return resolveAttackModules(slots, 'off_hand', sheathedFallbackForPlan(form))
})

const moduleOptions = computed(() =>
    [...availableModules.value.entries()].map(([id, mod]) => ({
        id,
        label: t(mod.def.nameKey),
    })),
)

const syncAttackModuleSelection = (): void => {
    const modules = availableModules.value
    const sel = getSelected()
    const runtimeModule = sel?.state.combat.attackModule
    if (modules.has(attackModuleId.value)) return
    if (runtimeModule !== undefined && modules.has(runtimeModule)) {
        attackModuleId.value = runtimeModule
        return
    }
    attackModuleId.value = modules.keys().next().value ?? ''
}

const weaponTagText = computed(() => {
    void locale.value
    const weapon = mainWeapon.value
    if (weapon === undefined) return ''
    const damageTypeLabel = `  ·  ${t(DAMAGE_TYPE_LABELS[weapon.damageType])}`
    const name = weaponDisplayName(weapon)
    return weapon.type === 'ranged'
        ? [name, ...rangedModeTags(weapon)].join('  ') + damageTypeLabel
        : name + damageTypeLabel
})

/* 护甲 / 肢体行与可见性 */
const visibleEquipRows = computed(() => {
    void locale.value
    const form = currentForm.value
    const slots = form.equipSlots
    return EQUIP_ROWS.map(({armor, limb}) => {
        const hasArmor = slots.some(slot => slot.kind === 'armor' && slot.bodyPart === armor)
        const hasLimb = slots.some(slot => slot.kind === 'limb' && slot.bodyPart === limb)
        return {
            armor,
            limb,
            hasArmor,
            hasLimb,
            armorLabelKey: equipmentLabelKey('armor', armor),
            limbLabelKey: equipmentLabelKey('limb', limb),
            armorPieces: armorPiecesOfSlot(armor, form.id),
            limbPieces: limbPiecesOfSlot(limb, form.id),
        }
    }).filter(row => row.hasArmor || row.hasLimb)
})

const armorPieceForForm = (form: BodyForm, slot: string, id: string | undefined): ArmorPieceConfig | undefined => {
    if (!form.equipSlots.some(candidate => candidate.kind === 'armor' && candidate.bodyPart === slot)) return undefined
    const piece = findArmorPreset(id)
    return piece !== undefined && piece.slot === slot && pieceAllowedForBodyForm(piece, form.id) ? piece : undefined
}

const limbPieceForForm = (form: BodyForm, slot: string, id: string | undefined): LimbPieceConfig | undefined => {
    if (!form.equipSlots.some(candidate => candidate.kind === 'limb' && candidate.bodyPart === slot)) return undefined
    const piece = findLimbPreset(id)
    return piece !== undefined && piece.slot === slot && pieceAllowedForBodyForm(piece, form.id) ? piece : undefined
}

const readArmorLoadout = (form: BodyForm): ArmorLoadout => {
    const loadout: Record<string, string> = {}
    for (const {armor} of EQUIP_ROWS) {
        const piece = armorPieceForForm(form, armor, armorSelections.value[armor])
        if (piece !== undefined) loadout[armor] = piece.id
    }
    return loadout
}

const readLimbLoadout = (form: BodyForm): LimbLoadout => {
    const loadout: Record<string, string> = {}
    for (const {limb} of EQUIP_ROWS) {
        const piece = limbPieceForForm(form, limb, limbSelections.value[limb])
        if (piece !== undefined) loadout[limb] = piece.id
    }
    return loadout
}

const resolvedArmor = computed(() => {
    void locale.value
    return resolveArmorLoadout(readArmorLoadout(currentForm.value))
})

const resolvedLimb = computed(() => {
    void locale.value
    return resolveLimbLoadout(readLimbLoadout(currentForm.value))
})

const weaponAttackTerms = (category: DamageType): StatTerm[] => {
    const w = mainWeapon.value
    if (w === undefined || w.damageType !== category || w.damage <= 0) return []
    return [{name: weaponDisplayName(w), value: w.damage}]
}

const weaponStaminaTerms = (valueOf: (weapon: WeaponConfig) => number | undefined): StatTerm[] => {
    const terms: StatTerm[] = []
    for (const w of [mainWeapon.value, offhandWeapon.value]) {
        if (w === undefined) continue
        const value = valueOf(w)
        if (value !== undefined && value !== 1) terms.push({name: weaponDisplayName(w), value})
    }
    return terms
}

const atkPhysAddends = computed(() => [...weaponAttackTerms('physical'), ...attackTermsOf('physical', resolvedArmor.value, resolvedLimb.value)])
const atkMagicAddends = computed(() => [...weaponAttackTerms('magic'), ...attackTermsOf('magic', resolvedArmor.value, resolvedLimb.value)])
const defPhysAddends = computed(() => defenseTermsOf('physical', resolvedArmor.value, resolvedLimb.value))
const defMagicAddends = computed(() => defenseTermsOf('magic', resolvedArmor.value, resolvedLimb.value))
const moveSpeedMultipliers = computed(() => moveSpeedTermsOf(resolvedArmor.value, resolvedLimb.value))
const poiseAddends = computed(() => poiseTermsOf(resolvedArmor.value, resolvedLimb.value))
const staminaRegenMultipliers = computed(() => [
    ...weaponStaminaTerms(w => w.stamina?.regen),
    ...staminaRegenTermsOf(resolvedArmor.value, resolvedLimb.value),
])

const staminaDrainMultipliers = (key: StaminaDrainState): StatTerm[] => [
    ...weaponStaminaTerms(w => w.stamina?.drain?.[key]),
    ...staminaDrainTermsOf(key, resolvedArmor.value, resolvedLimb.value),
]

const staminaEntryMultipliers = (key: StaminaEntryAction): StatTerm[] => [
    ...weaponStaminaTerms(w => w.stamina?.entry?.[key]),
    ...staminaEntryTermsOf(key, resolvedArmor.value, resolvedLimb.value),
]

const needsTargetFactions = computed(() => tendencyId.value === 'hostileTo' || tendencyId.value === 'hostileExcept')

const onMainWeaponChange = (): void => {
    if (mainWeaponId.value.length > 0) fillAttackFieldsFromWeapon(mainWeaponId.value, mainAttackFields.value)
    syncAttackModuleSelection()
}

const onOffhandWeaponChange = (): void => {
    if (offhandWeaponId.value.length > 0) fillAttackFieldsFromWeapon(offhandWeaponId.value, offhandAttackFields.value)
    syncAttackModuleSelection()
}

const onBodyFormChange = (): void => {
    const form = currentForm.value
    const defaults = movementDefaults(form.id)
    speed.value = String(defaults.speed)
    sprintSpeed.value = String(defaults.sprintSpeed)
    const pSlot = primarySlotOf(form)
    mainWeaponId.value = (pSlot !== undefined ? form.defaultWeaponLoadout[pSlot] : undefined) ?? ''
    offhandWeaponId.value = form.defaultWeaponLoadout.off_hand ?? ''
    for (const slot of extraWeaponSlots.value) {
        extraWeapons.value[slot.bodyPart] = form.defaultWeaponLoadout[slot.bodyPart] ?? ''
    }
    if (mainWeaponId.value.length > 0) fillAttackFieldsFromWeapon(mainWeaponId.value, mainAttackFields.value)
    if (offhandWeaponId.value.length > 0) fillAttackFieldsFromWeapon(offhandWeaponId.value, offhandAttackFields.value)
    syncAttackModuleSelection()
}

const refreshOriginAndSegment = (sel: CharacterEntity | undefined): void => {
    if (sel === undefined) {
        originCoordsText.value = ''
        activeSegmentLabel.value = ''
        return
    }
    const origin = props.ctx.getOrigin?.(sel.state.identity.id)
    originCoordsText.value = origin !== undefined
        ? `${t('character.origin.current')}: (${origin.x.toFixed(2)}, ${origin.y.toFixed(2)}, ${origin.z.toFixed(2)})`
        : ''
    const wName = weaponDisplayName(sel.state.combat.weapon)
    const seg = sel.state.combat.activeSegment
    activeSegmentLabel.value = seg === undefined
        ? `${wName} · ${t('character.idle')}`
        : `${wName} · ${segmentDisplayName(seg)}`
}

const refreshLiveValues = (): void => {
    const sel = getSelected()
    if (sel === undefined) {
        refreshOriginAndSegment(undefined)
        return
    }
    const focused = rootRef.value?.contains(document.activeElement) === true
    if (!focused) {
        if (!dirtyDynamic.has('posX')) posX.value = sel.mesh.position.x.toFixed(2)
        if (!dirtyDynamic.has('posY')) posY.value = sel.mesh.position.y.toFixed(2)
        if (!dirtyDynamic.has('posZ')) posZ.value = sel.mesh.position.z.toFixed(2)
        if (!dirtyDynamic.has('facingDeg')) facingDeg.value = String(Math.round(props.ctx.getFacing?.(sel.state.identity.id) ?? 0))
        if (!dirtyDynamic.has('curHP')) curHP.value = formatNumber(sel.state.combat.health)
        if (!dirtyDynamic.has('curPoise')) curPoise.value = formatNumber(sel.state.combat.poise)
        if (!dirtyDynamic.has('curStamina')) curStamina.value = formatNumber(sel.state.stamina.current)
    }
    refreshOriginAndSegment(sel)
}

const echoEquipSelections = (entity: CharacterEntity, form: BodyForm): void => {
    for (const {armor} of EQUIP_ROWS) {
        armorSelections.value[armor] = armorPieceForForm(form, armor, entity.state.combat.equipment.armor[armor])?.id ?? ''
    }
    for (const {limb} of EQUIP_ROWS) {
        limbSelections.value[limb] = limbPieceForForm(form, limb, entity.state.combat.equipment.limb[limb])?.id ?? ''
    }
}

const refreshFullConfig = (): void => {
    const sel = getSelected()
    if (sel === undefined) return
    dirtyDynamic.clear()

    posX.value = sel.mesh.position.x.toFixed(2)
    posY.value = sel.mesh.position.y.toFixed(2)
    posZ.value = sel.mesh.position.z.toFixed(2)
    facingDeg.value = String(Math.round(props.ctx.getFacing?.(sel.state.identity.id) ?? 0))

    speed.value = String(sel.state.config.speed)
    sprintSpeed.value = String(sel.state.config.sprintSpeed ?? movementDefaults(sel.state.config.bodyFormId).sprintSpeed)
    jumpH.value = String(sel.state.config.jumpHeight)
    scale.value = String(sel.state.config.scale)
    const form = bodyFormOf(sel.state.config.bodyFormId)
    bodyFormId.value = form.id
    handedness.value = humanoidBodyStateOf(sel.state.bodyState).handedness
    flightEnabled.value = sel.state.config.flightEnabled === true

    maxHP.value = String(sel.state.combat.maxHealth)
    curHP.value = String(sel.state.combat.health)
    faction.value = String(sel.state.combat.faction)
    tendencyId.value = sel.state.combat.tendencyConfig.tendencyId
    targetFactions.value = sel.state.combat.tendencyConfig.targetFactions?.join(',') ?? ''

    const pSlot = primarySlotOf(form)
    mainWeaponId.value = (pSlot !== undefined ? sel.state.combat.equipment.weapon[pSlot] : undefined) ?? ''
    fillAttackFieldsFromRuntime(sel.state.combat.weapon, sel.state.combat.attacks, mainAttackFields.value)

    const offhandW = sel.state.combat.offhand?.weapon
    const offhandDefault = form.defaultWeaponLoadout.off_hand
    if (offhandW !== undefined && findWeaponLike(offhandW.id) !== undefined) {
        offhandWeaponId.value = offhandW.id
    } else if (offhandDefault !== undefined && findWeaponLike(offhandDefault) !== undefined) {
        offhandWeaponId.value = offhandDefault
    } else {
        offhandWeaponId.value = ''
    }

    if (sel.state.combat.offhand !== undefined) {
        fillAttackFieldsFromRuntime(sel.state.combat.offhand.weapon, sel.state.combat.offhand.attacks, offhandAttackFields.value)
    } else if (offhandWeaponId.value.length > 0) {
        fillAttackFieldsFromWeapon(offhandWeaponId.value, offhandAttackFields.value)
    }

    for (const slot of form.equipSlots) {
        if (slot.kind !== 'weapon' || slot.bodyPart === pSlot || slot.bodyPart === 'off_hand') continue
        extraWeapons.value[slot.bodyPart] = sel.state.combat.equipment.weapon[slot.bodyPart]
            ?? form.defaultWeaponLoadout[slot.bodyPart]
            ?? ''
    }

    attackModuleId.value = sel.state.combat.attackModule ?? ''
    syncAttackModuleSelection()

    echoEquipSelections(sel, form)
    baseDefPhys.value = formatNumber(sel.state.combat.baseDefense.physical)
    baseDefMagic.value = formatNumber(sel.state.combat.baseDefense.magic)
    baseAtkPhys.value = formatNumber(sel.state.combat.baseAttack.physical)
    baseAtkMagic.value = formatNumber(sel.state.combat.baseAttack.magic)
    poiseMax.value = formatNumber(sel.state.combat.basePoiseMax)
    curPoise.value = formatNumber(sel.state.combat.poise)
    poiseRegenDelay.value = formatNumber(sel.state.combat.poiseRegenDelay)
    poiseRegenRate.value = formatNumber(sel.state.combat.poiseRegenPerSec)
    knockdownDuration.value = formatNumber(sel.state.combat.knockdownDuration)
    getUpDuration.value = formatNumber(sel.state.combat.getUpDuration)

    const staminaCfg = resolveStaminaConfig(sel.state.config)
    staminaMax.value = formatNumber(staminaCfg.max)
    curStamina.value = formatNumber(sel.state.stamina.current)
    staminaRegenDelay.value = formatNumber(staminaCfg.regenDelay)
    staminaRegenRate.value = formatNumber(staminaCfg.regenPerSec)
    staminaDrain.value.sprinting = formatNumber(staminaCfg.drainPerSec.sprinting)
    staminaDrain.value.flying = formatNumber(staminaCfg.drainPerSec.flying)
    staminaDrain.value.blocking = formatNumber(staminaCfg.drainPerSec.blocking)
    staminaEntry.value.attack = formatNumber(staminaCfg.entryCost.attack)
    staminaEntry.value.roll = formatNumber(staminaCfg.entryCost.roll)
    staminaEntry.value.jump = formatNumber(staminaCfg.entryCost.jump)

    lockPoints.value = sel.state.lockPoints.map(point => ({
        jointId: point.jointId,
        offset: [formatNumber(point.offset[0]), formatNumber(point.offset[1]), formatNumber(point.offset[2])],
    }))

    aiModel.value.isPlayer = sel.state.identity.isPlayer
    aiModel.value.peaceStrategy = sel.state.ai.peaceStrategy
    aiModel.value.combatStrategy = sel.state.ai.combatStrategy
    aiModel.value.navEnabled = sel.state.ai.navEnabled
    aiModel.value.aiDisabled = sel.state.ai.aiEnabled === false
    aiModel.value.originStrategy = sel.state.ai.originStrategy
    aiModel.value.originInterval = formatNumber(sel.state.ai.originInterval)
    aiModel.value.chaseRadius = formatNumber(sel.state.ai.chaseLeashRadius)
    aiModel.value.aiBlockDuration = formatNumber(sel.state.ai.aiBlockDuration)
    aiModel.value.aiBlockCooldown = formatNumber(sel.state.ai.aiBlockCooldown)
    aiModel.value.aiMeleePause = formatNumber(sel.state.ai.aiMeleePause)
    aiModel.value.aiResumePercent = formatNumber(sel.state.ai.aiResumeRatio * 100)

    refreshOriginAndSegment(sel)
}

onMounted(refreshFullConfig)
watch(props.liveTick, refreshLiveValues)

const buildTendencyConfig = (): TendencyConfig => {
    const id = tendencyId.value
    if (id === 'hostileTo' || id === 'hostileExcept') {
        const raw = targetFactions.value.trim()
        const factions = raw.length > 0
            ? raw.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n))
            : []
        return {tendencyId: id, targetFactions: factions}
    }
    return {tendencyId: id}
}

const parseOpt = (v: string): number | undefined => {
    const n = parseFloat(v)
    return isNaN(n) ? undefined : n
}

const handleApply = (): void => {
    const cur = getSelected()
    if (cur === undefined) return
    const id = cur.state.identity.id
    props.ctx.setTransform(id, {
        x: parseFloat(posX.value), y: parseFloat(posY.value), z: parseFloat(posZ.value),
    }, {x: 0, y: 0, z: 0})

    const fd = parseFloat(facingDeg.value)
    if (!isNaN(fd)) props.ctx.setFacing?.(id, fd)

    if (aiModel.value.isPlayer) props.ctx.markPlayer(id)
    else if (cur.state.identity.isPlayer) props.ctx.unmarkPlayer()

    props.ctx.setNavEnabled?.(id, aiModel.value.navEnabled)
    props.ctx.setCharacterAIEnabled?.(id, !aiModel.value.aiDisabled)
    if (isPeaceSubStrategy(aiModel.value.peaceStrategy)) props.ctx.setPeaceStrategy?.(id, aiModel.value.peaceStrategy)
    if (isCombatSubStrategy(aiModel.value.combatStrategy)) props.ctx.setCombatStrategy?.(id, aiModel.value.combatStrategy)
    if (isOriginSubStrategy(aiModel.value.originStrategy)) props.ctx.setOriginStrategy?.(id, aiModel.value.originStrategy)

    const originIntervalVal = parseFloat(aiModel.value.originInterval)
    if (!isNaN(originIntervalVal) && originIntervalVal > 0) props.ctx.setOriginInterval?.(id, originIntervalVal)
    const chaseRadiusVal = parseFloat(aiModel.value.chaseRadius)
    if (!isNaN(chaseRadiusVal) && chaseRadiusVal > 0) props.ctx.setChaseLeashRadius?.(id, chaseRadiusVal)
    const blockDurVal = parseFloat(aiModel.value.aiBlockDuration)
    if (!isNaN(blockDurVal) && blockDurVal > 0) props.ctx.setAIBlockDuration?.(id, blockDurVal)
    const blockCdVal = parseFloat(aiModel.value.aiBlockCooldown)
    if (!isNaN(blockCdVal) && blockCdVal > 0) props.ctx.setAIBlockCooldown?.(id, blockCdVal)
    props.ctx.setAIMeleePacing?.(id, parseFloat(aiModel.value.aiMeleePause), parseFloat(aiModel.value.aiResumePercent) / 100)

    if (aiModel.value.peaceStrategy === 'build') {
        const boxTypes: BoxSpawnEntry[] = []
        for (const bt of aiModel.value.boxTypes) {
            if (!isBoxPresetId(bt.preset)) continue
            boxTypes.push({
                preset: bt.preset,
                probability: parseFloat(bt.probability) || 0,
                minWidth: parseFloat(bt.minWidth) || 0.5,
                maxWidth: parseFloat(bt.maxWidth) || 2,
                minHeight: parseFloat(bt.minHeight) || 0.5,
                maxHeight: parseFloat(bt.maxHeight) || 2,
                minDepth: parseFloat(bt.minDepth) || 0.5,
                maxDepth: parseFloat(bt.maxDepth) || 2,
                mass: parseFloat(bt.mass) || 1,
                friction: parseFloat(bt.friction) || 0.3,
            })
        }
        props.ctx.setPeaceConfig?.(id, {
            buildInterval: parseFloat(aiModel.value.buildInterval) || 3,
            boxTypes,
        })
    }

    const targetForm = currentForm.value
    const newAttack = attackConfigFromFields(mainWeapon.value, mainAttackFields.value, mainWeaponId.value)
    const offhandFallbackId = targetForm.defaultWeaponLoadout.off_hand
    const newOffhand: AttackConfig | null = !hasOffhandSlot.value
        ? null
        : attackConfigFromFields(offhandWeapon.value, offhandAttackFields.value, offhandWeapon.value?.id ?? offhandFallbackId ?? offhandWeaponId.value)

    const armorLoadout = readArmorLoadout(targetForm)
    const limbLoadout = readLimbLoadout(targetForm)

    const poiseCfg: Partial<CharacterConfig> = {}
    const poiseMaxValue = parseOpt(poiseMax.value)
    if (poiseMaxValue !== undefined) poiseCfg.poiseMax = poiseMaxValue
    const poiseDelayValue = parseOpt(poiseRegenDelay.value)
    if (poiseDelayValue !== undefined) poiseCfg.poiseRegenDelay = poiseDelayValue
    const poiseRateValue = parseOpt(poiseRegenRate.value)
    if (poiseRateValue !== undefined) poiseCfg.poiseRegenPerSec = poiseRateValue
    const knockdownValue = parseOpt(knockdownDuration.value)
    if (knockdownValue !== undefined) poiseCfg.knockdownDuration = knockdownValue
    const getUpValue = parseOpt(getUpDuration.value)
    if (getUpValue !== undefined) poiseCfg.getUpDuration = getUpValue

    const staminaConfig: StaminaConfig = {
        max: parseOpt(staminaMax.value) ?? DEFAULT_STAMINA_MAX,
        regenDelay: parseOpt(staminaRegenDelay.value) ?? DEFAULT_STAMINA_REGEN_DELAY,
        regenPerSec: parseOpt(staminaRegenRate.value) ?? DEFAULT_STAMINA_REGEN_PER_SEC,
        entryCost: {
            attack: parseOpt(staminaEntry.value.attack) ?? DEFAULT_STAMINA_ENTRY_COST.attack,
            roll: parseOpt(staminaEntry.value.roll) ?? DEFAULT_STAMINA_ENTRY_COST.roll,
            jump: parseOpt(staminaEntry.value.jump) ?? DEFAULT_STAMINA_ENTRY_COST.jump,
        },
        drainPerSec: {
            sprinting: parseOpt(staminaDrain.value.sprinting) ?? DEFAULT_STAMINA_DRAIN_PER_SEC.sprinting,
            flying: parseOpt(staminaDrain.value.flying) ?? DEFAULT_STAMINA_DRAIN_PER_SEC.flying,
            blocking: parseOpt(staminaDrain.value.blocking) ?? DEFAULT_STAMINA_DRAIN_PER_SEC.blocking,
        },
    }

    // 切换体形可能同步刷新面板，先保留用户在预览后手调的两个速度。
    const movement = {speed: parseFloat(speed.value), sprintSpeed: parseFloat(sprintSpeed.value)}
    props.ctx.setBodyForm?.(id, bodyFormId.value)
    const pSlot = primarySlotOf(targetForm) ?? 'main_hand'
    const weaponLoadout: Record<string, string> = {
        ...Object.fromEntries(Object.entries(cur.state.combat.equipment.weapon).filter(([k]) => k !== pSlot && k !== 'off_hand')),
        [pSlot]: newAttack.weaponId,
    }
    if (newOffhand !== null) weaponLoadout.off_hand = newOffhand.weaponId
    else delete weaponLoadout.off_hand
    for (const slot of extraWeaponSlots.value) {
        const wId = extraWeapons.value[slot.bodyPart]
        if (wId !== undefined && wId.length > 0) weaponLoadout[slot.bodyPart] = wId
    }

    const baseDefense: DefenseProfile = {
        physical: Math.max(0, parseFloat(baseDefPhys.value) || 0),
        magic: Math.max(0, parseFloat(baseDefMagic.value) || 0),
    }
    const baseAttack: DamageTypeProfile = {
        physical: Math.max(0, parseFloat(baseAtkPhys.value) || 0),
        magic: Math.max(0, parseFloat(baseAtkMagic.value) || 0),
    }

    props.ctx.updateCharacterConfig?.(id, {
        ...movement,
        jumpHeight: parseFloat(jumpH.value),
        scale: parseFloat(scale.value),
        ...(isHandedness(handedness.value) ? {bodyState: {...cur.state.bodyState, handedness: handedness.value}} : {}),
        ...poiseCfg,
        flightEnabled: flightEnabled.value,
        stamina: staminaConfig,
    }, newAttack, parseFloat(faction.value), parseFloat(maxHP.value), buildTendencyConfig(), parseFloat(curHP.value), {
        baseDefense,
        baseAttack,
        equipment: {
            limb: limbLoadout,
            weapon: weaponLoadout,
            armor: armorLoadout,
        },
    }, newOffhand)

    const poiseValue = parseFloat(curPoise.value)
    if (!isNaN(poiseValue)) props.ctx.setPoise?.(id, poiseValue)
    const staminaValue = parseFloat(curStamina.value)
    if (!isNaN(staminaValue)) props.ctx.setStamina?.(id, staminaValue)
    if (attackModuleId.value.length > 0) props.ctx.setAttackModule?.(id, attackModuleId.value)

    props.ctx.setLockPoints?.(id, lockPoints.value.map((point): LockPointConfig => ({
        jointId: point.jointId,
        offset: [
            parseFloat(point.offset[0]) || 0,
            parseFloat(point.offset[1]) || 0,
            parseFloat(point.offset[2]) || 0,
        ],
    })))

    const updated = getSelected()
    if (updated !== undefined) {
        const appliedForm = bodyFormOf(updated.state.config.bodyFormId)
        echoEquipSelections(updated, appliedForm)
        maxHP.value = String(updated.state.combat.maxHealth)
        curHP.value = String(updated.state.combat.health)
        baseAtkPhys.value = formatNumber(updated.state.combat.baseAttack.physical)
        baseAtkMagic.value = formatNumber(updated.state.combat.baseAttack.magic)
        poiseMax.value = formatNumber(updated.state.combat.basePoiseMax)
        curPoise.value = formatNumber(updated.state.combat.poise)
        staminaMax.value = formatNumber(updated.state.stamina.max)
        curStamina.value = formatNumber(updated.state.stamina.current)
        syncAttackModuleSelection()
    }
    dirtyDynamic.clear()
}

const handleDelete = (): void => {
    const cur = getSelected()
    if (cur !== undefined) props.ctx.remove(cur.state.identity.id)
}
</script>

<template>
    <div ref="rootRef">
        <EntityPanelShell id="character-panel" title-key="character.title">
            <Section title-key="panel.position" />
            <NumberField v-model="posX" label-key="panel.x" step="0.01" @update:model-value="markDirty('posX')" />
            <NumberField v-model="posY" label-key="panel.y" step="0.01" @update:model-value="markDirty('posY')" />
            <NumberField v-model="posZ" label-key="panel.z" step="0.01" @update:model-value="markDirty('posZ')" />
            <NumberField v-model="facingDeg" label-key="character.facing" min="0" max="360" step="1" @update:model-value="markDirty('facingDeg')" />

            <Section title-key="panel.config" />
            <div class="dc-row">
                <label class="dc-label">
                    <span>{{ t('character.body_form') }}</span>
                    {{ ' ' }}
                    <select id="body-form-select" v-model="bodyFormId" class="dc-select" @change="onBodyFormChange">
                        <option v-for="planId in BODY_FORM_IDS" :key="planId" :value="planId">
                            {{ t(BODY_FORMS[planId].nameKey) }}
                        </option>
                    </select>
                </label>
                <input id="chk-flight-enabled" v-model="flightEnabled" type="checkbox" class="dc-check">
                <label class="dc-label character-panel__check-label" for="chk-flight-enabled">{{ t('character.flight_enabled') }}</label>
            </div>
            <label v-show="currentForm.editor.handedness" class="dc-label">
                <span>{{ t('character.handedness') }}</span>
                {{ ' ' }}
                <select id="handedness-select" v-model="handedness" class="dc-select">
                    <option v-for="val in HANDEDNESS" :key="val" :value="val">
                        {{ t(HANDEDNESS_LABELS[val]) }}
                    </option>
                </select>
            </label>

            <Section title-key="panel.faction" />
            <NumberField v-model="faction" label-key="character.faction" min="0" step="1" />
            <label class="dc-label">
                <span>{{ t('character.ai_tendency') }}</span>
                {{ ' ' }}
                <select v-model="tendencyId" class="dc-select">
                    <option v-for="opt in TENDENCY_OPTIONS" :key="opt.value" :value="opt.value">
                        {{ t(opt.labelKey) }}
                    </option>
                </select>
            </label>
            <label v-show="needsTargetFactions" class="dc-label">
                <span>{{ t(tendencyId === 'hostileExcept' ? 'character.exclude_factions' : 'character.target_factions') }}</span>
                {{ ' ' }}
                <input v-model="targetFactions" type="text" class="dc-input character-panel__factions-input" placeholder="1,2,3">
            </label>

            <Section title-key="character.section.equip" />
            <div class="dc-row">
                <label class="dc-label">
                    <span>{{ t('character.weapon') }}</span>
                    {{ ' ' }}
                    <select id="weapon-select" v-model="mainWeaponId" class="dc-select character-panel__select-wide" @change="onMainWeaponChange">
                        <optgroup v-for="group in mainWeaponGroups" :key="group.labelKey" :label="t(group.labelKey)">
                            <option v-for="opt in group.options" :key="opt.id" :value="opt.id" :data-weapon-type="opt.type">
                                {{ describeWeapon(opt.preset) }}
                            </option>
                        </optgroup>
                    </select>
                </label>
            </div>
            <div class="dc-hint character-panel__segment-tag">
                {{ activeSegmentLabel }}
            </div>
            <div class="dc-hint character-panel__weapon-tag">
                {{ weaponTagText }}
            </div>
            <div class="dc-hint">
                {{ t('character.attack_primary') }}
            </div>
            <AttackFieldsGroup :fields="mainAttackFields" :weapon="mainWeapon" />

            <template v-if="hasOffhandSlot">
                <div class="dc-row">
                    <label class="dc-label" :title="t('character.offhand_tip')">
                        <span>{{ t('character.offhand') }}</span>
                        {{ ' ' }}
                        <select
                            id="offhand-weapon-select"
                            v-model="offhandWeaponId"
                            class="dc-select character-panel__select-wide"
                            :disabled="offhandDisabled"
                            @change="onOffhandWeaponChange"
                        >
                            <optgroup v-for="group in offhandWeaponGroups" :key="group.labelKey" :label="t(group.labelKey)">
                                <option v-for="opt in group.options" :key="opt.id" :value="opt.id" :data-weapon-type="opt.type">
                                    {{ describeWeapon(opt.preset) }}
                                </option>
                            </optgroup>
                        </select>
                    </label>
                </div>
                <div class="dc-hint">
                    {{ t('character.attack_offhand') }}
                </div>
                <AttackFieldsGroup :fields="offhandAttackFields" :weapon="offhandWeapon" />
                <div class="dc-hint">
                    {{ t('character.attack_offhand_hint') }}
                </div>
            </template>

            <div v-for="slot in extraWeaponSlots" :key="slot.bodyPart" class="dc-row">
                <label class="dc-label">
                    <span>{{ slot.labelKey !== undefined ? t(slot.labelKey) : slot.bodyPart }}</span>
                    {{ ' ' }}
                    <select
                        :id="`weapon-slot-${slot.bodyPart}`"
                        v-model="extraWeapons[slot.bodyPart]"
                        class="dc-select character-panel__select-wide"
                        @change="syncAttackModuleSelection"
                    >
                        <optgroup v-for="group in slot.groups" :key="group.labelKey" :label="t(group.labelKey)">
                            <option v-for="opt in group.options" :key="opt.id" :value="opt.id" :data-weapon-type="opt.type">
                                {{ describeWeapon(opt.preset) }}
                            </option>
                        </optgroup>
                    </select>
                </label>
            </div>

            <div class="dc-row">
                <label class="dc-label" :title="t('character.attack_module_tip')">
                    <span>{{ t('character.attack_module') }}</span>
                    {{ ' ' }}
                    <select id="attack-module-select" v-model="attackModuleId" class="dc-select">
                        <option v-for="mod in moduleOptions" :key="mod.id" :value="mod.id">
                            {{ mod.label }}
                        </option>
                    </select>
                </label>
            </div>
            <div v-show="moduleOptions.length > 1" class="dc-hint dc-text-warning character-panel__module-hint">
                {{ t('character.attack_module_hint') }}
            </div>

            <div v-for="row in visibleEquipRows" :key="`${row.armor}-${row.limb}`" class="dc-row">
                <label v-show="row.hasArmor" class="dc-label">
                    <span>{{ row.armorLabelKey !== undefined ? t(row.armorLabelKey) : row.armor }}</span>
                    {{ ' ' }}
                    <select :id="`armor-slot-${row.armor}`" v-model="armorSelections[row.armor]" class="dc-select character-panel__select-wide">
                        <option value="">{{ t('common.none') }}</option>
                        <option v-for="piece in row.armorPieces" :key="piece.id" :value="piece.id">
                            {{ describeArmorPiece(piece) }}
                        </option>
                    </select>
                </label>
                <label v-show="row.hasLimb" class="dc-label" :title="t('character.limb_tip')">
                    <span>{{ t('character.limb_prefix') }}{{ row.limbLabelKey !== undefined ? t(row.limbLabelKey) : row.limb }}</span>
                    {{ ' ' }}
                    <select :id="`limb-slot-${row.limb}`" v-model="limbSelections[row.limb]" class="dc-select character-panel__select-wide">
                        <option value="">{{ t('common.none') }}</option>
                        <option v-for="piece in row.limbPieces" :key="piece.id" :value="piece.id">
                            {{ describeArmorPiece(piece) }}
                        </option>
                    </select>
                </label>
            </div>

            <Section title-key="character.section.attributes" />
            <StatFormulaRow
                v-model:current-value="curHP"
                v-model:base-value="maxHP"
                current-label-key="character.cur_hp"
                current-min="0"
                current-step="1"
                base-label-key="character.base_hp"
                base-min="1"
                base-step="1"
                @current-input="markDirty('curHP')"
            />
            <StatFormulaRow v-model:base-value="baseAtkPhys" base-label-key="character.base_atk_phys" base-min="0" base-step="1" :addends="atkPhysAddends" />
            <StatFormulaRow v-model:base-value="baseAtkMagic" base-label-key="character.base_atk_magic" base-min="0" base-step="1" :addends="atkMagicAddends" />
            <StatFormulaRow v-model:base-value="baseDefPhys" base-label-key="character.base_def_phys" base-min="0" base-step="1" :addends="defPhysAddends" />
            <StatFormulaRow v-model:base-value="baseDefMagic" base-label-key="character.base_def_magic" base-min="0" base-step="1" :addends="defMagicAddends" />
            <StatFormulaRow data-stat="walk-speed" v-model:base-value="speed" base-label-key="character.base_move_speed" base-min="0.1" base-step="0.1" :multipliers="moveSpeedMultipliers" />
            <StatFormulaRow data-stat="sprint-speed" v-model:base-value="sprintSpeed" base-label-key="character.base_sprint_speed" base-min="0.1" base-step="0.1" :multipliers="moveSpeedMultipliers" />
            <StatFormulaRow v-model:base-value="jumpH" base-label-key="character.base_jump_height" base-min="0.1" base-step="0.05" />
            <StatFormulaRow v-model:base-value="scale" base-label-key="character.base_scale" base-min="0.1" base-step="0.1" />

            <Section title-key="character.section.poise" />
            <StatFormulaRow
                v-model:current-value="curPoise"
                v-model:base-value="poiseMax"
                current-label-key="character.cur_poise"
                current-min="0"
                current-step="1"
                base-label-key="character.base_poise"
                base-min="1"
                base-step="1"
                :addends="poiseAddends"
                @current-input="markDirty('curPoise')"
            />
            <div><NumberField v-model="poiseRegenDelay" label-key="character.poise_regen_delay" min="0" step="0.1" /></div>
            <div><NumberField v-model="poiseRegenRate" label-key="character.poise_regen_rate" min="0" step="1" /></div>
            <div><NumberField v-model="knockdownDuration" label-key="character.knockdown_duration" min="0" step="0.1" /></div>
            <div><NumberField v-model="getUpDuration" label-key="character.get_up_duration" min="0" step="0.1" /></div>

            <Section title-key="character.section.stamina" />
            <StatFormulaRow
                v-model:current-value="curStamina"
                v-model:base-value="staminaMax"
                current-label-key="character.cur_stamina"
                current-min="0"
                current-step="1"
                base-label-key="character.stamina_max"
                base-min="1"
                base-step="1"
                @current-input="markDirty('curStamina')"
            />
            <StatFormulaRow
                v-model:base-value="staminaRegenRate"
                base-label-key="character.stamina_regen_rate"
                base-min="0"
                base-step="0.1"
                :multipliers="staminaRegenMultipliers"
            />
            <div><NumberField v-model="staminaRegenDelay" label-key="character.stamina_regen_delay" min="0" step="0.1" /></div>
            <StatFormulaRow
                v-for="entry in STAMINA_DRAIN_ROWS"
                :key="entry.key"
                v-model:base-value="staminaDrain[entry.key]"
                :base-label-key="entry.labelKey"
                base-min="0"
                base-step="0.05"
                :multipliers="staminaDrainMultipliers(entry.key)"
            />
            <StatFormulaRow
                v-for="entry in STAMINA_ENTRY_ROWS"
                :key="entry.key"
                v-model:base-value="staminaEntry[entry.key]"
                :base-label-key="entry.labelKey"
                base-min="0"
                base-step="0.1"
                :multipliers="staminaEntryMultipliers(entry.key)"
            />

            <LockPointsSection :lock-points="lockPoints" />
            <AiStrategySection :model="aiModel" :origin-coords-text="originCoordsText" />

            <ActionRow :on-apply="handleApply" :on-delete="handleDelete" />
        </EntityPanelShell>
    </div>
</template>

<style scoped>
#character-panel {
    min-width: 16.25rem;
}

@media (max-width: 68.75em), (max-height: 33.75em) {
    #character-panel {
        width: min(23rem, max(44vw, 22rem), var(--dc-usable-width));
    }

    #character-panel :deep(.dc-row) {
        flex-wrap: wrap;
    }
}

.character-panel__check-label {
    cursor: pointer;
}

.character-panel__factions-input {
    width: 5rem;
    margin-left: var(--dc-space-1);
}

.character-panel__select-wide {
    max-width: 11.25rem;
}

.character-panel__segment-tag {
    margin-top: var(--dc-space-half);
}

.character-panel__weapon-tag {
    margin-top: var(--dc-space-half);
    margin-bottom: var(--dc-space-1);
}

.character-panel__module-hint {
    margin-bottom: var(--dc-space-1);
}
</style>
