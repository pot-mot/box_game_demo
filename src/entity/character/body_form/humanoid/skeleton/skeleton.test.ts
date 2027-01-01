import {describe, it, expect} from 'vitest'
import {buildCharacterSkeletonDefinition} from '../skeleton/skeleton.ts'
import {skeletonFromDefinition} from '../../../../../skeleton/anim/serialization.ts'
import {MODEL_BASE_HEIGHT} from '../../../../../render/constants.ts'

/** 人形预设骨架（V2 34 节点 + 2 碰撞块节点）：锚点位置、挂点层级与骨骼段语义 */
describe('人形预设骨架定义', () => {
    it('root 为脚底锚点：足底接触点落在地面 y=0，无关节沉入地面以下', () => {
        const skeleton = skeletonFromDefinition(buildCharacterSkeletonDefinition())
        const heights = [...skeleton.joints.keys()].map(id => skeleton.getWorldPosition(id)!.y)
        expect(skeleton.getWorldPosition('rightToeTip')!.y).toBeCloseTo(0)
        expect(skeleton.getWorldPosition('leftToeTip')!.y).toBeCloseTo(0)
        expect(skeleton.getWorldPosition('rightHeel')!.y).toBeCloseTo(0)
        expect(skeleton.getWorldPosition('leftHeel')!.y).toBeCloseTo(0)
        expect(Math.min(...heights)).toBeCloseTo(0)
        expect(Math.max(...heights)).toBeCloseTo(MODEL_BASE_HEIGHT)
    })

    it('层级：骨盆带动双腿与脊柱，手臂为锁骨→肩→肘→腕→掌心→武器挂点', () => {
        const skeleton = skeletonFromDefinition(buildCharacterSkeletonDefinition())
        expect(skeleton.findJoint('pelvis')?.parent?.id).toBe('root')
        expect(skeleton.findJoint('spine')?.parent?.id).toBe('pelvis')
        expect(skeleton.findJoint('chest')?.parent?.id).toBe('spine')
        expect(skeleton.findJoint('headNeck')?.parent?.id).toBe('chest')
        expect(skeleton.findJoint('head')?.parent?.id).toBe('headNeck')
        expect(skeleton.findJoint('headTop')?.parent?.id).toBe('head')
        expect(skeleton.findJoint('rightLegHip')?.parent?.id).toBe('pelvis')
        expect(skeleton.findJoint('leftLegHip')?.parent?.id).toBe('pelvis')
        expect(skeleton.findJoint('lowerBodyCollider')?.parent?.id).toBe('root')
        expect(skeleton.findJoint('upperBodyCollider')?.parent?.id).toBe('chest')

        for (const side of ['right', 'left'] as const) {
            expect(skeleton.findJoint(`${side}Clavicle`)?.parent?.id).toBe('chest')
            expect(skeleton.findJoint(`${side}ArmShoulder`)?.parent?.id).toBe(`${side}Clavicle`)
            expect(skeleton.findJoint(`${side}WristPivot`)?.parent?.id).toBe(`${side}ArmElbow`)
            expect(skeleton.findJoint(`${side}HandPivot`)?.parent?.id).toBe(`${side}WristPivot`)
            expect(skeleton.findJoint(`${side}WeaponMount`)?.parent?.id).toBe(`${side}HandPivot`)
        }
    })

    it('垂臂静止姿态：肩肘腕垂直下垂，武器挂点不参与骨骼段', () => {
        const skeleton = skeletonFromDefinition(buildCharacterSkeletonDefinition())
        for (const side of ['right', 'left'] as const) {
            const shoulder = skeleton.getWorldPosition(`${side}ArmShoulder`)!
            const elbow = skeleton.getWorldPosition(`${side}ArmElbow`)!
            const wrist = skeleton.getWorldPosition(`${side}WristPivot`)!
            expect(elbow.x).toBeCloseTo(shoulder.x, 6)
            expect(wrist.x).toBeCloseTo(shoulder.x, 6)
            expect(elbow.z).toBeCloseTo(shoulder.z, 6)
            expect(wrist.z).toBeCloseTo(shoulder.z, 6)
        }
        const boneJointIds = [...skeleton.bones.values()].flatMap(bone => [bone.head.id, bone.tail.id])
        expect(boneJointIds).not.toContain('rightWeaponMount')
        expect(boneJointIds).not.toContain('leftWeaponMount')
    })

    it('语义骨段 ID：保留 torso / skull / UpperArm / Forearm / Hand / Thigh / Shin', () => {
        const skeleton = skeletonFromDefinition(buildCharacterSkeletonDefinition())
        expect(skeleton.findBone('torso')?.head.id).toBe('spine')
        expect(skeleton.findBone('torso')?.tail.id).toBe('chest')
        expect(skeleton.findBone('skull')?.head.id).toBe('head')
        expect(skeleton.findBone('skull')?.tail.id).toBe('headTop')
        for (const side of ['right', 'left'] as const) {
            expect(skeleton.findBone(`${side}UpperArm`)?.head.id).toBe(`${side}ArmShoulder`)
            expect(skeleton.findBone(`${side}UpperArm`)?.tail.id).toBe(`${side}ArmElbow`)
            expect(skeleton.findBone(`${side}Forearm`)?.head.id).toBe(`${side}ArmElbow`)
            expect(skeleton.findBone(`${side}Forearm`)?.tail.id).toBe(`${side}WristPivot`)
            expect(skeleton.findBone(`${side}Hand`)?.head.id).toBe(`${side}WristPivot`)
            expect(skeleton.findBone(`${side}Hand`)?.tail.id).toBe(`${side}HandPivot`)
            expect(skeleton.findBone(`${side}Thigh`)?.head.id).toBe(`${side}LegHip`)
            expect(skeleton.findBone(`${side}Thigh`)?.tail.id).toBe(`${side}LegKnee`)
            expect(skeleton.findBone(`${side}Shin`)?.head.id).toBe(`${side}LegKnee`)
            expect(skeleton.findBone(`${side}Shin`)?.tail.id).toBe(`${side}Foot`)
        }
    })
})
