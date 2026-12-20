/** 剪影投影精度（每米 SVG 单位数） */
export const SILHOUETTE_UNITS = 1000

/** 无独立装备网格的物品轮廓，统一使用 100 × 100 局部坐标。 */
export const STATIC_PROFILES: Readonly<Record<string, string>> = {
    block: 'M50 2L96 25V75L50 98 4 75V25ZM50 47L9 26 50 42 91 26ZM47 52H53L50 94Z',
    material_stone: 'M2 65L15 32 42 15 78 22 98 58 88 78 32 88 10 80Z',
    consumable_flask: 'M34 5H66V18H61V35A32 32 0 1 1 39 35V18H34Z',
    key_rusted: 'M56 37A25 25 0 1 1 65 46L43 68 52 77 44 85 35 76 27 84 35 92 27 100 6 79ZM66 25A10 10 0 1 0 86 25A10 10 0 1 0 66 25Z',
    item_breath_fireball: 'M48 2Q98 55 78 82A36 36 0 0 1 15 60L30 30Q31 50 42 44Q54 30 48 2Z',
    item_breath_lightning: 'M46 2H78L53 39H79L25 98 42 54H19Z',
    item_breath_laser: 'M0 9H94L100 15 94 21H0ZM0 79H94L100 85 94 91H0Z',
}
