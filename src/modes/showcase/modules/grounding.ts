import {DEFAULT_CHARACTER_MAX_HEALTH} from '../../../character/combat/constants.ts'
import RAPIER from '@dimforge/rapier3d-compat'
import {
    BoxGeometry, BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, Mesh,
    MeshStandardMaterial, Quaternion, Vector3,
} from 'three'
import {ref} from 'vue'
import {bodyFormOf} from '../../../entity/character/body_form/index.ts'
import {setupCharacterEntities} from '../../../entity/character/physics/world.ts'
import {categoryCollisionGroups} from '../../../physics/collision_category.ts'
import {DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK} from '../../../physics/constants.ts'
import {createFixedStepStepper} from '../../../physics/fixed_step.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {mountVue} from '../../../ui/mount.ts'
import {GROUNDING_STAGE as stage} from '../constants.ts'
import type {ShowcaseModule} from '../module.ts'
import {setupShowcaseScene} from '../scene.ts'
import GroundingHud from './GroundingHud.vue'

/** 复用生产物理和动画，预览参数只保存在当前场景。 */
export const groundingModule: ShowcaseModule = {
    id: 'grounding',
    title: 'showcase.module.grounding.title',
    description: 'showcase.module.grounding.desc',
    setup: host => {
        const context = setupShowcaseScene(host.renderer)
        const {scene, camera, orbit} = context
        const shared = createSharedWorld()
        const characters = setupCharacterEntities(scene, shared)
        const platform = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, stage.height, 0))
        shared.world.createCollider(RAPIER.ColliderDesc.cuboid(stage.width / 2, stage.thickness / 2, stage.depth / 2)
            .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'ground'))
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), platform)
        const slab = new Mesh(new BoxGeometry(stage.width, stage.thickness, stage.depth),
            new MeshStandardMaterial({color: stage.color}))
        slab.receiveShadow = true
        slab.castShadow = true
        slab.position.y = stage.height
        scene.add(slab)
        orbit.target.set(0, stage.height + 1, 0)
        orbit.setDistance(stage.cameraDistance)
        let walking = false, direction = 1, timer = 0
        let preview: {index: number; stance: number; phase: number} | undefined
        const locked = ref(0)
        const position = new Vector3(), previous = new Vector3(), up = new Vector3()
        const tilt = new Quaternion()
        const makeLines = (color: number) => {
            const geometry = new BufferGeometry()
            const lines = new LineSegments(geometry, new LineBasicMaterial({color, depthTest: false}))
            lines.frustumCulled = false
            lines.renderOrder = 1
            scene.add(lines)
            let buffer = new BufferAttribute(new Float32Array(0), 3)
            let used = 0
            const resize = (segments: number): void => {
                geometry.dispose()
                buffer = new BufferAttribute(new Float32Array(segments * 6), 3)
                geometry.setAttribute('position', buffer)
                geometry.setDrawRange(0, 0)
            }
            const add = (a: Vector3, b: Vector3): void => {
                buffer.setXYZ(used++, a.x, a.y, a.z)
                buffer.setXYZ(used++, b.x, b.y, b.z)
            }
            const flush = (): void => {
                geometry.setDrawRange(0, used)
                buffer.needsUpdate = true
                used = 0
            }
            const dispose = (): void => {
                scene.remove(lines)
                geometry.dispose()
                lines.material.dispose()
            }
            return {lines, resize, add, flush, dispose}
        }
        const bones = makeLines(stage.boneColor), contacts = makeLines(stage.contactColor)
        bones.lines.visible = false
        let draw: () => void
        const resetStage = (form: string, slope: number): void => {
            const current = characters.getAll()[0]
            if (current) characters.remove(current.state.identity.id)
            slab.rotation.z = slope * Math.PI / 180
            platform.setRotation(slab.quaternion, true)
            const {id} = characters.add({
                bodyFormId: form, speed: stage.speed, jumpHeight: 0, scale: 1, faction: 0,
                maxHealth: DEFAULT_CHARACTER_MAX_HEALTH, isPlayer: true, tendency: {tendencyId: 'hostileExceptSelf'},
            }, 0, stage.height + stage.thickness / 2 + stage.spawnClearance, 0)
            characters.markPlayer(id)
            characters.select(id)
            direction = 1
            const entity = characters.getAll()[0]
            const chains = (bodyFormOf(form).skeleton.support ?? []).map(def => ({
                nodes: def.joints.map(name => entity.appearanceGroup.getObjectByName(name)),
                offset: new Vector3(...(def.contact ?? [0, 0, 0])),
            }))
            bones.resize(chains.reduce((sum, c) => sum + c.nodes.length - 1, 0))
            contacts.resize(chains.length * 2)
            draw = () => {
                if (!bones.lines.visible && !contacts.lines.visible) return
                for (let i = 0; i < chains.length; i++) {
                    const {nodes, offset} = chains[i]
                    if (bones.lines.visible) {
                        for (let j = 0; j < nodes.length; j++) {
                            const joint = nodes[j]
                            if (!joint) continue
                            joint.getWorldPosition(position)
                            if (j > 0) bones.add(previous, position)
                            previous.copy(position)
                        }
                    }
                    const end = nodes[nodes.length - 1]
                    const support = entity.state.support
                    if (!contacts.lines.visible || !end || !support.locked[i]) continue
                    end.localToWorld(position.copy(offset))
                    up.set(0, stage.normalLength, 0).applyQuaternion(end.getWorldQuaternion(tilt)).add(position)
                    contacts.add(position, up)
                    previous.set(support.anchorX[i], support.anchorY[i], support.anchorZ[i])
                    slab.localToWorld(previous)
                    contacts.add(position, previous)
                }
                bones.flush()
                contacts.flush()
            }
        }
        const hud = mountVue(GroundingHud, {
            debug: characters, locked, resetStage,
            setWalk: (enabled: boolean) => { walking = enabled },
            setLines: (showBones: boolean, showContacts: boolean) => {
                bones.lines.visible = showBones
                contacts.lines.visible = showContacts
            },
            preview: (index: number, stance: number, phase: number) => { preview = {index, stance, phase} },
        })
        const step = createFixedStepStepper(shared, [characters], {
            beforeStep: () => {
                const actor = characters.getAll()[0]
                const z = actor.body.translation().z
                if (z * direction > stage.limit) direction *= -1
                actor.state.support.preview = preview
                characters.setPlayerMove(0, walking ? direction : 0, false, 0, direction)
            },
        })
        return {
            updater: dt => {
                step(dt, performance.now())
                draw()
                timer += dt
                if (timer >= stage.hudInterval) {
                    locked.value = characters.getAll()[0].state.support.locked.reduce((a, b) => a + b, 0)
                    timer = 0
                }
                orbit.update(dt)
                context.followGrid()
                host.renderer.render(scene, camera)
            },
            dispose: () => {
                hud.unmount()
                characters.remove(characters.getAll()[0].state.identity.id)
                bones.dispose()
                contacts.dispose()
                scene.remove(slab)
                slab.geometry.dispose()
                slab.material.dispose()
                context.dispose()
                shared.eventQueue.free()
                shared.world.free()
            },
        }
    },
}
