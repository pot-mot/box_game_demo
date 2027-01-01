import {Mesh} from 'three'
import {expect, it} from 'vitest'
import {findWeaponPreset} from '../../character/weapon/catalog.ts'
import {bodyFormOf} from '../../entity/character/body_form/index.ts'
import {createModelVisibility, visitModelMeshes} from './model_visibility.ts'

it('角色开关不覆盖装备显隐，所有挂点和额外槽跟随武器开关，换装后分类更新', () => {
    const model = bodyFormOf('wyvern').createModel({speed: 1, jumpHeight: 1, scale: 1}, 0)
    const blade = findWeaponPreset('wyvern_wing_blade')!
    try {
        model.equipWeapon({
            main: blade.mesh, mainMounts: blade.mounts,
            extraSlots: [{slotId: 'extra', mesh: blade.mesh}],
        })
        expect(model.weaponGroups).toHaveLength(blade.mounts!.length + 1)
        const body: Mesh[] = []
        const weapons = new Set<Mesh>()
        visitModelMeshes(model, (mesh, kind) => {
            if (kind === 'weapon_model') weapons.add(mesh)
            else body.push(mesh)
        })
        for (const root of model.weaponGroups) {
            root.traverse(node => {
                if (node instanceof Mesh) expect(weapons.has(node)).toBe(true)
            })
        }
        const part = body[0]
        part.visible = false
        part.layers.enable(2)
        const mask = part.layers.mask
        const visibility = createModelVisibility(model)
        visibility.set('character_model', false)
        expect(part.layers.mask).toBe(0)
        expect([...weapons].every(mesh => mesh.layers.mask !== 0)).toBe(true)
        visibility.set('weapon_model', false)
        expect([...weapons].every(mesh => mesh.layers.mask === 0)).toBe(true)
        visibility.set('character_model', true)
        expect(part.visible).toBe(false)
        expect(part.layers.mask).toBe(mask)
        model.equipWeapon({main: undefined})
        visibility.refresh()
        expect(model.weaponGroups).toHaveLength(0)
        model.equipWeapon({main: blade.mesh, mainMounts: blade.mounts})
        visibility.refresh()
        expect(model.weaponMesh!.layers.mask).toBe(0)
        visibility.set('weapon_model', true)
        expect(model.weaponMesh!.layers.mask).not.toBe(0)
    } finally {
        model.dispose()
    }
})
