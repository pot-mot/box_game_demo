import {describe, it, expect, vi} from 'vitest'
import {resolveArmorLoadout, resolveLimbLoadout} from '../../../../../character/armor/catalog.ts'
import {createHumanoidModel} from '../body_form.ts'
import {Mesh, MeshStandardMaterial} from 'three'
import type {BoxPartPalette} from '../../../../../render/box_parts.ts'
import {LIMB_RACES, createLimbMesh, type ArmorMeshResult, type LimbMeshConfig, type LimbRace} from './armor_mesh.ts'

const PALETTE_A: BoxPartPalette = {skinColor: 0xf0c8a0, hairColor: 0x3a2218, bodyColor: 0xe06040, legColor: 0x303050}

const RACE_COLOR = {skeleton: 0xe6e2d3, orc: 0x6f9a4a, elf: 0xe8d3b0} as const

const config = (race: LimbRace): LimbMeshConfig => ({race, color: RACE_COLOR[race]})

/** 部件数量（仅统计可见网格） */
const partCount = (result: ArmorMeshResult): number =>
    result.group.children.filter(child => child instanceof Mesh).length

describe('createLimbMesh（种族肢体）', () => {
    it('三族在全部肢体关节均生成部件，cleanup 后清空', () => {
        const joints = ['head', 'chest', 'rightArmShoulder', 'rightArmElbow', 'rightHandPivot', 'leftLegHip', 'rightLegKnee']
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
        const result = createLimbMesh(config('orc'), 'head', PALETTE_A)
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
})

it('戴盔和换头均收起外饰，卸盔后恢复', () => {
    const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
    try {
        model.equipLimbs(resolveLimbLoadout({head: 'orc_head'}))
        const orc = model.jointGroups.get('head')!.children.at(-1)!
        model.equipArmor(resolveArmorLoadout({head: 'iron_helmet'}))
        expect(orc.children.some(child => !child.visible)).toBe(true)
        model.removeArmor()
        expect(orc.children.every(child => child.visible)).toBe(true)
        model.equipArmor(resolveArmorLoadout({head: 'iron_helmet'}))
        model.equipLimbs(resolveLimbLoadout({head: 'elf_head'}))
        const elf = model.jointGroups.get('head')!.children.at(-1)!
        expect(elf.children.some(child => !child.visible)).toBe(true)
        model.removeArmor()
        expect(elf.children.every(child => child.visible)).toBe(true)
    } finally {
        model.dispose()
    }
})

it('护甲跟随兽人肢体宽深，换装与换手不累乘，法袍覆盖替代躯干', () => {
    const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
    const chest = resolveArmorLoadout({chest: 'iron_plate'})
    const limbs = resolveLimbLoadout({body: 'orc_body'})
    try {
        model.equipArmor(chest)
        const shell = model.jointGroups.get('chest')!.children.at(-1)!
        model.equipLimbs(limbs)
        const torso = model.jointGroups.get('chest')!.children.at(-1)!
        const size = shell.scale.clone()
        model.setHandedness('left')
        model.equipLimbs(limbs)
        expect(shell.scale.x).toBeCloseTo(-size.x)
        expect(shell.scale.z).toBeCloseTo(size.z)
        expect(torso.parent).toBeNull()
        const replacement = model.jointGroups.get('chest')!.children.at(-1)!
        model.equipArmor(resolveArmorLoadout({chest: 'mage_robe'}))
        expect(replacement.visible).toBe(false)
        model.removeArmor()
        expect(replacement.visible).toBe(true)
        model.equipArmor(chest)
        const next = model.jointGroups.get('chest')!.children.at(-1)!
        expect(next.scale.x).toBeCloseTo(-size.x)
        model.removeLimbs()
        expect(next.scale.x).toBe(-1)
        expect(next.scale.z).toBe(1)
    } finally {
        model.dispose()
    }
})
