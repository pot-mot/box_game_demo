import {Box3, Group, Vector3} from 'three'
import type {ShowcaseModule} from '../module.ts'
import {setupShowcaseScene} from '../scene.ts'
import {createHumanoidModel} from '../../../entity/character/body_form/humanoid/body_form.ts'
import {HUMANOID_ANIMATION} from '../../../entity/character/body_form/humanoid/skeleton_animation/system.ts'
import type {AnimationContext} from '../../../entity/character/appearance/types.ts'
import {weaponPresetOrDefault} from '../../../character/weapon/catalog.ts'
import {DEFAULT_HANDEDNESS} from '../../../character/handedness.ts'
import {resolveArmorLoadout} from '../../../character/armor/catalog.ts'
import type {ItemDef} from '../../../inventory/items.ts'
import {ITEM_CATEGORY_LABELS} from '../../../inventory/items.ts'
import {equipBodyPartLabelKey} from '../../../character/equipment/types.ts'
import {createItemModel, type ItemModel} from '../../play/inventory_ui/silhouette.ts'
import {ITEM_DISPLAY_SIZE} from '../../play/inventory_ui/constants.ts'
import {ACTOR_JUMP_HEIGHT, ACTOR_SPEED, CATALOG_CAMERA_DISTANCE, CATALOG_CAMERA_TARGET_Y, CATALOG_CUBE_Y} from '../constants.ts'
import {translate} from '../../../i18n/index.ts'
import {mountVue} from '../../../ui/mount.ts'
import CatalogPanel from './CatalogPanel.vue'

const isEquipment = (def: ItemDef): boolean => def.category === 'weapon' || def.category === 'armor'

/** 把物品定义装备到展示人体上（武器 → 主手；护甲 → 对应槽；其余 → 空手无甲） */
const applyItemToModel = (model: ReturnType<typeof createHumanoidModel>, def: ItemDef | undefined): void => {
    model.removeWeapon()
    model.removeArmor()
    if (def === undefined) return
    if (def.category === 'weapon' && def.weaponId !== undefined) {
        model.equipWeapon({main: weaponPresetOrDefault(def.weaponId).mesh})
    } else if (def.category === 'armor' && def.armorId !== undefined && def.equipSlot !== undefined) {
        model.equipArmor(resolveArmorLoadout({[def.equipSlot]: def.armorId}))
    }
}

/** 详情副名：类别（+ 装备槽 / 方块实体类型） */
const subLineOf = (def: ItemDef): string => {
    const category = translate(ITEM_CATEGORY_LABELS[def.category])
    if (def.equipSlot !== undefined) {
        const key = equipBodyPartLabelKey(def.equipSlot)
        return `${category} · ${key !== undefined ? translate(key) : def.equipSlot}`
    }
    if (def.boxPreset !== undefined) return `${category} · ${def.boxPreset}`
    if (def.areaPreset !== undefined) return `${category} · ${def.areaPreset}`
    if (def.blockType !== undefined) return `${category} · ${def.blockType}`
    return category
}

/**
 * 全物品图鉴子模块。
 *
 * 内容：右侧**格子**式清单按类别分区展示 `ITEM_DEFS` 全量物品（全部武器 / 护甲 / 方块 + 消耗品 / 材料 / 钥匙），
 * 点击格子即选中；左侧 3D 场景**预览**所选物品——武器 / 护甲在展示人体上即时装配，方块与其它物品以代表方块展示。
 * 起到玩家图鉴效果（浏览全部物品数据与外观）。相机锁定聚焦预览物，可环绕观察。
 */
export const catalogModule: ShowcaseModule = {
    id: 'catalog',
    title: 'showcase.module.catalog.title',
    description: 'showcase.module.catalog.desc',
    setup: host => {
        const sceneCtx = setupShowcaseScene(host.renderer)

        /* —— 预览：展示人体（装备）+ 独立物品模型 —— */
        const model = createHumanoidModel({speed: ACTOR_SPEED, jumpHeight: ACTOR_JUMP_HEIGHT, scale: 1}, 0)
        sceneCtx.scene.add(model.group)
        /* 图鉴预览不展示物理碰撞箱（半胶囊可视化） */
        for (const m of model.colliderMeshes) m.visible = false
        const system = HUMANOID_ANIMATION.createSystem()

        const itemGroup = new Group()
        itemGroup.position.y = CATALOG_CUBE_Y
        sceneCtx.scene.add(itemGroup)
        let item: ItemModel | undefined
        const clearItem = (): void => {
            item?.group.removeFromParent()
            item?.dispose()
            item = undefined
        }

        /* 默认自由飞行：把注视中心对准展示人体（不进入聚焦），WASDZX 可自由环绕观察 */
        sceneCtx.orbit.target.set(0, CATALOG_CAMERA_TARGET_Y, 0)
        sceneCtx.orbit.setDistance(CATALOG_CAMERA_DISTANCE)

        /* —— 预览切换 —— */
        let modelVisible = true
        const showPreview = (def: ItemDef | undefined): void => {
            if (def !== undefined && isEquipment(def)) {
                modelVisible = true
                model.group.visible = true
                itemGroup.visible = false
                clearItem()
                applyItemToModel(model, def)
                return
            }
            modelVisible = false
            model.group.visible = false
            itemGroup.visible = true
            if (def === undefined) {
                clearItem()
                return
            }
            clearItem()
            item = createItemModel(def)
            const size = new Box3().setFromObject(item.group, true).getSize(new Vector3())
            item.group.scale.setScalar(ITEM_DISPLAY_SIZE / Math.max(size.x, size.y, size.z))
            itemGroup.add(item.group)
        }

        const panelHandle = mountVue(CatalogPanel, {
            subLineOf,
            onSelect: (def: ItemDef) => { showPreview(def) },
        })

        /* —— 逐帧：装备预览驱动待机动画；独立物品缓慢自转；渲染 —— */
        let stateTime = 0
        const updater = (dt: number): void => {
            if (modelVisible) {
                stateTime += dt
                const ctx: AnimationContext = {
                    stateTime,
                    horizontalSpeed: 0,
                    humanoid: {holdMode: 'one_handed', handedness: DEFAULT_HANDEDNESS, shieldHands: {main: false, off: false}},
                    attackSegment: undefined,
                    attackPhase: undefined,
                    attackPhaseProgress: 0,
                    attackTotalProgress: 0,
                    attackPhaseIndex: 0,
                    attackCharge: 0,
                    attackHolding: false,
                    weaponHeld: model.weaponMesh !== null,
                }
                system.update(dt, model, 'idle', ctx)
            } else {
                itemGroup.rotation.y += dt * 0.8
            }
            sceneCtx.orbit.update(dt)
            sceneCtx.followGrid()
            host.renderer.render(sceneCtx.scene, sceneCtx.camera)
        }

        return {
            updater,
            dispose: () => {
                clearItem()
                panelHandle.unmount()
                model.dispose()
                sceneCtx.dispose()
            },
        }
    },
}
