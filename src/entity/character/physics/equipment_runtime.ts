import type {HurtBlock} from '../../../character/hurt_blocks.ts'
import {bodyFormOf} from '../body_form/index.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import type {AttackConfig} from '../../../character/archetypes.ts'
import {holdModeOfCombat} from '../../../character/combat/types.ts'
import {resolveArmorLoadout, resolveEquipmentPieces, resolveLimbLoadout} from '../../../character/armor/catalog.ts'
import type {EquipmentColliderSpec, EquipmentColliderShape, EquipmentHurtBoxSpec, EquipmentState} from '../../../character/equipment/types.ts'
import {withEquipmentAt} from '../../../character/equipment/types.ts'
import {createWeaponRuntime, type WeaponRuntime} from '../../../character/weapon/weapon_runtime.ts'
import {findWeaponLike} from '../../../character/weapon/catalog.ts'
import type {HoldMode} from '../../../character/weapon/hold_mode.ts'
import type {CollisionCategory} from '../../../physics/collision_category.ts'
import type {CreatureModel, ExtraWeaponSlotEquip} from '../appearance/types.ts'

/* 装备运行时：武器槽解析 / 武器运行时构建 / 装备扩展碰撞体与受击箱收集 / 装备外观同步（无闭包状态的纯函数） */

/** 运行时装备碰撞体规格（逐关节 + 局部偏移 / 旋转） */
export interface RuntimeEquipmentColliderSpec {
    readonly nodeId: string
    readonly shape: EquipmentColliderShape
    readonly offset: {readonly x: number; readonly y: number; readonly z: number}
    readonly rotation: {readonly x: number; readonly y: number; readonly z: number}
    readonly category: CollisionCategory
}

export interface EquipmentPhysicsExtensions {
    readonly colliders: readonly RuntimeEquipmentColliderSpec[]
    readonly hurtBlocks: readonly HurtBlock[]
}

/** 读取当前攻击模组派生的握持语义（仅人形模组有值；生物为 undefined） */
export const holdModeOf = (entity: CharacterEntity): HoldMode | undefined => holdModeOfCombat(entity.state.combat)

/** 同步装备外观：每个体形由自身 `appearance/equipment` 构建真实网格 */
export const applyEquipmentVisuals = (model: CreatureModel, entity: CharacterEntity): void => {
    if (model.equipEquipmentState !== undefined) {
        model.equipEquipmentState(entity.state.combat.equipment)
        return
    }
    model.equipArmor?.(resolveArmorLoadout(entity.state.combat.equipment.armor))
    model.equipLimbs?.(resolveLimbLoadout(entity.state.combat.equipment.limb))
}

/** 收集全部装备的碰撞体 / 受击箱扩展（现有装备为空数组 → 无扩展） */
export const collectEquipmentExtensions = (
    plan: ReturnType<typeof bodyFormOf>,
    equipment: EquipmentState,
): EquipmentPhysicsExtensions => {
    const colliders: RuntimeEquipmentColliderSpec[] = []
    const hurtBlocks: HurtBlock[] = []
    const addPiece = (pieceId: string, piece: {readonly colliders?: readonly EquipmentColliderSpec[]; readonly hurtBoxes?: readonly EquipmentHurtBoxSpec[]}): void => {
        for (const spec of piece.colliders ?? []) {
            colliders.push({
                nodeId: spec.jointId,
                shape: spec.shape,
                offset: spec.offset ?? {x: 0, y: 0, z: 0},
                rotation: spec.rotation ?? {x: 0, y: 0, z: 0},
                category: spec.category ?? 'character',
            })
        }
        for (const [index, spec] of (piece.hurtBoxes ?? []).entries()) {
            hurtBlocks.push({
                id: spec.id ?? `equip:${pieceId}:${index}`,
                jointId: spec.jointId,
                shape: spec.shape,
                ...(spec.offset !== undefined ? {offsetLocal: spec.offset} : {}),
                ...(spec.rotation !== undefined ? {rotationLocal: spec.rotation} : {}),
            })
        }
    }
    for (const piece of resolveEquipmentPieces(equipment, plan.id)) addPiece(piece.id, piece)
    for (const slot of weaponSlotsOfPlan(plan)) {
        const weaponId = resolveWeaponIdForSlot(plan, slot.bodyPart, equipment)
        if (weaponId === undefined) continue
        const weapon = findWeaponLike(weaponId)
        if (weapon !== undefined) addPiece(weapon.id, weapon)
    }
    return {colliders, hurtBlocks}
}

/** 根据 AttackConfig 解析武器运行时（武器预设 + 数值覆写） */
export const weaponRuntimeOf = (attack: AttackConfig, attackModule?: string): WeaponRuntime => {
    return createWeaponRuntime(attack.weaponId, {
        damage: attack.damage,
        cooldown: attack.cooldown,
        charge: attack.charge,
        ranged: attack.ranged,
    }, attackModule)
}

/** 某体形的全部武器槽（按槽位表顺序；首个 = 主槽） */
export const weaponSlotsOfPlan = (plan: ReturnType<typeof bodyFormOf>) =>
    plan.equipSlots.filter(slot => slot.kind === 'weapon')

/** 主武器槽 bodyPart（首个武器槽；面板主武器数值覆写作用于该槽） */
export const primaryWeaponSlotOf = (plan: ReturnType<typeof bodyFormOf>): string | undefined =>
    weaponSlotsOfPlan(plan)[0]?.bodyPart

/** 解析某武器槽最终使用的武器 id：存档有效值优先，否则回填天然默认 */
export const resolveWeaponIdForSlot = (
    plan: ReturnType<typeof bodyFormOf>,
    slot: string,
    equipment: EquipmentState,
): string | undefined => {
    const requested = equipment.weapon[slot]
    if (requested !== undefined) {
        const weapon = findWeaponLike(requested)
        if (weapon !== undefined && weapon.formId === plan.id && weapon.equipBodyParts.includes(slot)) return requested
    }
    return plan.defaultWeaponLoadout[slot]
}

/** 为带 holdMode 的体形构造收起武器时使用的天然空手回退运行时（非人形返回 undefined） */
export const sheathedFallbackForPlan = (plan: ReturnType<typeof bodyFormOf>): WeaponRuntime | undefined => {
    const primarySlot = primaryWeaponSlotOf(plan)
    if (primarySlot !== 'main_hand') return undefined
    const defaultId = plan.defaultWeaponLoadout[primarySlot]
    if (defaultId === undefined) return undefined
    return createWeaponRuntime(defaultId)
}

/** 按体形与指定视觉攻击模组同步武器外观（人形支持双手挂背，非人形保留其余槽位武器不消失） */
export const syncWeaponAppearanceForEntity = (
    model: CreatureModel,
    entity: CharacterEntity,
    overrideVisualModule?: string,
): void => {
    const combat = entity.state.combat
    const visualModuleId = overrideVisualModule ?? combat.attackModule
    const visualModule = combat.attackModules.get(visualModuleId)
    const visualHoldMode = visualModule?.def.holdMode
    const plan = bodyFormOf(entity.state.config.bodyFormId)
    if (visualHoldMode !== undefined || plan.id === 'humanoid') {
        const mainRuntime = combat.weapons.get('main_hand')
        const mainWeapon = mainRuntime?.weapon ?? combat.weapon
        const offRuntime = combat.weapons.get('off_hand') ?? combat.offhand
        const isSheathed = visualHoldMode === 'sheathed'
        const isTwoHanded = visualHoldMode === 'two_handed'
        const offhandStowed = isSheathed || isTwoHanded || mainWeapon.type === 'ranged'
        model.equipWeapon({
            main: mainWeapon.mesh,
            mainStowed: isSheathed && mainWeapon.mesh.id !== 'none',
            ...(mainWeapon.mountJointId !== undefined ? {mainMountJointId: mainWeapon.mountJointId} : {}),
            ...(mainWeapon.mountRotation !== undefined ? {mainMountRotation: mainWeapon.mountRotation} : {}),
            mainMounts: mainWeapon.mounts,
            mainAttackBoxes: mainWeapon.attackBoxes,
            offhand: offRuntime?.weapon.mesh,
            offhandAttackBoxes: offRuntime?.weapon.attackBoxes,
            offhandStowed,
        })
        return
    }

    const activeWeapon = visualModule?.primaryWeapon ?? combat.weapon
    const activeSlot = visualModule?.primarySlot
    const extraSlots: ExtraWeaponSlotEquip[] = []
    for (const [slotId, runtime] of combat.weapons) {
        if (slotId === activeSlot) continue
        if (runtime.weapon.mesh.id === 'none' && (runtime.weapon.mounts === undefined || runtime.weapon.mounts.length === 0)) continue
        /* 口部槽（如狼口咬剑）在切到其他模组时收到背部挂点；爪/翼等穿戴槽保留在对应肢体上 */
        const shouldStow = runtime.weapon.mountJointId === 'mouthMount'
        extraSlots.push({
            slotId,
            mesh: runtime.weapon.mesh,
            ...(runtime.weapon.mountJointId !== undefined ? {mountJointId: runtime.weapon.mountJointId} : {}),
            ...(runtime.weapon.mountRotation !== undefined ? {mountRotation: runtime.weapon.mountRotation} : {}),
            ...(runtime.weapon.mounts !== undefined ? {mounts: runtime.weapon.mounts} : {}),
            stowed: shouldStow,
        })
    }
    model.equipWeapon({
        main: activeWeapon.mesh,
        mainStowed: false,
        ...(activeWeapon.mountJointId !== undefined ? {mainMountJointId: activeWeapon.mountJointId} : {}),
        ...(activeWeapon.mountRotation !== undefined ? {mainMountRotation: activeWeapon.mountRotation} : {}),
        mainMounts: activeWeapon.mounts,
        mainAttackBoxes: activeWeapon.attackBoxes,
        extraSlots,
    })
}

/** 为体形全部武器槽构建运行时（天然默认兜底）与回填后的装备状态 */
export const resolveWeaponLoadout = (
    plan: ReturnType<typeof bodyFormOf>,
    equipment: EquipmentState,
    overrides?: readonly {readonly slot: string; readonly attack: AttackConfig}[],
): {readonly runtimes: Map<string, WeaponRuntime>; readonly equipment: EquipmentState} => {
    const runtimes = new Map<string, WeaponRuntime>()
    let next = equipment
    for (const slot of weaponSlotsOfPlan(plan)) {
        const weaponId = resolveWeaponIdForSlot(plan, slot.bodyPart, next)
        if (weaponId === undefined) continue
        const override = overrides?.find(entry => entry.slot === slot.bodyPart)
        const runtime = override !== undefined && override.attack.weaponId === weaponId
            ? weaponRuntimeOf(override.attack)
            : createWeaponRuntime(weaponId)
        runtimes.set(slot.bodyPart, runtime)
        next = withEquipmentAt(next, 'weapon', slot.bodyPart, weaponId)
    }
    return {runtimes, equipment: next}
}
