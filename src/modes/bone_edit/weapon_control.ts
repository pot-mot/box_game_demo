import {nextTick, ref} from 'vue'
import {DEFAULT_WEAPON_ID, defaultAttackModule, findWeaponLike, type WeaponConfig} from '../../character/weapon/catalog.ts'
import type {HoldMode} from '../../character/weapon/hold_mode.ts'
import {DEFAULT_HANDEDNESS, type Handedness} from '../../character/handedness.ts'
import {
    equipSkeletonWeapon,
    type SkeletonWeapon,
    type SkeletonWeaponSpec,
} from './weapon_equip.ts'
import type {SkeletonEntitiesContext} from '../../entity/skeleton/world.ts'
import {ANIM_OPTION_WEAPON_AUTO, ANIM_OPTION_WEAPON_NONE, WEAPON_SELECT_ID} from './constants.ts'
import {mountVue} from '../../ui/mount.ts'
import WeaponSelect from './WeaponSelect.vue'

/** 当前动画的来源信息（用于「自动」模式选武器） */
export interface ClipWeaponSource {
    readonly weaponId?: string
    readonly segmentId?: string
    /** 段所在攻击模组 */
    readonly attackModule?: string
    /** 段所在攻击模组的握持语义（仅人形；决定编辑器预览时是否双手） */
    readonly holdMode?: HoldMode
    /**
     * 基础状态是否持械（仅 待机/行走 的持械-空手变体携带）：
     * false = 明确空手（卸下武器）；true / undefined = 保留当前武器。
     */
    readonly weaponHeld?: boolean
}

export const resolveAutoWeapon = (
    source: ClipWeaponSource,
    current: SkeletonWeaponSpec | undefined,
    fallback: SkeletonWeaponSpec | undefined,
    formId?: string,
): SkeletonWeaponSpec | undefined => {
    if (source.weaponId !== undefined) return weaponSpecOf(source.weaponId, source.attackModule, formId) ?? fallback
    if (source.weaponHeld === false) return undefined
    return current ?? fallback
}

export const isTwoHandedWeapon = (weapon: WeaponConfig, attackModule?: string): boolean => {
    const module = weapon.attackModules.find(def => def.id === attackModule)
        ?? weapon.attackModules.find(def => def.id === defaultAttackModule(weapon))
    return module?.holdMode === 'two_handed'
}

export const weaponSpecOf = (
    weaponId: string,
    attackModule?: string,
    formId?: string,
): SkeletonWeaponSpec | undefined => {
    const weapon = findWeaponLike(weaponId)
    if (weapon === undefined) return undefined
    if (formId !== undefined && weapon.formId !== formId) return undefined
    const module = weapon.attackModules.find(def => def.id === attackModule)
        ?? weapon.attackModules.find(def => def.id === defaultAttackModule(weapon))
    const holdMode = module?.holdMode
    return {
        weaponId: weapon.id,
        meshConfig: weapon.mesh,
        offhandMeshConfig: holdMode === 'dual_wield' ? weapon.mesh : undefined,
        twoHanded: holdMode === 'two_handed',
        ...(weapon.mountJointId !== undefined ? {mountJointId: weapon.mountJointId} : {}),
        ...(weapon.mountRotation !== undefined ? {mountRotation: weapon.mountRotation} : {}),
    }
}

export interface BoneEditWeaponControl {
    readonly select: HTMLSelectElement
    readonly reload: () => void
    readonly syncForClip: (source: ClipWeaponSource) => void
    readonly getHandedness: () => Handedness
    readonly setHandedness: (next: Handedness) => void
    readonly setEnabled: (enabled: boolean) => void
    readonly currentWeaponId: () => string | undefined
    readonly isTwoHanded: () => boolean
    readonly dispose: () => void
}

export const createBoneEditWeaponControl = async (
    world: SkeletonEntitiesContext,
    getFormId: () => string,
    getDefaultWeaponId: () => string,
): Promise<BoneEditWeaponControl> => {
    const formIdRef = ref(getFormId())
    const modeRef = ref<string>(ANIM_OPTION_WEAPON_AUTO)
    const enabledRef = ref(true)

    let source: ClipWeaponSource = {}
    let equipped: SkeletonWeapon | undefined
    let lastSpec: SkeletonWeaponSpec | undefined
    let handedness: Handedness = DEFAULT_HANDEDNESS

    const refreshForm = (): void => {
        const nextFormId = getFormId()
        if (nextFormId === formIdRef.value) return
        formIdRef.value = nextFormId
        modeRef.value = ANIM_OPTION_WEAPON_AUTO
        lastSpec = undefined
    }

    const fallbackSpec = (): SkeletonWeaponSpec | undefined =>
        weaponSpecOf(getDefaultWeaponId(), undefined, formIdRef.value)
            ?? weaponSpecOf(DEFAULT_WEAPON_ID, undefined, formIdRef.value)

    const resolveSpec = (): SkeletonWeaponSpec | undefined => {
        refreshForm()
        if (modeRef.value === ANIM_OPTION_WEAPON_NONE) return undefined
        if (modeRef.value === ANIM_OPTION_WEAPON_AUTO) {
            const current = equipped?.spec ?? lastSpec
            const currentValid = current !== undefined && weaponSpecOf(current.weaponId, undefined, formIdRef.value) !== undefined
                ? current
                : undefined
            return resolveAutoWeapon(source, currentValid, fallbackSpec(), formIdRef.value)
        }
        return weaponSpecOf(modeRef.value, undefined, formIdRef.value) ?? fallbackSpec()
    }

    const reload = (): void => {
        equipped?.dispose()
        equipped = undefined
        if (!enabledRef.value) return
        const spec = resolveSpec()
        if (spec === undefined) return
        const groups = world.getFocus()?.visuals.groups
        if (groups === undefined) return
        equipped = equipSkeletonWeapon(groups, spec, handedness)
        if (equipped !== undefined) lastSpec = spec
    }

    const mountContainer = document.createElement('span')
    const handle = mountVue(
        WeaponSelect,
        {
            formId: formIdRef,
            mode: modeRef,
            enabled: enabledRef,
            onModeChange: (value: string) => {
                refreshForm()
                modeRef.value = value
                reload()
            },
        },
        mountContainer,
    )
    await nextTick()
    const select = mountContainer.querySelector<HTMLSelectElement>(`#${WEAPON_SELECT_ID}`)!

    const syncForClip = (next: ClipWeaponSource): void => {
        source = next
        refreshForm()
        reload()
    }

    const setHandedness = (next: Handedness): void => {
        if (next === handedness) return
        handedness = next
        reload()
    }

    const setEnabled = (next: boolean): void => {
        if (enabledRef.value === next) return
        enabledRef.value = next
        if (!next) {
            equipped?.dispose()
            equipped = undefined
            return
        }
        refreshForm()
        reload()
    }

    return {
        select,
        reload,
        syncForClip,
        getHandedness: () => handedness,
        setHandedness,
        setEnabled,
        currentWeaponId: () => equipped?.spec.weaponId,
        isTwoHanded: () => equipped?.spec.twoHanded === true,
        dispose: () => {
            equipped?.dispose()
            equipped = undefined
            handle.unmount()
        },
    }
}
