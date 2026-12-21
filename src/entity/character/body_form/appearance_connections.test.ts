import {expect, it} from 'vitest'
import {Mesh, type Object3D, Raycaster, Vector3} from 'three'
import {resolveArmorLoadout} from '../../../character/armor/catalog.ts'
import {createHumanoidModel} from './humanoid/body_form.ts'
import {HORSE_BODY_FORM} from './horse/body_form.ts'
import {WOLF_BODY_FORM} from './wolf/body_form.ts'
import {WYVERN_BODY_FORM} from './wyvern/body_form.ts'

const config = {speed: 3, jumpHeight: 1, scale: 1}
const meshes = (joint: Object3D): Mesh[] => joint.children.filter(child => child instanceof Mesh)

/** 把每条三角形边作为有限射线，检查是否真正穿过另一网格表面。 */
const pierces = (source: Mesh, target: Mesh): boolean => {
    const geometry = source.geometry
    const index = geometry.getIndex()
    const vertices = geometry.getAttribute('position')
    const ray = new Raycaster()
    const from = new Vector3()
    const to = new Vector3()
    for (let i = 0; i < (index?.count ?? vertices.count); i++) {
        const next = i % 3 === 2 ? i - 2 : i + 1
        from.fromBufferAttribute(vertices, index?.getX(i) ?? i).applyMatrix4(source.matrixWorld)
        to.fromBufferAttribute(vertices, index?.getX(next) ?? next).applyMatrix4(source.matrixWorld)
        ray.far = from.distanceTo(to)
        ray.set(from, to.sub(from).normalize())
        if (ray.intersectObject(target, false).length > 0) return true
    }
    return false
}
const touches = (a: Mesh, b: Mesh): boolean => pierces(a, b) || pierces(b, a)

it('人形抬肩、屈髋时仍与躯干交叠，双侧护甲分别跟随各关节', () => {
    const model = createHumanoidModel(config, 0)
    try {
        for (const shoulder of [model.rightArmShoulder, model.leftArmShoulder]) {
            expect(model.headNeck.position.y - shoulder.position.y).toBeGreaterThan(0.05)
        }
        for (const angle of [0, 0.8, 1.5, 2.4]) {
            model.rightArmShoulder.rotation.x = angle
            model.leftLegHip.rotation.x = -angle / 2
            model.group.updateMatrixWorld(true)
            expect(touches(model.body, model.rightUpperArm), String(angle)).toBe(true)
            expect(touches(model.body, model.leftThigh), String(angle)).toBe(true)
        }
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
    it(form.id + ' 头部附件嵌入头颅，尾骨摆动驱动连续网格', () => {
        const model = form.createModel(config, 0)
        try {
            model.group.updateMatrixWorld(true)
            const head = meshes(model.jointGroups.get('head')!)
            const skull = head.find(part => part.geometry.groups.length === 6 && part.userData.materialId !== 'eye')!
            if (form !== WOLF_BODY_FORM) {
                const eyes = head.filter(part => part.userData.materialId === 'eye')
                const layers = form === HORSE_BODY_FORM ? 3 : 2
                expect(eyes).toHaveLength(layers * 2)
                for (const i of [0, layers]) {
                    if (layers === 3) expect(touches(eyes[i + 1], eyes[i + 2])).toBe(true)
                    expect(touches(eyes[i], skull)).toBe(true)
                    expect(touches(eyes[i], eyes[i + 1])).toBe(true)
                }
            }
            if (form === WYVERN_BODY_FORM) {
                const bridges = meshes(model.jointGroups.get('withers')!).filter(part => part.geometry.groups.length === 0)
                expect(bridges).toHaveLength(2)
                for (const id of ['wingLBase', 'wingRBase']) {
                    const shoulder = model.jointGroups.get(id)!
                    const cap = meshes(shoulder).find(part => part.geometry.groups.length === 6)!
                    for (const rotation of [-1.2, 0, 1.2]) {
                        shoulder.rotation.z = rotation
                        model.group.updateMatrixWorld(true)
                        expect(bridges.some(bridge => touches(bridge, cap))).toBe(true)
                    }
                }
                const horns = head.filter(part => part.userData.materialId === 'horn')
                expect(horns).toHaveLength(2)
                for (const horn of horns) {
                    expect(touches(horn, skull)).toBe(true)
                    const vertices = horn.geometry.getAttribute('position')
                    expect(vertices.getZ(vertices.count - 1)).toBeLessThan(vertices.getZ(0))
                }
            } else {
                for (const id of ['earL', 'earR']) {
                    const ear = model.jointGroups.get(id)!
                    for (const angle of [-0.25, 0.25]) {
                        ear.rotation.x = angle
                        model.group.updateMatrixWorld(true)
                        expect(touches(meshes(ear)[0], skull), id).toBe(true)
                    }
                }
            }
            const tail = meshes(model.jointGroups.get('tailA')!)[0]
            const positions = tail.geometry.getAttribute('position')
            const end = positions.count - 1
            const x = positions.getX(end)
            model.jointGroups.get('tailB')!.rotation.y = 0.6
            model.updateDeform?.()
            expect(positions.getX(end)).not.toBeCloseTo(x)
            expect(Array.from(positions.array).every(Number.isFinite)).toBe(true)
        } finally {
            model.dispose()
        }
    })
}
