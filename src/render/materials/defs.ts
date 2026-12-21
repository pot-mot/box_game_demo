import type {SurfaceMaterialId} from './ids.ts'

/** 程序纹理图案种类 */
type SurfacePatternKind =
    | 'rock'
    | 'soil'
    | 'brick'
    | 'wood'
    | 'rust'
    | 'tile'
    | 'cloth'
    | 'ashlar'
    | 'mossy_stone'
    | 'cracked_brick'
    | 'slate'
    | 'aged_wood'
    | 'wrought_iron'
    | 'gilded_stone'
    | 'banner_cloth'

/** 基础表面材质定义 */
export interface SurfaceMaterialDef {
    /** 底色（0xRRGGBB） */
    readonly baseColor: number
    /** 粗糙度（0..1，写入 ORM 图集 G 通道） */
    readonly roughness: number
    /** 金属度（0..1，写入 ORM 图集 B 通道） */
    readonly metalness: number
    /** 程序纹理图案 */
    readonly pattern: SurfacePatternKind
}

/** 基础表面材质定义表 */
const SURFACE_MATERIAL_DEFS: Record<SurfaceMaterialId, SurfaceMaterialDef> = {
    rock: {baseColor: 0x7d7b76, roughness: 0.95, metalness: 0.0, pattern: 'rock'},
    soil: {baseColor: 0x6b4f34, roughness: 1.0, metalness: 0.0, pattern: 'soil'},
    brick: {baseColor: 0x9c4a34, roughness: 0.9, metalness: 0.0, pattern: 'brick'},
    wood: {baseColor: 0x8a5a2b, roughness: 0.8, metalness: 0.0, pattern: 'wood'},
    rusty_iron: {baseColor: 0x7a4a33, roughness: 0.6, metalness: 0.7, pattern: 'rust'},
    tile: {baseColor: 0xb9bec4, roughness: 0.35, metalness: 0.05, pattern: 'tile'},
    cloth: {baseColor: 0x4f7a4a, roughness: 1.0, metalness: 0.0, pattern: 'cloth'},
    dark_stone: {baseColor: 0x52565c, roughness: 0.92, metalness: 0.0, pattern: 'ashlar'},
    mossy_stone: {baseColor: 0x4c5a4d, roughness: 0.96, metalness: 0.0, pattern: 'mossy_stone'},
    cracked_brick: {baseColor: 0x675b55, roughness: 0.93, metalness: 0.0, pattern: 'cracked_brick'},
    slate: {baseColor: 0x3b4552, roughness: 0.72, metalness: 0.05, pattern: 'slate'},
    aged_wood: {baseColor: 0x584230, roughness: 0.88, metalness: 0.0, pattern: 'aged_wood'},
    wrought_iron: {baseColor: 0x2f3338, roughness: 0.45, metalness: 0.82, pattern: 'wrought_iron'},
    gilded_stone: {baseColor: 0x9d8656, roughness: 0.58, metalness: 0.35, pattern: 'gilded_stone'},
    banner_cloth: {baseColor: 0x7a2626, roughness: 0.95, metalness: 0.0, pattern: 'banner_cloth'},
}

export {SURFACE_MATERIAL_DEFS}
