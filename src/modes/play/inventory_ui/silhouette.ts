import {Mesh, Vector3, type Object3D} from 'three'
import {findArmorPreset, findLimbPreset} from '../../../character/armor/catalog.ts'
import {EMPTY_EQUIPMENT_STATE, withEquipmentAt} from '../../../character/equipment/types.ts'
import {findWeaponPreset} from '../../../character/weapon/catalog.ts'
import {createWeaponMesh, isShieldMeshId} from '../../../entity/character/appearance/weapon_mesh.ts'
import {bodyFormOf} from '../../../entity/character/body_form/index.ts'
import type {ItemDef} from '../../../inventory/items.ts'
import {SILHOUETTE_UNITS, STATIC_PROFILES} from './constants.ts'

interface Profile {
    readonly path: string
    readonly viewBox: string
}

const cache = new Map<string, Profile>()

/** 同向三角形在 SVG 非零环绕规则下取并集，保留模型凹口和孔洞。只缓存路径，不持有网格。 */
const projectMeshes = (root: Object3D, include: (mesh: Mesh) => boolean): Profile | undefined => {
    root.updateMatrixWorld(true)
    const point = new Vector3()
    let left = Infinity
    let right = -Infinity
    let top = Infinity
    let bottom = -Infinity
    const faces: string[] = []
    root.traverseVisible(mesh => {
        if (!(mesh instanceof Mesh) || !include(mesh)) return
        const positions = mesh.geometry.getAttribute('position')
        const index = mesh.geometry.index
        const vertices = Array.from({length: positions.count}, (_, i) => {
            point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld)
            const x = Math.round(point.x * SILHOUETTE_UNITS)
            const y = Math.round(-point.y * SILHOUETTE_UNITS)
            left = Math.min(left, x)
            right = Math.max(right, x)
            top = Math.min(top, y)
            bottom = Math.max(bottom, y)
            return {x, y}
        })
        const vertex = (i: number) => vertices[index?.getX(i) ?? i]
        for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
            const a = vertex(i)
            const b = vertex(i + 1)
            const c = vertex(i + 2)
            if ((b.x - a.x) * (c.y - a.y) >= (b.y - a.y) * (c.x - a.x)) continue
            faces.push(`M${a.x} ${a.y}L${b.x} ${b.y} ${c.x} ${c.y}Z`)
        }
    })
    if (!faces.length) return undefined
    return {path: faces.join(''), viewBox: `${left} ${top} ${right - left} ${bottom - top}`}
}

const equipmentProfile = (def: ItemDef): Profile | undefined => {
    const weapon = def.weaponId === undefined ? undefined : findWeaponPreset(def.weaponId)
    if (weapon?.mesh !== undefined) {
        const {group, cleanup} = createWeaponMesh(weapon.mesh)
        try {
            // 去掉握姿，按武器宽面投影。弓的长轴沿局部 Z。
            const id = weapon.mesh.id
            group.rotation.set(0, Math.PI / 2, 0)
            if (isShieldMeshId(id)) group.rotation.set(Math.PI / 2, 0, 0)
            if (id === 'crossbow') group.rotation.set(0, 0, 0)
            if (id === 'bow') group.rotateX(Math.PI / 2)
            return projectMeshes(group, () => true)
        } finally {
            cleanup()
        }
    }
    const piece = findArmorPreset(def.armorId) ?? findLimbPreset(def.limbId)
    if (piece === undefined || def.equipKind === undefined) return undefined
    const form = bodyFormOf(piece.allowedBodyFormIds?.[0])
    const model = form.createModel({speed: 0, jumpHeight: 0, scale: 1}, 0)
    try {
        // 只取本次装配新增的网格，染色肢体改取原有的挂载关节。
        const base = new Set<Object3D>()
        model.group.traverse(node => base.add(node))
        model.equipEquipmentState?.(withEquipmentAt(EMPTY_EQUIPMENT_STATE, def.equipKind, piece.slot, piece.id))
        // 成对护具只取单侧，避免两臂间的留白挤压剪影。
        const single = form.id === 'humanoid' && (piece.slot === 'arms' || piece.slot === 'legs')
        const root = single ? model.jointGroups.get(piece.slot === 'arms' ? 'rightArmShoulder' : 'rightLegHip') : undefined
        model.group.rotation.y = Math.PI / 7
        model.group.updateMatrixWorld(true)
        const profile = projectMeshes(root ?? model.group, mesh => !base.has(mesh))
        if (profile !== undefined) return profile
        const slot = form.equipSlots.find(s => s.kind === def.equipKind && s.bodyPart === piece.slot)
        const joint = slot && model.jointGroups.get(slot.mountJointIds[0])
        if (joint) return projectMeshes(joint, mesh => !model.colliderMeshes.includes(mesh))
    } finally {
        model.dispose()
    }
}

/** 同体形染色肢体共用外形，方块与没有独立装备网格的道具使用实心轮廓。 */
export const itemSilhouette = (def: ItemDef): Profile => {
    const key = def.category === 'limb' && def.equipBodyFormId !== 'humanoid'
        ? `${def.equipBodyFormId}:${def.equipSlot}` : def.id
    const cached = cache.get(key)
    if (cached !== undefined) return cached
    const profile = equipmentProfile(def) ?? {
        path: STATIC_PROFILES[def.id] ?? STATIC_PROFILES.block,
        viewBox: '0 0 100 100',
    }
    cache.set(key, profile)
    return profile
}
