import {
    type Scene, type PerspectiveCamera, type WebGLRenderer, type Mesh, type Object3D,
    Box3, DepthTexture, Frustum, Matrix4, ShaderMaterial, WebGLRenderTarget,
} from 'three'
import {REFRACTION_RESOLUTION_SCALE} from './constants.ts'

export type RefractionRenderer = Pick<WebGLRenderer, 'setRenderTarget' | 'render'> & {
    readonly domElement: Pick<HTMLCanvasElement, 'width' | 'height'>
}

export const setupRefractionPass = (
    scene: Scene,
    camera: PerspectiveCamera,
    renderer: RefractionRenderer,
    prepareEffects?: (water?: Mesh) => void,
    signal?: AbortSignal,
): {
    /** 双 Pass 渲染（水方块折射；无可见水面进入视锥时自动退化为单 Pass） */
    renderFrame: (waterMeshes: Mesh[]) => void
    /** 注册不渲染进折射背景纹理的对象（如变换 Gizmo，避免水面上残影镜像） */
    excludeFromBackground: (obj: Object3D) => void
} => {
    const canvas = renderer.domElement
    const targetWidth = (): number => Math.max(1, Math.floor(canvas.width * REFRACTION_RESOLUTION_SCALE))
    const targetHeight = (): number => Math.max(1, Math.floor(canvas.height * REFRACTION_RESOLUTION_SCALE))
    const backgroundRT = new WebGLRenderTarget(targetWidth(), targetHeight())
    const depthTex = new DepthTexture(targetWidth(), targetHeight())
    backgroundRT.depthTexture = depthTex
    signal?.addEventListener('abort', () => {
        depthTex.dispose()
        backgroundRT.dispose()
    }, {once: true})
    /** 折射背景渲染时需临时隐藏的对象 */
    const excludedObjects: Object3D[] = []
    /** 帧内复用缓冲对象，避免每帧分配 */
    const shownScratch: Object3D[] = []
    const visibleWaterScratch: Mesh[] = []
    const frustum = new Frustum()
    const projScreenMatrix = new Matrix4()
    const worldBox = new Box3()

    const hasVisibleWaterInFrustum = (waterMeshes: Mesh[]): boolean => {
        if (waterMeshes.length === 0) return false
        camera.updateMatrixWorld()
        projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        frustum.setFromProjectionMatrix(projScreenMatrix)
        for (let i = 0; i < waterMeshes.length; i++) {
            const m = waterMeshes[i]
            if (!m.visible) continue
            if (m.geometry.boundingBox === null) m.geometry.computeBoundingBox()
            const localBox = m.geometry.boundingBox
            if (localBox === null) continue
            m.updateWorldMatrix(true, false)
            worldBox.copy(localBox).applyMatrix4(m.matrixWorld)
            if (frustum.intersectsBox(worldBox)) return true
        }
        return false
    }

    const renderTo = (target: WebGLRenderTarget | null, water?: Mesh): void => {
        renderer.setRenderTarget(target)
        prepareEffects?.(water)
        renderer.render(scene, camera)
    }

    const renderFrame = (waterMeshes: Mesh[]): void => {
        if (!hasVisibleWaterInFrustum(waterMeshes)) {
            renderTo(null)
            return
        }
        // 折射 RT 按倍率缩放到主缓冲区的半分辨率，避免高分屏像素翻倍。
        const rtW = targetWidth()
        const rtH = targetHeight()
        if (backgroundRT.width !== rtW || backgroundRT.height !== rtH) {
            backgroundRT.setSize(rtW, rtH)
        }
        visibleWaterScratch.length = 0
        for (let i = 0; i < waterMeshes.length; i++) {
            const m = waterMeshes[i]
            if (m.visible) {
                visibleWaterScratch.push(m)
                m.visible = false
            }
        }
        /** 仅记录当前可见的排除对象（隐藏态对象无需恢复） */
        shownScratch.length = 0
        for (let i = 0; i < excludedObjects.length; i++) {
            const obj = excludedObjects[i]
            if (obj.visible) {
                shownScratch.push(obj)
                obj.visible = false
            }
        }
        renderTo(backgroundRT)

        for (let i = 0; i < visibleWaterScratch.length; i++) {
            const m = visibleWaterScratch[i]
            m.visible = true
            if (!(m.material instanceof ShaderMaterial)) continue
            const mat = m.material
            if (mat.uniforms.uRefractionTex) {
                mat.uniforms.uRefractionTex.value = backgroundRT.texture
                /* 水面着色器使用 gl_FragCoord.xy / uViewportSize，必须保持主缓冲区像素尺寸 */
                mat.uniforms.uViewportSize.value.set(canvas.width, canvas.height)
            }
            if (mat.uniforms.uSceneDepthTex) mat.uniforms.uSceneDepthTex.value = backgroundRT.depthTexture
            if (mat.uniforms.uHasDepth) mat.uniforms.uHasDepth.value = 1
            if (mat.uniforms.uCameraNearFar) mat.uniforms.uCameraNearFar.value.set(camera.near, camera.far)
        }
        for (let i = 0; i < shownScratch.length; i++) shownScratch[i].visible = true
        shownScratch.length = 0
        const sampleWater = visibleWaterScratch[0]
        visibleWaterScratch.length = 0
        renderTo(null, sampleWater)
    }

    const excludeFromBackground = (obj: Object3D): void => {
        excludedObjects.push(obj)
    }

    return {renderFrame, excludeFromBackground}
}
