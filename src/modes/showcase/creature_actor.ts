import {Box3, Group, Mesh, Sprite} from 'three'
import type {Material, Scene} from 'three'
import {bodyFormOf} from '../../entity/character/body_form/index.ts'
import type {AnimationContext, CreatureModel} from '../../entity/character/appearance/types.ts'
import type {AppearanceSystem} from '../../entity/character/appearance/types.ts'
import {createActorDebug} from './actor_debug.ts'
import type {EquipmentState} from '../../character/equipment/types.ts'
import type {WeaponConfig} from '../../character/weapon/catalog.ts'
import {ACTOR_JUMP_HEIGHT, ACTOR_SCALE, DIMMED_OPACITY} from './constants.ts'
import {movementDefaults} from '../../character/movement.ts'
import type {NameLabel} from './label.ts'
import type {ShowcaseActorHandle, ShowcaseAction} from './actor_handle.ts'
import {applyShowcaseRootPosture, showcaseHorizontalSpeed, showcaseVerticalSpeed} from './root_posture.ts'

/** 体形展示角色：在通用展示角色接口上暴露当前动作与标签高度 */
export interface CreatureShowcaseActor extends ShowcaseActorHandle {
    readonly state: ShowcaseAction
    readonly setAction: (action: ShowcaseAction) => void
    /** 头顶标签高度（按模型实际高度计算的锚点上方高度，供创建标签时传入） */
    readonly labelHeight: number
}

export interface CreatureActorInit {
    readonly id: number
    readonly scene: Scene
    readonly x: number
    readonly z: number
    /** 展示名（面板 / 头顶标签） */
    readonly name: string
    /** 副名（面板显示） */
    readonly subtitle: string
    /** 体形 id（`BodyForm.id`，如 wolf / horse / wyvern） */
    readonly bodyFormId: string
    /** 可选：全套护甲 / 肢体外观（按体形槽位挂载） */
    readonly equipment?: EquipmentState
    /** 可选：展示武器（挂体形主挂点；天然武器可带逐关节 mounts） */
    readonly weapon?: WeaponConfig
}

/** 变暗前的材质状态快照（恢复时精确还原） */
interface MaterialSnapshot {
    readonly material: Material
    readonly opacity: number
    readonly transparent: boolean
}

/**
 * 体形（非人形）展示驱动器：狼 / 马 / 双足飞龙等 `BodyForm` 的外观 + 动画展示。
 *
 * 动作由左侧面板经 `setAction()` 切换（不再定时轮换）：默认待机，可切到全部非攻击基础状态。
 * 行走 / 游泳按动作注入水平速度 使步频正常、位置原地不动（纯动画展示）；
 * 游泳额外镜像生产 `world.ts` 的俯卧根姿态。动画由体形计划自带的 `createAnimation()` 提供
 * （狼 / 马 / wyvern 各自的 `clips` / `pose_fns`），动作切换触发快照混合。
 */
export const createCreatureActor = (init: CreatureActorInit): CreatureShowcaseActor => {
    const {id, scene, x, z, name, subtitle, bodyFormId} = init

    const form = bodyFormOf(bodyFormId)
    const pace = movementDefaults(form.id)
    /* 体形固定调色板与阵营无关；faction 仅人形使用，传 0 */
    const model: CreatureModel = form.createModel(
        {speed: pace.speed, jumpHeight: ACTOR_JUMP_HEIGHT, scale: ACTOR_SCALE},
        0,
    )
    const system: AppearanceSystem = form.animation.createSystem({})

    /* 装备外观：护甲 / 肢体按体形 `equipSlots` 挂载；武器可带逐关节 mounts（如飞龙双翼爪） */
    if (init.equipment !== undefined) model.equipEquipmentState?.(init.equipment)
    if (init.weapon !== undefined) {
        model.equipWeapon({
            main: init.weapon.mesh,
            ...(init.weapon.mountJointId !== undefined ? {mainMountJointId: init.weapon.mountJointId} : {}),
            ...(init.weapon.mountRotation !== undefined ? {mainMountRotation: init.weapon.mountRotation} : {}),
            mainMounts: init.weapon.mounts,
            mainAttackBoxes: init.weapon.attackBoxes,
        })
    }

    const anchor = new Group()
    anchor.position.set(x, 0, z)
    anchor.add(model.group)
    scene.add(anchor)

    /* 标签高度按模型实际高度计算（各体形差异大：狼矮 / 马龙高），避免标签压进身体 */
    model.group.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(model.group)
    const labelHeight = bounds.max.y + 0.35

    /* 调试箱（物理碰撞箱 / 受击箱 / 攻击箱）：默认全隐 */
    const debug = createActorDebug(scene, model, form.skeleton.hurtProfile)

    /* —— 当前动作（由左侧面板切换） —— */
    let currentState: ShowcaseAction = 'idle'
    let stateTime = 0
    const centerOffsetY = form.base.centerOffsetY * ACTOR_SCALE

    const applyAnimation = (dt: number): void => {
        const ctx: AnimationContext = {
            stateTime,
            horizontalSpeed: showcaseHorizontalSpeed(currentState, pace),
            verticalSpeed: showcaseVerticalSpeed(currentState, pace),
            attackSegment: undefined,
            attackPhase: undefined,
            attackPhaseProgress: 0,
            attackTotalProgress: 0,
            attackPhaseIndex: 0,
            attackCharge: 0,
            attackHolding: false,
            weaponHeld: false,
        }
        system.update(dt, model, currentState, ctx)
        applyShowcaseRootPosture(model.group, currentState, centerOffsetY, form.uprightRoot !== false)
    }

    const update = (dt: number): void => {
        stateTime += dt
        applyAnimation(dt)
    }

    const setAction = (action: ShowcaseAction): void => {
        if (action === currentState) return
        currentState = action
        stateTime = 0
        applyAnimation(0)
    }

    /* —— 头顶名称标签 —— */
    let labelDispose: (() => void) | null = null
    const attachLabel = (label: NameLabel): void => {
        anchor.add(label.sprite)
        labelDispose = label.dispose
    }

    /* —— 聚焦变暗 —— */
    let dimmed = false
    const saved: MaterialSnapshot[] = []
    const setDimmed = (on: boolean): void => {
        if (on === dimmed) return
        dimmed = on
        if (on) {
            anchor.traverse(obj => {
                if (!(obj instanceof Mesh || obj instanceof Sprite)) return
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
                for (const m of mats) {
                    saved.push({material: m, opacity: m.opacity, transparent: m.transparent})
                    m.transparent = true
                    m.opacity = DIMMED_OPACITY
                }
            })
        } else {
            for (const snap of saved) {
                snap.material.opacity = snap.opacity
                snap.material.transparent = snap.transparent
            }
            saved.length = 0
        }
    }

    const dispose = (): void => {
        setDimmed(false)
        debug.dispose()
        labelDispose?.()
        model.dispose()
        scene.remove(anchor)
    }

    return {
        id, anchor, weaponName: name, attackModuleLabel: subtitle, factionColor: 0,
        update, setAction, attachLabel, setDimmed, dispose,
        setDebugVisible: (kind, on) => debug.setVisible(kind, on),
        debugTick: () => debug.tick(),
        get state() { return currentState },
        labelHeight,
    }
}
