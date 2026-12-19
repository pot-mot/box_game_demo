import {z} from 'zod'
import type {LineSegments} from 'three'
import type RAPIER from '@dimforge/rapier3d-compat'
import type {BaseEntity, XYZ} from '../../../common/types'
import type {EntityInfoSource} from '../../../common/types/entity_info'
import type {FragmentData, FragmentSink} from '../../../common/destruction/types'
import type {SurfaceMaterialId} from '../../../../render/materials/ids.ts'
import {FragmentConfigSchema} from '../validation.ts'

export type FragmentConfig = z.infer<typeof FragmentConfigSchema>
export {FragmentConfigSchema} from '../validation.ts'

export interface Fragment extends BaseEntity<FragmentConfig> {
    body: RAPIER.RigidBody
    mainCollider: RAPIER.Collider
    edges: LineSegments
    wireframe: LineSegments | undefined
    label: string
    fragmentData: FragmentData
}

export interface FragmentEntityContext extends EntityInfoSource, FragmentSink {
    add: (
        data: FragmentData,
        label: string,
        pos: {x: number; y: number; z: number},
        quat: {x: number; y: number; z: number; w: number},
        impulse?: {x: number; y: number; z: number},
        material?: SurfaceMaterialId,
    ) => Fragment
    getSelected: () => Fragment | undefined
    getAll: () => Fragment[]
    updateConfig: (id: number, partial: Partial<FragmentConfig>) => void
    setTransform: (id: number, pos: XYZ, rotDeg: XYZ) => void
    updatePhysics: (dt: number) => void
    preSync?(dt: number, time: number): void
}
