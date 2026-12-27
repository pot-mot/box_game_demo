import {BoxGeometry, Mesh, MeshBasicMaterial, Scene, Vector3} from 'three'
import {expect, it} from 'vitest'
import {createOcclusion} from './occlusion.ts'

it('遮挡只淡出命中的网格，移开或退出时恢复共享材质', () => {
    const scene = new Scene()
    const shared = new MeshBasicMaterial()
    const prop = new Mesh(new BoxGeometry(), shared)
    prop.position.z = 2
    const other = prop.clone()
    other.position.x = 5
    const wall = prop.clone()
    wall.position.z = 3
    scene.add(wall, prop, other)
    scene.updateMatrixWorld()
    const fade = createOcclusion({boxes: () => [{mesh: prop}, {mesh: other}]})
    const camera = new Vector3(0, 0, 5)
    fade.update(camera, new Vector3(), 0.2)
    expect(wall.material).toBe(shared)
    expect(prop.material.opacity).toBeGreaterThan(0)
    expect(prop.material.opacity).toBeLessThan(1)
    expect(other.material.opacity).toBe(1)
    expect(other.material).toBe(shared)
    fade.update(camera, undefined, 0.4)
    expect(prop.material).toBe(shared)
    fade.update(prop.position, new Vector3(), 0.2)
    expect(wall.material).toBe(shared)
    expect(prop.material.opacity).toBeGreaterThan(0)
    expect(prop.material.opacity).toBeLessThan(1)
    fade.dispose()
    expect(prop.material).toBe(shared)
})
