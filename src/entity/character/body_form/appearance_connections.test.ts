import {expect, it} from 'vitest'
import {Mesh, type Object3D} from 'three'
import {resolveArmorLoadout} from '../../../character/armor/catalog.ts'
import {createHumanoidModel} from './humanoid/body_form.ts'
import {HORSE_BODY_FORM} from './horse/body_form.ts'
import {WOLF_BODY_FORM} from './wolf/body_form.ts'
import {WYVERN_BODY_FORM} from './wyvern/body_form.ts'

const config = {speed: 3, jumpHeight: 1, scale: 1}
const meshes = (joint: Object3D): Mesh[] => joint.children.filter(child => child instanceof Mesh)

it('人形双侧护甲挂载到对应关节且可完整卸下', () => {
    const model = createHumanoidModel(config, 0)
    try {
        const joints = [model.rightArmShoulder, model.leftArmShoulder, model.rightArmElbow, model.leftArmElbow,
            model.rightHandPivot, model.leftHandPivot, model.rightLegHip, model.leftLegHip, model.leftLegKnee, model.rightLegKnee]
        const before = joints.map(joint => joint.children.length)
        model.equipArmor(resolveArmorLoadout({arms: 'iron_bracers', legs: 'iron_greaves'}))
        joints.forEach((joint, i) => expect(joint.children.length).toBe(before[i] + 1))
        model.removeArmor()
        joints.forEach((joint, i) => expect(joint.children.length).toBe(before[i]))
    } finally {
        model.dispose()
    }
})

for (const form of [WOLF_BODY_FORM, HORSE_BODY_FORM, WYVERN_BODY_FORM]) {
    it(form.id + ' 腿部屈膝驱动连续网格，复位时不累积变形', () => {
        const model = form.createModel(config, 0)
        try {
            const legs = form.equipSlots.find(slot => slot.kind === 'limb' && slot.bodyPart === 'legs')!
            for (const hip of legs.mountJointIds) {
                const chain = form.skeleton.support!.find(def => def.joints[0] === hip)!
                const joint = model.jointGroups.get(chain.joints[1])!
                const rest = joint.quaternion.clone()
                const parts = meshes(model.jointGroups.get(hip)!).map(mesh => {
                    const position = mesh.geometry.getAttribute('position')
                    return {position, before: Array.from(position.array)}
                })
                joint.rotateX(0.6 * chain.bend)
                model.updateDeform?.()
                for (const {position} of parts) expect(position.array.every(Number.isFinite)).toBe(true)
                expect(parts.some(({position, before}) =>
                    position.array.some((v, i) => Math.abs(v - before[i]) > 1e-5))).toBe(true)
                joint.quaternion.copy(rest)
                model.updateDeform?.()
                for (const {position, before} of parts) {
                    expect(position.array.every((v, i) => Math.abs(v - before[i]) < 1e-5)).toBe(true)
                }
            }
        } finally {
            model.dispose()
        }
    })

    it(form.id + ' 尾骨摆动驱动网格形变且顶点坐标有限', () => {
        const model = form.createModel(config, 0)
        try {
            const tail = meshes(model.jointGroups.get('tailA')!)[0]
            const positions = tail.geometry.getAttribute('position')
            const before = Array.from(positions.array)
            model.jointGroups.get('tailB')!.rotation.y = 0.6
            model.updateDeform?.()
            expect(positions.array.some((value, index) => value !== before[index])).toBe(true)
            expect(Array.from(positions.array).every(Number.isFinite)).toBe(true)
        } finally {
            model.dispose()
        }
    })
}
