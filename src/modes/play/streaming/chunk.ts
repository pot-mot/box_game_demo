import RAPIER from '@dimforge/rapier3d-compat'
import {BufferAttribute, BufferGeometry, Mesh, type Group} from 'three'
import {getSurfaceMaterials} from '../../../render/materials/index.ts'
import {BUILDING_COLLISION_GROUP, BUILDING_COLLISION_MASK} from '../../../physics/constants.ts'
import {categoryCollisionGroups} from '../../../physics/collision_category.ts'
import type {Tier} from '../../../world'
import type {TaskResult} from './tasks.ts'
import {STREAM_FRICTION} from './constants.ts'

type ChunkData = NonNullable<Extract<TaskResult, {kind: 'mesh'}>['mesh']>

/** 父组与刚体共用建筑根变换。局部顶点不重复应用浮动原点。 */
export const createStreamChunk = (data: ChunkData, parent: Group, world: RAPIER.World, body: RAPIER.RigidBody,
    materials = getSurfaceMaterials) => {
    let mesh: Mesh | undefined
    let collider: RAPIER.Collider | undefined
    const update = (tier: Tier, collision = tier === 'active') => {
        if (collision && !collider) {
            const desc = RAPIER.ColliderDesc.trimesh(data.positions, data.indices)
                .setFriction(STREAM_FRICTION)
                .setCollisionGroups(categoryCollisionGroups(BUILDING_COLLISION_GROUP, BUILDING_COLLISION_MASK, 'building'))
            collider = world.createCollider(desc, body)
        } else if (!collision && collider) {
            world.removeCollider(collider, true)
            collider = undefined
        }
        if (tier === 'active' || tier === 'visible') {
            if (!mesh) {
                const geometry = new BufferGeometry()
                geometry.setAttribute('position', new BufferAttribute(data.positions, 3))
                geometry.setAttribute('normal', new BufferAttribute(data.normals, 3))
                geometry.setAttribute('uv', new BufferAttribute(data.uvs, 2))
                geometry.setIndex(new BufferAttribute(data.indices, 1))
                for (const group of data.groups) geometry.addGroup(group.start, group.count, group.materialIndex)
                mesh = new Mesh(geometry, materials())
                mesh.receiveShadow = true
                parent.add(mesh)
            }
            mesh.castShadow = tier === 'active'
        } else if (mesh) {
            parent.remove(mesh)
            mesh.geometry.dispose()
            mesh = undefined
        }
    }
    return {update, dispose: () => update('cached')}
}
