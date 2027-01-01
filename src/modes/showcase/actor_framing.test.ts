import {BoxGeometry, Group, Mesh, PerspectiveCamera, Sprite, Vector3} from 'three'
import {describe, expect, it} from 'vitest'
import {createActorFraming, stageFrame} from './actor_framing.ts'

describe('展示角色取景', () => {
    it('旋转屏幕后，展开的模型仍完整投影到面板与安全区之间', () => {
        const camera = new PerspectiveCamera(55)
        camera.rotation.set(-0.35, 0.8, 0, 'YXZ')
        const framing = createActorFraming(camera)
        const actor = new Group()
        actor.position.set(6, 0, -3)
        actor.rotation.y = 0.4
        const wings = new Mesh(new BoxGeometry(6, 2, 4))
        wings.position.y = 2
        actor.add(wings)
        const portrait = stageFrame(320, 568, new DOMRect(10, 83, 300, 125), new DOMRect(10, 394, 300, 142),
            {right: 0, top: 32, bottom: 22})
        const landscape = stageFrame(568, 320, new DOMRect(57, 51, 250, 108), new DOMRect(57, 166, 250, 126),
            {right: 47, top: 0, bottom: 18})
        for (const area of [portrait, landscape]) {
            const {center, distance} = framing.fit(actor, area)
            camera.position.set(0, 0, distance).applyQuaternion(camera.quaternion).add(center)
            camera.updateMatrixWorld()
            for (const x of [-3, 3]) for (const y of [-1, 1]) for (const z of [-2, 2]) {
                const point = new Vector3(x, y, z).applyMatrix4(wings.matrixWorld).project(camera)
                const u = (point.x + 1) * area.viewportWidth / 2
                const v = (1 - point.y) * area.viewportHeight / 2
                expect(u).toBeGreaterThan(area === portrait ? 10 : 307)
                expect(u).toBeLessThan(area === portrait ? 320 : 521)
                expect(v).toBeGreaterThan(area === portrait ? 208 : 0)
                expect(v).toBeLessThan(area === portrait ? 394 : 302)
            }
        }
        framing.reset()
        expect(camera.view?.enabled).toBe(false)
    })

    it('忽略隐藏部件和标签，同一动作收翼时保持距离，切换后重新测量', () => {
        const framing = createActorFraming(new PerspectiveCamera(55))
        const area = stageFrame(390, 844, new DOMRect(10, 80, 310, 150), new DOMRect(),
            {right: 0, top: 32, bottom: 22})
        const actor = new Group()
        const wing = new Mesh(new BoxGeometry())
        actor.add(wing)
        const initial = framing.fit(actor, area).distance
        const label = new Sprite()
        label.position.y = 100
        const hidden = new Mesh(new BoxGeometry(200, 200, 200))
        hidden.visible = false
        actor.add(label, hidden)
        expect(framing.fit(actor, area).distance).toBeCloseTo(initial)
        hidden.visible = true
        hidden.layers.disableAll()
        expect(framing.fit(actor, area).distance).toBeCloseTo(initial)
        wing.scale.x = 5
        const spread = framing.fit(actor, area).distance
        expect(spread).toBeGreaterThan(initial)
        wing.scale.x = 1
        expect(framing.fit(actor, area).distance).toBeCloseTo(spread)
        framing.reset()
        expect(framing.fit(actor, area).distance).toBeCloseTo(initial)
    })
})
