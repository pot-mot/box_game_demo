import {orderedSegments} from '../../character/weapon/attack_chain.ts'
import {weaponAttacksOf} from '../../character/weapon/catalog.ts'
import type {ShowcaseActorInit} from './actor.ts'

export type PreviewSource = Omit<ShowcaseActorInit, 'scene'>

export const hasRangedPreview = (source: PreviewSource): boolean => {
    if (source.weapon.type === 'ranged') return true
    for (const weapon of source.attackWeapons?.values() ?? []) {
        if (weapon.type === 'ranged') return true
    }
    return false
}

export const previewChains = (source: PreviewSource) => {
    const attacks = source.attacks ?? weaponAttacksOf(source.weapon, source.attackModule)
    const segments = orderedSegments(attacks)
    return Object.values(attacks.chains).flatMap(chain => {
        const all = segments.filter(s => s.key === chain.key)
        if (!all.length) return []
        // 条件起手段允许单独检视，不把它拼到普通连招末尾。
        const combo = chain.steps.flatMap(id => all.filter(s => s.id === id))
        return [{key: chain.key, all, combo}]
    })
}
