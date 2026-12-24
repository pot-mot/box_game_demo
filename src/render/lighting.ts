import {Color, DirectionalLight, HemisphereLight, type Object3D, PointLight, PCFShadowMap, Vector3, type PerspectiveCamera, type Scene, type WebGLRenderer} from 'three'
import {LIGHTING_PRESETS, LOCAL_LIGHT_LIMIT, LOCAL_LIGHTS, SUN_SHADOW} from './constants.ts'

export type LightingPreset = keyof typeof LIGHTING_PRESETS
export const lightingOptions = ['sunny', 'cloudy', 'dramatic'] as const satisfies readonly LightingPreset[]

type LightingHost = {readonly shadowMap: Pick<WebGLRenderer['shadowMap'], 'enabled' | 'type'>}
const selections = new WeakMap<LightingHost, LightingPreset>()
export const selectLighting = (renderer: LightingHost, preset: LightingPreset): void => {
    selections.set(renderer, preset)
}

type GlowKind = keyof typeof LOCAL_LIGHTS
interface Glow {
    readonly source: Object3D
    readonly kind: GlowKind
    readonly color: number
    strength: number
    /** 嵌套对象首次读取后复用 matrixWorld 位置，避免每帧回溯父链 */
    worldReady: boolean
}

const emitters = new WeakMap<Scene, Map<Object3D, Glow>>()

/** 注册直接挂载在场景下的发光体，随对象池借还同步移除。 */
export const setSceneGlow = (scene: Scene, source: Object3D, kind: GlowKind, color?: number, strength = 1): void => {
    const registry = emitters.get(scene)
    if (!registry) return
    const glow = registry.get(source)
    const tint = color ?? LOCAL_LIGHTS[kind].color
    if (glow && glow.kind === kind && glow.color === tint) {
        glow.strength = strength
        glow.worldReady = false
    } else {
        registry.set(source, {source, kind, color: tint, strength, worldReady: false})
    }
}

export const removeSceneGlow = (scene: Scene, source: Object3D): void => {
    emitters.get(scene)?.delete(source)
}

/** 同一宿主的展示子场景沿用选择，各自持有灯光和阴影贴图。 */
export const setupLighting = (scene: Scene, camera: PerspectiveCamera, renderer: LightingHost, signal: AbortSignal): (() => void) => {
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFShadowMap
    const registry = new Map<Object3D, Glow>()
    emitters.set(scene, registry)
    const lights = Array.from({length: LOCAL_LIGHT_LIMIT}, () => new PointLight(0xffffff, 0))
    scene.add(...lights)
    const scores = new Float64Array(lights.length)
    const chosen: (Glow | undefined)[] = new Array(lights.length)
    const chosenPos = Array.from({length: LOCAL_LIGHT_LIMIT}, () => new Vector3())
    const scratchPos = new Vector3()
    const isVisibleInScene = (obj: Object3D): boolean => {
        let cur: Object3D | null = obj
        while (cur !== null) {
            if (!cur.visible) return false
            if (cur === scene) return true
            cur = cur.parent
        }
        return false
    }
    const updateGlows = (): void => {
        scores.fill(0)
        chosen.fill(undefined)
        for (const glow of registry.values()) {
            const {source, kind, strength} = glow
            if (strength <= 0 || !isVisibleInScene(source)) continue
            if (source.parent === scene) scratchPos.copy(source.position)
            else if (glow.worldReady && !source.matrixWorldNeedsUpdate) scratchPos.setFromMatrixPosition(source.matrixWorld)
            else {
                source.getWorldPosition(scratchPos)
                glow.worldReady = true
            }
            const score = LOCAL_LIGHTS[kind].intensity * strength / (1 + camera.position.distanceToSquared(scratchPos))
            let i = lights.length - 1
            if (score <= scores[i]) continue
            while (i > 0 && score > scores[i - 1]) {
                chosen[i] = chosen[i - 1]
                chosenPos[i].copy(chosenPos[i - 1])
                scores[i] = scores[i - 1]
                i--
            }
            scores[i] = score
            chosen[i] = glow
            chosenPos[i].copy(scratchPos)
        }
        for (let i = 0; i < lights.length; i++) {
            const light = lights[i]
            const glow = chosen[i]
            if (!glow) {
                light.intensity = 0
                continue
            }
            const spec = LOCAL_LIGHTS[glow.kind]
            light.position.copy(chosenPos[i])
            light.color.setHex(glow.color)
            light.distance = spec.distance
            light.intensity = spec.intensity * glow.strength
        }
    }
    const sky = new HemisphereLight()
    const sun = new DirectionalLight()
    const background = new Color()
    scene.background = background
    scene.add(sky, sun, sun.target)
    sun.castShadow = true
    const {size, span, distance, lead, bias, normalBias} = SUN_SHADOW
    const shadow = sun.shadow
    shadow.mapSize.set(size, size)
    // 水面折射与主画面共享本帧同一张阴影贴图。
    shadow.autoUpdate = false
    shadow.bias = bias
    shadow.normalBias = normalBias
    const half = span / 2
    Object.assign(shadow.camera, {left: -half, right: half, top: half, bottom: -half, far: distance * 2})
    shadow.camera.updateProjectionMatrix()
    const axis = new Vector3()
    const right = new Vector3()
    const up = new Vector3()
    const focus = new Vector3()
    const texel = span / size
    let active: LightingPreset | undefined
    const update = (): void => {
        updateGlows()
        shadow.needsUpdate = true
        const key = selections.get(renderer) ?? 'sunny'
        if (active !== key) {
            active = key
            const p = LIGHTING_PRESETS[key]
            background.setHex(p.background)
            sky.color.setHex(p.sky)
            sky.groundColor.setHex(p.ground)
            sky.intensity = p.ambient
            sun.color.setHex(p.sun)
            sun.intensity = p.power
            shadow.radius = p.radius
            axis.fromArray(p.direction).normalize()
            right.crossVectors(camera.up, axis).normalize()
            up.crossVectors(axis, right)
        }
        // 在光源投影平面内按纹素对齐，避免相机微移引起阴影游动。
        camera.getWorldDirection(focus).multiplyScalar(lead).add(camera.position)
        const x = focus.dot(right)
        const y = focus.dot(up)
        focus.addScaledVector(right, Math.round(x / texel) * texel - x)
        focus.addScaledVector(up, Math.round(y / texel) * texel - y)
        sun.target.position.copy(focus)
        sun.position.copy(focus).addScaledVector(axis, distance)
    }
    signal.addEventListener('abort', () => {
        emitters.delete(scene)
        registry.clear()
        scene.remove(sky, sun, sun.target, ...lights)
        for (const light of lights) light.dispose()
        sun.dispose()
    }, {once: true})
    update()
    return update
}
