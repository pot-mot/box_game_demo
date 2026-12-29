import {createPoseProcessing} from '../pose_processing/system.ts'
import type {Object3D, Scene} from 'three'
import type {SharedWorld} from '../../../physics/world.ts'
import {type ContactTracker, createContactTracker} from '../../../physics/contact_tracking.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import type {AIContext} from '../ai/types.ts'
import type {CharacterDebugView as CharacterDebugViewKind} from '../../../character/debug_views.ts'
import type {AppearanceSystem, CreatureModel} from '../appearance/types.ts'
import type {WeaponTrail} from '../appearance/weapon_trail.ts'
import type {AttackVfx} from '../appearance/attack_vfx.ts'
import type {createMaterialEffects} from '../combat_vfx/material_effects.ts'
import type {CharacterDebugView} from '../render/debug_view.ts'
import type {EntityPanelInfo} from '../../common/types/entity_info.ts'
import {createEmitter} from '../../common/types/event_emitter.ts'
import type {RuntimeEquipmentColliderSpec} from './equipment_runtime.ts'
import {createShieldColliders} from './shield_collider.ts'

/** 每个角色世界独立持有的引擎资源和索引；各子系统只接收所需字段。 */
export const createCharacterRegistry = (scene: Scene, shared: SharedWorld) => {
    const {world} = shared
    const characters: CharacterEntity[] = []
    const aiMap = new Map<number, AIContext>()
    const bodyCharMap = new Map<number, CharacterEntity>()
    /** 角色 id → 实体（战斗目标 / 瞄准目标查询 O(1)，避免逐帧对 characters 线性扫描） */
    const charById = new Map<number, CharacterEntity>()
    /** 角色碰撞 mesh → 物理刚体 handle（Rapier 射线查询排除自身 / 战斗目标用；每帧重建） */
    const meshBodyHandle = new Map<Object3D, number>()
    const aiTargetDirs = new Map<number, {dx: number; dz: number}>()
    const appearanceModels = new Map<number, CreatureModel>()
    const appearanceSystems = new Map<number, AppearanceSystem>()
    const weaponTrails = new Map<number, WeaponTrail>()
    const attackVfx = new Map<number, AttackVfx>()
    const facingAngles = new Map<number, number>()
    const previousFacingAngles = new Map<number, number>()
    const smoothedTurnRates = new Map<number, number>()
    /** 竖直体形游泳俯卧视觉平滑倾角（消除 swimming ↔ floating / swim_attacking 瞬切抖动） */
    const swimPitchAngles = new Map<number, number>()
    /** 盾遮挡体系统（每持盾角色的无父刚体 sensor 碰撞体 + handle → 持盾角色 id 反查） */
    const shields = createShieldColliders(world, id => facingAngles.get(id) ?? 0)
    /** 角色调试可视化（碰撞 / 攻击 / 受击 / 攻击检测区 / 视线调试；由各模式开关驱动） */
    const debugViews = new Map<number, CharacterDebugView>()
    /** 角色 id → 装备扩展碰撞体规格（与 entity.equipmentColliders 一一对应） */
    const equipmentColliderSpecs = new Map<number, readonly RuntimeEquipmentColliderSpec[]>()
    /** 模式级调试开关：新建角色时套用当前开关状态 */
    const debugVisibility: Record<CharacterDebugViewKind, boolean> = {
        collision: false,
        attack: false,
        hurt: false,
        detect: false,
        vision: false,
    }
    const events = createEmitter<{ delete: [id: number, wasSelected: boolean]; select: [id: number | undefined] }>()
    const panelInfos: EntityPanelInfo[] = []

    /** 活跃接触对（从碰撞事件总线维护），供地面检测 / AI 推挤 / 分离使用 */
    const contactTracker: ContactTracker = createContactTracker(shared.eventBus)
    /** 材质表面效果（受击闪红 + 翻滚无敌半透明白） */
    const materialEffects = new Map<number, ReturnType<typeof createMaterialEffects>>()

    return {
        processing: createPoseProcessing(shared),
        scene, shared, world, characters, aiMap, bodyCharMap, charById, meshBodyHandle, aiTargetDirs,
        appearanceModels, appearanceSystems, weaponTrails, attackVfx, facingAngles, previousFacingAngles, smoothedTurnRates, swimPitchAngles,
        shields, debugViews, equipmentColliderSpecs, debugVisibility, events, panelInfos, contactTracker,
        materialEffects,
    }
}

export type CharacterRegistry = ReturnType<typeof createCharacterRegistry>
