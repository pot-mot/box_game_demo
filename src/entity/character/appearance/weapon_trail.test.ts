import {Mesh, Object3D, Scene} from 'three'
import {expect, it} from 'vitest'
import {createWeaponTrail} from './weapon_trail'

it('双持刀光分别采样和消隐，换刀与移原点均不跨接', () => {
    const scene = new Scene()
    const trail = createWeaponTrail(scene)
    const main = new Object3D()
    main.position.x = 1
    const off = new Object3D()
    const visible = () => scene.children.filter(child => child.visible) as Mesh[]
    const sample = (active: boolean, second: boolean) => {
        off.position.set(-1, 0, ++main.position.z)
        trail.update(1 / 60, active ? main : null, second ? off : null)
    }
    sample(false, true)
    sample(false, true)
    expect(visible()).toHaveLength(1)
    sample(true, true)
    sample(true, true)
    expect(visible()).toHaveLength(2)
    trail.shiftOrigin(10, 0)
    const centers = visible().map(mesh => {
        const points = mesh.geometry.getAttribute('position')
        return (points.getX(0) + points.getX(1)) / 2
    })
    expect(centers[0]).toBeCloseTo(11)
    expect(centers[1]).toBeCloseTo(9)
    sample(false, false)
    sample(false, true)
    expect(visible()).toHaveLength(1)
    trail.update(1)
    expect(visible()).toHaveLength(0)
    trail.dispose()
    expect(scene.children).toHaveLength(0)
})
