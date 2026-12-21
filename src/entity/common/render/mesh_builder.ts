import {
    BoxGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial,
    SphereGeometry, type BufferGeometry, type Object3D, type Texture,
} from 'three'
import {FACET_SEGMENTS} from '../../../render/constants.ts'
import {createFacetedGeometry, type FacetProfile} from '../../../render/faceted_geometry.ts'
import {createTwoFaceBoxPart} from '../../../render/box_parts.ts'
import {createCharacterMaterial, type CharacterMaterialId} from '../../../render/character_materials.ts'

/**
 * 程序化网格构建器：统一登记几何 / 材质 / 网格的生命周期，消除各模型重复的样板代码。
 * 由 `weapon_mesh`（武器）与 `armor_mesh`（护甲）共用——每个模型以独立 `gen` 构造函数
 * 通过 builder 拼装部件，最终 `group` 即模型根节点，`dispose` 集中释放全部资源。
 *
 * 约定：所有可见部件都必须经 `add` / `faceBox` 挂到 `group`，才能在 `dispose` 时释放。
 */
export interface MeshBuilder {
    /** 模型根 Group：收拢全部可见部件与隐藏标记 */
    readonly group: Group
    /** 创建并登记标准材质（单色，金属/布料质感由粗糙度 / 金属度表达；flatShading = 低多面体棱面） */
    readonly material: (color: number, roughness?: number, metalness?: number, flatShading?: boolean) => MeshStandardMaterial
    /** 按统一材质库 id 创建并登记逐实例材质（可选 color 覆盖基色） */
    readonly materialById: (id: CharacterMaterialId, color?: number) => MeshStandardMaterial
    /** 复用同一模型内尺寸和轮廓相同的只读部件。 */
    readonly facet: (profile: FacetProfile, w: number, h: number, d: number) => BufferGeometry
    /** 创建并登记盒几何 */
    readonly box: (w: number, h: number, d: number) => BufferGeometry
    /** 创建并登记圆柱 / 圆锥台几何 */
    readonly cylinder: (rTop: number, rBottom: number, height: number, segments?: number) => CylinderGeometry
    /** 创建并登记球几何 */
    readonly sphere: (radius: number, widthSegments?: number, heightSegments?: number) => BufferGeometry
    /** 创建并登记圆锥几何 */
    readonly cone: (radius: number, height: number, segments?: number) => ConeGeometry
    /**
     * 创建并登记**低多面体棱台**几何：4 边方柱（绕 Y 转 45° 对齐）沿纵轴上下底面不等大，
     * 宽沿 X、深 = 宽 × depthRatio 沿 Z；用于躯干 / 四肢的折线曲线轮廓。
     */
    readonly frustum: (wTop: number, wBottom: number, height: number, depthRatio?: number) => BufferGeometry
    /**
     * 创建并登记**圆润锥管**几何：多边圆柱（默认 12 边）上下底面不等大并沿 Z 以 depthRatio 压成椭圆截面，
     * 用于半写实躯干 / 颈 / 四肢的流线形体。
     */
    readonly tube: (rTop: number, rBottom: number, height: number, sides?: number, depthRatio?: number) => BufferGeometry
    /** 创建并登记**椭球**几何（三轴半径不等），用于躯干 / 头颅 / 爪掌等圆润体块 */
    readonly ellipsoid: (rx: number, ry: number, rz: number, widthSegments?: number, heightSegments?: number) => BufferGeometry
    /** 创建并登记**胶囊**几何（沿 Y，含两端半球），用于肢体 / 颈段 */
    readonly capsule: (radius: number, cylinderHeight: number, capSegments?: number, radialSegments?: number) => BufferGeometry
    /** 以几何 + 材质组装网格并挂到 parent（缺省 = 本组 group），返回该网格（可继续调整 visible 等属性） */
    readonly add: (
        geometry: BufferGeometry,
        material: MeshStandardMaterial,
        x: number,
        y: number,
        z: number,
        rx?: number,
        ry?: number,
        rz?: number,
        parent?: Object3D,
    ) => Mesh
    /** 六面明暗方块部件（与方块人身体同一风格），直接挂到 group 并登记 */
    readonly faceBox: (w: number, h: number, d: number, color: number, x: number, y: number, z: number) => Mesh
    /** 登记外部创建的材质（如带 map 的脸部材质）：`dispose` 时与内部材质一并释放 */
    readonly trackMaterial: (material: MeshStandardMaterial) => void
    /** 登记外部创建的纹理（如 CanvasTexture 脸部贴图）：`dispose` 时释放 */
    readonly trackTexture: (texture: Texture) => void
    /** 登记外部创建的几何（如自定义翅膜）：`dispose` 时与内部几何一并释放 */
    readonly trackGeometry: (geometry: BufferGeometry) => void
    /** 释放全部登记的几何 / 材质 / 纹理并清空 group */
    readonly dispose: () => void
}

/** 创建一个构建器实例（每次构建独立，可重入，无模块级共享状态） */
export const createMeshBuilder = (style: 'standard' | 'faceted' = 'standard'): MeshBuilder => {
    const faceted = style === 'faceted'
    const profiles = new Map<string, BufferGeometry>()
    const facet = (profile: FacetProfile, w: number, h: number, d: number, top = 1, bottom = 1): BufferGeometry => {
        const key = [profile, w, h, d, top, bottom].join('/')
        const cached = profiles.get(key)
        if (cached !== undefined) return cached
        const geometry = createFacetedGeometry(w, h, d, profile, top, bottom)
        profiles.set(key, geometry)
        geometries.push(geometry)
        return geometry
    }
    const group = new Group()
    const geometries: BufferGeometry[] = []
    const materials: MeshStandardMaterial[] = []
    const textures: Texture[] = []

    const material = (color: number, roughness = 0.5, metalness = 0.2, flatShading = false): MeshStandardMaterial => {
        const m = new MeshStandardMaterial({color, roughness, metalness, flatShading: faceted || flatShading})
        materials.push(m)
        return m
    }

    const materialById = (id: CharacterMaterialId, color?: number): MeshStandardMaterial => {
        const m = createCharacterMaterial(id, color)
        if (faceted) m.flatShading = true
        materials.push(m)
        return m
    }

    const box = (w: number, h: number, d: number): BufferGeometry => {
        if (faceted) return facet('plate', w, h, d)
        const g = new BoxGeometry(w, h, d)
        geometries.push(g)
        return g
    }

    const cylinder = (rTop: number, rBottom: number, height: number, segments = 8): CylinderGeometry => {
        const g = new CylinderGeometry(rTop, rBottom, height, faceted ? Math.min(segments, FACET_SEGMENTS) : segments)
        geometries.push(g)
        return g
    }

    const sphere = (radius: number, widthSegments = 8, heightSegments = 6): BufferGeometry => {
        if (faceted) return facet('gem', radius * 2, radius * 2, radius * 2)
        const g = new SphereGeometry(radius, widthSegments, heightSegments)
        geometries.push(g)
        return g
    }

    const cone = (radius: number, height: number, segments = 8): ConeGeometry => {
        const g = new ConeGeometry(radius, height, faceted ? Math.min(segments, FACET_SEGMENTS) : segments)
        geometries.push(g)
        return g
    }

    const frustum = (wTop: number, wBottom: number, height: number, depthRatio = 1): BufferGeometry => {
        if (faceted) {
            const width = Math.max(wTop, wBottom)
            if (width > 0) return facet('plate', width, height, width * depthRatio, wTop / width, wBottom / width)
        }
        /* 4 边圆柱（半径 = 半宽 × √2）绕 Y 转 45° 后截面为方，再以 scale.z 压成矩形 */
        const g = new CylinderGeometry(wTop / Math.SQRT2, wBottom / Math.SQRT2, height, 4)
        g.rotateY(Math.PI / 4)
        if (depthRatio !== 1) g.scale(1, 1, depthRatio)
        geometries.push(g)
        return g
    }

    const tube = (rTop: number, rBottom: number, height: number, sides = 12, depthRatio = 1): BufferGeometry => {
        const g = new CylinderGeometry(rTop, rBottom, height, faceted ? Math.min(sides, FACET_SEGMENTS) : sides)
        if (depthRatio !== 1) g.scale(1, 1, depthRatio)
        geometries.push(g)
        return g
    }

    const ellipsoid = (rx: number, ry: number, rz: number, widthSegments = 12, heightSegments = 8): BufferGeometry => {
        if (faceted) return facet('muscle', rx * 2, ry * 2, rz * 2)
        const g = new SphereGeometry(1, widthSegments, heightSegments)
        g.scale(rx, ry, rz)
        geometries.push(g)
        return g
    }

    const capsule = (radius: number, cylinderHeight: number, capSegments = 6, radialSegments = 12): BufferGeometry => {
        const g = new CapsuleGeometry(radius, cylinderHeight, capSegments, radialSegments)
        geometries.push(g)
        return g
    }

    const add = (
        geometry: BufferGeometry,
        material: MeshStandardMaterial,
        x: number,
        y: number,
        z: number,
        rx = 0,
        ry = 0,
        rz = 0,
        parent: Object3D = group,
    ): Mesh => {
        const m = new Mesh(geometry, material)
        m.position.set(x, y, z)
        m.rotation.set(rx, ry, rz)
        m.castShadow = true
        m.receiveShadow = true
        parent.add(m)
        return m
    }

    const faceBox = (w: number, h: number, d: number, color: number, x: number, y: number, z: number): Mesh => {
        const part = createTwoFaceBoxPart(w, h, d, color)
        geometries.push(part.geometry)
        for (const m of part.materials) materials.push(m)
        part.mesh.position.set(x, y, z)
        group.add(part.mesh)
        return part.mesh
    }

    const trackMaterial = (m: MeshStandardMaterial): void => {
        materials.push(m)
    }

    const trackTexture = (t: Texture): void => {
        textures.push(t)
    }

    const trackGeometry = (g: BufferGeometry): void => {
        geometries.push(g)
    }

    const dispose = (): void => {
        profiles.clear()
        group.clear()
        for (const g of geometries) g.dispose()
        for (const m of materials) m.dispose()
        for (const t of textures) t.dispose()
        geometries.length = 0
        materials.length = 0
        textures.length = 0
    }

    return {group, facet, material, materialById, box, cylinder, sphere, cone, frustum, tube, ellipsoid, capsule, add, faceBox, trackMaterial, trackTexture, trackGeometry, dispose}
}
