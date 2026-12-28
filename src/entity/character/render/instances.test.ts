import {BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Scene, Vector3} from 'three'
import {expect, it, vi} from 'vitest'
import {installCharacterInstances, registerRigidPart} from './instances.ts'

const setup = () => {
    const scene = new Scene()
    const actors = [1, 2, 3].map(x => {
        const appearanceGroup = new Group()
        appearanceGroup.position.set(x, 1, -2)
        const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
        mesh.castShadow = true
        mesh.position.y = 2
        appearanceGroup.add(mesh)
        scene.add(appearanceGroup)
        registerRigidPart(mesh)
        return {appearanceGroup, mesh}
    })
    const release = installCharacterInstances(scene, actors)
    const begin = () => {
        scene.updateMatrixWorld()
        scene.onBeforeRender(...[] as unknown as Parameters<Scene['onBeforeRender']>)
        const draws: InstancedMesh[] = []
        scene.traverseVisible(node => {
            if (node instanceof InstancedMesh) draws.push(node)
        })
        return draws
    }
    const end = () => scene.onAfterRender(...[] as unknown as Parameters<Scene['onAfterRender']>)
    return {actors, scene, begin, end, release}
}

it('以插值后的世界矩阵绘制，结束后恢复拾取与阴影源节点', () => {
    const {actors, scene, begin, end, release} = setup()
    const [draw] = begin()
    expect(draw.count).toBe(3)
    expect(draw.castShadow).toBe(true)
    const matrix = new Matrix4()
    draw.getMatrixAt(1, matrix)
    expect(new Vector3().setFromMatrixPosition(matrix).toArray()).toEqual([2, 3, -2])
    expect(actors.every(a => !a.mesh.visible)).toBe(true)
    end()
    expect(actors.every(a => a.mesh.visible)).toBe(true)
    expect(scene.children).toHaveLength(actors.length)
    const dispose = vi.spyOn(draw, 'dispose')
    const sourceDispose = vi.spyOn(actors[0].mesh.geometry, 'dispose')
    release()
    expect(dispose).toHaveBeenCalledOnce()
    expect(sourceDispose).not.toHaveBeenCalled()
})

it('单人闪色、透明、休眠和换装不影响其他实例，也不复用已卸下的模板', () => {
    const {actors, begin, end, release} = setup()
    const [a, b, c] = actors
    const [draw] = begin()
    end()
    a.mesh.material.emissive.setHex(0xff0000)
    expect(begin()[0].count).toBe(2)
    expect(a.mesh.visible).toBe(true)
    expect(draw.material).toBe(b.mesh.material)
    end()
    a.mesh.material.emissive.setHex(0)
    a.mesh.material.transparent = true
    c.appearanceGroup.visible = false
    expect(begin()).toHaveLength(0)
    end()
    c.appearanceGroup.visible = true
    a.mesh.removeFromParent()
    const replacement = new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial())
    replacement.castShadow = true
    registerRigidPart(replacement)
    a.appearanceGroup.add(replacement)
    expect(begin()[0].count).toBe(2)
    expect(replacement.visible).toBe(true)
    end()
    release()
})
