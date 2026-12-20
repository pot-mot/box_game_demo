import {AmbientLight, Box3, DirectionalLight, Mesh, OrthographicCamera, Scene, Vector3, WebGLRenderer} from 'three'
import {bodyFormOf, HUMANOID_BODY_FORM_ID} from '../../../entity/character/body_form/index.ts'
import {humanoidBodyStateOf} from '../../../entity/character/body_form/humanoid/state/body_state.ts'
import {applyEquipmentVisuals, holdModeOf} from '../../../entity/character/physics/equipment_runtime.ts'
import type {FormModel} from '../../../entity/character/appearance/types.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import {DEFAULT_HANDEDNESS, type Handedness} from '../../../character/handedness.ts'
import {projectSlots, type SlotAnchors} from './layout.ts'
import {
    PREVIEW_CAMERA_DISTANCE, PREVIEW_CREATURE_YAW, PREVIEW_HUMANOID_YAW, PREVIEW_FRAME_MARGIN, PREVIEW_HEIGHT, PREVIEW_LIGHT,
    PREVIEW_MAX_ZOOM, PREVIEW_MIN_ZOOM, PREVIEW_TURN_SPEED, PREVIEW_WIDTH, PREVIEW_ZOOM_STEP, SLOT_WIDTH,
} from './constants.ts'

export interface EquipmentPreview {
    readonly canvas: HTMLCanvasElement
    setEquipment: (player: CharacterEntity) => void
    dispose: () => void
}

/** 使用角色已解析的装备状态，模型与投影在同一次按需渲染中更新。 */
export const createEquipmentPreview = (onProject: (anchors: SlotAnchors) => void): EquipmentPreview => {
    const renderer = new WebGLRenderer({alpha: true, antialias: true})
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(PREVIEW_WIDTH, PREVIEW_HEIGHT)
    const canvas = renderer.domElement
    canvas.style.touchAction = 'none'
    const scene = new Scene()
    scene.add(new AmbientLight(PREVIEW_LIGHT.color, PREVIEW_LIGHT.ambient))
    const key = new DirectionalLight(PREVIEW_LIGHT.color, PREVIEW_LIGHT.key)
    key.position.set(3, 6, 4)
    const fill = new DirectionalLight(PREVIEW_LIGHT.color, PREVIEW_LIGHT.fill)
    fill.position.set(-3, 2, -4)
    scene.add(key, fill)
    const camera = new OrthographicCamera()
    let model: FormModel | undefined
    let form = bodyFormOf(undefined)
    let hand: Handedness = DEFAULT_HANDEDNESS
    let yaw = 0
    const center = new Vector3()
    const render = (): void => {
        if (!model) return
        camera.position.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(PREVIEW_CAMERA_DISTANCE).add(center)
        camera.lookAt(center)
        camera.updateProjectionMatrix()
        renderer.render(scene, camera)
        onProject(projectSlots(form.equipSlots, model, camera, hand))
    }

    const events = new AbortController()
    const {signal} = events
    canvas.addEventListener('pointerdown', e => canvas.setPointerCapture(e.pointerId), {signal})
    canvas.addEventListener('pointermove', e => {
        if (!canvas.hasPointerCapture(e.pointerId)) return
        yaw += e.movementX * PREVIEW_TURN_SPEED
        render()
    }, {signal})
    canvas.addEventListener('wheel', e => {
        e.preventDefault()
        camera.zoom = Math.max(PREVIEW_MIN_ZOOM, Math.min(PREVIEW_MAX_ZOOM, camera.zoom - Math.sign(e.deltaY) * PREVIEW_ZOOM_STEP))
        render()
    }, {passive: false, signal})

    const setEquipment = (player: CharacterEntity): void => {
        const {config, combat, bodyState} = player.state
        const next = bodyFormOf(config.bodyFormId)
        if (!model || next !== form) {
            model?.group.removeFromParent()
            model?.dispose()
            form = next
            model = form.createModel({...config, scale: 1}, combat.faction)
            scene.add(model.group)
            for (const mesh of model.colliderMeshes) mesh.visible = false
            yaw = form.id === HUMANOID_BODY_FORM_ID ? PREVIEW_HUMANOID_YAW : PREVIEW_CREATURE_YAW
            camera.zoom = 1
            // 只按裸模可见几何构图，换装不会改变角色在画面中的大小。
            model.group.updateMatrixWorld(true)
            const bounds = new Box3()
            model.group.traverseVisible(node => {
                if (node instanceof Mesh) bounds.expandByObject(node)
            })
            bounds.getCenter(center)
            const size = bounds.getSize(new Vector3())
            const scale = PREVIEW_FRAME_MARGIN * Math.max(size.y / PREVIEW_HEIGHT,
                Math.max(size.x, size.z) / (PREVIEW_WIDTH - 2 * SLOT_WIDTH))
            camera.right = scale * PREVIEW_WIDTH / 2
            camera.left = -camera.right
            camera.top = scale * PREVIEW_HEIGHT / 2
            camera.bottom = -camera.top
        }
        hand = humanoidBodyStateOf(bodyState).handedness
        model.setHandedness?.(hand)
        applyEquipmentVisuals(model, player)
        const weapon = combat.weapon
        model.equipWeapon({
            main: weapon.mesh,
            mainMountJointId: weapon.mountJointId,
            mainMountRotation: weapon.mountRotation,
            mainMounts: weapon.mounts,
            offhand: weapon.type === 'melee' ? combat.offhand?.weapon.mesh : undefined,
            offhandStowed: holdModeOf(player) === 'two_handed',
        })
        render()
    }

    return {
        canvas,
        setEquipment,
        dispose: () => {
            events.abort()
            model?.dispose()
            renderer.dispose()
            canvas.remove()
        },
    }
}
