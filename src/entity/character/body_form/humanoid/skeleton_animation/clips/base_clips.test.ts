import {buildCharacterSkeletonDefinition} from '../../skeleton/skeleton.ts'
import {describe, it, expect} from 'vitest'
import {Euler, Quaternion, Vector3} from 'three'
import {BASE_CLIP_STATES} from '../../../../../../character/state_machine/state_names.ts'
import {buildBaseClip, getCanonicalBaseClip, getHumanoidOverlayClip, CHARACTER_JOINT_IDS, CHARACTER_JOINT_REST_POSITIONS} from './base_clips.ts'
import {BASE_CLIP_META} from '../pose_fns.ts'
import {TWO_HANDED_HOLD_POSES} from '../two_handed_hold.ts'
import {HUMANOID_WEAPONS} from '../../equipment/weapons.ts'
import {sampleClip} from '../../../../../../skeleton/anim/sampling.ts'
import {createCharacterSkeletonBridge} from '../../../../appearance/skeleton_bridge.ts'
import {createHumanoidModel} from '../../body_form.ts'

describe('基础状态 clip 生成器', () => {
    it('循环动画 wrap 无缝：首帧与末帧值一致（同频波形）', () => {
        for (const state of BASE_CLIP_STATES) {
            if (!BASE_CLIP_META[state].loop) continue
            const clip = buildBaseClip(state, false)
            const pose0 = sampleClip(clip, 0)
            const poseEnd = sampleClip(clip, clip.duration)
            for (const jointId of CHARACTER_JOINT_IDS) {
                const q0 = pose0.jointPoses.get(jointId)!.rotation
                const qe = poseEnd.jointPoses.get(jointId)!.rotation
                expect(q0.angleTo(qe)).toBeLessThan(1e-3)
            }
        }
    })

    it('非循环 clip 越界 clamp 到末帧（dying 末帧保持直立）', () => {
        const clip = buildBaseClip('dying', false)
        const atEnd = sampleClip(clip, clip.duration)
        const beyond = sampleClip(clip, clip.duration + 1)
        const qEnd = atEnd.jointPoses.get('root')!.rotation
        const qBeyond = beyond.jointPoses.get('root')!.rotation
        expect(qEnd.angleTo(qBeyond)).toBeLessThan(1e-6)
        /* 死亡动画保持直立：倒地方向由 dying state 依据最后受击方向决定（world.ts 合成根旋转） */
        expect(qEnd.angleTo(new Quaternion())).toBeLessThan(1e-6)
    })

    it('关节 position 保持静止局部位置（头部等部位不被拉回原点）', () => {
        const clip = buildBaseClip('idle', false)
        const sampled = sampleClip(clip, 0.3)
        for (const jointId of CHARACTER_JOINT_IDS) {
            const rest = CHARACTER_JOINT_REST_POSITIONS[jointId]
            const pos = sampled.jointPoses.get(jointId)!.position
            expect(pos.x).toBeCloseTo(rest[0])
            expect(pos.y).toBeCloseTo(rest[1])
            expect(pos.z).toBeCloseTo(rest[2])
        }
    })

    it('双手共持基础状态按武器默认持握覆盖双臂，贴合副握点且随躯干不变形', () => {
        expect(getHumanoidOverlayClip('idle', true, 'sheathed', [], 'right', 'heavy_sword')).toBeUndefined()
        expect(getHumanoidOverlayClip('dying', true, 'two_handed', [], 'right', 'heavy_sword')).toBeUndefined()
        const holdStates = ['idle', 'walking', 'sprinting', 'jumping'] as const
        for (const classId of Object.keys(TWO_HANDED_HOLD_POSES)) {
            const weapon = HUMANOID_WEAPONS.find(w => w.classId === classId)!
            const supportOffset = weapon.mesh.supportGripOffset ?? 0
            for (const handedness of ['right', 'left'] as const) {
                const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
                model.setHandedness(handedness)
                model.equipWeapon({main: weapon.mesh})
                const bridge = createCharacterSkeletonBridge(model)
                const supportMount = handedness === 'right' ? model.leftWeaponMount : model.rightWeaponMount
                for (const state of holdStates) {
                    const body = getCanonicalBaseClip(state, true, 0, handedness)
                    const overlay = getHumanoidOverlayClip(state, true, 'two_handed', [], handedness, classId)
                    expect(overlay, `${classId}/${handedness}/${state}`).toBeDefined()
                    const pose = sampleClip(body, 0.2)
                    const overlayPose = sampleClip(overlay!, 0.2)
                    const jointPoses = new Map(pose.jointPoses)
                    for (const [id, value] of overlayPose.jointPoses) jointPoses.set(id, value)
                    bridge.applyPose({...pose, jointPoses})
                    model.group.updateMatrixWorld(true)
                    const target = model.weaponGroup!.localToWorld(new Vector3(0, model.weaponGripY + supportOffset, 0))
                    const hand = supportMount.getWorldPosition(new Vector3())
                    expect(hand.distanceTo(target), `${classId}/${handedness}/${state}`).toBeLessThan(0.025)
                    expect(model.rightArmElbow.rotation.x, `${classId}/${handedness}/${state}:R`).toBeLessThan(0)
                    expect(model.leftArmElbow.rotation.x, `${classId}/${handedness}/${state}:L`).toBeLessThan(0)
                }
                model.dispose()
            }
        }
    })
})

describe('角色模型桥接（createCharacterSkeletonBridge）', () => {
    it('绑定全部可动画关节（含 rightHandPivot + leftHandPivot 手部骨骼，Group 层级自动建连）', () => {
        const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
        const bridge = createCharacterSkeletonBridge(model)
        /* 桥接绑定模型的全部关节（jointGroups）；可动画关节集 CHARACTER_JOINT_IDS 是其中子集 */
        expect(bridge.joints.size).toBe(model.jointGroups.size)
        for (const jointId of CHARACTER_JOINT_IDS) {
            expect(bridge.findJoint(jointId), jointId).toBeDefined()
        }
        expect(bridge.findJoint('rightHandPivot')).toBeDefined()
        expect(bridge.findJoint('leftHandPivot')).toBeDefined()
        for (const joint of buildCharacterSkeletonDefinition().joints) {
            expect(bridge.findJoint(joint.id)?.parent?.id, joint.id).toBe(joint.parentId)
        }
        model.dispose()
    })

    it('applyPose 写骨架 → 桥接写回 Group（场景图级联）', () => {
        const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
        const bridge = createCharacterSkeletonBridge(model)
        const pose = bridge.readPose()
        const shoulderPose = pose.jointPoses.get('rightArmShoulder')!
        shoulderPose.rotation.setFromEuler(new Euler(-0.9, 0, 0.4))
        bridge.applyPose(pose)
        expect(model.rightArmShoulder.rotation.x).toBeCloseTo(-0.9)
        expect(model.rightArmShoulder.rotation.z).toBeCloseTo(0.4)
        /* 场景图级联：手部 Group 随肩旋转（比较相对肩的偏移，不依赖肩的绝对左右坐标） */
        model.group.updateMatrixWorld(true)
        const wristWorld = new Vector3()
        const shoulderWorld = new Vector3()
        model.rightWristPivot.getWorldPosition(wristWorld)
        model.rightArmShoulder.getWorldPosition(shoulderWorld)
        const wristOffset = wristWorld.sub(shoulderWorld)
        expect(wristOffset.x).not.toBeCloseTo(0)
        model.dispose()
    })

    it('syncFromScene：以场景为真源读回 Group 局部', () => {
        const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
        const bridge = createCharacterSkeletonBridge(model)
        model.headNeck.rotation.set(0.3, 0, 0)
        bridge.syncFromScene()
        const euler = new Euler().setFromQuaternion(bridge.findJoint('headNeck')!.rotation)
        expect(euler.x).toBeCloseTo(0.3)
        model.dispose()
    })

    it('双武器装配：主手 / 副手各挂到对应武器挂点，removeWeapon 一并卸载', () => {
        const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
        model.equipWeapon({
            main: {id: 'dual_axe', bladeSize: 0.3, color: 0x888888, gripColor: 0x553322},
            offhand: {id: 'dual_axe', bladeSize: 0.3, color: 0x888888, gripColor: 0x553322},
        })
        expect(model.weaponGroup).not.toBeNull()
        expect(model.offhandWeaponGroup).not.toBeNull()
        expect(model.rightWeaponMount.children).toHaveLength(1)
        expect(model.leftWeaponMount.children).toHaveLength(1)
        model.removeWeapon()
        expect(model.weaponGroup).toBeNull()
        expect(model.offhandWeaponGroup).toBeNull()
        expect(model.rightWeaponMount.children).toHaveLength(0)
        expect(model.leftWeaponMount.children).toHaveLength(0)
        model.dispose()
    })

    it('装备、换手和从背部取回后，主副武器的柄部握点仍贴合各自挂点', () => {
        const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
        model.equipWeapon({
            main: {id: 'war_hammer', headSize: 0.35, color: 0x777777, gripColor: 0x443311},
            offhand: {id: 'dual_axe', bladeSize: 0.3, color: 0x888888, gripColor: 0x553322},
        })
        const checkGrip = () => {
            for (const [mesh, y] of [[model.weaponGroup!, model.weaponGripY], [model.offhandWeaponGroup!, model.offhandWeaponGripY]] as const) {
                const grip = mesh.localToWorld(new Vector3(0, y, 0))
                expect(grip.distanceTo(mesh.parent!.getWorldPosition(new Vector3()))).toBeLessThan(1e-6)
            }
        }
        checkGrip()
        model.setMainStowed!(true)
        model.setOffhandStowed(true)
        model.setHandedness('left')
        expect(model.weaponGroup!.parent).toBe(model.backWeaponMount)
        model.setMainStowed!(false)
        model.setOffhandStowed(false)
        checkGrip()
        model.setHandedness('right')
        checkGrip()
        model.dispose()
    })

    it('副手挂背 / 回手：setOffhandStowed 只换父节点，不重建几何（双手共持用）', () => {
        const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
        model.equipWeapon({
            main: {id: 'sword', bladeLen: 0.5, color: 0xcc6666, gripColor: 0x553322},
            offhand: {id: 'sword', bladeLen: 0.3, color: 0xcc5555, gripColor: 0x664422},
        })
        const offhandGroup = model.offhandWeaponGroup
        expect(offhandGroup).not.toBeNull()
        expect(model.leftWeaponMount.children).toHaveLength(1)

        model.setOffhandStowed(true)
        /* 同一个 Group 换父节点：命中箱/刀尖引用不变 */
        expect(model.offhandWeaponGroup).toBe(offhandGroup)
        expect(model.leftWeaponMount.children).toHaveLength(0)
        expect(model.backWeaponMount.children).toHaveLength(1)

        model.setOffhandStowed(false)
        expect(model.leftWeaponMount.children).toHaveLength(1)
        expect(model.backWeaponMount.children).toHaveLength(0)

        model.removeWeapon()
        expect(model.backWeaponMount.children).toHaveLength(0)
        expect(model.leftWeaponMount.children).toHaveLength(0)
        model.dispose()
    })

})
