import {describe, it, expect, beforeAll, afterAll, beforeEach, vi} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld, type SharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities, type CharacterEntitySystem} from './world.ts'
import {createFixedStepStepper} from '../../../physics/fixed_step.ts'
import {FIXED_TIME_STEP} from '../../../physics/constants.ts'
import {findWeaponPreset} from '../../../character/weapon/catalog.ts'
import type {CharacterSaveConfig} from '../../../save_load/types.ts'

/**
 * 远程瞄准 / 弹道朝向回归：
 * 1. 玩家远程攻击期间角色转向「瞄准方向」（相机前方），而不是保持原朝向；
 * 2. 弹道水平方向严格取瞄准方向（玩家 = 相机前方），不受武器骨骼姿态偏差 / 上一帧采样延迟影响；
 * 3. AI 的瞄准方向由 `world.ts` 每帧写入（目标方向 + 移动提前量），弹道同样取该方向。
 */

/** 在飞弹丸是世界中唯一**启用中**的 sensor 刚体（池化空闲刚体被禁用，见 clear_bullets.test.ts） */
const findBulletBody = (shared: SharedWorld): RAPIER.RigidBody | undefined => {
    let found: RAPIER.RigidBody | undefined
    shared.world.bodies.forEach((body) => {
        if (!body.isEnabled()) return
        for (let i = 0; i < body.numColliders(); i++) {
            if (body.collider(i).isSensor()) found = body
        }
    })
    return found
}

const rangedSaveConfig = (weaponId: string): CharacterSaveConfig => ({
    speed: 6,
    jumpHeight: 2,
    scale: 1,
    equipment: {limb: {}, weapon: {main_hand: weaponId}, armor: {}},
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 0,
    maxHealth: 20,
    isPlayer: true,
})

describe('远程瞄准与弹道朝向', () => {
    let system: CharacterEntitySystem
    let scene: Scene
    let shared: SharedWorld
    let warnSpy: ReturnType<typeof vi.spyOn>

    beforeAll(async () => {
        await RAPIER.init()
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    })

    afterAll(() => {
        warnSpy.mockRestore()
    })

    beforeEach(() => {
        scene = new Scene()
        shared = createSharedWorld()
        system = setupCharacterEntities(scene, shared)
    })

    it.each([false, true])('同一步起步和攻击不丢失输入，并从移动后的挂点瞄准高处（冲刺 %s）', sprint => {
        const {id} = system.add(rangedSaveConfig('crossbow'), 0, 0, 0)
        system.markPlayer(id)
        const player = system.getPlayerCharacter()!
        system.setPlayerMove(1, 0, false, 0, 1, false, 0, sprint)
        system.setPlayerAttack('light')
        const target = {x: -0.3, y: 1.9, z: 6}
        for (let i = 0; i < 60; i++) {
            player.state.combat.rangedTarget = target
            system.update(FIXED_TIME_STEP)
            const bullet = findBulletBody(shared)
            if (!bullet) continue
            const pos = bullet.translation(), v = bullet.linvel()
            const time = (target.z - pos.z) / v.z
            expect(time).toBeGreaterThan(0)
            expect(pos.x + v.x * time).toBeCloseTo(target.x, 3)
            expect(pos.y + v.y * time).toBeCloseTo(target.y, 1)
            return
        }
        throw new Error('移动攻击未生成弩矢')
    })

    it('玩家远程攻击期间转向瞄准方向（相机前方 +X → 朝向 90°）', () => {
        const {id} = system.add(rangedSaveConfig('longbow'), 0, 0, 0)
        system.markPlayer(id)
        /* 相机前方 = +X，角色初始朝向 = +Z */
        system.setPlayerMove(0, 0, false, 1, 0)
        system.setPlayerAttack('light')

        for (let i = 0; i < 30; i++) system.update(FIXED_TIME_STEP)

        expect(system.getFacing(id)).toBeGreaterThan(85)
        expect(system.getFacing(id)).toBeLessThanOrEqual(90)
    })

    it('玩家弹道严格跟随瞄准方向：背身（面朝 180°）瞄准 +Z 时仍飞向 +Z', () => {
        const {id} = system.add(rangedSaveConfig('throwing_dart'), 0, 0, 0)
        system.markPlayer(id)
        /* 角色背对 +Z（面朝 180°），相机瞄准 +Z */
        system.setFacing(id, 180)
        system.setPlayerMove(0, 0, false, 0, 1)
        system.setPlayerAttack('light')

        /* 新远程动作有前摇：推进到 draw 结束 / release 起始后才出弹；玩家弹道取瞄准方向 */
        let bullet: RAPIER.RigidBody | undefined
        for (let i = 0; i < 120 && bullet === undefined; i++) {
            system.update(FIXED_TIME_STEP)
            bullet = findBulletBody(shared)
        }
        expect(bullet).toBeDefined()
        const linvel = bullet!.linvel()
        expect(linvel.z).toBeGreaterThan(0)
        expect(Math.abs(linvel.z)).toBeGreaterThan(Math.abs(linvel.x))
    })

    it('玩家弹道不受武器姿态偏差影响：长弓瞄准 +X 时弹道严格 +X', () => {
        /* 长弓释放帧的武器骨骼水平朝向约为 96°（相对瞄准方向偏 ~6°），
         * 旧逻辑据此发射会偏轴；玩家弹道改为取瞄准方向后应严格 +X */
        const {id} = system.add(rangedSaveConfig('longbow'), 0, 0, 0)
        system.markPlayer(id)
        system.setPlayerMove(0, 0, false, 1, 0)
        system.setPlayerAttack('light')

        let bullet: RAPIER.RigidBody | undefined
        for (let i = 0; i < 90 && bullet === undefined; i++) {
            system.update(FIXED_TIME_STEP)
            bullet = findBulletBody(shared)
        }
        expect(bullet).toBeDefined()
        const linvel = bullet!.linvel()
        const angle = Math.atan2(linvel.x, linvel.z) * 180 / Math.PI
        expect(Math.abs(angle - 90)).toBeLessThan(1)
    })

    it('玩家蓄力：按住冻结不出弹并累积力度，松开后按蓄力缩放弹速', () => {
        const {id} = system.add(rangedSaveConfig('longbow'), 0, 0, 0)
        system.markPlayer(id)
        system.setPlayerMove(0, 0, false, 0, 1)
        system.beginPlayerAttackHold('light')

        /* 按住 1s：进入 attacking 并冻结在 aim，未发射 */
        for (let i = 0; i < 60; i++) system.update(FIXED_TIME_STEP)
        expect(findBulletBody(shared)).toBeUndefined()
        const player = system.getAll().find(c => c.state.identity.id === id)!
        expect(player.state.combat.attackHolding).toBe(true)
        expect(player.state.combat.attackCharge).toBeGreaterThan(0.8)

        /* 松开：推进到 release 并发射，满蓄力按 maxSpeedScale */
        system.endPlayerAttackHold('light', 1)
        for (let i = 0; i < 90 && findBulletBody(shared) === undefined; i++) system.update(FIXED_TIME_STEP)
        const bullet = findBulletBody(shared)
        expect(bullet).toBeDefined()
        const lv = bullet!.linvel()
        const bowPreset = findWeaponPreset('longbow')
        if (bowPreset === undefined || bowPreset.type !== 'ranged' || bowPreset.charge === undefined) throw new Error('longbow 未注册 / 无蓄力')
        const bow = bowPreset
        const maxSpeed = bow.projectileSpeed * bowPreset.charge.maxSpeedScale
        /* 蓄力接近满值：弹速显著高于未蓄力预设（20），且不超过满蓄力上限 */
        expect(Math.hypot(lv.x, lv.z)).toBeGreaterThan(bow.projectileSpeed * 1.5)
        expect(Math.hypot(lv.x, lv.z)).toBeLessThanOrEqual(maxSpeed + 0.01)
    })

    it('玩家蓄力后拖拽取消：不出弹并退出 attacking', () => {
        const {id} = system.add(rangedSaveConfig('longbow'), 0, 0, 0)
        system.markPlayer(id)
        system.setPlayerMove(0, 0, false, 0, 1)
        system.beginPlayerAttackHold('light')
        for (let i = 0; i < 30; i++) system.update(FIXED_TIME_STEP)
        expect(findBulletBody(shared)).toBeUndefined()

        system.cancelPlayerAttackHold('light')
        for (let i = 0; i < 30; i++) system.update(FIXED_TIME_STEP)

        expect(findBulletBody(shared)).toBeUndefined()
        const player = system.getAll().find(c => c.state.identity.id === id)!
        expect(player.state.combat.attackActive).toBe(false)
        expect(player.stateMachine.currentState).not.toBe('attacking')
    })

    const addObstacle = (z: number, height: number, halfDepth: number, x = 0, halfWidth = 10) => {
        const body = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, height / 2, z))
        shared.world.createCollider(RAPIER.ColliderDesc.cuboid(halfWidth, height / 2, halfDepth)
            .setCollisionGroups(shared.groundBody.collider(0).collisionGroups()), body)
        return body
    }

    const encounter = (weapon: string, distance: number, shooterY = 0, targetY = 0, moving = false) => {
        const {id} = system.add({...rangedSaveConfig(weapon), isPlayer: false, faction: 1, combatStrategy: 'tactical'},
            0, shooterY, 0)
        const target = system.add({...rangedSaveConfig('long_sword'), speed: 2, maxHealth: 100},
            moving ? -1 : 0, targetY, distance)
        system.markPlayer(target.id)
        system.setFacing(id, 0)
        system.setAIEnabled(true)
        system.activateAI()
        const step = createFixedStepStepper(shared, [system])
        const player = system.getPlayerCharacter()!
        const shooter = system.getAll().find(actor => actor.state.identity.id === id)!
        let tick = 0
        const result = {locked: false, fired: false, hit: false}
        const advance = () => {
            // 只在首次发现前固定观察方向，不让随机巡逻改变盲区。接敌后由 AI 自行转向。
            if (!result.locked) system.setFacing(id, 0)
            if (moving) system.setPlayerMove(1, 0, false, 1, 0)
            step(FIXED_TIME_STEP, tick++ * FIXED_TIME_STEP)
            if (system.combatTarget(id) === target.id) result.locked = true
            system.visitFlights(() => { result.fired = true })
            result.hit = player.state.combat.health < 100
        }
        return {shooter, result, advance}
    }

    describe.each(['longbow', 'crossbow', 'shotgun', 'staff', 'magic_wand', 'throwing_axe', 'grenade', 'molotov', 'throwing_dart'])(
        'AI 索敌与实战命中 %s', weapon => {
            it.each(['平地', '仰射', '俯射', '横移'])('%s发现敌人并打出有效伤害', mode => {
                const distance = 4.8
                const height = 1.18
                if (mode === '仰射') addObstacle(distance, height, 1.1)
                if (mode === '俯射') addObstacle(0, height, 1.1)
                const {result, advance} = encounter(weapon, distance,
                    mode === '俯射' ? height : 0, mode === '仰射' ? height : 0, mode === '横移')
                for (let i = 0; i < 135 && !result.hit; i++) advance()
                expect(result).toEqual({locked: true, fired: true, hit: true})
            })
        },
    )

    it('魔杖制导保持可见敌人，不被近处友军或墙后敌人引走', () => {
        addObstacle(1.2, 3, 0.48, -1.2, 0.48)
        const {result, advance} = encounter('magic_wand', 4.8)
        const actor = {...rangedSaveConfig('long_sword'), isPlayer: false}
        const ally = system.add({...actor, faction: 1}, 1.6, 0, 1)
        const hidden = system.add(actor, -2.4, 0, 2.4)
        system.setCharacterAIEnabled(ally.id, false)
        system.setCharacterAIEnabled(hidden.id, false)
        for (let i = 0; i < 90 && !result.hit; i++) advance()
        expect(result).toEqual({locked: true, fired: true, hit: true})
    })

    it.each([-4.8, 26])('不锁定背后或侦测范围外的目标（Z = %s）', distance => {
        const {result, advance} = encounter('crossbow', distance)
        for (let i = 0; i < 30; i++) advance()
        expect(result).toEqual({locked: false, fired: false, hit: false})
    })

    it('视线被墙遮挡不索敌，移除墙后重新发现，前摇中再次遮挡禁止释放', () => {
        const wall = addObstacle(2.4, 4, 0.15)
        const {shooter, result, advance} = encounter('longbow', 4.8)
        for (let i = 0; i < 12; i++) advance()
        expect(result.locked).toBe(false)
        shared.world.removeRigidBody(wall)
        for (let i = 0; i < 90 && !shooter.state.combat.attackActive; i++) advance()
        expect(result.locked).toBe(true)
        expect(shooter.state.combat.attackActive).toBe(true)
        addObstacle(2.4, 4, 0.15)
        for (let i = 0; i < 90; i++) advance()
        expect(result.fired).toBe(false)
        expect(result.hit).toBe(false)
    })

    it('弩手朝向与目标方位相差整圈时，近距离后撤仍可对准并发射', () => {
        const ai = system.add({
            ...rangedSaveConfig('crossbow'), isPlayer: false, faction: 1, combatStrategy: 'tactical',
        }, 0, 0, 0)
        const player = system.add(rangedSaveConfig('long_sword'), -2, 0, 0)
        system.markPlayer(player.id)
        system.setFacing(ai.id, 270)
        system.setAIEnabled(true)
        system.activateAI()
        const step = createFixedStepStepper(shared, [system])
        let bullet: RAPIER.RigidBody | undefined
        for (let i = 0; i < 180 && bullet === undefined; i++) {
            step(FIXED_TIME_STEP, i * FIXED_TIME_STEP)
            bullet = findBulletBody(shared)
        }
        expect(bullet?.linvel().x).toBeLessThan(0)
    })

    it('AI 弹道按目标横向移动给出提前量：弹道角明显大于直指目标当前位置', () => {
        /* AI 长弓在原点，玩家在 +Z 8m 并持续向 +X 移动：弹道应朝目标「将要到达」的位置偏转，
         * 而不是正对目标当前位置（后者是旧版按枪口姿态发射的近似结果）。 */
        const aiConfig: CharacterSaveConfig = {...rangedSaveConfig('longbow'), isPlayer: false, faction: 1}
        const ai = system.add(aiConfig, 0, 0, 0)
        const player = system.add({...rangedSaveConfig('longsword'), faction: 0}, 0, 0, 8)
        system.markPlayer(player.id)
        system.setAIEnabled(true)
        system.activateAI()

        let bullet: RAPIER.RigidBody | undefined
        for (let i = 0; i < 180 && bullet === undefined; i++) {
            system.setPlayerMove(1, 0, false, 1, 0)
            /* 与 main.ts 一致：先推进物理世界，再跑角色子系统 */
            shared.world.step(shared.eventQueue)
            shared.eventBus.drain()
            system.update(FIXED_TIME_STEP)
            bullet = findBulletBody(shared)
        }
        expect(bullet).toBeDefined()

        const aiEntity = system.getAll().find(c => c.state.identity.id === ai.id)!
        const aiPos = aiEntity.body.translation()
        const playerPos = system.getAll().find(c => c.state.identity.id === player.id)!.body.translation()
        const straightAngle = Math.atan2(playerPos.x - aiPos.x, playerPos.z - aiPos.z)
        const lv = bullet!.linvel()
        const shotAngle = Math.atan2(lv.x, lv.z)
        /* 目标向 +X 移动 → 弹道比直指当前位置再多偏出数度（提前量） */
        expect(shotAngle).toBeGreaterThan(straightAngle + 0.1)
    })
})
