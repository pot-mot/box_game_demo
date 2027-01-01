import {defaultShowcaseDebugState, SHOWCASE_DEBUG_BOX_KINDS} from './actor_debug.ts'
import {beforeAll, expect, it} from 'vitest'
import {createPreviewController} from './preview_controller.ts'
import {LineSegments, Mesh, Object3D, Scene, Vector3} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createWeaponRuntime} from '../../character/weapon/weapon_runtime.ts'
import {composeWithHeavySlot, resolveAttackModules} from '../../character/combat/attack_modules.ts'
import {findWeaponPreset, weaponAttacksOf} from '../../character/weapon/catalog.ts'
import {previewChains} from './preview_track.ts'
import {BODY_FORMS} from '../../entity/character/body_form/index.ts'
import {placeFloor} from './floor.ts'
import {previewWeaponLoadout} from './preview_simulation.ts'
import {createCombatTrack} from './combat_preview.ts'
beforeAll(async () => { await RAPIER.init() })

it('实战对照按实际距离结算，回退后恢复命中前状态', async () => {
    const source = {id: 0, weapon: findWeaponPreset('war_hammer')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const segments = previewChains(source).find(c => c.key === 'heavy')!.combo
    const scene = new Scene(), empty = new Scene()
    for (const distance of [0.96, 4]) {
        const track = await createCombatTrack(scene, empty, {source, segments, distance, charges: {}, hz: 120})
        try {
            track.seek(track.count - 1, false)
            expect(track.emptySample().damage).toBe(0)
            if (distance === 4) {
                expect(track.impacts).toHaveLength(0)
                expect(track.sample().damage).toBe(0)
            } else {
                expect(track.impacts.length).toBeGreaterThan(0)
                track.seek(track.impacts[0] - 1, false)
                expect(track.sample().damage).toBe(0)
                track.seek(track.impacts[0] + 2, false)
                expect(track.sample().damage).toBeGreaterThan(0)
                for (let i = 0; i < track.count; i++) {
                    track.seek(i, false)
                    const real = track.sample(), empty = track.emptySample()
                    expect([real.phase, real.segmentId, real.hit]).toEqual([empty.phase, empty.segmentId, empty.hit])
                    expect([real.stop, real.targetStop, empty.stop]).toEqual([0, 0, 0])
                }
            }
        } finally { track.dispose() }
        expect(scene.children).toHaveLength(0)
        expect(empty.children).toHaveLength(0)
    }
})

it('战锤第二击独立满蓄时，切换帧率保留保持时间、命中时间和伤害', async () => {
    const source = {id: 0, weapon: findWeaponPreset('war_hammer')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const segments = previewChains(source).find(c => c.key === 'heavy')!.combo.slice(1, 2)
    const charges = {[segments[0].id]: {percent: 100, holdSeconds: 0.25}}
    const inspect = async (hz: 60 | 120) => {
        const track = await createCombatTrack(new Scene(), new Scene(), {source, segments, charges, distance: 0.77, hz})
        try {
            const hold = track.spans.find(s => s.phase === 'holding')!
            expect((hold.last - hold.first + 1) / hz).toBeCloseTo(0.25, 1)
            track.seek(hold.first, false)
            expect(track.sample().segmentId).toBe(segments[0].id)
            expect(track.impacts.length).toBeGreaterThan(0)
            track.seek(track.impacts[0], false)
            return {time: track.impacts[0] / hz, damage: track.sample().damage, stop: track.sample().stop}
        } finally { track.dispose() }
    }
    expect(await inspect(60)).toEqual(await inspect(120))
})

it('长弓瞄准三米外目标，箭离弦后才结算伤害', async () => {
    const source = {id: 0, weapon: findWeaponPreset('longbow')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const segments = previewChains(source).find(c => c.key === 'light')!.combo
    const track = await createCombatTrack(new Scene(), new Scene(), {source, segments, charges: {}, distance: 3, hz: 60})
    try {
        expect(track.impacts[0]).toBeGreaterThan(track.spans.find(s => s.phase === 'release')!.first)
        track.seek(track.impacts[0], false)
        expect(track.sample().damage).toBeGreaterThan(0)
    } finally { track.dispose() }
})

it('同一份实战录制在跳转、回退、显示线框和切换帧率之后还原姿态与反馈', async () => {
    const source = {id: 0, weapon: findWeaponPreset('war_hammer')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const segments = previewChains(source).find(c => c.key === 'heavy')!.combo
    const scene = new Scene(), empty = new Scene()
    const track = await createCombatTrack(scene, empty, {source, segments, distance: 0.9, charges: {}, hz: 120})
    const playback = createPreviewController(() => {})
    const root = scene.children[0]
    const snapshot = () => {
        const values: number[] = []
        for (const side of [scene, empty]) {
            side.updateMatrixWorld(true)
            side.traverseVisible(node => {
                values.push(node.id, ...node.matrixWorld.elements)
                if (node instanceof Mesh) {
                    const g = node.geometry
                    values.push(g.drawRange.count)
                    if (g.attributes.position.version) values.push(...g.attributes.position.array)
                    if (!Array.isArray(node.material)) values.push(node.material.opacity, node.material.color?.getHex())
                }
            })
        }
        return {values, right: track.sample(), left: track.emptySample()}
    }
    try {
        playback.replace(track)
        const impact = track.impacts[0]
        playback.seek(impact - 1)
        expect(track.sample().damage).toBe(0)
        playback.jumpToHit(impact)
        const before = snapshot()
        expect(before.right.damage).toBeGreaterThan(0)
        expect(before.left.damage).toBe(0)
        playback.seek(track.count - 1)
        playback.debug.value = true
        playback.seek(impact)
        expect(snapshot().values.length).toBeGreaterThan(before.values.length)
        playback.debug.value = false
        const index = track.spans.findIndex(s => s.first <= impact && impact <= s.last)
        playback.selectPhase(index)
        playback.seek(impact)
        const id = playback.span.value!.id
        playback.setRate(60)
        expect(playback.span.value!.id).toBe(id)
        expect(playback.frame.value).toBe(impact / 2)
        expect(track.impacts[0]).toBe(impact / 2)
        expect(snapshot()).toEqual(before)
        playback.setRate(120)
        expect(playback.frame.value).toBe(impact)
        expect(snapshot()).toEqual(before)
        expect(scene.children[0]).toBe(root)
    } finally { playback.dispose() }
    expect(scene.children).toHaveLength(0)
    expect(empty.children).toHaveLength(0)
})

it('取消录制不留下半成品或覆盖现有场景', async () => {
    const source = {id: 0, weapon: findWeaponPreset('longbow')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const segments = previewChains(source)[0].combo
    const scene = new Scene(), empty = new Scene(), existing = new Scene()
    scene.add(existing)
    const job = new AbortController()
    const pending = createCombatTrack(scene, empty, {source, segments, distance: 3, charges: {}, hz: 120}, job.signal)
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    job.abort()
    await expect(pending).rejects.toMatchObject({name: 'AbortError'})
    expect(scene.children).toEqual([existing])
    expect(empty.children).toHaveLength(0)
})

it('30 Hz 在首次可见采样点报告伤害，切回 120 Hz 保留原始命中时间', async () => {
    const source = {id: 0, weapon: findWeaponPreset('war_hammer')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const segments = previewChains(source).find(c => c.key === 'heavy')!.combo
    const playback = createPreviewController(() => {})
    expect(playback.hz.value).toBe(60)
    expect(playback.speed.value).toBe(0.5)
    expect(playback.loop.value).toBe(true)
    const track = await createCombatTrack(new Scene(), new Scene(), {source, segments, distance: 0.9, charges: {}, hz: 60})
    try {
        playback.replace(track)
        const hits = track.impacts
        playback.setRate(30)
        expect(track.impacts).toEqual(hits.map(i => Math.ceil(i / 2)))
        for (const frame of track.impacts) {
            playback.seek(frame - 1)
            const before = track.sample().damage
            playback.seek(frame)
            expect(track.sample().damage).toBeGreaterThan(before)
        }
        const current = playback.frame.value
        playback.setRate(120)
        expect(playback.frame.value).toBe(current * 4)
        expect(track.impacts).toEqual(hits.map(i => i * 2))
    } finally { playback.dispose() }
})

it.each([
    ['humanoid', 'war_hammer', 'two_handed', 0.9],
    ['humanoid', 'long_sword', 'one_handed', 0.9],
    ['horse', 'horse_iron_hoof', 'hoof', 1.6],
    ['wolf', 'wolf_claw_blade', 'claw', 1.2],
    ['wyvern', 'wyvern_wing_blade', 'claw', 1.6],
] as const)('%s %s 先起跳，接近顶点出招，命中前高度一致，最后落地', async (bodyFormId, id, attackModule, distance) => {
    const source = {id: 0, weapon: findWeaponPreset(id)!, weaponName: '', faction: 1, bodyFormId, x: 0, z: 0, attackModule}
    const segments = previewChains(source).find(c => c.key === 'air')!.combo
    const options = {source, segments, distance, charges: {}, hz: 60 as const}
    const track = await createCombatTrack(new Scene(), new Scene(), options)
    const solo = await createCombatTrack(new Scene(), undefined, options)
    try {
        expect(track.spans[0].phase).toBe('takeoff')
        expect(track.spans[1].phase).toBe('windup')
        const start = track.spans[1].first
        track.seek(start, false)
        expect(track.sample().height).toBeGreaterThan(1.18)
        for (let i = 0; i < (track.impacts[0] ?? track.count); i++) {
            track.seek(i, false)
            solo.seek(i, false)
            expect(track.sample().height).toBeCloseTo(track.emptySample().height, 2)
            expect(solo.sample().height).toBeCloseTo(track.emptySample().height, 5)
        }
        track.seek(track.count - 1, false)
        expect(track.sample().landed).toBe(true)
        expect(track.emptySample().landed).toBe(true)
    } finally { track.dispose(); solo.dispose() }
})

it('连续命中逐次产生独立的受击动作，回退到同一帧不会叠加旋转', async () => {
    const source = {id: 0, weapon: findWeaponPreset('war_hammer')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const segments = previewChains(source).find(c => c.key === 'heavy')!.combo
    const scene = new Scene()
    const track = await createCombatTrack(scene, new Scene(), {source, segments, distance: 0.9, charges: {}, hz: 60})
    try {
        const spines = scene.getObjectsByProperty('name', 'spine')
        expect(spines).toHaveLength(2)
        expect(track.impacts).toHaveLength(2)
        for (const frame of track.impacts) {
            track.seek(frame - 1, false)
            const before = spines[1].quaternion.clone()
            track.seek(frame, false)
            expect(track.sample().reaction).toBeGreaterThan(0)
            const hit = spines[1].quaternion.clone()
            expect(before.angleTo(hit)).toBeGreaterThan(0.05)
            track.seek(frame, false)
            expect(spines[1].quaternion.equals(hit)).toBe(true)
        }
    } finally { track.dispose() }
})

it.each([
    ['flight', 'air', 'air_attacking', 'flying'],
    ['swim', 'light', 'swim_attacking', 'floating'],
    ['swim', 'heavy', 'swim_attacking', 'floating'],
] as const)('%s 模式同步录制双侧 %s 连段及收招', async (mode, key, attacking, rest) => {
    const source = {id: 0, weapon: findWeaponPreset('heavy_sword')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const segments = previewChains(source).find(c => c.key === key)!.combo
    const track = await createCombatTrack(new Scene(), new Scene(), {source, segments, mode,
        distance: 0.95, charges: {}, hz: 120})
    try {
        expect(track.sample().state).toBe(rest)
        const height = track.sample().height
        expect(height).toBeGreaterThan(0.3)
        const ids = new Set<string>()
        for (let i = 0; i < track.count; i += 2) {
            track.seek(i, false)
            const frame = track.sample()
            expect(frame.height).toBeCloseTo(height, 4)
            expect(track.emptySample().height).toBeCloseTo(height, 4)
            expect(frame.segmentId).toBe(track.emptySample().segmentId)
            if (!frame.segmentId) continue
            expect(frame.state).toBe(attacking)
            ids.add(frame.segmentId)
        }
        expect([...ids]).toEqual(segments.map(s => s.id))
        expect(track.sample().state).toBe(rest)
        if (mode === 'swim') expect(track.impacts.length).toBeGreaterThanOrEqual(segments.length)
    } finally { track.dispose() }
})

it.each(['breath_fireball', 'breath_lightning', 'breath_laser'])('%s 释放全程可回放，连续命中均分整段伤害', async key => {
    const weapon = findWeaponPreset('wyvern_claw')!
    const breath = createWeaponRuntime(key)
    const source = {id: 0, weapon, weaponName: key, faction: 1, bodyFormId: 'wyvern', x: 0, z: 0,
        attackModule: 'breath', ...composeWithHeavySlot(weaponAttacksOf(weapon, 'breath'), breath)}
    const segments = previewChains(source).find(c => c.key === 'heavy')!.combo
    const scene = new Scene(), empty = new Scene()
    const track = await createCombatTrack(scene, empty, {source, segments, distance: 5.4, charges: {}, hz: 60})
    try {
        for (let i = 0; i < track.count; i++) {
            track.seek(i, false)
            const releasing = track.sample().phase === 'release'
            for (const view of [scene, empty]) expect(!!view.getObjectByName('wyvern-breath')?.visible).toBe(releasing)
        }
        expect(track.impacts.length).toBeGreaterThan(1)
        expect(track.sample().damage).toBeCloseTo(breath.weapon.damage)
        track.seek(track.impacts[0], false)
        expect(scene.getObjectByName('wyvern-breath')?.visible).toBe(true)
        track.seek(0, false)
        expect(scene.getObjectByName('wyvern-breath')?.visible).toBe(false)
    } finally { track.dispose() }
})

it('逐帧回退与同帧切换时，空击和实战各自只显示选定的框和模型', async () => {
    const source = {id: 0, weapon: findWeaponPreset('war_hammer')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const segments = previewChains(source).find(c => c.key === 'heavy')!.combo
    const live = new Scene(), empty = new Scene()
    const track = await createCombatTrack(live, empty, {source, segments, distance: 0.96, charges: {}, hz: 60})
    try {
        const kinds = [...SHOWCASE_DEBUG_BOX_KINDS, 'weapon_model', 'character_model'] as const
        track.seek(track.count - 1, false)
        for (const selection of [...kinds.map(kind => [kind]), ['hurt', 'attack'], [], ['attack']]) {
            const debug = defaultShowcaseDebugState()
            for (const kind of kinds) debug[kind] = selection.includes(kind)
            track.seek(track.impacts[0], debug)
            for (const side of [empty, live]) {
                const shown = new Set<string>()
                side.traverseVisible(node => {
                    for (const kind of kinds) if (node.userData.debugKind === kind) shown.add(kind)
                })
                expect(shown).toEqual(new Set(selection))
            }
        }
    } finally {
        track.dispose()
    }
})

it('注册武器的预览装配可由生产模组解析器还原，主槽与双持均来自体形允许槽', () => {
    for (const form of Object.values(BODY_FORMS)) {
        for (const weapon of form.weapons) {
            for (const module of weapon.attackModules) {
                const loadout = previewWeaponLoadout({
                    id: 0, x: 0, z: 0, faction: 1, weaponName: '', weapon, attackModule: module.id,
                })
                const runtimes = new Map(Object.entries(loadout).map(([slot, id]) => [slot, createWeaponRuntime(id)]))
                for (const [slot, runtime] of runtimes) {
                    expect(form.equipSlots.some(s => s.kind === 'weapon' && s.bodyPart === slot)).toBe(true)
                    expect(runtime.weapon.equipBodyParts).toContain(slot)
                }
                const resolved = resolveAttackModules(runtimes).get(module.id)
                expect(resolved?.primaryWeapon.id, weapon.id + '/' + module.id).toBe(weapon.id)
            }
        }
    }
})

it('逐帧两侧按实际支撑点显示坡面法线，半帧、回退及同帧开关不改变接触位置', async () => {
    const weapon = findWeaponPreset('long_sword')!
    const source = {id: 0, weapon, weaponName: '', faction: 1, x: 0, z: 0, attackModule: 'one_handed'}
    const segments = previewChains(source).find(c => c.key === 'light')!.combo
    const live = new Scene(), empty = new Scene()
    const floor = new Object3D()
    placeFloor(floor, 10, 30)
    const up = new Vector3(0, 1, 0).applyQuaternion(floor.quaternion)
    const track = await createCombatTrack(live, empty, {
        source, segments, floorTiltDeg: 10, floorYawDeg: 30, distance: 1, charges: {}, hz: 120,
    })
    const debug = {...defaultShowcaseDebugState(), ground_normals: true}
    const contacts = (scene: Scene) => {
        const points: number[][] = []
        scene.traverseVisible(node => {
            if (!(node instanceof LineSegments) || node.userData.debugKind !== 'ground_normals') return
            const {attributes, drawRange} = node.geometry
            for (let i = 0; i < drawRange.count; i += 2) {
                const start = new Vector3().fromBufferAttribute(attributes.position, i)
                const end = new Vector3().fromBufferAttribute(attributes.position, i + 1)
                expect(start.dot(up)).toBeCloseTo(0, 4)
                expect(end.sub(start).normalize().dot(up)).toBeCloseTo(1, 4)
                points.push(start.toArray())
            }
        })
        return points
    }
    try {
        track.seek(0, debug)
        const initial = [empty, live].map(contacts)
        expect(initial[0].length).toBeGreaterThan(1)
        expect(initial[1].length).toBeGreaterThan(initial[0].length)
        track.seek(track.count - 1, debug)
        track.seek(1, debug)
        expect([empty, live].map(contacts)).toEqual(initial)
        track.seek(1, {...debug, ground_normals: false})
        expect([empty, live].map(contacts)).toEqual([[], []])
        track.seek(1, debug)
        expect([empty, live].map(contacts)).toEqual(initial)
    } finally {
        track.dispose()
    }
})
