import {describe, expect, it, vi} from 'vitest'
import {BoxGeometry, Mesh, ShaderMaterial} from 'three'
import {setupWaterWaveSim, snapSimOrigin, type WaterWaveImpulse, type WaterWaveSimRenderer} from './water_wave_sim.ts'

describe('water_wave_sim 波动方程模拟', () => {
    it('snapSimOrigin 将窗口中心对齐到整数纹素网格', () => {
        const texel = 40 / 192
        expect(snapSimOrigin(0, texel)).toBe(0)
        expect(snapSimOrigin(texel * 3.4, texel)).toBeCloseTo(texel * 3)
        expect(snapSimOrigin(texel * 3.6, texel)).toBeCloseTo(texel * 4)
    })

    it('不支持 WebGL2 半浮点 FBO 时安全退化并将 uWaveSimSize 置 0', () => {
        const renderer: WaterWaveSimRenderer = {
            setRenderTarget: vi.fn(),
            getRenderTarget: vi.fn(() => null),
            render: vi.fn(),
            capabilities: {isWebGL2: false},
            extensions: {has: () => false},
        }
        const ac = new AbortController()
        const sim = setupWaterWaveSim(renderer, ac.signal)
        expect(sim.supported).toBe(false)
        const mat = new ShaderMaterial({uniforms: {uWaveSimSize: {value: 40}}})
        const water = new Mesh(new BoxGeometry(4, 1, 4), mat)
        const consume = vi.fn((_out: WaterWaveImpulse[]) => 0)
        sim.update(1 / 60, 0, 0, consume, [water])
        expect(consume).toHaveBeenCalledTimes(1)
        expect(mat.uniforms.uWaveSimSize.value).toBe(0)
        expect(renderer.render).not.toHaveBeenCalled()
        ac.abort()
    })

    it('高刷屏不足一个固定步时不提前消费扰动，累积够步长后再注入', () => {
        const renderer: WaterWaveSimRenderer = {
            setRenderTarget: vi.fn(),
            getRenderTarget: vi.fn(() => null),
            render: vi.fn(),
            capabilities: {isWebGL2: true},
            extensions: {has: (name) => name === 'EXT_color_buffer_float'},
        }
        const ac = new AbortController()
        const sim = setupWaterWaveSim(renderer, ac.signal)
        expect(sim.supported).toBe(true)
        const mat = new ShaderMaterial({uniforms: {uWaveSimSize: {value: 0}}})
        const water = new Mesh(new BoxGeometry(4, 1, 4), mat)
        const consume = vi.fn((out: WaterWaveImpulse[]) => {
            out.length = 1
            out[0] = {x: 0, z: 0, radius: 0.5, strength: 0.8}
            return 1
        })

        // 120Hz 首帧（dt = 0.008 < 1/60）：不步进也不消费队列
        sim.update(0.008, 0, 0, consume, [water])
        expect(consume).not.toHaveBeenCalled()
        expect(renderer.render).not.toHaveBeenCalled()

        // 下一帧累积超过 1/60s：消费一次并推进 FBO
        sim.update(0.01, 0, 0, consume, [water])
        expect(consume).toHaveBeenCalledTimes(1)
        expect(renderer.render).toHaveBeenCalledTimes(1)
        ac.abort()
    })
})
