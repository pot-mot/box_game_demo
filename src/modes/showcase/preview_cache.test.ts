import {beforeAll, expect, it} from 'vitest'
import {LineSegments, Mesh, Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {findWeaponPreset} from '../../character/weapon/catalog.ts'
import {previewChains} from './preview_track.ts'
import {defaultShowcaseDebugState} from './actor_debug.ts'
import {createFrameCache} from './preview_cache.ts'
import {createDuel} from './preview_simulation.ts'

beforeAll(async () => { await RAPIER.init() })

// 以物理步同步后的可见对象为基准，覆盖蒙皮、动态表面、武器线框和临时弹丸。
const snapshot = (scene: Scene) => {
    scene.updateMatrixWorld(true)
    const objects: number[][] = []
    scene.traverseVisible(node => {
        const row = [node.id, ...node.matrixWorld.elements]
        if (node instanceof LineSegments && node.userData.debugKind === 'ground_normals') {
            const {drawRange, attributes} = node.geometry
            row.push(drawRange.count, ...attributes.position.array.slice(0, drawRange.count * 3))
        }
        if (node instanceof Mesh) {
            const g = node.geometry
            row.push(g.drawRange.start, g.drawRange.count)
            for (const a of [g.attributes.position, g.attributes.normal]) {
                if (a?.version) for (const n of a.array) row.push(n)
            }
            for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
                row.push(m.opacity, m.color?.r ?? 0, m.color?.g ?? 0, m.color?.b ?? 0)
            }
        }
        objects.push(row)
    })
    return objects.sort((a, b) => a[0] - b[0])
}

it.each([
    ['humanoid', 'war_hammer', 'two_handed', 'heavy', 0.9],
    ['humanoid', 'longbow', 'two_handed', 'light', 3],
    ['wolf', 'wolf_claw_blade', 'claw', 'light', 1.2],
    ['horse', 'horse_iron_hoof', 'hoof', 'heavy', 1.6],
    ['wyvern', 'wyvern_wing_blade', 'claw', 'light', 1.5],
] as const)('%s %s 录制后反向逐帧回放与实战姿态一致', (bodyFormId, id, attackModule, key, distance) => {
    const source = {id: 0, weapon: findWeaponPreset(id)!, weaponName: id, faction: 1, bodyFormId, x: 0, z: 0, attackModule}
    const segments = previewChains(source).find(c => c.key === key)!.combo
    const duel = createDuel(new Scene(), {source, segments, distance, charges: {}, hz: 120}, true)
    const cache = createFrameCache(duel.scene)
    const frames: ReturnType<typeof snapshot>[] = []
    try {
        for (let i = 0; i < 125; i++) {
            duel.run()
            duel.render()
            frames.push(snapshot(duel.scene))
            cache.record()
        }
        cache.seal()
        const debug = {...defaultShowcaseDebugState(), attack: true, hurt: true, collision: true, ground_normals: true}
        let worst = 0
        for (let i = frames.length - 1; i >= 0; i--) {
            cache.apply(i, true, debug)
            cache.apply(i, false, debug)
            const actual = snapshot(duel.scene)
            const expected = frames[i]
            expect(actual.length).toBe(expected.length)
            for (let j = 0; j < actual.length; j++) {
                const a = actual[j], b = expected[j]
                if (a.length !== b.length || a[0] !== b[0]) throw Error('Object mismatch at ' + i + '/' + j)
                for (let k = 1; k < a.length; k++) {
                    if (a[k] !== b[k]) worst = Math.max(worst, Math.abs(a[k] - b[k]))
                }
            }
        }
        expect(worst).toBeLessThan(0.00001)
    } finally {
        cache.clear()
        duel.dispose()
    }
})
