import {Vector3, type PerspectiveCamera} from 'three'
import {ref} from 'vue'
import {guardMaxOf} from '../../character/combat/types.ts'
import type {CharacterEntity} from '../../character/types.ts'
import {bodyFormOf} from '../../entity/character/body_form/index.ts'
import {mountVue} from '../../ui/mount.ts'
import {CHARACTER_BAR_RADIUS} from './constants.ts'
import CharacterBars from './CharacterBars.vue'

export interface CharacterBar {
    id: number
    x: number
    y: number
    health: number
    maxHealth: number
    stamina: number
    staminaMax: number
    poise: number
    poiseMax: number
    guard: number
    guardMax: number
}

/** 使用插值后的脚底位置和体形高度，投影至与渲染器相同的全屏视口。 */
export const setupHealthBars = (
    getPlayerCharacter: () => CharacterEntity | undefined,
    getAllCharacters: () => readonly CharacterEntity[],
) => {
    const bars = ref<CharacterBar[]>([])
    const count = ref(0)
    const point = new Vector3()
    const view = mountVue(CharacterBars, {bars, count})

    const update = (camera: PerspectiveCamera): void => {
        const player = getPlayerCharacter()
        if (!player) {
            count.value = 0
            return
        }

        // 相机跟随、偏轴构图和震动已更新，当前帧还未进入 Three.js 渲染。
        camera.updateMatrixWorld()
        const origin = player.body.translation()
        const width = window.innerWidth
        const height = window.innerHeight
        let visible = 0
        for (const actor of getAllCharacters()) {
            const {combat, config, identity, stamina} = actor.state
            if (identity.id === player.state.identity.id || combat.isDead || !actor.body.isEnabled()) continue
            const pos = actor.body.translation()
            if ((pos.x - origin.x) ** 2 + (pos.y - origin.y) ** 2 + (pos.z - origin.z) ** 2 > CHARACTER_BAR_RADIUS ** 2) continue

            point.copy(actor.mesh.position)
            point.y += bodyFormOf(config.bodyFormId).base.size.height * config.scale
            point.project(camera)
            if (!(Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1)) continue

            // 按同时可见数量复用显示槽，普通帧只更新数值，不持有实体或引擎句柄。
            if (visible === bars.value.length) {
                bars.value.push({
                    id: identity.id, x: 0, y: 0, health: 0, maxHealth: 0, stamina: 0, staminaMax: 0,
                    poise: 0, poiseMax: 0, guard: 0, guardMax: 0,
                })
            }
            const bar = bars.value[visible++]
            bar.id = identity.id
            bar.x = Math.round((point.x + 1) * width / 2)
            bar.y = Math.round((1 - point.y) * height / 2)
            bar.health = combat.health
            bar.maxHealth = combat.maxHealth
            bar.stamina = stamina.current
            bar.staminaMax = stamina.max
            bar.poise = combat.poise
            bar.poiseMax = combat.poiseMax
            bar.guard = combat.guard
            bar.guardMax = guardMaxOf(combat)
        }
        count.value = visible
    }

    return {update, dispose: view.unmount}
}
