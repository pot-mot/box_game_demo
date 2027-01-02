import {describe, expect, it, vi} from 'vitest'
import {BoxGeometry, Mesh, PerspectiveCamera, Scene, ShaderMaterial, Vector2, type WebGLRenderTarget} from 'three'
import {REFRACTION_RESOLUTION_SCALE} from './constants.ts'
import {setupRefractionPass, type RefractionRenderer} from './refraction_pass.ts'

const createStubRenderer = (width: number, height: number) => {
    const targets: Array<WebGLRenderTarget | null> = []
    const renderer: RefractionRenderer = {
        domElement: {width, height},
        setRenderTarget: vi.fn((rt: WebGLRenderTarget | null) => { targets.push(rt) }),
        render: vi.fn(),
    }
    return {renderer, targets}
}

const createWaterMesh = (z: number, visible = true): Mesh => {
    const mat = new ShaderMaterial({
        uniforms: {
            uRefractionTex: {value: null},
            uViewportSize: {value: new Vector2()},
        },
    })
    const mesh = new Mesh(new BoxGeometry(4, 1, 4), mat)
    mesh.position.set(0, 0, z)
    mesh.visible = visible
    return mesh
}

describe('setupRefractionPass 按需双 Pass 与半分辨率目标', () => {
    it('无水面或水面不可见/在视锥外时退化为单 Pass', () => {
        const scene = new Scene()
        const camera = new PerspectiveCamera(60, 1, 0.1, 100)
        camera.position.set(0, 2, 10)
        camera.lookAt(0, 0, 0)
        const {renderer, targets} = createStubRenderer(1280, 720)
        const {renderFrame} = setupRefractionPass(scene, camera, renderer)

        renderFrame([])
        expect(renderer.render).toHaveBeenCalledTimes(1)
        expect(targets).toEqual([null])

        const hiddenWater = createWaterMesh(0, false)
        const behindWater = createWaterMesh(50, true)
        renderFrame([hiddenWater, behindWater])
        expect(renderer.render).toHaveBeenCalledTimes(2)
        expect(targets).toEqual([null, null])
    })

    it('水面可见且在视锥内时执行半分辨率折射 Pass 且保留主视口尺寸', () => {
        const scene = new Scene()
        const camera = new PerspectiveCamera(60, 1, 0.1, 100)
        camera.position.set(0, 2, 10)
        camera.lookAt(0, 0, 0)
        const {renderer, targets} = createStubRenderer(1280, 720)
        const {renderFrame} = setupRefractionPass(scene, camera, renderer)
        const water = createWaterMesh(0, true)

        renderFrame([water])
        expect(renderer.render).toHaveBeenCalledTimes(2)
        expect(targets.length).toBe(2)
        const rt = targets[0]
        expect(rt).not.toBeNull()
        expect(rt?.width).toBe(Math.floor(1280 * REFRACTION_RESOLUTION_SCALE))
        expect(rt?.height).toBe(Math.floor(720 * REFRACTION_RESOLUTION_SCALE))
        expect(targets[1]).toBeNull()
        if (!(water.material instanceof ShaderMaterial)) throw new Error('expected ShaderMaterial')
        const mat = water.material
        expect(mat.uniforms.uViewportSize.value.x).toBe(1280)
        expect(mat.uniforms.uViewportSize.value.y).toBe(720)
        expect(mat.uniforms.uRefractionTex.value).toBe(rt?.texture)
    })

    it('水面着色器声明深度 uniform 时绑定 DepthTexture 与相机近远裁面', () => {
        const scene = new Scene()
        const camera = new PerspectiveCamera(60, 1, 0.25, 500)
        camera.position.set(0, 2, 10)
        camera.lookAt(0, 0, 0)
        const {renderer, targets} = createStubRenderer(800, 600)
        const {renderFrame} = setupRefractionPass(scene, camera, renderer)
        const mat = new ShaderMaterial({
            uniforms: {
                uRefractionTex: {value: null},
                uViewportSize: {value: new Vector2()},
                uSceneDepthTex: {value: null},
                uHasDepth: {value: 0},
                uCameraNearFar: {value: new Vector2()},
            },
        })
        const water = new Mesh(new BoxGeometry(4, 1, 4), mat)

        renderFrame([water])
        const rt = targets[0]
        expect(rt?.depthTexture).not.toBeNull()
        expect(mat.uniforms.uSceneDepthTex.value).toBe(rt?.depthTexture)
        expect(mat.uniforms.uHasDepth.value).toBe(1)
        expect(mat.uniforms.uCameraNearFar.value.x).toBeCloseTo(0.25)
        expect(mat.uniforms.uCameraNearFar.value.y).toBeCloseTo(500)
    })

    it('另一块水面可见时，被距离隐藏的水面不会在折射 Pass 后被错误恢复显示', () => {
        const scene = new Scene()
        const camera = new PerspectiveCamera(60, 1, 0.1, 100)
        camera.position.set(0, 2, 10)
        camera.lookAt(0, 0, 0)
        const {renderer} = createStubRenderer(1280, 720)
        const {renderFrame} = setupRefractionPass(scene, camera, renderer)
        const visibleWater = createWaterMesh(0, true)
        const culledWater = createWaterMesh(-2, false)

        renderFrame([visibleWater, culledWater])
        expect(visibleWater.visible).toBe(true)
        expect(culledWater.visible).toBe(false)
    })
})
