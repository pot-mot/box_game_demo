import {Group, Mesh, MeshStandardMaterial} from 'three'
import {getSurfaceMaterial} from '../../render/materials/index.ts'
import {createMeshBuilder} from '../common/render/mesh_builder.ts'
import type {InteractableConfig} from './types.ts'

/** 赐福与传送碑自发光引导材质单例（共享不随单实例释放） */
const BEACON_FLAME_MAT = new MeshStandardMaterial({
    color: 0xffd27a,
    emissive: 0xffa030,
    emissiveIntensity: 2.0,
    roughness: 0.3,
    metalness: 0,
})
const TELEPORT_RING_MAT = new MeshStandardMaterial({
    color: 0xa8e0ff,
    emissive: 0x4db8ff,
    emissiveIntensity: 1.8,
    roughness: 0.25,
    metalness: 0.2,
})

export interface InteractableMesh {
    readonly group: Group
    readonly dispose: () => void
}

/** 把构建器产出的网格移入指定子节点（构建器只登记几何 / 材质生命周期，层级由本函数组织） */
const into = (node: Group, mesh: Mesh): Mesh => {
    node.add(mesh)
    return mesh
}

/**
 * 为交互物构建程序化外观：全部可动部件的子节点带名字（`door` / `gate` / `platform` / `lid` 等），
 * 行为层通过 `group.getObjectByName` 取用并只改 local transform。
 */
export const createInteractableMesh = (config: InteractableConfig): InteractableMesh => {
    const builder = createMeshBuilder()
    const root = builder.group
    const mat = getSurfaceMaterial(config.material)
    const accent = getSurfaceMaterial('rusty_iron')
    const [w, h, d] = config.size

    switch (config.kind) {
        case 'save_point': {
            builder.add(builder.cylinder(w * 0.5, w * 0.6, 0.25, 8), accent, 0, 0.12, 0)
            builder.add(builder.cylinder(0.08, 0.08, h * 0.6, 6), mat, 0, h * 0.45, 0)
            const flame = new Group()
            flame.name = 'flame'
            root.add(flame)
            into(flame, builder.add(builder.cone(0.22, 0.5, 6), BEACON_FLAME_MAT, 0, h * 0.85, 0))
            const glow = new Group()
            glow.name = 'glow'
            root.add(glow)
            into(glow, builder.add(builder.sphere(0.35, 8, 6), BEACON_FLAME_MAT, 0, h * 0.8, 0))
            break
        }
        case 'teleport': {
            builder.add(builder.cylinder(w * 0.5, w * 0.7, 0.2, 8), accent, 0, 0.1, 0)
            builder.add(builder.cylinder(0.12, 0.12, h, 6), mat, 0, h / 2, 0)
            const ring = new Group()
            ring.name = 'ring'
            root.add(ring)
            into(ring, builder.add(builder.cylinder(0.5, 0.5, 0.08, 12), TELEPORT_RING_MAT, 0, h * 0.75, 0))
            break
        }
        case 'switch': {
            builder.add(builder.box(w, h * 0.5, d), mat, 0, h * 0.25, 0)
            const lever = new Group()
            lever.name = 'lever'
            lever.position.set(0, h * 0.5, 0)
            root.add(lever)
            into(lever, builder.add(builder.box(0.08, h * 0.5, 0.08), accent, 0, h * 0.25, 0))
            break
        }
        case 'push_door_single': {
            const door = new Group()
            door.name = 'door'
            /* 门轴：铰链在门扇较宽的水平边（w ≥ d → 沿 X 边，否则沿 Z 边），
             * 门扇从铰链侧向外铺开，行为层旋转 `door.rotation.y` 即绕门轴开合 */
            if (w >= d) {
                door.position.set(-w / 2, 0, 0)
                root.add(door)
                into(door, builder.add(builder.box(w, h, d), mat, w / 2, h / 2, 0))
            } else {
                door.position.set(0, 0, -d / 2)
                root.add(door)
                into(door, builder.add(builder.box(w, h, d), mat, 0, h / 2, d / 2))
            }
            break
        }
        case 'push_door_double': {
            const left = new Group()
            left.name = 'doorLeft'
            left.position.set(-w / 2, 0, 0)
            root.add(left)
            into(left, builder.add(builder.box(w / 2, h, d), mat, w / 4, h / 2, 0))
            const right = new Group()
            right.name = 'doorRight'
            right.position.set(w / 2, 0, 0)
            root.add(right)
            into(right, builder.add(builder.box(w / 2, h, d), mat, -w / 4, h / 2, 0))
            break
        }
        case 'gate': {
            builder.add(builder.box(0.2, h + config.travel, d), accent, -w / 2 - 0.1, (h + config.travel) / 2, 0)
            builder.add(builder.box(0.2, h + config.travel, d), accent, w / 2 + 0.1, (h + config.travel) / 2, 0)
            const gate = new Group()
            gate.name = 'gate'
            root.add(gate)
            into(gate, builder.add(builder.box(w, h, d), mat, 0, h / 2, 0))
            break
        }
        case 'chest': {
            builder.add(builder.box(w, h * 0.6, d), mat, 0, h * 0.3, 0)
            const lid = new Group()
            lid.name = 'lid'
            lid.position.set(0, h * 0.6, -d / 2)
            root.add(lid)
            into(lid, builder.add(builder.box(w, h * 0.4, d), accent, 0, h * 0.2, d / 2))
            break
        }
        case 'elevator': {
            const platform = new Group()
            platform.name = 'platform'
            root.add(platform)
            into(platform, builder.add(builder.box(w, h, d), mat, 0, h / 2, 0))
            /* 四角立柱（随平台移动） */
            const px = w / 2 - 0.08
            const pz = d / 2 - 0.08
            for (const sx of [-1, 1]) {
                for (const sz of [-1, 1]) {
                    into(platform, builder.add(builder.cylinder(0.06, 0.06, 1.2, 6), accent, sx * px, 0.6, sz * pz))
                }
            }
            break
        }
        case 'breakable': {
            into(root, builder.add(builder.box(w, h, d), mat, 0, h / 2, 0))
            break
        }
        case 'ladder': {
            const climbH = Math.max(1.5, config.climbHeight)
            const railW = Math.min(0.08, w * 0.12)
            const halfW = Math.max(0.2, w / 2 - railW / 2)
            /* 顶部挂架固定在 climbH 处（未踢落时顶部仍可见） */
            builder.add(builder.box(w + 0.12, 0.14, Math.max(0.18, d)), accent, 0, climbH - 0.07, 0)
            /* 可展开梯身：以顶部 climbH 为锚点向下垂落 */
            const rungs = new Group()
            rungs.name = 'rungs'
            rungs.position.set(0, climbH, 0)
            root.add(rungs)
            into(rungs, builder.add(builder.box(railW, climbH, Math.max(0.1, d * 0.7)), mat, -halfW, -climbH / 2, 0))
            into(rungs, builder.add(builder.box(railW, climbH, Math.max(0.1, d * 0.7)), mat, halfW, -climbH / 2, 0))
            const rungCount = Math.max(3, Math.floor(climbH / 0.42))
            for (let i = 1; i <= rungCount; i++) {
                const ry = -climbH * (i / (rungCount + 1))
                into(rungs, builder.add(builder.box(halfW * 2, 0.06, Math.max(0.08, d * 0.5)), accent, 0, ry, 0))
            }
            break
        }
    }

    return {
        group: root,
        dispose: () => builder.dispose(),
    }
}
