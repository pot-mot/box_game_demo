import {describe, it, expect, vi} from 'vitest'
import {resolveArmorLoadout, resolveLimbLoadout} from '../../../../../character/armor/catalog.ts'
import {ARM_X_GAP, SHOULDER_HEIGHT} from '../../../../../render/constants.ts'
import {PRESET_PART_SIZES} from '../skeleton/skeleton.ts'
import {createHumanoidModel} from '../body_form.ts'
import {Mesh, MeshStandardMaterial, Raycaster, Vector3} from 'three'
import type {BoxPartPalette} from '../../../../../render/box_parts.ts'
import {armorFit, createArmorMesh, LIMB_RACES, createLimbMesh, type ArmorMeshResult, type LimbMeshConfig, type LimbRace} from './armor_mesh.ts'
import {factionColorOf, SELECT_PALETTE} from '../../../appearance/constants.ts'

const PALETTE_A: BoxPartPalette = {skinColor: 0xf0c8a0, hairColor: 0x3a2218, bodyColor: 0xe06040, legColor: 0x303050}

const RACE_COLOR = {skeleton: 0xe6e2d3, orc: 0x6f9a4a, elf: 0xe8d3b0} as const

const config = (race: LimbRace): LimbMeshConfig => ({race, color: RACE_COLOR[race]})

/** 部件数量（仅统计可见网格） */
const partCount = (result: ArmorMeshResult): number =>
    result.group.children.filter(child => child instanceof Mesh).length

/** 收集组内全部标准材质颜色（用于阵营重着色断言） */
const materialColors = (result: ArmorMeshResult): number[] => {
    const colors: number[] = []
    result.group.traverse(obj => {
        if (!(obj instanceof Mesh)) return
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const material of materials) {
            if (material instanceof MeshStandardMaterial) colors.push(material.color.getHex())
        }
    })
    return colors
}

describe('createLimbMesh（种族肢体）', () => {
    it('三族在全部肢体关节均生成部件，cleanup 后清空', () => {
        const joints = ['headNeck', 'spine', 'rightArmShoulder', 'rightArmElbow', 'rightHandPivot', 'leftLegHip', 'rightLegKnee']
        for (const race of LIMB_RACES) {
            for (const jointId of joints) {
                const result = createLimbMesh(config(race), jointId, PALETTE_A)
                expect(partCount(result), `${race}@${jointId}`).toBeGreaterThan(0)
                result.cleanup()
                expect(result.group.children, `${race}@${jointId} cleanup`).toHaveLength(0)
            }
        }
    })

    it('未知关节返回空 group（骨架被编辑后安全跳过，不抛错）', () => {
        const result = createLimbMesh(config('orc'), 'unknownJoint', PALETTE_A)
        expect(result.group.children).toHaveLength(0)
        result.cleanup()
    })

    it('cleanup 释放脸部纹理与材质（Material.dispose 不释放 map，须单独 trackTexture）', () => {
        const result = createLimbMesh(config('orc'), 'headNeck', PALETTE_A)
        const head = result.group.children.find(child => child instanceof Mesh) as Mesh
        const materials = Array.isArray(head.material) ? head.material : [head.material]
        const faceMaterial = materials[4] as MeshStandardMaterial
        const map = faceMaterial.map
        expect(map).not.toBeNull()

        const textureDispose = vi.spyOn(map!, 'dispose')
        const materialDispose = vi.spyOn(faceMaterial, 'dispose')
        result.cleanup()
        expect(textureDispose).toHaveBeenCalledTimes(1)
        expect(materialDispose).toHaveBeenCalledTimes(1)
    })

    it('阵营色唯一映射：肢体披挂色 = factionColorOf(faction) = 同阵营人类身体色', () => {
        /* 0 红 / 1 蓝 的顺序与人类一致，且同一 faction 数字处处同色 */
        for (let faction = 0; faction < 6; faction++) {
            const palette = SELECT_PALETTE(faction)
            expect(palette.bodyColor).toBe(factionColorOf(faction))
        }
        /* 肢体阵营色来自调色板 bodyColor（与人类身体同源），换阵营后随之改变 */
        const palette0 = SELECT_PALETTE(0)
        const palette1 = SELECT_PALETTE(1)
        expect(palette0.bodyColor).not.toBe(palette1.bodyColor)
        const a = createLimbMesh(config('orc'), 'spine', palette0)
        const b = createLimbMesh(config('orc'), 'spine', palette1)
        /* 兽人躯干含阵营色腰带：不同阵营 → 材质颜色集合不同 */
        expect(materialColors(a)).not.toEqual(materialColors(b))
        a.cleanup()
        b.cleanup()
    })
})

it.each(['cloth_vest', 'leather_armor'])('骷髅锁骨和全部肋弓位于 %s 衣身内', chest => {
    const skeleton = createLimbMesh(config('skeleton'), 'spine', PALETTE_A)
    const vest = createArmorMesh(resolveArmorLoadout({chest}).chest.mesh, 'spine')
    const fit = armorFit('spine', 'skeleton')
    vest.group.scale.set(fit.x, 1, fit.z)
    vest.group.updateMatrixWorld(true)
    skeleton.group.updateMatrixWorld(true)
    const point = new Vector3()
    const ray = new Raycaster()
    const directions = [new Vector3(1, 0, 0), new Vector3(-1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 0, -1)]
    try {
        let tested = 0
        for (const bone of skeleton.group.children) {
            if (!(bone instanceof Mesh)) continue
            const vertices = bone.geometry.getAttribute('position')
            for (let i = 0; i < vertices.count; i++) {
                point.fromBufferAttribute(vertices, i).applyMatrix4(bone.matrixWorld)
                if (point.y < PRESET_PART_SIZES.bodyH * 0.3) continue
                for (const direction of directions) {
                    ray.ray.origin.copy(point).add(direction)
                    ray.ray.direction.copy(direction).negate()
                    const hit = ray.intersectObject(vest.group)[0]
                    expect(hit?.distance, point.toArray().join(',')).toBeLessThan(1)
                }
                tested++
            }
        }
        expect(tested).toBeGreaterThan(0)
    } finally {
        vest.cleanup()
        skeleton.cleanup()
    }
})

it('兽人颈部从肩带延伸到宽颚下方', () => {
    const torso = createLimbMesh(config('orc'), 'spine', PALETTE_A)
    try {
        torso.group.updateMatrixWorld(true)
        const origin = new Vector3(1, PRESET_PART_SIZES.bodyH, 0)
        const neck = new Raycaster(origin, new Vector3(-1, 0, 0)).intersectObject(torso.group)[0]
        const skullWidth = PRESET_PART_SIZES.headW * armorFit('headNeck', 'orc').x
        expect(neck.point.x * 2).toBeGreaterThan(skullWidth * 0.75)
        expect(neck.point.x * 2).toBeLessThan(skullWidth)
    } finally {
        torso.cleanup()
    }
})

it('戴盔和换头均收起外饰，卸盔后恢复', () => {
    const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
    try {
        model.equipLimbs(resolveLimbLoadout({head: 'orc_head'}))
        const orc = model.headNeck.children.at(-1)!
        model.equipArmor(resolveArmorLoadout({head: 'iron_helmet'}))
        expect(orc.children.filter(child => child.visible)).toHaveLength(2)
        model.removeArmor()
        expect(orc.children.every(child => child.visible)).toBe(true)
        model.equipArmor(resolveArmorLoadout({head: 'iron_helmet'}))
        model.equipLimbs(resolveLimbLoadout({head: 'elf_head'}))
        const elf = model.headNeck.children.at(-1)!
        expect(elf.children.filter(child => child.visible)).toHaveLength(1)
        model.removeArmor()
        expect(elf.children.every(child => child.visible)).toBe(true)
    } finally {
        model.dispose()
    }
})

it('兽人下颌宽于颅面，收在金属头盔护颊以内', () => {
    const head = createLimbMesh(config('orc'), 'headNeck', PALETTE_A)
    const helmet = createArmorMesh({id: 'helmet', color: 0x778899}, 'headNeck')
    try {
        const fit = armorFit('headNeck', 'orc')
        helmet.group.scale.set(fit.x, 1, fit.z)
        helmet.group.updateMatrixWorld(true)
        head.group.updateMatrixWorld(true)
        const halfWidth = (level: number, part = head): number => {
            const origin = new Vector3(1, PRESET_PART_SIZES.headH * level, 0)
            return new Raycaster(origin, new Vector3(-1, 0, 0)).intersectObject(part.group)[0].point.x
        }
        const skull = halfWidth(0.72)
        const jaw = halfWidth(0.2)
        expect(jaw).toBeGreaterThan(skull * 1.1)
        expect(jaw).toBeLessThan(halfWidth(0.2, helmet))
    } finally {
        helmet.cleanup()
        head.cleanup()
    }
})

it('精灵胸腹与四肢按相同比例收窄，肩带仍衔接上臂', () => {
    const fit = armorFit('spine', 'elf')
    expect(fit.x).toBeCloseTo(armorFit('leftArmShoulder', 'elf').x, 6)
    expect(fit.x).toBeCloseTo(0.82)
    expect(fit.z).toBeCloseTo(0.82)
    const torso = createLimbMesh(config('elf'), 'spine', PALETTE_A)
    const arm = createLimbMesh(config('elf'), 'leftArmShoulder', PALETTE_A)
    try {
        torso.group.updateMatrixWorld(true)
        const widthAt = (level: number): number => {
            const origin = new Vector3(1, PRESET_PART_SIZES.bodyH * level, 0)
            const ray = new Raycaster(origin, new Vector3(-1, 0, 0))
            return ray.intersectObject(torso.group)[0].point.x * 2
        }
        expect(widthAt(0.72)).toBeCloseTo(PRESET_PART_SIZES.bodyW * fit.x, 5)
        arm.group.position.set(PRESET_PART_SIZES.bodyW / 2 + ARM_X_GAP, SHOULDER_HEIGHT, 0)
        arm.group.updateMatrixWorld(true)
        const outward = new Raycaster(new Vector3(0, SHOULDER_HEIGHT, 0), new Vector3(1, 0, 0))
        const innerArm = outward.intersectObject(arm.group)[0].point.x
        expect(widthAt(SHOULDER_HEIGHT / PRESET_PART_SIZES.bodyH) / 2).toBeGreaterThan(innerArm)
    } finally {
        arm.cleanup()
        torso.cleanup()
    }
})

it('精灵肢段使用单一连续网格，避免棱台端盖重叠', () => {
    for (const id of ['leftArmShoulder', 'rightArmElbow', 'leftLegHip', 'rightLegKnee']) {
        const limb = createLimbMesh(config('elf'), id, PALETTE_A)
        expect(partCount(limb)).toBe(1)
        const fit = armorFit(id, 'elf')
        expect(fit.x).toBeLessThan(1)
        expect(fit.z).toBeLessThan(1)
        limb.cleanup()
    }
})

it('护甲跟随兽人肢体宽深，换装与换手不累乘，法袍覆盖替代躯干', () => {
    const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
    const chest = resolveArmorLoadout({chest: 'iron_plate'})
    const limbs = resolveLimbLoadout({body: 'orc_body'})
    try {
        model.equipArmor(chest)
        const shell = model.spine.children.at(-1)!
        model.equipLimbs(limbs)
        const torso = model.spine.children.at(-1)!
        const size = shell.scale.clone()
        expect(size.x).toBeGreaterThan(1.18)
        expect(size.z).toBeGreaterThan(1.18)
        expect(size.y).toBe(1)
        // 在关节局部空间比较射线首次命中，排除角色世界变换和持握物的影响。
        const armor = shell.clone()
        const body = torso.clone()
        armor.updateMatrixWorld()
        body.updateMatrixWorld()
        for (const axis of [new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 0, -1)]) {
            for (const fraction of [0.22, 0.5, 0.75]) {
                const origin = axis.clone().multiplyScalar(2)
                origin.y = PRESET_PART_SIZES.bodyH * fraction
                const ray = new Raycaster(origin, axis.clone().negate())
                const outer = ray.intersectObject(armor)[0]
                const inner = ray.intersectObject(body)[0]
                expect(outer.distance).toBeLessThan(inner.distance)
            }
        }
        model.setHandedness('left')
        model.equipLimbs(limbs)
        expect(shell.scale.x).toBeCloseTo(-size.x)
        expect(shell.scale.z).toBeCloseTo(size.z)
        expect(torso.parent).toBeNull()
        const replacement = model.spine.children.at(-1)!
        model.equipArmor(resolveArmorLoadout({chest: 'mage_robe'}))
        expect(replacement.visible).toBe(false)
        model.removeArmor()
        expect(replacement.visible).toBe(true)
        model.equipArmor(chest)
        const next = model.spine.children.at(-1)!
        expect(next.scale.x).toBeCloseTo(-size.x)
        model.removeLimbs()
        expect(next.scale.x).toBe(-1)
        expect(next.scale.z).toBe(1)
    } finally {
        model.dispose()
    }
})

it('骷髅眼窝在前脸开放、枕骨封闭，嘴缝与头盔目孔保持开放', () => {
    const skull = createLimbMesh(config('skeleton'), 'headNeck', PALETTE_A)
    const helmet = createArmorMesh({id: 'helmet', color: 0x778899}, 'headNeck')
    const blocked = (part: ArmorMeshResult, x: number, y: number): boolean => {
        part.group.updateMatrixWorld(true)
        const start = new Vector3(x * PRESET_PART_SIZES.headW, y * PRESET_PART_SIZES.headH, 1)
        return new Raycaster(start, new Vector3(0, 0, -1), 0, 1).intersectObject(part.group).length > 0
    }
    try {
        for (const side of [-1, 1]) {
            expect(blocked(skull, side * 0.22, 0.57)).toBe(false)
            const eye = new Vector3(side * 0.22 * PRESET_PART_SIZES.headW, 0.57 * PRESET_PART_SIZES.headH, 1)
            const hits = new Raycaster(eye, new Vector3(0, 0, -1)).intersectObject(skull.group)
            expect(hits[0].point.z).toBeLessThan(0)
            expect(blocked(skull, side * 0.39, 0.57)).toBe(true)
            expect(blocked(helmet, side * 0.17, 0.55)).toBe(false)
            expect(blocked(helmet, side * 0.17, 0.72)).toBe(true)
        }
        expect(blocked(skull, 0, 0.24)).toBe(false)
        expect(blocked(skull, 0, 0.1)).toBe(true)
    } finally {
        skull.cleanup()
        helmet.cleanup()
    }
})
