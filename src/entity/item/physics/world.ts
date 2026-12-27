import {Mesh, type Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import type {SharedWorld} from '../../../physics/world.ts'
import {ITEM_COLLISION_GROUP, ITEM_COLLISION_MASK} from '../../../physics/constants.ts'
import {categoryCollisionGroups} from '../../../physics/collision_category.ts'
import {createColliderForBody} from '../../../physics/rapier_utils.ts'
import {applyRenderPose, captureObjectRenderPose, resetObjectRenderPose} from '../../../physics/render_interpolation.ts'
import type {EntityPanelInfo} from '../../common/types/entity_info.ts'
import {createEmitter, type SourceEventMap} from '../../common/types/event_emitter.ts'
import type {EntityType} from '../../constants.ts'
import type {InteractionTarget} from '../../../character/interaction/types.ts'
import {INTERACTION_MAX_DISTANCE} from '../../../character/interaction/types.ts'
import {findItemDef, itemDisplayName, itemStackLabel, savedStackCount} from '../../../inventory/items.ts'
import {translate} from '../../../i18n/index.ts'
import type {DroppedItemEntity, ItemEntityContext, ItemModelFactory, SavableItemEntry} from '../types.ts'
import {FLOAT_AMPLITUDE, FLOAT_HEIGHT, FLOAT_SPEED, FLOOR_CLEARANCE, PICKUP_WARNING_DURATION, SPIN_SPEED} from '../constants.ts'
import {createItemPanel} from '../ui/panel.ts'

const TYPE: EntityType = 'item'
const BADGE_LABEL = 'V'
const BADGE_COLOR = '#e9c46a'

export const setupItemEntities = (scene: Scene, shared: SharedWorld, createModel: ItemModelFactory): ItemEntityContext => {
    const {world} = shared
    const items: DroppedItemEntity[] = []
    const byId = new Map<number, DroppedItemEntity>()
    const panelInfo: EntityPanelInfo[] = []
    const sourceEvents = createEmitter<SourceEventMap>()
    let nextId = 1
    let selectedId: number | undefined
    let blockedId: number | undefined
    let warningTime = 0
    let pickupHandler: (defId: string, count: number) => boolean = () => false

    const rebuildPanelInfo = (): void => {
        panelInfo.length = 0
        for (const e of items) {
            panelInfo.push({
                id: e.id,
                type: TYPE,
                badgeLabel: BADGE_LABEL,
                badgeColor: BADGE_COLOR,
                rowText: e.rowText,
                /* 行文本含本地化物品名：语言切换后由 element_list 按需重算 */
                rowTextOf: () => {
                    const def = findItemDef(e.defId)
                    return `#${e.id} ${itemStackLabel(def === undefined ? e.defId : itemDisplayName(def), e.count)}`
                },
            })
        }
    }

    const add = (defId: string, count: number, x: number, y: number, z: number): DroppedItemEntity | undefined => {
        const def = findItemDef(defId)
        if (!def) return undefined
        const id = nextId++
        const [w, h, d] = def.dropSize
        const {group: mesh, size, dispose} = createModel(def)
        const scale = def.equipKind ? 1 : Math.max(w, h, d) / Math.max(size.x, size.y, size.z)
        mesh.scale.setScalar(scale)
        // 长武器也要在浮动最低点离地；传感器和存档坐标不随模型变化。
        const lift = Math.max(0, size.y * scale / 2 + FLOAT_AMPLITUDE + FLOOR_CLEARANCE - FLOAT_HEIGHT)
        mesh.position.set(x, y + FLOAT_HEIGHT + lift, z)
        scene.add(mesh)

        const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y + FLOAT_HEIGHT, z))
        const collider = RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
            .setSensor(true)
            .setCollisionGroups(categoryCollisionGroups(ITEM_COLLISION_GROUP, ITEM_COLLISION_MASK, 'item'))
        createColliderForBody(world, collider, body)

        const e: DroppedItemEntity = {
            id,
            defId,
            count,
            mesh,
            body,
            elapsed: 0,
            lift,
            disposeModel: dispose,
            rowText: `#${id} ${itemStackLabel(itemDisplayName(def), count)}`,
        }
        items.push(e)
        byId.set(id, e)
        rebuildPanelInfo()
        return e
    }

    const remove = (id: number): void => {
        const idx = items.findIndex(e => e.id === id)
        if (idx === -1) return
        const e = items[idx]
        const wasSelected = selectedId === id
        sourceEvents.emit('delete', id, wasSelected)
        if (wasSelected) select(undefined)
        scene.remove(e.mesh)
        e.disposeModel()
        world.removeRigidBody(e.body)
        items.splice(idx, 1)
        byId.delete(id)
        rebuildPanelInfo()
    }

    const select = (id: number | undefined): DroppedItemEntity | undefined => {
        selectedId = id
        sourceEvents.emit('select', id)
        return id === undefined ? undefined : byId.get(id)
    }

    const getSelectedId = (): number | undefined => selectedId

    const spawnAt = (x: number, y: number, z: number): void => {
        add('material_stone', 1, x, y, z)
    }

    const setTransform = (id: number, pos: {x: number; y: number; z: number}, _rotDeg: {x: number; y: number; z: number}): void => {
        const e = byId.get(id)
        if (e === undefined) return
        e.mesh.position.set(pos.x, pos.y + FLOAT_HEIGHT + e.lift, pos.z)
        resetObjectRenderPose(e.mesh)
        e.body.setTranslation({x: pos.x, y: pos.y + FLOAT_HEIGHT, z: pos.z}, true)
    }

    /** 每个物理步末记录掉落物可视位姿（含 preSync 的浮动 / 自转） */
    const captureRenderState = (): void => {
        for (const e of items) captureObjectRenderPose(e.mesh)
    }

    const syncPositions = (alpha?: number): void => {
        // 编辑模式直接保留 preSync 写入的姿态，不能回放移动物品时的旧插值历史。
        if (alpha === undefined) return
        for (const e of items) applyRenderPose(e.mesh, alpha)
    }

    const preSync = (dt: number, _time: number): void => {
        if (blockedId !== undefined) {
            warningTime -= dt
            if (warningTime <= 0) blockedId = undefined
        }
        for (const e of items) {
            e.elapsed += dt
            // 四元数插值写回欧拉角后，X/Z 可能同时为 π，必须重设全部轴。
            e.mesh.rotation.set(0, e.elapsed * SPIN_SPEED, 0)
            const t = e.body.translation()
            e.mesh.position.set(t.x, t.y + e.lift + Math.sin(e.elapsed * FLOAT_SPEED) * FLOAT_AMPLITUDE, t.z)
        }
    }

    const collectInteractionTargets = (actorX: number, actorY: number, actorZ: number, out: InteractionTarget[]): number => {
        let count = 0
        for (const e of items) {
            const t = e.body.translation()
            const dx = t.x - actorX
            const dy = t.y - actorY
            const dz = t.z - actorZ
            const dist = Math.hypot(dx, dz)
            if (dist > INTERACTION_MAX_DISTANCE || Math.abs(dy) > INTERACTION_MAX_DISTANCE) {
                if (blockedId === e.id) blockedId = undefined
                continue
            }
            const def = findItemDef(e.defId)
            out.push({
                key: `item:${e.id}`,
                kind: 'item',
                prompt: translate({
                    key: blockedId === e.id ? 'interact.prompt.pickup_full' : 'interact.prompt.pickup',
                    args: [itemStackLabel(def === undefined ? e.defId : itemDisplayName(def), e.count)],
                }),
                x: t.x,
                y: t.y,
                z: t.z,
                score: dist,
            })
            count++
        }
        return count
    }

    const activateInteraction = (key: string): boolean => {
        if (!key.startsWith('item:')) return false
        const id = Number(key.slice('item:'.length))
        if (!Number.isFinite(id)) return false
        const e = byId.get(id)
        if (e === undefined) return false
        if (!pickupHandler(e.defId, e.count)) {
            blockedId = id
            warningTime = PICKUP_WARNING_DURATION
            return true
        }
        blockedId = undefined
        remove(id)
        return true
    }

    const getSave = (): SavableItemEntry[] => items.map(e => {
        const t = e.body.translation()
        return {id: e.id, defId: e.defId, count: e.count, position: [t.x, t.y - FLOAT_HEIGHT, t.z], quaternion: [0, 0, 0, 1]}
    })

    const loadSave = (entries: readonly SavableItemEntry[]): Array<number | undefined> => {
        const created: Array<number | undefined> = []
        for (const e of [...items]) remove(e.id)
        for (const entry of entries) {
            const def = findItemDef(entry.defId)
            if (!def) {
                created.push(undefined)
                continue
            }
            const e = add(entry.defId, savedStackCount(def, entry.count), entry.position[0], entry.position[1], entry.position[2])
            created.push(e?.id)
        }
        return created
    }

    const ctxWithoutPanel: Omit<ItemEntityContext, 'panel'> = {
        type: TYPE,
        events: sourceEvents,
        panelInfo,
        drop: add,
        getAll: () => items,
        getById: (id: number) => byId.get(id),
        collectInteractionTargets,
        activateInteraction,
        setPickupHandler: (handler) => { pickupHandler = handler },
        getSave,
        loadSave,
        spawnAt,
        remove,
        select,
        getSelectedId,
        getMeshes: () => {
            const meshes: Mesh[] = []
            for (const item of items) item.mesh.traverseVisible(node => {
                if (node instanceof Mesh) meshes.push(node)
            })
            return meshes
        },
        getEntityList: () => items.map(e => ({id: e.id, mesh: e.mesh})),
        syncPositions,
        captureRenderState,
        setTransform,
        preSync,
    }

    return {
        ...ctxWithoutPanel,
        panel: createItemPanel(ctxWithoutPanel),
    }
}
