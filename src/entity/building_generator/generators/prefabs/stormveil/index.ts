import type {PrefabPack} from '../types.ts'
import {
    bellTowerSpec,
    cliffBaseSpec,
    cliffWalkwaySpec,
    gatehouseSpec,
    rampartSpec,
    rooftopWardSpec,
} from './outer.ts'
import {
    bossCitadelSpec,
    chapelSpec,
    courtyardSpec,
    darkWingSpec,
    undercroftExitSpec,
} from './inner.ts'

/** 史东薇尔哥特风格 11 类参数化预制结构 id */
export const STORMVEIL_PREFAB_IDS = [
    'cliff_base',
    'gatehouse',
    'rampart',
    'bell_tower',
    'rooftop_ward',
    'cliff_walkway',
    'courtyard',
    'dark_wing',
    'chapel',
    'boss_citadel',
    'undercroft_exit',
] as const

export type StormveilPrefabId = typeof STORMVEIL_PREFAB_IDS[number]

/** 史东薇尔哥特风格预制包（11 类核心城堡预制结构） */
export const STORMVEIL_PREFAB_PACK: PrefabPack = {
    id: 'stormveil',
    titleKey: 'diorama.recipe.stormveil',
    specs: [
        cliffBaseSpec,
        gatehouseSpec,
        rampartSpec,
        bellTowerSpec,
        rooftopWardSpec,
        cliffWalkwaySpec,
        courtyardSpec,
        darkWingSpec,
        chapelSpec,
        bossCitadelSpec,
        undercroftExitSpec,
    ],
}
