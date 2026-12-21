import {expect, it, vi} from 'vitest'
import {DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, PCFShadowMap} from 'three'
import {selectLighting, setupLighting} from './lighting.ts'
import {LIGHTING_PRESETS} from './constants.ts'

it('切换打光复用灯光，展示舞台继承当前选择并独立释放阴影', () => {
    const renderer = {shadowMap: {enabled: false, type: PCFShadowMap}} satisfies Parameters<typeof selectLighting>[0]
    const scene = new Scene()
    const camera = new PerspectiveCamera()
    const host = new AbortController()
    const update = setupLighting(scene, camera, renderer, host.signal)
    const sun = scene.children.find(child => child instanceof DirectionalLight)!
    expect(renderer.shadowMap.enabled).toBe(true)
    expect(sun.intensity).toBe(LIGHTING_PRESETS.sunny.power)
    const dispose = vi.spyOn(sun, 'dispose')
    selectLighting(renderer, 'cloudy')
    camera.position.x = 100
    update()
    expect(sun.target.position.x).toBeCloseTo(100, 1)
    expect(sun.intensity).toBe(LIGHTING_PRESETS.cloudy.power)
    expect(scene.children.filter(child => child instanceof DirectionalLight)).toHaveLength(1)
    selectLighting(renderer, 'dramatic')
    const stage = new Scene()
    setupLighting(stage, camera, renderer, host.signal)
    expect(stage.children.find(child => child instanceof HemisphereLight)?.intensity).toBe(LIGHTING_PRESETS.dramatic.ambient)
    host.abort()
    expect(dispose).toHaveBeenCalledOnce()
    expect(stage.children).toHaveLength(0)
})
