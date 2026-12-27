import RAPIER from '@dimforge/rapier3d-compat'
import {PerspectiveCamera, Scene} from 'three'
import {expect, it} from 'vitest'
import {nextTick} from 'vue'
import {setupCharacterEntities} from '../../entity/character/physics/world.ts'
import {createSharedWorld} from '../../physics/world.ts'
import {translate} from '../../i18n/index.ts'
import {setupHealthBars} from './health_bar.ts'
import {CHARACTER_BAR_RADIUS} from './constants.ts'

it('头顶状态跟随当前视锥和角色数值，复用显示槽并在离场时卸载', async () => {
    await RAPIER.init()
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    system.spawnAt(0, 0, 0)
    system.spawnAt(0, 0, -2)
    const [player, actor] = system.getAll()
    system.markPlayer(player.state.identity.id)
    const camera = new PerspectiveCamera(60, 1)
    camera.position.set(0, 1, 1)
    const bars = setupHealthBars(system.getPlayerCharacter, system.getAll)
    const find = () => document.querySelector(`[data-character-id="${actor.state.identity.id}"]`)
    const refresh = async () => {
        bars.update(camera)
        await nextTick()
    }
    try {
        await refresh()
        const first = find()
        expect(first).not.toBeNull()
        expect(document.querySelector(`[data-character-id="${player.state.identity.id}"]`)).toBeNull()
        actor.state.stamina.current *= 0.5
        actor.state.combat.poise -= 0.1
        actor.state.combat.health -= 1
        await refresh()
        expect(find()).toBe(first)
        const value = (label: string) => first?.querySelector(`[role="meter"][aria-label="${label}"]`)?.getAttribute('aria-valuenow')
        expect(value(translate('play.hud.stamina'))).toBe(String(actor.state.stamina.current))
        expect(value(translate('play.hud.poise'))).toBe(String(actor.state.combat.poise))
        expect(value(translate('character.cur_hp'))).toBe(String(actor.state.combat.health))
        camera.rotation.y = Math.PI
        await refresh()
        expect(find()).toBeNull()
        camera.rotation.y = 0
        await refresh()
        expect(find()).toBe(first)
        actor.body.setTranslation({x: 0, y: 0, z: -CHARACTER_BAR_RADIUS - 1}, true)
        await refresh()
        expect(find()).toBeNull()
        expect(first?.isConnected).toBe(true)
    } finally {
        bars.dispose()
        shared.world.free()
    }
    expect(document.querySelector('.character-bars')).toBeNull()
})
