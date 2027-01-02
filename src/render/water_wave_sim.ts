import {
    HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry,
    RGBAFormat, Scene, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget,
    type WebGLRenderer,
} from 'three'
import {WATER_SIM_MAX_IMPULSES, WATER_SIM_RESOLUTION, WATER_SIM_WORLD_SIZE} from './constants.ts'

export interface WaterWaveImpulse {
    x: number
    z: number
    radius: number
    strength: number
}

export type WaterWaveSimRenderer = Pick<WebGLRenderer, 'setRenderTarget' | 'render' | 'getRenderTarget'> & {
    readonly capabilities?: {readonly isWebGL2?: boolean}
    readonly extensions?: {readonly has: (name: string) => boolean}
}

/** 将模拟窗口中心对齐到整数纹素网格，避免镜头移动时对高度场产生双线性模糊。 */
export const snapSimOrigin = (worldCoord: number, texelSize: number): number =>
    Math.round(worldCoord / texelSize) * texelSize

const SIM_STEP_DT = 1 / 60
const SIM_MAX_SUBSTEPS = 2

const simVertex = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const simFragment = `
uniform sampler2D uPrevTex;
uniform vec2 uTexelSize;
uniform vec2 uShiftUV;
uniform vec2 uOrigin;
uniform float uWorldSize;
uniform int uImpulseCount;
uniform vec4 uImpulses[${WATER_SIM_MAX_IMPULSES}];
varying vec2 vUv;

vec2 sampleHeight(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec2(0.0);
    return texture2D(uPrevTex, uv).rg;
}

void main() {
    vec2 prevUv = vUv + uShiftUV;
    vec2 state = sampleHeight(prevUv);
    float hCurr = state.r;
    float hPrev = state.g;

    float hL = sampleHeight(prevUv + vec2(-uTexelSize.x, 0.0)).r;
    float hR = sampleHeight(prevUv + vec2(uTexelSize.x, 0.0)).r;
    float hD = sampleHeight(prevUv + vec2(0.0, -uTexelSize.y)).r;
    float hU = sampleHeight(prevUv + vec2(0.0, uTexelSize.y)).r;

    float avg = 0.25 * (hL + hR + hD + hU);
    float hNext = (2.0 * hCurr - hPrev + (avg - hCurr) * 0.88) * 0.984;

    /* 外圈 12% 边缘海绵阻尼，让波浪自然消失而不反射回窗口内部 */
    vec2 edgeDist = min(vUv, 1.0 - vUv);
    float sponge = smoothstep(0.0, 0.12, min(edgeDist.x, edgeDist.y));
    hNext *= mix(0.88, 1.0, sponge);

    vec2 worldXZ = uOrigin + (vUv - 0.5) * uWorldSize;
    for (int i = 0; i < ${WATER_SIM_MAX_IMPULSES}; i++) {
        if (i >= uImpulseCount) break;
        vec4 imp = uImpulses[i];
        vec2 d = worldXZ - imp.xy;
        float r2 = max(imp.z * imp.z, 0.04);
        hNext -= imp.w * exp(-dot(d, d) / (2.0 * r2));
    }

    hNext = clamp(hNext, -1.5, 1.5);
    gl_FragColor = vec4(hNext, hCurr, (hR - hL) * 0.5, (hU - hD) * 0.5);
}
`

/**
 * 实时 2D 波动方程 FBO 模拟器（乒乓半浮点 RT）。
 * 不支持 WebGL2 半浮点渲染目标的环境下自动退化为无操作（`uWaveSimSize = 0`）。
 */
export const setupWaterWaveSim = (renderer: WaterWaveSimRenderer, signal: AbortSignal) => {
    const supported = Boolean(
        renderer.capabilities?.isWebGL2 &&
        (renderer.extensions?.has('EXT_color_buffer_float') || renderer.extensions?.has('EXT_color_buffer_half_float')),
    )

    const impulseScratch: WaterWaveImpulse[] = []

    if (!supported) {
        return {
            supported: false,
            update: (_dt: number, _fx: number, _fz: number, consumeImpulses: (out: WaterWaveImpulse[]) => number, waterMeshes: readonly Mesh[]): void => {
                consumeImpulses(impulseScratch)
                for (let i = 0; i < waterMeshes.length; i++) {
                    const mat = waterMeshes[i].material
                    if (mat instanceof ShaderMaterial && mat.uniforms.uWaveSimSize) {
                        mat.uniforms.uWaveSimSize.value = 0
                    }
                }
            },
        }
    }

    const rtOptions = {
        type: HalfFloatType,
        format: RGBAFormat,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
    }
    let readRT = new WebGLRenderTarget(WATER_SIM_RESOLUTION, WATER_SIM_RESOLUTION, rtOptions)
    let writeRT = new WebGLRenderTarget(WATER_SIM_RESOLUTION, WATER_SIM_RESOLUTION, rtOptions)

    const quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const quadGeo = new PlaneGeometry(2, 2)
    const impulseUniforms = Array.from({length: WATER_SIM_MAX_IMPULSES}, () => new Vector4())
    const quadMat = new ShaderMaterial({
        vertexShader: simVertex,
        fragmentShader: simFragment,
        uniforms: {
            uPrevTex: {value: readRT.texture},
            uTexelSize: {value: new Vector2(1 / WATER_SIM_RESOLUTION, 1 / WATER_SIM_RESOLUTION)},
            uShiftUV: {value: new Vector2()},
            uOrigin: {value: new Vector2()},
            uWorldSize: {value: WATER_SIM_WORLD_SIZE},
            uImpulseCount: {value: 0},
            uImpulses: {value: impulseUniforms},
        },
        depthTest: false,
        depthWrite: false,
    })
    const quadScene = new Scene()
    quadScene.add(new Mesh(quadGeo, quadMat))

    signal.addEventListener('abort', () => {
        readRT.dispose()
        writeRT.dispose()
        quadGeo.dispose()
        quadMat.dispose()
    }, {once: true})

    const texelWorldSize = WATER_SIM_WORLD_SIZE / WATER_SIM_RESOLUTION
    let originX = 0
    let originZ = 0
    let initialized = false
    let accumulator = 0

    const update = (
        dt: number,
        focusWorldX: number,
        focusWorldZ: number,
        consumeImpulses: (out: WaterWaveImpulse[]) => number,
        waterMeshes: readonly Mesh[],
    ): void => {
        let hasVisible = false
        for (let i = 0; i < waterMeshes.length; i++) {
            if (waterMeshes[i].visible) {
                hasVisible = true
                break
            }
        }
        if (!hasVisible) return

        const nextOriginX = snapSimOrigin(focusWorldX, texelWorldSize)
        const nextOriginZ = snapSimOrigin(focusWorldZ, texelWorldSize)
        if (!initialized) {
            originX = nextOriginX
            originZ = nextOriginZ
            initialized = true
        }

        accumulator = Math.min(accumulator + dt, SIM_STEP_DT * SIM_MAX_SUBSTEPS)
        const steps = Math.floor(accumulator / SIM_STEP_DT)
        if (steps > 0) {
            accumulator -= steps * SIM_STEP_DT
            const prevTarget = renderer.getRenderTarget()
            for (let s = 0; s < steps; s++) {
                const dX = s === 0 ? nextOriginX - originX : 0
                const dZ = s === 0 ? nextOriginZ - originZ : 0
                quadMat.uniforms.uPrevTex.value = readRT.texture
                quadMat.uniforms.uShiftUV.value.set(dX / WATER_SIM_WORLD_SIZE, dZ / WATER_SIM_WORLD_SIZE)
                quadMat.uniforms.uOrigin.value.set(nextOriginX, nextOriginZ)
                const count = s === 0 ? Math.min(consumeImpulses(impulseScratch), WATER_SIM_MAX_IMPULSES) : 0
                quadMat.uniforms.uImpulseCount.value = count
                for (let i = 0; i < count; i++) {
                    const imp = impulseScratch[i]
                    impulseUniforms[i].set(imp.x, imp.z, imp.radius, imp.strength)
                }
                renderer.setRenderTarget(writeRT)
                renderer.render(quadScene, quadCamera)
                const tmp = readRT
                readRT = writeRT
                writeRT = tmp
            }
            renderer.setRenderTarget(prevTarget)
            originX = nextOriginX
            originZ = nextOriginZ
        }

        for (let i = 0; i < waterMeshes.length; i++) {
            const m = waterMeshes[i]
            if (!m.visible || !(m.material instanceof ShaderMaterial)) continue
            const u = m.material.uniforms
            if (u.uWaveSimTex) u.uWaveSimTex.value = readRT.texture
            if (u.uWaveSimOrigin) u.uWaveSimOrigin.value.set(originX, originZ)
            if (u.uWaveSimSize) u.uWaveSimSize.value = WATER_SIM_WORLD_SIZE
        }
    }

    return {supported: true, update}
}
