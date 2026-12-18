import {BoxGeometry, Group, Mesh} from 'three'
import type {Material} from 'three'
import type {ShowcaseModule} from '../module.ts'
import {setupShowcaseScene} from '../scene.ts'
import {createHumanoidModel} from '../../../entity/character/body_form/humanoid/body_form.ts'
import {HUMANOID_ANIMATION} from '../../../entity/character/body_form/humanoid/skeleton_animation/system.ts'
import type {AnimationContext} from '../../../entity/character/appearance/types.ts'
import {weaponPresetOrDefault} from '../../../character/weapon/catalog.ts'
import {DEFAULT_HANDEDNESS} from '../../../character/handedness.ts'
import {resolveArmorLoadout} from '../../../character/armor/catalog.ts'
import type {ItemCategory, ItemDef} from '../../../inventory/items.ts'
import {ITEM_CATEGORY_LABELS} from '../../../inventory/items.ts'
import {equipBodyPartLabelKey} from '../../../character/equipment/types.ts'
import {createGridBoxMaterial} from '../../../render/gridMaterial.ts'
import {scaleBoxUVs} from '../../../render/texture.ts'
import {TILE_SIZE} from '../../../render/constants.ts'
import {BOX_BADGE_COLORS, BOX_DEFAULT_BADGE_COLOR} from '../../../entity/box/constants.ts'
import type {BoxPresetId} from '../../../types/boxPreset.ts'
import type {AreaPresetId} from '../../../types/areaPreset.ts'
import {DEFAULT_GRID_COLOR} from '../../../render/constants.ts'
import {
    WATER_COLOR_DEEP, WATER_COLOR_SHALLOW,
    AIR_COLOR, AIR_EDGE_COLOR,
    FORCE_FIELD_COLOR, FORCE_FIELD_EDGE_COLOR,
} from '../../../entity/area/render/constants.ts'
import {ACTOR_JUMP_HEIGHT, ACTOR_SPEED, CATALOG_CAMERA_DISTANCE, CATALOG_CAMERA_TARGET_Y, CATALOG_CUBE_Y} from '../constants.ts'
import {translate} from '../../../i18n/index.ts'
import {mountVue} from '../../../ui/mount.ts'
import CatalogPanel from './CatalogPanel.vue'

/** 类别代表色（图鉴格子图标着色 / 非装备类预览方块取色） */
const CATEGORY_COLORS: Record<ItemCategory, number> = {
    weapon: 0xc96a5a,
    armor: 0x5a7fc9,
    limb: 0x7a9a6a,
    breath: 0xc95ab0,
    block: 0x8a97a8,
    consumable: 0x5abf86,
    material: 0xb09055,
    key: 0xd4af37,
}

/** 十六进制色串（`#rrggbb`）→ 数值（供预览材质取色） */
const hexToNum = (hex: string): number => parseInt(hex.slice(1), 16)

/** 箱型预设预览取色（复用箱子徽章底色，避免颜色漂移） */
const BOX_PRESET_PREVIEW: Record<BoxPresetId, {base: number; grid: number}> = {
    common: {base: hexToNum(BOX_DEFAULT_BADGE_COLOR), grid: DEFAULT_GRID_COLOR},
    destructible: {base: hexToNum(BOX_BADGE_COLORS.destructible), grid: DEFAULT_GRID_COLOR},
    burning: {base: hexToNum(BOX_BADGE_COLORS.burning), grid: DEFAULT_GRID_COLOR},
    magnet: {base: hexToNum(BOX_BADGE_COLORS.magnet), grid: DEFAULT_GRID_COLOR},
    elastic: {base: hexToNum(BOX_BADGE_COLORS.elastic), grid: DEFAULT_GRID_COLOR},
}

/** 非箱子方块物品预览取色（区域按预设取色） */
const AREA_PRESET_PREVIEW: Record<AreaPresetId, {base: number; grid: number}> = {
    water: {base: WATER_COLOR_DEEP, grid: WATER_COLOR_SHALLOW},
    air: {base: AIR_COLOR, grid: AIR_EDGE_COLOR},
    force_field: {base: FORCE_FIELD_COLOR, grid: FORCE_FIELD_EDGE_COLOR},
}

/** 方块物品预览取色：箱子按预设取色，区域按区域预设取色 */
const blockPreviewOf = (def: ItemDef): {base: number; grid: number} | undefined => {
    if (def.boxPreset !== undefined) return BOX_PRESET_PREVIEW[def.boxPreset]
    if (def.areaPreset !== undefined) return AREA_PRESET_PREVIEW[def.areaPreset]
    return undefined
}

const isEquipment = (def: ItemDef): boolean => def.category === 'weapon' || def.category === 'armor'

/** 类别代表色（CSS `#rrggbb`，用于图标着色） */
const categoryColorHex = (def: ItemDef): string => `#${CATEGORY_COLORS[def.category].toString(16).padStart(6, '0')}`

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

        /* —— 预览：展示人体（装备）+ 代表方块（方块 / 其它） —— */
        const model = createHumanoidModel({speed: ACTOR_SPEED, jumpHeight: ACTOR_JUMP_HEIGHT, scale: 1}, 0)
        sceneCtx.scene.add(model.group)
        /* 图鉴预览不展示物理碰撞箱（半胶囊可视化） */
        for (const m of model.colliderMeshes) m.visible = false
        const system = HUMANOID_ANIMATION.createSystem()

        const cubeGroup = new Group()
        cubeGroup.position.y = CATALOG_CUBE_Y
        sceneCtx.scene.add(cubeGroup)
        let cube: Mesh | null = null
        const clearCube = (): void => {
            if (cube === null) return
            cubeGroup.remove(cube)
            cube.geometry.dispose()
            ;(cube.material as Material).dispose()
            cube = null
        }
        const showCube = (base: number, grid: number, size: number): void => {
            clearCube()
            const geo = new BoxGeometry(size, size, size)
            scaleBoxUVs(geo, size, size, size, TILE_SIZE)
            cube = new Mesh(geo, createGridBoxMaterial(base, grid))
            cubeGroup.add(cube)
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
                cubeGroup.visible = false
                clearCube()
                applyItemToModel(model, def)
                return
            }
            modelVisible = false
            model.group.visible = false
            cubeGroup.visible = true
            if (def === undefined) {
                clearCube()
                return
            }
            const blockColors = blockPreviewOf(def)
            if (blockColors !== undefined) {
                showCube(blockColors.base, blockColors.grid, 0.6)
            } else {
                const base = CATEGORY_COLORS[def.category]
                showCube(base, base, 0.4)
            }
        }

        const panelHandle = mountVue(CatalogPanel, {
            categoryColorHex,
            subLineOf,
            onSelect: (def: ItemDef) => { showPreview(def) },
        })

        /* —— 逐帧：装备预览驱动待机动画；方块预览缓慢自转；渲染 —— */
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
                cubeGroup.rotation.y += dt * 0.8
            }
            sceneCtx.orbit.update(dt)
            sceneCtx.followGrid()
            host.renderer.render(sceneCtx.scene, sceneCtx.camera)
        }

        return {
            updater,
            dispose: () => {
                clearCube()
                panelHandle.unmount()
                model.dispose()
                sceneCtx.dispose()
            },
        }
    },
}
