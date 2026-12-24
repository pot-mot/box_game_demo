import {Vector3, type Object3D} from 'three'
import {shallowRef} from 'vue'
import type {CharacterEntity} from '../../../character/types.ts'
import {armorPieceDisplayName, findArmorPreset, findLimbPreset} from '../../../character/armor/catalog.ts'
import {weaponDisplayName} from '../../../character/weapon/catalog.ts'
import type {EntityType} from '../../../entity/constants.ts'
import type {EntityInfoSource} from '../../../entity/common/types/entity_info.ts'
import {setupTerrain} from '../../../entity/terrain/common/physics/world.ts'
import {generateFbmHeights} from '../../../entity/terrain/base/generators/fbm_noise.ts'
import {setupBoxes} from '../../../entity/box/physics/world.ts'
import {boxPresetConfig} from '../../../entity/box/presets.ts'
import {setupFragmentEntities} from '../../../entity/fragment/common/physics/world.ts'
import {setupCharacterEntities} from '../../../entity/character/physics/world.ts'
import {stateLabelOf} from '../../../entity/character/physics/panel_labels.ts'
import {formCenterOffsetY} from '../../../entity/character/body_form/common/geometry.ts'
import {translate} from '../../../i18n/index.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {createPhysicsEnv} from '../../../physics/env.ts'
import {createVelocitySnapshots} from '../../../physics/velocity_snapshots.ts'
import {createFixedStepStepper} from '../../../physics/fixed_step.ts'
import {refreshElementRows} from '../../../ui/element_list_panel.ts'
import type {ElementRowSnapshot} from '../../../ui/ElementListPanel.vue'
import {mountVue} from '../../../ui/mount.ts'
import {setupClickFocus, type ClickFocusHit} from '../focus.ts'
import type {ShowcaseModule} from '../module.ts'
import {setupShowcaseScene} from '../scene.ts'
import AiTerrainHud from './AiTerrainHud.vue'
import type {CharacterDetailsSnapshot} from './CharacterDetails.vue'
import {DEFAULT_AI_TERRAIN_GENERATION, planAiTerrainSpawns, type AiTerrainGeneration} from './ai_terrain_spawn.ts'
import {
    AI_CAMERA_DISTANCE,
    AI_CAMERA_TARGET_Y,
    AI_HUD_REFRESH_INTERVAL,
    AI_OBSTACLE_WALL_DEPTH,
    AI_OBSTACLE_WALL_FRICTION,
    AI_OBSTACLE_WALL_HEIGHT,
    AI_OBSTACLE_WALL_THICKNESS,
    AI_SPAWN_CLEARANCE,
    AI_TERRAIN_CELL_SIZE,
    AI_TERRAIN_FRICTION,
    AI_TERRAIN_GENERATOR,
    AI_TERRAIN_GRID_SIZE,
    AI_TERRAIN_MAX_HEIGHT,
    AI_TERRAIN_MIN_HEIGHT,
    AI_TERRAIN_NOISE_OFFSET_RANGE,
    AI_TERRAIN_QUERY_HEIGHT,
} from '../constants.ts'

interface FocusedEntity {
    readonly source: EntityInfoSource
    readonly id: number
    readonly mesh: Object3D
}

const detailsOf = (character: CharacterEntity): CharacterDetailsSnapshot => {
    const {state} = character
    return {
        id: state.identity.id,
        faction: state.combat.faction,
        status: stateLabelOf(character),
        health: `${state.combat.health}/${state.combat.maxHealth}`,
        poise: `${state.combat.poise.toFixed(1)}/${state.combat.poiseMax.toFixed(1)}`,
        stamina: `${Math.ceil(state.stamina.current)}/${state.stamina.max}`,
        weapon: weaponDisplayName(state.combat.weapon),
        armor: Object.values(state.combat.equipment.armor).flatMap(id => {
            const piece = findArmorPreset(id)
            return piece === undefined ? [] : [armorPieceDisplayName(piece)]
        }).join(' / '),
        limbs: Object.values(state.combat.equipment.limb).flatMap(id => {
            const piece = findLimbPreset(id)
            return piece === undefined ? [] : [armorPieceDisplayName(piece)]
        }).join(' / '),
        tactics: `${translate(`character.combat.${state.ai.combatStrategy}`)} / ${translate(`character.origin.${state.ai.originStrategy}`)}`,
    }
}

/** AI 行为与复杂地形共用生产角色、物理步进和调试可视化。 */
export const aiTerrainModule: ShowcaseModule = {
    id: 'ai_terrain',
    title: 'showcase.module.ai_terrain.title',
    description: 'showcase.module.ai_terrain.desc',
    setup: host => {
        const sceneCtx = setupShowcaseScene(host.renderer)
        const shared = createSharedWorld()
        const physicsEnv = createPhysicsEnv()
        const velocitySnapshots = createVelocitySnapshots(shared.eventBus, () => physicsEnv.getAllBodies())

        const terrain = setupTerrain(sceneCtx.scene, shared, () => [])
        const terrainEntity = terrain.add({
            gridSize: AI_TERRAIN_GRID_SIZE,
            cellSize: AI_TERRAIN_CELL_SIZE,
            minHeight: AI_TERRAIN_MIN_HEIGHT,
            maxHeight: AI_TERRAIN_MAX_HEIGHT,
            friction: AI_TERRAIN_FRICTION,
            generatorId: AI_TERRAIN_GENERATOR,
        }, 0, 0, 0)
        /* 每次进入随机偏移 FBM 噪声采样原点，保证地形起伏与中央障碍墙落点每次不同 */
        const noiseOffsetX = (Math.random() - 0.5) * AI_TERRAIN_NOISE_OFFSET_RANGE
        const noiseOffsetZ = (Math.random() - 0.5) * AI_TERRAIN_NOISE_OFFSET_RANGE
        terrain.setHeights(
            terrainEntity.id,
            generateFbmHeights(AI_TERRAIN_GRID_SIZE, AI_TERRAIN_MIN_HEIGHT, AI_TERRAIN_MAX_HEIGHT, noiseOffsetX, noiseOffsetZ),
        )

        const fragments = setupFragmentEntities(sceneCtx.scene, shared)
        const boxes = setupBoxes(sceneCtx.scene, shared, {fragmentCtx: fragments, velocitySnapshots, physicsEnv})
        physicsEnv.bodyProviders.push(() => boxes.getAll().map(e => e.body))
        const wallBaseY = terrain.getHeightAt(0, 0, AI_TERRAIN_QUERY_HEIGHT) ?? 0
        boxes.add(boxPresetConfig('common', {
            width: AI_OBSTACLE_WALL_THICKNESS,
            height: AI_OBSTACLE_WALL_HEIGHT,
            depth: AI_OBSTACLE_WALL_DEPTH,
            mass: 0,
            friction: AI_OBSTACLE_WALL_FRICTION,
        }), 0, wallBaseY + AI_OBSTACLE_WALL_HEIGHT / 2, 0)

        const characters = setupCharacterEntities(sceneCtx.scene, shared)
        const systems = [boxes, terrain, characters]
        characters.setupAI(systems)
        characters.setAIEnabled(true)
        sceneCtx.orbit.target.set(0, AI_CAMERA_TARGET_Y, 0)
        sceneCtx.orbit.setDistance(AI_CAMERA_DISTANCE)

        const rows = shallowRef<readonly ElementRowSnapshot[]>([])
        const details = shallowRef<CharacterDetailsSnapshot>()
        let focusedCharacter: CharacterEntity | undefined
        const focusPoint = new Vector3()
        const marker = new Vector3()
        const pickTargets = new Map<Object3D, FocusedEntity>()
        const updateCharacterFocus = (character: CharacterEntity): void => {
            marker.copy(character.mesh.position)
            focusPoint.copy(marker)
            focusPoint.y += formCenterOffsetY(character.state.config)
        }
        const makeFocusHit = (entity: FocusedEntity, clickedPoint?: Vector3): ClickFocusHit<FocusedEntity> => {
            const character = entity.source === characters
                ? characters.getAll().find(item => item.state.identity.id === entity.id)
                : undefined
            if (character !== undefined) updateCharacterFocus(character)
            else {
                focusPoint.copy(clickedPoint ?? entity.mesh.position)
                if (clickedPoint === undefined && entity.source === terrain) {
                    focusPoint.y = terrain.getHeightAt(focusPoint.x, focusPoint.z, AI_TERRAIN_QUERY_HEIGHT) ?? focusPoint.y
                }
                marker.copy(focusPoint)
            }
            return {point: focusPoint, marker, value: entity}
        }
        const refreshHud = (): void => {
            refreshElementRows(rows, systems)
            details.value = focusedCharacter === undefined ? undefined : detailsOf(focusedCharacter)
        }
        const focus = setupClickFocus<FocusedEntity>({
            scene: sceneCtx.scene,
            camera: sceneCtx.camera,
            domElement: host.renderer.domElement,
            orbit: sceneCtx.orbit,
            getObjects: () => {
                pickTargets.clear()
                for (const source of systems) {
                    for (const {id, mesh} of source.getEntityList()) pickTargets.set(mesh, {id, mesh, source})
                }
                return [...pickTargets.keys()]
            },
            resolve: hit => {
                for (let object: Object3D | null = hit.object; object !== null; object = object.parent) {
                    const entity = pickTargets.get(object)
                    if (entity !== undefined) return makeFocusHit(entity, hit.point)
                }
                return undefined
            },
            onFocus: entity => {
                for (const source of systems) {
                    const id = entity?.source === source ? entity.id : undefined
                    if (source.getSelectedId() !== id) source.select(id)
                }
                focusedCharacter = entity?.source === characters
                    ? characters.getAll().find(item => item.state.identity.id === entity.id)
                    : undefined
                refreshHud()
            },
        })

        const select = (type: EntityType, id: number): void => {
            const source = systems.find(system => system.type === type)
            const entity = source?.getEntityList().find(entry => entry.id === id)
            if (source !== undefined && entity !== undefined) focus.select(makeFocusHit({id, mesh: entity.mesh, source}))
        }
        const clearBattle = (): void => {
            focus.select(null)
            characters.clearBullets()
            for (const character of [...characters.getAll()]) characters.remove(character.state.identity.id)
            pickTargets.clear()
        }
        const resetBattle = (generation: AiTerrainGeneration): void => {
            const spawns = planAiTerrainSpawns(generation)
            if (spawns === undefined) return
            clearBattle()
            for (const {config, x, z} of spawns) {
                const height = terrain.getHeightAt(x, z, AI_TERRAIN_QUERY_HEIGHT) ?? 0
                characters.add(config, x, height + AI_SPAWN_CLEARANCE, z)
            }
            characters.activateAI()
            refreshHud()
        }
        resetBattle(DEFAULT_AI_TERRAIN_GENERATION)
        const hud = mountVue(AiTerrainHud, {rows, details, debug: characters, onSelect: select, onReset: resetBattle})
        const step = createFixedStepStepper(shared, systems)
        let hudTimer = 0

        return {
            updater: dt => {
                step(dt, performance.now())
                if (focusedCharacter !== undefined) {
                    if (characters.getSelectedId() !== focusedCharacter.state.identity.id) focus.select(null)
                    else if (sceneCtx.orbit.isFocused()) {
                        updateCharacterFocus(focusedCharacter)
                        sceneCtx.orbit.focusTo(focusPoint)
                    }
                }
                focus.update(dt)
                sceneCtx.orbit.update(dt)
                sceneCtx.followGrid()
                host.renderer.render(sceneCtx.scene, sceneCtx.camera)
                hudTimer += dt
                if (hudTimer >= AI_HUD_REFRESH_INTERVAL) {
                    hudTimer = 0
                    refreshHud()
                }
            },
            dispose: () => {
                clearBattle()
                for (const source of [fragments, boxes, terrain]) {
                    for (const entry of source.getEntityList()) source.remove(entry.id)
                }
                focus.dispose()
                hud.unmount()
                sceneCtx.dispose()
                shared.eventQueue.free()
                shared.world.free()
            },
        }
    },
}
