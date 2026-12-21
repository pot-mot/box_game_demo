import type {ShowcaseModule} from '../module.ts'
import {setupActorStage, type ActorStageTab} from '../actor_stage.ts'
import {createRaceActor} from '../race_actor.ts'
import {createCreatureActor} from '../creature_actor.ts'
import {createNameLabel} from '../label.ts'
import type {LimbPieceConfig} from '../../../character/armor/types.ts'
import type {EquipmentState} from '../../../character/equipment/types.ts'
import type {BodyForm} from '../../../entity/character/body_form/common/types.ts'
import {bodyFormOf} from '../../../entity/character/body_form/index.ts'
import type {WeaponConfig} from '../../../character/weapon/catalog.ts'
import {weaponDisplayName} from '../../../character/weapon/catalog.ts'
import {armorPieceDisplayName} from '../../../character/armor/catalog.ts'
import {translate} from '../../../i18n/index.ts'
import {factionColorOf} from '../../../entity/character/appearance/constants.ts'
import {
    HUMANOID_FORMATIONS,
    CREATURE_EQUIPMENT_SHOWCASE_TABS,
    showcaseFormSpacingOf,
} from '../constants.ts'

/** 装备外观色点（非人形体形固定配色，与阵营无关） */
const CREATURE_COLOR_HEX = '#7a7a7a'

/** 部位 → 装备 id 的完整装载表（空表 = 该类别不装备） */
const loadoutOf = (pieces: readonly {readonly slot: string; readonly id: string}[]): Readonly<Record<string, string>> =>
    Object.fromEntries(pieces.map(piece => [piece.slot, piece.id]))

/** 体形默认武器（取 `defaultWeaponLoadout` 中首个属于 `weapons` 的条目；无则首个武器） */
const defaultWeaponOf = (form: BodyForm): WeaponConfig | undefined => {
    for (const id of Object.values(form.defaultWeaponLoadout)) {
        const weapon = form.weapons.find(candidate => candidate.id === id)
        if (weapon !== undefined) return weapon
    }
    return form.weapons[0]
}

/**
 * 外观子模块：整套装备 / 种族 / 体形图鉴。
 * - Tab「人」：人、骷髅、兽人、精灵从左到右各一阵，分别展示原貌和六套护甲；
 * - Tab「龙 / 马 / 狼」（`CREATURE_EQUIPMENT_SHOWCASE_TABS`）：该体形的**全套护甲**、**全套肢体**
 *   与**全部武器**外观；护甲与肢体分层展示，避免同槽两套网格互相遮挡；
 * - 动作不再定时轮换，统一由左侧面板「当前动作」切换；支持全部非攻击基础状态（含游泳 / 漂浮等），
 *   位置原地不动，纯外观展示。
 */
export const appearanceModule: ShowcaseModule = {
    id: 'appearance',
    title: 'showcase.module.appearance.title',
    description: 'showcase.module.appearance.desc',
    setup: host => {
        /* 展示角色 id 必须跨 Tab 全局唯一：聚焦下拉 / 面板行按 id 反查角色，
         * 各 Tab 各自从 0 计数会聚焦到其它 Tab 的同号角色，表现为相机飞到错误位置。 */
        let nextId = 0
        return setupActorStage(host.renderer, {
            titleKey: 'showcase.module.appearance.title',
            subtitleKey: 'showcase.module.appearance.desc',
            actionPicker: {initial: 'idle'},
            tabs: [
                {
                    key: 'humanoid',
                    labelKey: 'showcase.tab.humanoid',
                    populate: (scene, register) => {
                        for (const {race, set, x, z} of HUMANOID_FORMATIONS) {
                            const id = nextId++
                            const nameOf = () => translate(race.name)
                            const subOf = () => translate(set?.nameKey ?? 'showcase.extra.race_limb')
                            const actor = createRaceActor({
                                id, scene, x, z,
                                name: nameOf(),
                                subtitle: subOf(),
                                faction: race.faction,
                                limb: race.limb,
                                armor: set?.armor ?? {},
                            })
                            actor.attachLabel(createNameLabel(() => ({title: nameOf(), subtitle: subOf()})))
                            register(actor, {
                                id, nameOf, subOf,
                                colorHex: `#${factionColorOf(race.faction).toString(16).padStart(6, '0')}`,
                            })
                        }
                    },
                },
                ...CREATURE_EQUIPMENT_SHOWCASE_TABS.map((tab): ActorStageTab => ({
                    key: tab.bodyFormId,
                    labelKey: tab.labelKey,
                    populate: (scene, register) => {
                        let rowIndex = 0
                        const form = bodyFormOf(tab.bodyFormId)
                        const defaultWeapon = defaultWeaponOf(form)
                        const spacing = showcaseFormSpacingOf(tab.bodyFormId)

                        const place = (
                            equipment: EquipmentState,
                            weapon: WeaponConfig | undefined,
                            nameOf: () => string,
                            subOf: () => string,
                            x: number,
                            z: number,
                        ): void => {
                            const id = nextId++
                            const actor = createCreatureActor({
                                id,
                                scene,
                                x,
                                z,
                                name: nameOf(),
                                subtitle: subOf(),
                                bodyFormId: tab.bodyFormId,
                                equipment,
                                ...(weapon !== undefined ? {weapon} : {}),
                            })
                            actor.attachLabel(createNameLabel(() => ({title: nameOf(), subtitle: subOf()}), actor.labelHeight))
                            register(actor, {id, nameOf, subOf, colorHex: CREATURE_COLOR_HEX})
                        }

                        /** 一行展示条目：装备状态 + 武器 + 惰性名称 / 副名 */
                        interface CreatureRowEntry {
                            readonly equipment: EquipmentState
                            readonly weapon: WeaponConfig | undefined
                            readonly nameOf: () => string
                            readonly subOf: () => string
                        }

                        const placeRow = (entries: readonly CreatureRowEntry[]): void => {
                            const z = -rowIndex * spacing.z
                            for (let i = 0; i < entries.length; i++) {
                                const entry = entries[i]
                                if (entry === undefined) continue
                                place(
                                    entry.equipment,
                                    entry.weapon,
                                    entry.nameOf,
                                    entry.subOf,
                                    (i - (entries.length - 1) / 2) * spacing.x,
                                    z,
                                )
                            }
                            rowIndex++
                        }

                        /* 护甲套装：按体形声明的套装分组逐套展示（缺省 = 全部护甲视为一套） */
                        const armorSets = form.armorSets
                            ?? (form.armorPieces !== undefined && form.armorPieces.length > 0
                                ? [{nameKey: form.nameKey, armor: loadoutOf(form.armorPieces)}]
                                : [])
                        if (armorSets.length > 0) {
                            placeRow(armorSets.map(set => ({
                                equipment: {weapon: {}, armor: set.armor, limb: {}},
                                weapon: defaultWeapon,
                                nameOf: () => translate(set.nameKey),
                                subOf: () => translate('showcase.extra.armor_set'),
                            })))
                        }

                        /* 肢体：按颜色分组，每色一个展示角色（该色全部槽位同时替换为对应肢体） */
                        const limbPieces: readonly LimbPieceConfig[] = form.limbPieces ?? []
                        const limbGroups = new Map<string, LimbPieceConfig[]>()
                        for (const piece of limbPieces) {
                            const key = piece.nameKey ?? piece.id
                            const group = limbGroups.get(key) ?? []
                            group.push(piece)
                            limbGroups.set(key, group)
                        }
                        if (limbGroups.size > 0) {
                            placeRow([...limbGroups.values()].map(pieces => {
                                const first = pieces[0]
                                if (first === undefined) throw new Error(`${tab.bodyFormId} 肢体颜色组为空`)
                                return {
                                    equipment: {
                                        weapon: {},
                                        armor: {},
                                        limb: Object.fromEntries(pieces.map(piece => [piece.slot, piece.id])),
                                    },
                                    weapon: defaultWeapon,
                                    nameOf: () => armorPieceDisplayName(first),
                                    subOf: () => translate('showcase.creature_set.limb'),
                                }
                            }))
                        }

                        /* 全部武器外观：逐把展示（天然武器同样列出，标签说明武器类型） */
                        placeRow(form.weapons.map(weapon => ({
                            equipment: {weapon: {}, armor: {}, limb: {}},
                            weapon,
                            nameOf: () => weaponDisplayName(weapon),
                            subOf: () => translate('showcase.creature_set.weapon'),
                        })))
                    },
                })),
            ],
        })
    },
}
