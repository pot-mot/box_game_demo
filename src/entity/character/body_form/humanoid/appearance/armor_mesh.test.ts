import {describe, it, expect} from 'vitest'
import {Box3, Mesh, Vector3} from 'three'
import {ARMOR_BODY_PARTS, ARMOR_BODY_PART_JOINTS, createArmorMesh, type ArmorMeshResult} from './armor_mesh.ts'
import {buildCharacterSkeletonDefinition} from '../skeleton/skeleton.ts'
import {LANDMARKS as L} from '../skeleton/v2/constants.ts'
import {MODEL_BASE_HEIGHT} from '../../../../../render/constants.ts'

/** 部件数量（仅统计可见网格；空 group = 0） */
const partCount = (result: ArmorMeshResult): number =>
    result.group.children.filter(child => child instanceof Mesh).length

describe('createArmorMesh（独立 gen 构建的护甲部件）', () => {
    it('各槽位关节生成部件并挂在返回的 group 下，cleanup 后清空', () => {
        const cases = [
            ['helmet', 'head'],
            ['plate', 'chest'],
            ['bracer', 'leftArmElbow'],
            ['bracer', 'rightArmElbow'],
            ['greaves', 'leftLegHip'],
            ['greaves', 'rightLegKnee'],
            ['boots', 'leftLegKnee'],
        ] as const
        for (const [id, jointId] of cases) {
            const result = createArmorMesh({id, color: 0x888888}, jointId)
            expect(partCount(result), `${id}@${jointId}`).toBeGreaterThan(0)
            result.cleanup()
            expect(result.group.children, `${id}@${jointId} cleanup`).toHaveLength(0)
        }
    })

    it('未知关节返回空 group（骨架被编辑后安全跳过，不抛错）', () => {
        const result = createArmorMesh({id: 'vest', color: 0x888888}, 'unknownJoint')
        expect(result.group.children).toHaveLength(0)
        result.cleanup()
    })

    it('身体部位 → 关节映射完备：每个部位都指向预设骨架中的关节', () => {
        const jointIds = new Set(buildCharacterSkeletonDefinition().joints.map(joint => joint.id))
        for (const bodyPart of ARMOR_BODY_PARTS) {
            const jointId = ARMOR_BODY_PART_JOINTS[bodyPart]
            expect(jointIds.has(jointId), `${bodyPart} → ${jointId}`).toBe(true)
        }
    })

    it('头部与胸部护甲对齐 V2 关节锚点（胸甲覆盖髋到颈，头盔覆盖颈到头顶）', () => {
        const worldY = (id: 'helmet' | 'cap' | 'hood' | 'vest' | 'plate' | 'robe', jointId: 'head' | 'chest') => {
            const baseY = (jointId === 'head' ? L.head : L.chest) * MODEL_BASE_HEIGHT
            const result = createArmorMesh({id, color: 0x888888}, jointId)
            result.group.position.set(0, baseY, 0)
            result.group.updateMatrixWorld(true)
            const box = new Box3().setFromObject(result.group)
            result.cleanup()
            const center = box.getCenter(new Vector3())
            return {min: box.min.y, max: box.max.y, centerY: center.y}
        }
        const hipY = L.hip * MODEL_BASE_HEIGHT
        const neckY = L.neck * MODEL_BASE_HEIGHT
        const headTopY = MODEL_BASE_HEIGHT
        for (const id of ['vest', 'plate', 'robe'] as const) {
            const b = worldY(id, 'chest')
            expect(b.max, `${id} top`).toBeLessThan(headTopY)
            expect(b.min, `${id} bottom`).toBeLessThanOrEqual(hipY)
            expect(b.max, `${id} collar`).toBeGreaterThanOrEqual(neckY)
        }
        for (const id of ['helmet', 'cap', 'hood'] as const) {
            const b = worldY(id, 'head')
            expect(b.centerY, `${id} center`).toBeGreaterThan(neckY)
            expect(b.min, `${id} bottom`).toBeLessThan(headTopY)
        }
    })
})
