import {BoxGeometry, Mesh, MeshBasicMaterial, Scene, Vector3} from 'three'
import {expect, it} from 'vitest'
import {createOcclusion} from './occlusion.ts'

it('遮挡只淡出命中的网格，移开或退出时恢复共享材质', () => {
    const scene = new Scene()
    const shared = new MeshBasicMaterial()
    const wall = new Mesh(new BoxGeometry(), shared)
    wall.position.z = 2
    const other = wall.clone()
    other.position.x = 5
    scene.add(wall, other)
    scene.updateMatrixWorld()
    const fade = createOcclusion(scene, () => 1)
    const camera = new Vector3(0, 0, 5)
    fade.update(camera, new Vector3(), 0.2, [])
    expect(wall.material.opacity).toBeLessThan(0.5)
    expect(other.material.opacity).toBe(1)
    expect(other.material).toBe(shared)
    fade.update(camera, undefined, 0.4, [])
    expect(wall.material).toBe(shared)
    fade.update(wall.position, new Vector3(), 0.2, [])
    expect(wall.material.opacity).toBeLessThan(0.5)
    fade.dispose()
    expect(wall.material).toBe(shared)
})
