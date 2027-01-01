import {describe, expect, it, vi} from 'vitest'
import {SkinnedMesh, Vector3} from 'three'
import {weaponPresetOrDefault} from '../../../../../character/weapon/catalog.ts'
import {resolveArmorLoadout, resolveLimbLoadout} from '../../../../../character/armor/catalog.ts'
import {SELECT_PALETTE} from '../../../appearance/constants.ts'
import {createHumanoidModel} from '../body_form.ts'
import {PRESET_PART_SIZES} from '../skeleton/skeleton.ts'

const config = {speed: 3, jumpHeight: 1, scale: 1}

describe('人型基础模型外观', () => {
    it('投掷中断时只恢复本次离手隐藏的武器', () => {
        const weapon = weaponPresetOrDefault('throwing_axe')
        const model = createHumanoidModel(config, 0)
        model.equipWeapon({main: weapon.mesh})
        try {
            const group = model.weaponGroup!
            model.syncThrownWeapon(weapon, 'release')
            expect(group.visible).toBe(false)
            model.syncThrownWeapon(weapon, undefined)
            expect(group.visible).toBe(true)

            group.visible = false
            model.syncThrownWeapon(weapon, 'release')
            model.syncThrownWeapon(weapon, undefined)
            expect(group.visible).toBe(false)
        } finally { model.dispose() }
    })

    it('膝部边环屈曲后保持闭合，位置跟随同一根节点的平移与缩放', () => {
        const model = createHumanoidModel({...config, scale: 2}, 0)
        try {
            const thigh = model.leftThigh
            const shin = model.leftShin
            if (!(thigh instanceof SkinnedMesh && shin instanceof SkinnedMesh)) throw new Error('缺少膝部蒙皮')
            expect(thigh.skeleton).toBe(shin.skeleton)
            model.group.position.set(6, 3, -2)
            model.group.updateMatrixWorld(true)
            const vertices = (mesh: SkinnedMesh) => {
                const count = mesh.geometry.getAttribute('position').count
                return Array.from({length: count}, (_, i) =>
                    mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))
            }
            const lower = vertices(shin)
            expect(Math.min(...lower.map(v => v.y))).toBeCloseTo(3)
            const seam = vertices(thigh).flatMap((v, i) => {
                const j = lower.findIndex(p => p.distanceTo(v) < 1e-6)
                return j < 0 ? [] : [{i, j}]
            })
            expect(seam.length).toBeGreaterThanOrEqual(10)
            model.leftLegHip.rotation.x = -0.7
            model.leftLegKnee.rotation.x = 1.3
            model.group.updateMatrixWorld(true)
            const bentThigh = vertices(thigh)
            const bentShin = vertices(shin)
            for (const {i, j} of seam) expect(bentThigh[i].distanceTo(bentShin[j])).toBeLessThan(1e-6)
            expect(bentShin[0].distanceTo(lower[0])).toBeGreaterThan(0.05)
        } finally {
            model.dispose()
        }
    })

    it('戴盔、护手与替换头部后可以恢复，武器挂点保持不变', () => {
        const model = createHumanoidModel(config, 0)
        try {
            const hair = model.jointParts.get('head')?.fringe
            const hand = model.jointParts.get('rightHandPivot')?.mesh
            const mount = model.rightWeaponMount.parent
            model.equipArmor(resolveArmorLoadout({head: 'iron_helmet', arms: 'iron_bracers'}))
            expect(hair?.visible).toBe(false)
            expect(hand?.visible).toBe(false)
            expect(model.head.position.y + model.head.scale.y * PRESET_PART_SIZES.crownOffset)
                .toBeCloseTo(PRESET_PART_SIZES.crownOffset)
            model.equipLimbs(resolveLimbLoadout({head: 'elf_head'}))
            model.removeArmor()
            expect(model.head.visible).toBe(false)
            expect(hand?.visible).toBe(true)
            model.removeLimbs()
            expect(model.head.visible).toBe(true)
            expect(model.head.position.y).toBe(0)
            expect(model.head.scale.y).toBe(1)
            expect(hair?.visible).toBe(true)
            expect(model.rightWeaponMount.parent).toBe(mount)
        } finally {
            model.dispose()
        }
    })

    it('多个角色复用网格，阵营材质与骨骼独立，最后一个销毁才释放几何', () => {
        const a = createHumanoidModel(config, 0)
        const b = createHumanoidModel(config, 1)
        const release = vi.fn()
        a.head.geometry.addEventListener('dispose', release)
        try {
            expect(a.head.geometry).toBe(b.head.geometry)
            const first = a.rightForearm
            const second = b.rightForearm
            if (!(first instanceof SkinnedMesh && second instanceof SkinnedMesh)) throw new Error('缺少肘部蒙皮')
            expect(first.skeleton).not.toBe(second.skeleton)
            const tint = (model: typeof a) => model.jointParts.get('chest')?.materials
                .find(m => m.name === 'bodyColor')?.color.getHex()
            a.recolor(SELECT_PALETTE(3))
            expect(tint(a)).toBe(SELECT_PALETTE(3).bodyColor)
            expect(tint(b)).toBe(SELECT_PALETTE(1).bodyColor)
        } finally {
            a.dispose()
            expect(release).not.toHaveBeenCalled()
            b.dispose()
        }
        expect(release).toHaveBeenCalledTimes(1)
    })
})
