import {Vector3} from 'three'
import {describe, expect, it} from 'vitest'
import {skeletonFromDefinition} from '../../../../../../skeleton/anim/serialization.ts'
import {buildHumanoidRig, type HumanoidRigOptions} from './rig.ts'

const instantiate = (options?: HumanoidRigOptions) => {
    const rig = buildHumanoidRig(options)
    const skeleton = skeletonFromDefinition(rig.skeleton)
    skeleton.updateWorldTransforms()
    const point = (id: string) => {
        const position = skeleton.getWorldPosition(id)
        if (!position) throw new Error(`找不到关节：${id}`)
        return position.clone()
    }
    return {rig, skeleton, point}
}

describe('人形 V2 静止结构', () => {
    it('部位形成单根树，每个关节都能按父链追溯到所属部位入口', () => {
        const {skeleton, parts, bindings} = buildHumanoidRig()
        const byJoint = new Map(bindings.map(binding => [binding.jointId, binding]))
        const byPart = new Map(parts.map(part => [part.id, part]))
        expect(byPart.size).toBe(parts.length)
        expect(parts.filter(part => !part.parentId).map(part => part.id)).toEqual(['pelvis'])
        expect(byJoint.size).toBe(skeleton.joints.length)
        const visited = new Set<string>()
        for (const joint of skeleton.joints) {
            const binding = byJoint.get(joint.id)
            if (!binding) throw new Error(`关节未绑定：${joint.id}`)
            expect(visited.has(joint.id)).toBe(false)
            if (joint.parentId === undefined) {
                expect(joint.id).toBe('root')
                expect(binding.partId).toBeUndefined()
            } else {
                expect(visited.has(joint.parentId)).toBe(true)
                const part = binding.partId && byPart.get(binding.partId)
                if (!part) throw new Error(`部位未定义：${joint.id}`)
                const parentPart = byJoint.get(joint.parentId)?.partId
                expect(parentPart).toBe(joint.id === part.rootJointId ? part.parentId : part.id)
            }
            visited.add(joint.id)
        }
        for (const part of parts) expect(byJoint.get(part.rootJointId)?.partId).toBe(part.id)
    })

    it('骨盆带动双腿和躯干，胸部转动只传给上身与背挂', () => {
        const {skeleton, point} = instantiate()
        const upper = ['head', 'backWeaponMount', 'leftWeaponMount', 'rightWeaponMount']
        const lower = ['leftFoot', 'rightFoot', 'leftWaistMount', 'rightWaistMount']
        const attached = [...upper, ...lower]
        const before = attached.map(point)
        skeleton.findJoint('pelvis')!.position.y += 1
        skeleton.updateWorldTransforms()
        attached.forEach((id, i) => expect(point(id).y).toBeCloseTo(before[i].y + 1))
        const feet = lower.map(point)
        const hands = upper.map(point)
        skeleton.findJoint('chest')!.rotation.setFromAxisAngle(new Vector3(1, 0, 0), 0.5)
        skeleton.updateWorldTransforms()
        lower.forEach((id, i) => expect(point(id)).toEqual(feet[i]))
        upper.forEach((id, i) => expect(point(id).distanceTo(hands[i])).toBeGreaterThan(0))
    })

    it('非对称臂长不影响另一侧、身高、足底接触和双腿等长', () => {
        const height = 1.8
        const reference = instantiate({height})
        const {rig, point} = instantiate({height, armScale: {right: 1.2}})
        expect(point('headTop').y).toBeCloseTo(height)
        expect(point('leftWeaponMount')).toEqual(reference.point('leftWeaponMount'))
        expect(point('rightWeaponMount')).not.toEqual(reference.point('rightWeaponMount'))
        for (const binding of rig.bindings) {
            if (binding.role === 'contact') expect(point(binding.jointId).y).toBeCloseTo(0)
        }
        for (const bone of rig.skeleton.bones) {
            expect(bone.length).toBeGreaterThan(0)
            expect(point(bone.headJointId).distanceTo(point(bone.tailJointId))).toBeCloseTo(bone.length)
        }
        for (const [a, b] of [['LegHip', 'LegKnee'], ['LegKnee', 'Foot']]) {
            expect(point('right' + a).distanceTo(point('right' + b)))
                .toBeCloseTo(point('left' + a).distanceTo(point('left' + b)))
        }
    })

    it.each([0, -1, Infinity, NaN])('拒绝无效尺寸 %s', value => {
        expect(() => buildHumanoidRig({height: value})).toThrow(RangeError)
        expect(() => buildHumanoidRig({armScale: {left: value}})).toThrow(RangeError)
    })
})
