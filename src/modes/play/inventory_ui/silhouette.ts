import {Box3, Group, LineSegments, Mesh, MeshStandardMaterial, TorusGeometry, Vector3, type Object3D} from 'three'
import {createBoxMesh} from '../../../entity/box/render/index.ts'
import {boxPresetConfig} from '../../../entity/box/presets.ts'
import {createMeshBuilder, type MeshBuilder} from '../../../entity/common/render/mesh_builder.ts'
import {buildProjectileVisual} from '../../../entity/character/projectile/mesh.ts'
import {coloredGridTexture} from '../../../render/texture.ts'
import {findArmorPreset, findLimbPreset} from '../../../character/armor/catalog.ts'
import {EMPTY_EQUIPMENT_STATE, withEquipmentAt} from '../../../character/equipment/types.ts'
import {breathModuleOf} from '../../../character/weapon/breath_module.ts'
import {findWeaponPreset} from '../../../character/weapon/catalog.ts'
import {createWeaponMesh, isShieldMeshId} from '../../../entity/character/appearance/weapon_mesh.ts'
import {bodyFormOf} from '../../../entity/character/body_form/index.ts'
import type {ItemDef} from '../../../inventory/items.ts'
import {CATEGORY_COLORS, blockPreviewOf, ITEM_BLOCK_BODY, ITEM_BLOCK_TILT, ITEM_YAW, KEY_SHAPE, FLASK_SHAPE, STONE_SHAPE} from './constants.ts'

export interface ItemModel {
    readonly group: Group
    readonly dispose: () => void
}

/** 复制所选部件的世界变换，几何与材质仍由原模型统一释放。 */
const extractParts = (root: Object3D, include: (mesh: Mesh) => boolean): Group => {
    const group = new Group()
    root.traverseVisible(node => {
        if (!(node instanceof Mesh) || !include(node)) return
        const part = node.clone(false)
        node.matrixWorld.decompose(part.position, part.quaternion, part.scale)
        group.add(part)
    })
    return group
}

const equipmentModel = (def: ItemDef): ItemModel | undefined => {
    const breath = breathModuleOf(def.breathModuleId)
    if (breath) {
        const visual = buildProjectileVisual(breath.projectile, breath.mesh)
        visual.group.rotation.y = Math.PI / 2
        return visual
    }
    const weapon = def.weaponId === undefined ? undefined : findWeaponPreset(def.weaponId)
    if (weapon?.mesh && weapon.mesh.id !== 'none') {
        const {group, cleanup} = createWeaponMesh(weapon.mesh)
        const id = weapon.mesh.id
        group.rotation.set(0, Math.PI / 2, 0)
        if (isShieldMeshId(id)) group.rotation.set(Math.PI / 2, 0, 0)
        if (id === 'crossbow') group.rotation.set(0, 0, 0)
        if (id === 'bow') group.rotateX(Math.PI / 2)
        return {group, dispose: cleanup}
    }
    const piece = findArmorPreset(def.armorId) ?? findLimbPreset(def.limbId)
    if (piece === undefined || def.equipKind === undefined) return undefined
    const form = bodyFormOf(piece.allowedBodyFormIds?.[0])
    const model = form.createModel({speed: 0, jumpHeight: 0, scale: 1}, 0)
    // 染色肢体沿用原网格。按实际换材质的部件提取，避免躯干连同头、腿和尾巴一起复制。
    const base = new Map<Mesh, Mesh['material']>()
    model.group.traverse(node => {
        if (node instanceof Mesh) base.set(node, node.material)
    })
    model.equipEquipmentState?.(withEquipmentAt(EMPTY_EQUIPMENT_STATE, def.equipKind, piece.slot, piece.id))
    // 成对护具只取单侧，避免两臂间的留白挤压剪影。
    const single = form.id === 'humanoid' && (piece.slot === 'arms' || piece.slot === 'legs')
    const root = single ? model.jointGroups.get(piece.slot === 'arms' ? 'rightArmShoulder' : 'rightLegHip') : undefined
    model.group.rotation.y = ITEM_YAW
    model.group.updateMatrixWorld(true)
    const group = extractParts(root ?? model.group, mesh => base.get(mesh) !== mesh.material)
    if (group.children.length) return {group, dispose: model.dispose}
    model.dispose()
}

const buildFlask = (b: MeshBuilder, size: NonNullable<ItemDef['flaskSize']>): void => {
    const f = FLASK_SHAPE
    const bottle = f[size]
    const {radius, bodyHeight, shoulderHeight, sides} = bottle
    const glass = b.material(CATEGORY_COLORS.consumable)
    const trim = b.materialById(bottle.trim)
    const neckBase = bodyHeight + shoulderHeight
    const neckHeight = f.height - neckBase - f.lipHeight - f.corkHeight
    b.add(b.cylinder(radius, radius, bodyHeight, sides), glass, 0, bodyHeight / 2, 0)
    b.add(b.cylinder(f.neckRadius, radius, shoulderHeight, sides), glass, 0, bodyHeight + shoulderHeight / 2, 0)
    b.add(b.cylinder(f.neckRadius, f.neckRadius, neckHeight, sides), glass, 0, neckBase + neckHeight / 2, 0)
    b.add(b.cylinder(f.lipRadius, f.lipRadius, f.lipHeight, sides), trim, 0, neckBase + neckHeight + f.lipHeight / 2, 0)
    b.add(b.cylinder(f.neckRadius, f.neckRadius, f.corkHeight, sides), b.materialById('wood'), 0, f.height - f.corkHeight / 2, 0)
    const band = radius + f.bandThickness
    b.add(b.cylinder(band, band, f.bandHeight, sides), trim, 0, bodyHeight - f.bandInset, 0)
    if (size === 'large') b.add(b.cylinder(band, band, f.bandHeight, sides), trim, 0, f.bandInset, 0)
}

/** 实体箱子保留表面纹理，叠加特性徽章色。区域使用图鉴的独立网格材质，无需场景折射缓冲。 */
const propModel = (def: ItemDef): ItemModel => {
    const block = blockPreviewOf(def)
    if (def.boxPreset && block) {
        const {mesh} = createBoxMesh(boxPresetConfig(def.boxPreset, ITEM_BLOCK_BODY))
        if (mesh.material instanceof MeshStandardMaterial) mesh.material.color.setHex(block.base)
        const group = new Group()
        group.add(mesh)
        group.rotation.set(ITEM_BLOCK_TILT, ITEM_YAW, 0)
        return {group, dispose: () => mesh.traverse(node => {
            if (!(node instanceof Mesh || node instanceof LineSegments)) return
            node.geometry.dispose()
            if (Array.isArray(node.material)) node.material.forEach(m => m.dispose())
            else node.material.dispose()
        })}
    }
    const b = createMeshBuilder()
    if (block) {
        const mat = b.material(CATEGORY_COLORS[def.category])
        mat.map = coloredGridTexture(block.base, block.grid)
        b.add(b.box(1, 1, 1), mat, 0, 0, 0)
        b.group.rotation.set(ITEM_BLOCK_TILT, ITEM_YAW, 0)
    } else if (def.category === 'key') {
        const mat = b.material(CATEGORY_COLORS[def.category])
        const ring = new TorusGeometry(...KEY_SHAPE.ring)
        b.trackGeometry(ring)
        b.add(ring, mat, 0, KEY_SHAPE.ringY, 0)
        b.add(b.box(...KEY_SHAPE.shaft), mat, 0, KEY_SHAPE.shaftY, 0)
        for (const y of KEY_SHAPE.teethY) b.add(b.box(...KEY_SHAPE.tooth), mat, KEY_SHAPE.toothX, y, 0)
        b.group.rotation.z = -ITEM_YAW
    } else if (def.flaskSize) {
        buildFlask(b, def.flaskSize)
    } else {
        b.add(b.ellipsoid(...STONE_SHAPE), b.material(CATEGORY_COLORS[def.category]), 0, 0, 0, ITEM_YAW)
    }
    return {group: b.group, dispose: b.dispose}
}

/** 按实际可见顶点居中，排除武器命中标记及隐藏碰撞体。 */
export const createItemModel = (def: ItemDef): ItemModel & {readonly size: Vector3} => {
    const {group, dispose} = equipmentModel(def) ?? propModel(def)
    const wrapper = new Group()
    wrapper.add(group)
    group.updateMatrixWorld(true)
    const center = new Vector3()
    const bounds = new Box3()
    group.traverseVisible(node => {
        if (node instanceof Mesh) bounds.expandByObject(node, true)
    })
    group.position.sub(bounds.getCenter(center))
    return {group: wrapper, size: bounds.getSize(new Vector3()), dispose}
}
