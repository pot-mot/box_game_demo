/** 自由道具种类（非体素装饰件：门窗 / 栅栏 / 灯笼 / 哥特城堡装饰等） */
const BUILDING_PROP_KINDS = [
    'door',
    'window',
    'fence',
    'lantern',
    'gothic_window',
    'spire_finial',
    'balustrade',
    'brazier',
    'wall_torch',
    'tattered_banner',
    'iron_cage',
    'scaffold',
    'barrel_stack',
] as const
type BuildingPropKind = typeof BUILDING_PROP_KINDS[number]

export {BUILDING_PROP_KINDS}
export type {BuildingPropKind}
