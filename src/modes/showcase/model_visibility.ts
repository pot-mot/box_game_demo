import {Mesh} from 'three'
import type {CreatureModel} from '../../entity/character/appearance/types.ts'

type ModelKind = 'character_model' | 'weapon_model'

/** 武器可以挂在不同的关节下，角色网格本身也可能是其它节点的父级。 */
export const visitModelMeshes = (model: CreatureModel, visit: (mesh: Mesh, kind: ModelKind) => void): void => {
    const weapons = new Set<Mesh>()
    for (const root of model.weaponGroups) {
        root.traverse(node => {
            if (node instanceof Mesh) weapons.add(node)
        })
    }
    model.group.traverse(node => {
        if (!(node instanceof Mesh) || node.userData.debugKind !== undefined) return
        visit(node, weapons.has(node) ? 'weapon_model' : 'character_model')
    })
}

/** 只屏蔽绘制层，装备、头发遮盖、投掷和收纳仍独占 visible。 */
export const createModelVisibility = (model: CreatureModel) => {
    const enabled = {character_model: true, weapon_model: true}
    const masks = new WeakMap<Mesh, number>()
    const refresh = (): void => visitModelMeshes(model, (mesh, kind) => {
        const mask = masks.get(mesh)
        if (!enabled[kind] && mask === undefined) {
            masks.set(mesh, mesh.layers.mask)
            mesh.layers.disableAll()
        } else if (enabled[kind] && mask !== undefined) {
            mesh.layers.mask = mask
            masks.delete(mesh)
        }
    })
    const set = (kind: ModelKind, on: boolean): void => {
        if (enabled[kind] === on) return
        enabled[kind] = on
        refresh()
    }
    return {set, refresh}
}
