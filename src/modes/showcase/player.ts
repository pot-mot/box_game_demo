import type {WebGLRenderer} from 'three'
import {ref} from 'vue'
import type {CharacterEntitySystem} from '../../entity/character/physics/world.ts'
import type {InteractableContext} from '../../entity/interactable'
import type {StringLocaleKey} from '../../i18n/index.ts'
import {createFixedStepStepper, type SteppableSystem} from '../../physics/fixed_step.ts'
import type {SharedWorld} from '../../physics/world.ts'
import type {ItemEntityContext} from '../../entity/item/types.ts'
import {setupPlayPlayer} from '../play'
import type {ShowcaseStage} from './scene.ts'

/** 展示场景持有独立世界，玩家操作和交互交由游玩模式处理。 */
export const setupShowcasePlayer = (
    stage: Pick<ShowcaseStage, 'scene' | 'camera' | 'signal'>,
    renderer: Pick<WebGLRenderer, 'domElement'>,
    shared: SharedWorld,
    characterSystem: CharacterEntitySystem,
    interactables: InteractableContext,
    initialDistance: number,
    items?: ItemEntityContext,
) => {
    characterSystem.registerWorldDamageTargets(interactables.collectBreakableTargets)
    const player = setupPlayPlayer(stage.scene, stage.camera, renderer, characterSystem, {
        initialYaw: 0,
        initialDistance,
        signal: stage.signal,
        hudBottomRight: true,
        occluders: {interactables: interactables.getAll, items: items?.getAll},
        shared,
    })
    player.registerInteractionProvider(interactables)
    if (items) player.registerInteractionProvider(items)
    player.renderUpdate(0)

    /* 固定子步物理（镜像 main.ts，清力内聚于运行器）：世界步进 → 各系统 preSync / 游戏逻辑 / 插值。
     * 陷阱：漏清力会让角色坡面反重力力残留、跳跃后持续升空。 */
    // 交互脉冲先于角色状态机消费，交互物本身在物理步前更新。
    const interactableRender: SteppableSystem = {
        preSync: player.fixedUpdate,
        captureRenderState: interactables.captureRenderState,
        syncPositions: interactables.syncPositions,
    }
    const systems: SteppableSystem[] = [interactableRender, characterSystem]
    if (items) systems.push(items)
    const step = createFixedStepStepper(shared, systems, {
        beforeStep: (dt) => {
            interactables.update(dt)
            characterSystem.applySupportCarry(dt)
        },
    })

    const moduleKey = ref<StringLocaleKey>('character.idle')
    const update = (dt: number) => {
        player.sampleInput()
        step(dt, performance.now())
        player.renderUpdate(dt)
        const combat = characterSystem.getPlayerCharacter()?.state.combat
        moduleKey.value = combat?.attackModules.get(combat.attackModule)?.def.nameKey ?? 'character.idle'
    }
    return {update, orbit: player.orbit, moduleKey, consumableHost: player.consumableHost, requestDrink: player.requestDrink}
}
