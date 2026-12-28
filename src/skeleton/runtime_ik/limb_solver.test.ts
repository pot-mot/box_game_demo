import {describe, expect, it} from 'vitest'
import {Group, Vector3} from 'three'
import {createRuntimeLimbChain} from './limb_solver.ts'

describe('createRuntimeLimbChain', () => {
    it('保留骨段长度并忽略非法目标', () => {
        const root = new Group(), mid = new Group(), end = new Group()
        mid.position.y = -1
        end.position.y = -1
        root.add(mid)
        mid.add(end)
        root.updateWorldMatrix(true, true)
        const chain = createRuntimeLimbChain('leg', [root, mid, end], end, new Vector3())
        chain.solve(new Vector3(0.2, -1.5, 0), new Vector3(0, 1, 0), 1)
        root.updateWorldMatrix(true, true)
        expect(end.getWorldPosition(new Vector3()).distanceTo(new Vector3(0.2, -1.5, 0))).toBeLessThan(1e-6)
        expect(mid.getWorldPosition(new Vector3()).distanceTo(root.getWorldPosition(new Vector3()))).toBeCloseTo(1, 5)
        expect(() => chain.solve(new Vector3(Number.NaN, 0, 0), new Vector3(0, 1, 0), 1)).not.toThrow()
    })
})

it('三段反曲链收敛到接触面，超限目标保持骨长，非法链拒绝装配', () => {
    const joints = [new Group(), new Group(), new Group(), new Group()]
    const [root, knee, hock, foot] = joints
    root.rotation.y = Math.PI / 2
    for (let i = 1; i < joints.length; i++) {
        joints[i - 1].add(joints[i])
        joints[i].position.set(0, -0.4, i === 2 ? -0.05 : 0.05)
    }
    const offset = new Vector3(0, -0.05, 0.02)
    const chain = createRuntimeLimbChain('hoof', joints, foot, offset)
    const target = new Vector3(0.2, -1, 0.02)
    const normal = new Vector3(0.15, 1, 0).normalize()
    chain.solve(target, normal, 1)
    expect(foot.localToWorld(offset.clone()).distanceTo(target)).toBeLessThan(0.001)
    chain.solve(new Vector3(100, 0, 0), normal, 1)
    expect(foot.getWorldPosition(new Vector3()).length()).toBeCloseTo(chain.reachableLength)
    expect(() => createRuntimeLimbChain('broken', [root, hock, foot], foot, offset)).toThrow('断开')
    knee.position.setScalar(0)
    expect(() => createRuntimeLimbChain('zero', joints, foot, offset)).toThrow('骨长')
})

it('屈曲三段链贴坡时，腕部在掌面上方并保持骨长', () => {
    const root = new Group(), knee = new Group(), wrist = new Group(), palm = new Group()
    root.add(knee)
    knee.add(wrist)
    wrist.add(palm)
    knee.position.y = -0.4
    wrist.position.y = -0.3
    palm.position.y = -0.16
    wrist.rotation.x = 2.4
    const chain = createRuntimeLimbChain('support', [root, knee, wrist, palm], palm, new Vector3())
    const normal = new Vector3(0, 1, -0.25).normalize()
    const target = new Vector3(0, -0.5, 0.18)
    chain.solve(target, normal, 1, true)
    expect(palm.getWorldPosition(new Vector3()).distanceTo(target)).toBeLessThan(1e-6)
    expect(wrist.getWorldPosition(new Vector3()).sub(target).dot(normal)).toBeCloseTo(0.16)
})
