import RAPIER from '@dimforge/rapier3d-compat'
import {Box3, LineSegments, LineBasicMaterial, PerspectiveCamera, Scene, Vector3, WebGLRenderer} from 'three'
import {nextTick} from 'vue'
import {expect, it, vi} from 'vitest'
import type {InteractionTarget} from '../../../character/interaction/types.ts'
import {setupCharacterEntities, type CharacterEntitySystem} from '../../../entity/character/physics/world.ts'
import {setupInteractables, type InteractableContext} from '../../../entity/interactable/index.ts'
import {CLOSE_INTERACTION_REACH, LADDER_EXIT_TOP_OFFSET} from '../../../entity/interactable/constants.ts'
import {doorFacesLocalX} from '../../../entity/interactable/interaction_range.ts'
import {createInputRegistry} from '../../../input/registry.ts'
import {FIXED_TIME_STEP} from '../../../physics/constants.ts'
import {INTERACTABLE_RANGE_COLOR} from '../constants.ts'
import {interactablesModule} from './interactables.ts'

vi.mock('three', async importOriginal => {
    const three = await importOriginal<typeof import('three')>()
    return {...three, WebGLRenderer: class {
        readonly domElement = document.createElement('canvas')
        readonly shadowMap = {enabled: false, type: 0}
        readonly setPixelRatio = vi.fn()
        readonly render = vi.fn((scene: Scene, camera: PerspectiveCamera) => {
            scene.updateMatrixWorld()
            camera.updateMatrixWorld()
        })
    }}
})

vi.mock('../../../entity/character/physics/world.ts', async importOriginal => {
    const original = await importOriginal<typeof import('../../../entity/character/physics/world.ts')>()
    return {...original, setupCharacterEntities: vi.fn(original.setupCharacterEntities)}
})

vi.mock('../../../entity/interactable/index.ts', async importOriginal => {
    const original = await importOriginal<typeof import('../../../entity/interactable/index.ts')>()
    return {...original, setupInteractables: vi.fn(original.setupInteractables)}
})

it('展示范围开关与场景同步，双侧门和平台踢梯均走 F 交互', async () => {
    await RAPIER.init()
    const input = createInputRegistry()
    const renderer = new WebGLRenderer()
    const runtime = interactablesModule.setup({renderer})
    const actors: CharacterEntitySystem | undefined = vi.mocked(setupCharacterEntities).mock.results.at(-1)?.value
    const objects: InteractableContext | undefined = vi.mocked(setupInteractables).mock.results.at(-1)?.value
    const actor = actors?.getPlayerCharacter()
    const frame = vi.mocked(renderer.render)
    const tick = (count = 1): void => {
        for (let i = 0; i < count; i++) {
            runtime.updater(FIXED_TIME_STEP)
            input.getUpdater()()
        }
    }
    const press = (): void => {
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyF'}))
        tick()
        window.dispatchEvent(new KeyboardEvent('keyup', {code: 'KeyF'}))
        tick(90)
    }

    try {
        if (!actors || !actor || !objects) throw new Error('展示场景未创建玩家和交互物')
        tick()
        const scene = frame.mock.lastCall?.[0]
        const ranges = scene?.getObjectByName('showcase-interaction-ranges')
        const toggle = document.querySelector<HTMLButtonElement>('[data-action="toggle-interaction-ranges"]')
        if (!ranges || !toggle) throw new Error('交互范围开关或场景节点未挂载')
        expect(ranges.visible).toBe(false)
        toggle.click()
        await nextTick()
        tick()
        expect(ranges.visible).toBe(true)
        expect(ranges.children.some(line => line instanceof LineSegments && line.visible
            && line.material instanceof LineBasicMaterial && line.material.color.getHex() === INTERACTABLE_RANGE_COLOR)).toBe(true)
        toggle.click()
        await nextTick()
        tick()
        expect(ranges.visible).toBe(false)
        toggle.click()
        tick()
        const inVisibleRange = (point: Vector3): boolean => ranges.children.some(line =>
            line.visible && new Box3().setFromObject(line).containsPoint(point))
        const expectRangeAgreement = (key: string, point: Vector3, inside: boolean): void => {
            const targets: InteractionTarget[] = []
            objects.collectInteractionTargets(point.x, point.y, point.z, targets)
            expect(targets.some(target => target.key === key)).toBe(inside)
            expect(inVisibleRange(point)).toBe(inside)
        }

        const setPlayer = (x: number, y: number, z: number): void => {
            actors.setTransform(actor.state.identity.id, {x, y, z}, {x: 0, y: 0, z: 0})
            actor.body.setLinvel({x: 0, y: 0, z: 0}, true)
        }
        const walk = (code: string, steps: number): void => {
            window.dispatchEvent(new KeyboardEvent('keydown', {code}))
            tick(steps)
            window.dispatchEvent(new KeyboardEvent('keyup', {code}))
            tick(12)
        }
        for (const kind of ['push_door_single', 'push_door_double', 'gate'] as const) {
            const door = objects.getAll().find(entity => entity.config.kind === kind)!
            const localX = doorFacesLocalX(door)
            const normal = new Vector3(localX ? 1 : 0, 0, localX ? 0 : 1)
                .applyAxisAngle(new Vector3(0, 1, 0), door.group.rotation.y)
            const reach = (localX ? door.config.size[0] : door.config.size[2]) / 2 + CLOSE_INTERACTION_REACH * 2
            for (const side of [1, -1]) {
                setPlayer(door.base.x + normal.x * reach * side, door.base.y, door.base.z + normal.z * reach * side)
                tick(12)
                const key = localX ? (side > 0 ? 'KeyA' : 'KeyD') : (side > 0 ? 'KeyW' : 'KeyS')
                walk(key, 45)
                const p = actor.body.translation()
                const inside = new Vector3(p.x, p.y, p.z)
                expectRangeAgreement(`interactable:${door.id}`, inside, true)
                expectRangeAgreement(`interactable:${door.id}`,
                    inside.clone().addScaledVector(normal, side * CLOSE_INTERACTION_REACH), false)
                press()
                expect(door.target, kind).toBe(1)
                press()
                expect(door.target, kind).toBe(0)
            }
        }
        const ladder = objects.getAll().find(entity => entity.config.kind === 'ladder' && !entity.on)!
        if (ladder.config.kind !== 'ladder') throw new Error('展示场景缺少可踢落梯子')
        const direction = new Vector3(Math.sin(ladder.group.rotation.y), 0, Math.cos(ladder.group.rotation.y))
        const approach = LADDER_EXIT_TOP_OFFSET + CLOSE_INTERACTION_REACH * 2
        setPlayer(ladder.base.x - direction.x * approach, ladder.base.y + ladder.config.climbHeight,
            ladder.base.z - direction.z * approach)
        tick(12)
        walk('KeyS', 16)
        const p = actor.body.translation()
        expectRangeAgreement(`interactable:${ladder.id}:top`, new Vector3(p.x, p.y, p.z), true)
        expectRangeAgreement(`interactable:${ladder.id}:middle`,
            new Vector3(ladder.base.x + direction.x * CLOSE_INTERACTION_REACH / 2, ladder.base.y + ladder.config.climbHeight / 2,
                ladder.base.z + direction.z * CLOSE_INTERACTION_REACH / 2), false)
        press()
        expect(ladder.on).toBe(true)
        expect(ladder.progress).toBe(1)
    } finally {
        runtime.dispose()
        input.destroy()
    }
})
