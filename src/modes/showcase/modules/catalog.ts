import {Box3, Group, Mesh, Vector3} from 'three'
import type {ShowcaseModule} from '../module.ts'
import {setupShowcaseScene} from '../scene.ts'
import {bodyFormOf, HUMANOID_BODY_FORM_ID, type BodyForm} from '../../../entity/character/body_form/index.ts'
import type {AnimationContext} from '../../../entity/character/appearance/types.ts'
import {findWeaponLike} from '../../../character/weapon/catalog.ts'
import {DEFAULT_HANDEDNESS} from '../../../character/handedness.ts'
import {EMPTY_EQUIPMENT_STATE, equipSlotKey, withEquipmentAt} from '../../../character/equipment/types.ts'
import type {ItemDef} from '../../../inventory/items.ts'
import {createItemModel} from '../../play/inventory_ui/silhouette.ts'
import {equipItemIdOf, slotAccepts} from '../../../inventory/inventory.ts'
import {isShieldMeshId} from '../../../entity/character/appearance/weapon_mesh.ts'
import {
    ACTOR_JUMP_HEIGHT, ACTOR_SCALE, ACTOR_SPEED, CATALOG_CAMERA_DISTANCE, CATALOG_CAMERA_PITCH,
    CATALOG_CAMERA_TARGET_Y, CATALOG_CUBE_Y, CATALOG_FRAME_MARGIN, CATALOG_GAP, CATALOG_CREATURE_YAW,
    CATALOG_TURN_SPEED,
} from '../constants.ts'
import {mountVue} from '../../../ui/mount.ts'
import CatalogPanel from './CatalogPanel.vue'

const compatibleSlot = (form: BodyForm, def: ItemDef) =>
    form.equipSlots.find(slot => slotAccepts(def, equipSlotKey(slot.kind, slot.bodyPart), form.id))

const createReference = (form: BodyForm) => {
    const model = form.createModel({speed: ACTOR_SPEED, jumpHeight: ACTOR_JUMP_HEIGHT, scale: ACTOR_SCALE}, 0)
    const system = form.animation.createSystem({})
    const humanoid = form.id === HUMANOID_BODY_FORM_ID
    const anchor = new Group()
    anchor.add(model.group)
    anchor.rotation.y = humanoid ? 0 : CATALOG_CREATURE_YAW
    for (const mesh of model.colliderMeshes) mesh.visible = false

    const shieldHands = {main: false, off: false}
    const ctx = {
        stateTime: 0,
        horizontalSpeed: 0,
        humanoid: humanoid ? {holdMode: 'one_handed', handedness: DEFAULT_HANDEDNESS, shieldHands} : undefined,
        attackSegment: undefined,
        attackPhase: undefined,
        attackPhaseProgress: 0,
        attackTotalProgress: 0,
        attackPhaseIndex: 0,
        attackCharge: 0,
        attackHolding: false,
        weaponHeld: model.weaponMesh !== null,
    } satisfies AnimationContext
    const update = (dt: number): void => {
        ctx.stateTime += dt
        ctx.weaponHeld = model.weaponMesh !== null
        system.update(dt, model, 'idle', ctx)
        model.updateDeform?.()
    }

    const equip = (def?: ItemDef): void => {
        const slot = def && compatibleSlot(form, def)
        const id = def && equipItemIdOf(def)
        const equipment = slot && id
            ? withEquipmentAt(EMPTY_EQUIPMENT_STATE, slot.kind, slot.bodyPart, id)
            : EMPTY_EQUIPMENT_STATE
        model.removeWeapon()
        model.equipEquipmentState?.(equipment)
        const weapon = slot?.kind === 'weapon' && id ? findWeaponLike(id) : undefined
        shieldHands.main = weapon !== undefined && isShieldMeshId(weapon.mesh.id)
        if (weapon) {
            model.equipWeapon({
                main: weapon.mesh,
                mainMountJointId: weapon.mountJointId,
                mainMountRotation: weapon.mountRotation,
                mainMounts: weapon.mounts,
                mainAttackBoxes: weapon.attackBoxes,
            })
        }
        update(0)
    }

    const bounds = new Box3()
    const size = new Vector3()
    const measure = (): void => {
        anchor.position.set(0, 0, 0)
        anchor.updateMatrixWorld(true)
        bounds.makeEmpty()
        anchor.traverseVisible(node => {
            if (node instanceof Mesh) bounds.expandByObject(node, true)
        })
        bounds.getSize(size)
    }
    const dispose = (): void => {
        anchor.removeFromParent()
        model.dispose()
    }
    update(0)
    return {anchor, update, equip, measure, bounds, size, dispose}
}

// 图鉴只改变取景距离，人物和独立物品始终共用游戏世界的长度单位。
export const catalogModule: ShowcaseModule = {
    id: 'catalog',
    title: 'showcase.module.catalog.title',
    description: 'showcase.module.catalog.desc',
    setup: host => {
        const sceneCtx = setupShowcaseScene(host.renderer)

        let reference = createReference(bodyFormOf(HUMANOID_BODY_FORM_ID))
        sceneCtx.scene.add(reference.anchor)

        const itemGroup = new Group()
        sceneCtx.scene.add(itemGroup)
        let item: ReturnType<typeof createItemModel> | undefined
        const clearItem = (): void => {
            item?.group.removeFromParent()
            item?.dispose()
            item = undefined
        }

        const {camera, orbit} = sceneCtx
        const framePreview = (): void => {
            const width = Math.max(1, window.innerWidth)
            const height = Math.max(1, window.innerHeight)
            const available = panelHandle.host.firstElementChild?.getBoundingClientRect().left || width
            // 将投影中心移到面板左侧可用区域的中心。
            camera.setViewOffset(width, height, (width - available) / 2, 0, width, height)
            reference.measure()
            const {size, bounds, anchor} = reference
            const diameter = item ? Math.hypot(item.size.x, item.size.z) : 0
            const itemHeight = item?.size.y ?? 0
            const span = item ? size.x + CATALOG_GAP + diameter : size.x
            anchor.position.x = -span / 2 - bounds.min.x
            anchor.position.z = -(bounds.min.z + bounds.max.z) / 2
            itemGroup.position.x = (span - diameter) / 2
            itemGroup.position.y = Math.max(CATALOG_CUBE_Y, bounds.max.y / 2, itemHeight / 2)
            const top = Math.max(bounds.max.y, item ? itemGroup.position.y + itemHeight / 2 : 0)
            const viewHeight = Math.max(span * height / available, top)
            const distance = viewHeight * CATALOG_FRAME_MARGIN / (2 * Math.tan(camera.fov * Math.PI / 360))
            orbit.setOrientation(0, CATALOG_CAMERA_PITCH)
            orbit.target.set(0, Math.max(CATALOG_CAMERA_TARGET_Y, top / 2), 0)
            orbit.setDistance(Math.max(CATALOG_CAMERA_DISTANCE, distance + Math.max(size.z, diameter) / 2))
            orbit.update(0)
        }

        const showPreview = (def: ItemDef): void => {
            clearItem()
            reference.equip()
            item = createItemModel(def)
            itemGroup.rotation.y = 0
            itemGroup.add(item.group)
            framePreview()
        }

        const panelHandle = mountVue(CatalogPanel, {
            canEquip: (formId: string, def: ItemDef) => compatibleSlot(bodyFormOf(formId), def) !== undefined,
            onSelect: showPreview,
            onChangeForm: (formId: string) => {
                reference.dispose()
                reference = createReference(bodyFormOf(formId))
                sceneCtx.scene.add(reference.anchor)
                framePreview()
            },
            onEquip: (def: ItemDef | undefined) => {
                reference.equip(def)
                framePreview()
            },
        })
        framePreview()
        window.addEventListener('resize', framePreview, {signal: sceneCtx.signal})

        const updater = (dt: number): void => {
            reference.update(dt)
            if (item) itemGroup.rotation.y += dt * CATALOG_TURN_SPEED
            sceneCtx.orbit.update(dt)
            sceneCtx.followGrid()
            host.renderer.render(sceneCtx.scene, sceneCtx.camera)
        }

        return {
            updater,
            dispose: () => {
                clearItem()
                panelHandle.unmount()
                reference.dispose()
                sceneCtx.dispose()
            },
        }
    },
}
