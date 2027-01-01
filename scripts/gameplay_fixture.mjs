import {PerspectiveCamera, Scene, WebGLRenderer} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {setupEffectPrograms} from '../src/render/effect_programs.ts'
import {setupLighting} from '../src/render/lighting.ts'
import {createSharedWorld} from '../src/physics/world.ts'
import {createFixedStepStepper} from '../src/physics/fixed_step.ts'
import {FIXED_TIME_STEP} from '../src/physics/constants.ts'
import {setupCharacterEntities} from '../src/entity/character/physics/world.ts'
import {BODY_FORMS} from '../src/entity/character/body_form/index.ts'
import {setupBuildingGenerator} from '../src/entity/building_generator/world.ts'

const [name, tracing] = location.search.slice(1).split('&')
const count = {solo: 1, duel: 2, crowd: 20, mixed: 20, armored: 20}[name]
const armorSets = {wolf: 'armor_set.wolf_bone', horse: 'armor_set.horse_leather', wyvern: 'armor_set.wyvern_bone'}
const armorFor = id => id === 'humanoid'
    ? {head: 'iron_helmet', chest: 'iron_plate', arms: 'iron_bracers', legs: 'iron_greaves'}
    : BODY_FORMS[id].armorSets.find(set => set.nameKey === armorSets[id]).armor
const warmup = 30
const frames = 120
const seed = 20260501
const run = async () => {
    await RAPIER.init()
    // 每组使用一次性浏览器上下文，固定 AI 随机选择，方便比较不同提交。
    let randomState = seed
    Math.random = () => {
        randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0
        return randomState / 4294967296
    }
    const scene = new Scene()
    const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200)
    camera.position.set(0, 41, 15)
    camera.lookAt(0, 31, 0)
    const renderer = new WebGLRenderer()
    renderer.setSize(1280, 720)
    document.body.append(renderer.domElement)
    const host = new AbortController()
    const light = setupLighting(scene, camera, renderer, host.signal)
    const prepareEffects = setupEffectPrograms(renderer, host.signal)
    const gl = renderer.getContext()
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    const gpu = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
    const shared = createSharedWorld()
    // 在实际箱庭建筑中平整同一片露天场地，避免随机出生于不同楼层。
    const building = setupBuildingGenerator(scene, shared)
    const castle = building.add({recipe: 'stormveil_castle', sizeX: 100, sizeZ: 100, sizeY: 50, seed}, -50, 0, -50)
    for (let y = 30; y < 50; y++) building.fillRegion(castle.id, 30, y, 30, 70, y, 70)
    building.fillRegion(castle.id, 30, 29, 30, 70, 29, 70, 'brick')
    for (let i = 0; i < 60; i++) building.updateView(camera, 0)
    const actors = setupCharacterEntities(scene, shared)
    const forms = name === 'mixed' || name === 'armored' ? ['humanoid', 'wolf', 'horse', 'wyvern'] : ['humanoid']
    for (let i = 0; i < count; i++) {
        const bodyFormId = forms[i % forms.length]
        const weapon = {...BODY_FORMS[bodyFormId].defaultWeaponLoadout}
        if (bodyFormId === 'humanoid') weapon.main_hand = 'long_sword'
        const angle = i * 2 * Math.PI / count
        const radius = count === 1 ? 0 : count === 2 ? 1.5 : 6
        actors.add({bodyFormId, aiEnabled: true, speed: 6, jumpHeight: 2, scale: 1,
            equipment: {limb: {}, armor: name === 'armored' ? {...armorFor(bodyFormId)} : {}, weapon}, maxHealth: 10000, isPlayer: false,
            tendency: {tendencyId: 'hostileExceptSelf'}, faction: i % 2 + 1},
        radius * Math.cos(angle), 31, radius * Math.sin(angle))
    }
    actors.setAIEnabled(true)
    actors.activateAI()
    actors.setupAI([building])
    let physicsStart = 0
    const step = createFixedStepStepper(shared, [{
        ...actors,
        preSync: () => {globalThis.sample.physics += performance.now() - physicsStart},
    }], {beforeStep: () => {physicsStart = performance.now()}})
    // 诊断模式额外统计 Rapier 查询，查询时间嵌套于 AI、支撑、攻击等调用方。
    if (tracing) {
        for (const key of ['castRay', 'castRayAndGetNormal', 'castShape', 'contactPair']) {
            const query = shared.world[key].bind(shared.world)
            shared.world[key] = (...args) => {
                const start = performance.now()
                const hit = query(...args)
                globalThis.sample.queries += performance.now() - start
                globalThis.sample.queryCount++
                return hit
            }
        }
    }
    const results = []
    const fighting = new Set()
    const attackers = new Set()
    const injured = new Set()
    const pixel = new Uint8Array(4)
    let peakHeap = 0
    for (let i = -warmup; i < frames; i++) {
        const sample = globalThis.sample = {ai: 0, pose: 0, finish: 0, physics: 0, state: 0, ground: 0, combat: 0}
        if (tracing) {
            sample.queries = sample.queryCount = 0
            if (i >= 0) performance.mark('gameFrame:' + i)
        }
        const start = performance.now()
        step(2 * FIXED_TIME_STEP, 0)
        const simulated = performance.now()
        building.updateView(camera, 2 * FIXED_TIME_STEP)
        light()
        prepareEffects(scene, camera)
        renderer.render(scene, camera)
        const submitted = performance.now()
        // 读一个像素等候 GPU 完成，测同步耗时，不把提交速度当作显示帧率。
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
        const elapsed = performance.now() - start
        if (gl.isContextLost()) throw new Error('WebGL 上下文丢失')
        for (const actor of actors.getAll()) {
            if (actor.body.translation().y < 28) throw new Error('角色跌出场地')
            if (actor.state.combat.attackActive) attackers.add(actor.state.identity.id)
            if (actor.state.combat.health < actor.state.combat.maxHealth) injured.add(actor.state.identity.id)
            if (actors.combatTarget(actor.state.identity.id) !== undefined) fighting.add(actor.state.identity.id)
        }
        if (i >= 0) {
            peakHeap = Math.max(peakHeap, performance.memory.usedJSHeapSize)
            results.push({...sample, simulation: simulated - start, submit: submitted - simulated,
                gpuWait: start + elapsed - submitted, total: elapsed, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles})
        }
        if (i % 10 === 0) await new Promise(resolve => setTimeout(resolve, 0))
    }
    if (actors.getAll().length !== count || (count > 1 && fighting.size !== count)) {
        throw new Error('参战人数不足：' + fighting.size + '/' + count)
    }
    if (count > 1 && (!attackers.size || !injured.size)) throw new Error('场景未发生实际攻击或伤害')
    let armored = 0
    for (const actor of actors.getAll()) {
        const equipped = actor.state.combat.equipment.armor
        if (Object.keys(equipped).length) armored++
        if (name === 'armored') {
            const expected = armorFor(actor.state.config.bodyFormId)
            if (!Object.keys(expected).length || Object.entries(expected).some(([slot, id]) => equipped[slot] !== id)) {
                throw new Error('套装未完整装备 ' + actor.state.config.bodyFormId)
            }
        }
    }
    if (armored !== (name === 'armored' ? count : 0)) throw new Error('穿甲人数不符 ' + armored)
    const stats = {}
    for (const key of Object.keys(results[0])) {
        const values = results.map(row => row[key]).sort((a, b) => a - b)
        stats[key] = [0.5, 0.95].map(q => Number(values[Math.ceil(q * frames) - 1].toFixed(3)))
    }
    // 以总耗时排序后取同一批慢帧，避免把不同帧的分项 P95 相加。
    const slowFrames = results.map((r, frame) => ({frame, ...r})).sort((a, b) => b.total - a.total)
        .slice(0, Math.ceil(frames * 0.05)).map(({frame, total, simulation, pose, submit, gpuWait}) =>
            [frame, total, simulation, pose, submit, gpuWait].map(value => Number(value.toFixed(3))))
    return {name, gpu, browser: navigator.userAgent, frames, armored, participants: fighting.size, attackers: attackers.size, injured: injured.size,
        heapMiB: Math.round(peakHeap / 1048576), medianAndP95: stats, slowFrames, rows: tracing ? results : undefined}
}
run().catch(error => ({error: error.stack ?? String(error)}))
    .then(result => fetch('/result', {method: 'POST', body: JSON.stringify(result)}))
