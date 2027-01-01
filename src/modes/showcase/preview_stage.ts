import {duelFloorHeight, duelFloorSize, placeFloor} from './floor.ts'
import {ACTOR_JUMP_HEIGHT, FOCUS_FLOOR} from './constants.ts'
import {
    BoxGeometry,
    Color,
    DirectionalLight,
    GridHelper,
    HemisphereLight,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    OctahedronGeometry,
    OrthographicCamera,
    Quaternion,
    Scene,
    SphereGeometry,
    Vector3,
    WebGLRenderer,
} from 'three'
import type {ShowcaseDebugKind} from './actor_debug.ts'
import {
    BONE_DIAMOND_COLOR,
    BONE_DIAMOND_MIN_LENGTH,
    BONE_DIAMOND_THICKNESS,
    JOINT_GIZMO_COLOR,
    JOINT_GIZMO_RADIUS,
} from '../../entity/skeleton/constants.ts'

/** 空击与实战场景共用同一台正交相机和 WebGL 上下文。 */
export const createPreviewStage = (canvas: HTMLCanvasElement, form: string | undefined) => {
    const renderer = new WebGLRenderer({canvas, antialias: true})
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    const live = new Scene()
    live.background = new Color(0x39434b)
    const key = new DirectionalLight(0xffeed5, 2.3)
    key.position.set(-4, 7, 5)
    const grid = new GridHelper(6, 12, 0x897a64, 0x49545c)
    const slabGeo = new BoxGeometry(FOCUS_FLOOR.size, FOCUS_FLOOR.thickness, FOCUS_FLOOR.size)
    const slabMat = new MeshStandardMaterial(FOCUS_FLOOR.surface)
    const makeSlab = () => {
        const mesh = new Mesh(slabGeo, slabMat)
        mesh.rotation.order = 'YXZ'
        mesh.position.set(0, -FOCUS_FLOOR.thickness / 2, 0)
        mesh.visible = false
        mesh.userData.debugKind = 'preview_floor'
        return mesh
    }
    const emptySlab = makeSlab()
    const liveSlab = makeSlab()
    const slabs = [emptySlab, liveSlab]
    live.add(grid, liveSlab, key, new HemisphereLight(0xeaf4ff, 0xb4aa98, 1.9))
    const empty = new Scene()
    empty.background = live.background
    const emptyGrid = grid.clone()
    empty.add(emptyGrid, emptySlab, key.clone(), new HemisphereLight(0xeaf4ff, 0xb4aa98, 1.9))

    /* 骨骼节点与骨骼段辅助层，支撑法线随物理步录制。 */
    const jointGeo = new SphereGeometry(JOINT_GIZMO_RADIUS, 16, 12)
    const jointMat = new MeshBasicMaterial({color: JOINT_GIZMO_COLOR, depthTest: false, depthWrite: false})
    const boneGeo = new OctahedronGeometry(0.5, 0)
    const boneMat = new MeshBasicMaterial({color: BONE_DIAMOND_COLOR, depthTest: false, depthWrite: false})
    const UP = new Vector3(0, 1, 0)
    const tmpA = new Vector3()
    const tmpB = new Vector3()
    const tmpDir = new Vector3()
    const tmpQuat = new Quaternion()
    const createOverlay = (target: Scene) => {
        const joints: Mesh[] = []
        const bones: Mesh[] = []
        return {
            sync: (debugState: Readonly<Record<ShowcaseDebugKind, boolean>> | undefined) => {
                const showJ = Boolean(debugState?.skeleton_joints)
                const showB = Boolean(debugState?.skeleton_bones)
                let ji = 0
                let bi = 0
                if (showJ || showB) {
                    target.updateMatrixWorld(true)
                    target.traverse(obj => {
                        if (!obj.userData.isSkeletonJoint) return
                        if (showJ) {
                            let m = joints[ji]
                            if (!m) {
                                m = new Mesh(jointGeo, jointMat)
                                m.renderOrder = 1
                                m.userData.debugKind = 'preview_overlay'
                                joints.push(m)
                                target.add(m)
                            }
                            obj.getWorldPosition(tmpA)
                            m.position.copy(tmpA)
                            m.visible = true
                            ji++
                        }
                        if (showB && obj.parent !== null && obj.parent !== target && obj.parent.userData.isSkeletonJoint) {
                            obj.parent.getWorldPosition(tmpA)
                            obj.getWorldPosition(tmpB)
                            tmpDir.subVectors(tmpB, tmpA)
                            const len = tmpDir.length()
                            if (len >= BONE_DIAMOND_MIN_LENGTH) {
                                let m = bones[bi]
                                if (!m) {
                                    m = new Mesh(boneGeo, boneMat)
                                    m.renderOrder = 1
                                    m.userData.debugKind = 'preview_overlay'
                                    bones.push(m)
                                    target.add(m)
                                }
                                m.position.addVectors(tmpA, tmpB).multiplyScalar(0.5)
                                tmpDir.divideScalar(len)
                                tmpQuat.setFromUnitVectors(UP, tmpDir)
                                m.quaternion.copy(tmpQuat)
                                m.scale.set(BONE_DIAMOND_THICKNESS, len, BONE_DIAMOND_THICKNESS)
                                m.visible = true
                                bi++
                            }
                        }
                    })
                }
                for (let i = ji; i < joints.length; i++) joints[i].visible = false
                for (let i = bi; i < bones.length; i++) bones[i].visible = false
            },
        }
    }
    const emptyOverlay = createOverlay(empty)
    const liveOverlay = createOverlay(live)
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 80)
    const height = form === 'wyvern' ? 4.6 : form === 'horse' ? 3.2 : form === 'wolf' ? 2.5 : 2.35
    const baseY = form === 'wyvern' ? 1.1 : form === 'horse' ? 0.85 : form === 'wolf' ? 0.51 : 0.76
    const draw = (
        view: 'front' | 'angle' | 'side',
        zoom: number,
        distance: number,
        jumping = false,
        debugState?: Readonly<Record<ShowcaseDebugKind, boolean>>,
        floorTiltDeg = 0,
        floorYawDeg = 0,
    ) => {
        const tilted = floorTiltDeg !== 0 || floorYawDeg !== 0
        grid.visible = !tilted
        emptyGrid.visible = !tilted
        liveSlab.visible = tilted
        emptySlab.visible = tilted
        if (tilted) {
            const scale = duelFloorSize(distance, floorTiltDeg) / FOCUS_FLOOR.size
            for (const slab of slabs) {
                placeFloor(slab, floorTiltDeg, floorYawDeg)
                slab.scale.set(scale, 1, scale)
            }
        }
        emptyOverlay.sync(debugState)
        liveOverlay.sync(debugState)
        const lift = jumping ? ACTOR_JUMP_HEIGHT : 0
        const rise = duelFloorHeight(distance, floorTiltDeg, floorYawDeg)
        const y = baseY + (lift + rise) / 2
        const w = canvas.clientWidth, h = canvas.clientHeight
        if (!w || !h) return
        const half = Math.floor(w / 2)
        const ratio = half / h
        const center = distance * 0.5
        const width = distance + (form === 'wyvern' ? 3.6 : 2.1)
        camera.top = Math.max(height + lift + Math.abs(rise), height * 1.08 / ratio, width / ratio) / (2 * zoom)
        camera.bottom = -camera.top
        camera.right = camera.top * ratio
        camera.left = -camera.right
        camera.updateProjectionMatrix()
        const angle = view === 'angle'
        if (view === 'side') camera.position.set(-7, y + 0.28, center)
        else camera.position.set(angle ? -5 : 0, y + (angle ? 2.5 : 0.5), center + 7 + distance / 2)
        camera.lookAt(0, y, center)
        renderer.setScissorTest(true)
        for (let i = 0; i < 2; i++) {
            renderer.setScissor(i * half, 0, i ? w - half : half, h)
            renderer.setViewport(i * half, 0, i ? w - half : half, h)
            renderer.render(i === 0 ? empty : live, camera)
        }
    }
    const resize = () => renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    const dispose = () => {
        jointGeo.dispose()
        jointMat.dispose()
        boneGeo.dispose()
        boneMat.dispose()
        slabGeo.dispose()
        slabMat.dispose()
        grid.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
    }
    return {live, empty, resize, draw, dispose}
}
