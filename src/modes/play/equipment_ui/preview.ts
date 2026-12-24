import {AmbientLight, Box3, DirectionalLight, Matrix4, Mesh, type Object3D, OrthographicCamera, Scene, Vector3, WebGLRenderer} from 'three'
import {bodyFormOf, HUMANOID_BODY_FORM_ID} from '../../../entity/character/body_form/index.ts'
import {humanoidBodyStateOf} from '../../../entity/character/body_form/humanoid/state/body_state.ts'
import {applyEquipmentVisuals, holdModeOf} from '../../../entity/character/physics/equipment_runtime.ts'
import type {FormModel} from '../../../entity/character/appearance/types.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import {DEFAULT_HANDEDNESS, type Handedness} from '../../../character/handedness.ts'
import {projectSlots, type SlotAnchors} from './layout.ts'
import {
    PREVIEW_CAMERA_DISTANCE, PREVIEW_CREATURE_YAW, PREVIEW_HUMANOID_YAW, PREVIEW_INITIAL_ZOOM,
    PREVIEW_HEIGHT_FILL, PREVIEW_WIDTH_FILL, PREVIEW_HEIGHT, PREVIEW_LIGHT,
    PREVIEW_MAX_ZOOM, PREVIEW_MIN_ZOOM, PREVIEW_TURN_SPEED, PREVIEW_WIDTH, PREVIEW_ZOOM_STEP, SLOT_WIDTH,
} from './constants.ts'

export interface EquipmentPreview {
    readonly canvas: HTMLCanvasElement
    setEquipment: (player: CharacterEntity) => void
    dispose: () => void
}

export const previewZoom = (zoom: number, wheelDelta: number): number =>
    Math.max(PREVIEW_MIN_ZOOM, Math.min(PREVIEW_MAX_ZOOM, zoom - Math.sign(wheelDelta) * PREVIEW_ZOOM_STEP))

/** 只在体形初始化时按初始观察方向测量可见顶点，避免纵深和隐藏碰撞体挤占画幅。 */
export const framePreview = (root: Object3D, yaw: number, camera: OrthographicCamera, center: Vector3): void => {
    root.updateMatrixWorld(true)
    const view = new Matrix4().makeRotationY(-yaw)
    const transform = new Matrix4()
    const point = new Vector3()
    const bounds = new Box3()
    root.traverseVisible(node => {
        if (!(node instanceof Mesh)) return
        transform.multiplyMatrices(view, node.matrixWorld)
        const positions = node.geometry.getAttribute('position')
        for (let i = 0; i < positions.count; i++) {
            bounds.expandByPoint(point.fromBufferAttribute(positions, i).applyMatrix4(transform))
        }
    })
    bounds.getCenter(center).applyMatrix4(view.invert())
    const size = bounds.getSize(point)
    const scale = Math.max(size.y / (PREVIEW_HEIGHT * PREVIEW_HEIGHT_FILL),
        size.x / ((PREVIEW_WIDTH - 2 * SLOT_WIDTH) * PREVIEW_WIDTH_FILL))
    camera.zoom = PREVIEW_INITIAL_ZOOM
    camera.right = scale * PREVIEW_WIDTH / 2
    camera.left = -camera.right
    camera.top = scale * PREVIEW_HEIGHT / 2
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
}

/** 使用角色已解析的装备状态，模型与投影在同一次按需渲染中更新。 */
export const createEquipmentPreview = (onProject: (anchors: SlotAnchors, initial: SlotAnchors) => void): EquipmentPreview => {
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
    let initial: SlotAnchors | undefined
    let yaw = 0
    const center = new Vector3()
    const render = (): void => {
        if (!model) return
        camera.position.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(PREVIEW_CAMERA_DISTANCE).add(center)
        camera.lookAt(center)
        camera.updateProjectionMatrix()
        renderer.render(scene, camera)
        const anchors = projectSlots(form.equipSlots, model, camera, hand)
        // 首次构图决定槽位分栏和顺序，后续视角变化仅移动连线端点。
        initial ??= anchors
        onProject(anchors, initial)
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
        camera.zoom = previewZoom(camera.zoom, e.deltaY)
        render()
    }, {passive: false, signal})

    const setEquipment = (player: CharacterEntity): void => {
        const {config, combat, bodyState} = player.state
        const next = bodyFormOf(config.bodyFormId)
        if (!model || next !== form) {
            model?.group.removeFromParent()
            model?.dispose()
            initial = undefined
            form = next
            model = form.createModel({...config, scale: 1}, combat.faction)
            scene.add(model.group)
            for (const mesh of model.colliderMeshes) mesh.visible = false
            yaw = form.id === HUMANOID_BODY_FORM_ID ? PREVIEW_HUMANOID_YAW : PREVIEW_CREATURE_YAW
            framePreview(model.group, yaw, camera, center)
        }
        hand = humanoidBodyStateOf(bodyState).handedness
        model.setHandedness?.(hand)
        applyEquipmentVisuals(model, player)
        const weapon = combat.weapon
        const curHold = holdModeOf(player)
        const mainWeapon = combat.weapons.get('main_hand')?.weapon ?? weapon
        const offWeapon = combat.weapons.get('off_hand')?.weapon ?? combat.offhand?.weapon
        model.equipWeapon({
            main: mainWeapon.mesh,
            mainStowed: curHold === 'sheathed' && mainWeapon.mesh.id !== 'none',
            mainMountJointId: mainWeapon.mountJointId,
            mainMountRotation: mainWeapon.mountRotation,
            mainMounts: mainWeapon.mounts,
            offhand: offWeapon?.mesh,
            offhandStowed: curHold === 'two_handed' || curHold === 'sheathed' || mainWeapon.type === 'ranged',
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
