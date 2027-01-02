import {
    Fog, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
    type WebGLRenderer,
} from 'three'
import {UNDERWATER_FOG} from './constants.ts'

export type UnderwaterFilterRenderer = Pick<WebGLRenderer, 'render' | 'setRenderTarget'> & {
    autoClear: boolean
}

const FADE_RATE = 6.5

const overlayVertex = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const overlayFragment = `
uniform float uOpacity;
varying vec2 vUv;
void main() {
    vec2 centered = vUv - vec2(0.5, 0.45);
    float dist = clamp(length(centered) * 1.45, 0.0, 1.0);
    vec3 centerColor = vec3(0.11, 0.49, 0.62);
    vec3 edgeColor = vec3(0.05, 0.27, 0.37);
    vec3 color = mix(centerColor, edgeColor, dist);
    float alpha = mix(0.20, 0.40, dist) * uOpacity;
    gl_FragColor = vec4(color, alpha);
}
`

/**
 * 镜头沉入水体时的游戏层全屏滤镜与局部水下雾：
 * 直接在 WebGL 渲染管线内叠绘透明 Quad，永远位于全部 UI 面板之下且无 DOM / backdrop-filter 开销。
 */
export const setupUnderwaterFilter = (renderer: UnderwaterFilterRenderer, scene: Scene, signal: AbortSignal) => {
    const underwaterFog = new Fog(UNDERWATER_FOG.color, UNDERWATER_FOG.near, UNDERWATER_FOG.far)
    const overlayCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const overlayGeo = new PlaneGeometry(2, 2)
    const overlayMat = new ShaderMaterial({
        vertexShader: overlayVertex,
        fragmentShader: overlayFragment,
        uniforms: {uOpacity: {value: 0}},
        transparent: true,
        depthTest: false,
        depthWrite: false,
    })
    const overlayScene = new Scene()
    overlayScene.add(new Mesh(overlayGeo, overlayMat))
    let strength = 0

    signal.addEventListener('abort', () => {
        overlayGeo.dispose()
        overlayMat.dispose()
    }, {once: true})

    const withFog = (isUnderwater: boolean, render: () => void): void => {
        if (!isUnderwater) {
            render()
            return
        }
        const prevFog = scene.fog
        scene.fog = underwaterFog
        try {
            render()
        } finally {
            scene.fog = prevFog
        }
    }

    const renderOverlay = (dt: number, isUnderwater: boolean): void => {
        const target = isUnderwater ? 1 : 0
        if (strength !== target) {
            const step = dt * FADE_RATE
            strength = strength < target ? Math.min(target, strength + step) : Math.max(target, strength - step)
        }
        if (strength <= 0.001) return
        overlayMat.uniforms.uOpacity.value = strength
        const prevAutoClear = renderer.autoClear
        renderer.autoClear = false
        try {
            renderer.setRenderTarget(null)
            renderer.render(overlayScene, overlayCamera)
        } finally {
            renderer.autoClear = prevAutoClear
        }
    }

    return {withFog, renderOverlay}
}
