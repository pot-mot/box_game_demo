import {afterEach, describe, expect, it, vi} from 'vitest'
import type RAPIER from '@dimforge/rapier3d-compat'
import {createWeaponRuntime} from '../../../character/weapon/weapon_runtime.ts'
import {createCombatComponent, setCombatOffhand} from '../../../character/combat/types.ts'
import {type CombatConfig, DEFAULT_COMBAT_CONFIGS} from '../../../character/ai_strategy/combat.ts'
import {DEFAULT_PEACE_CONFIGS} from '../../../character/ai_strategy/peace.ts'
import {DEFAULT_ORIGIN_CONFIGS} from '../../../character/ai_strategy/origin.ts'
import type {CombatSubStrategy} from '../../../character/ai_strategy/types.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import {createTestCharacterState} from '../../../character/state/test_state.ts'
import type {AIContext, AISetInput} from './types.ts'
import {createNavRunContext, processNav} from './nav/machine.ts'
import type {NavSenseOutput, NavSensor} from './nav/types.ts'
import {createAIMachine, notifyAIDamaged, updateAI} from './machine.ts'
import {updateCombatFSM} from './combat/machine.ts'
import {chaseHandler} from './combat/states/chase.ts'
import {attackHandler} from './combat/states/attack.ts'
import {approachHandler} from './combat/states/approach.ts'
import {volleyHandler} from './combat/states/volley.ts'
import {kiteHandler} from './combat/states/kite.ts'
import {fleeHandler} from './combat/states/flee.ts'
import {aimAndFireAt, leadAimDirection} from './combat/aim.ts'
import {COMBAT_SHOT_INTERVAL, KITE_RETREAT_WINDOW} from './constants.ts'

/** 构造最低限度 CharacterEntity */
const makeChar = (
    id: number,
    x: number, z: number,
    faction: number,
    skillType: 'melee' | 'ranged',
    overrides?: {
        y?: number
        cooldownTimer?: number
        isDead?: boolean
        attackActive?: boolean
        linvel?: {x: number; y: number; z: number}
    },
    combatStrategy: CombatSubStrategy = 'tactical',
    offhandWeaponId?: string,
): CharacterEntity => {
    /* 武器运行时替代原技能槽夹具：近战取长剑、远程取长弓（与旧预设数值一致） */
    const weaponRuntime = createWeaponRuntime(skillType === 'melee' ? 'long_sword' : 'longbow')
    /* 旧 cooldownTimer 覆写语义 = 轻击起手段冷却剩余（0 = 就绪） */
    const combat = createCombatComponent(weaponRuntime, faction, (a: number, b: number) => a !== b, {tendencyId: 'hostileExceptSelf'}, 15)
    if (offhandWeaponId !== undefined) setCombatOffhand(combat, createWeaponRuntime(offhandWeaponId))
    const entryCooldown = overrides?.cooldownTimer ?? 0
    if (entryCooldown > 0) {
        combat.segmentCooldowns.set(weaponRuntime.attacks.chains.light.entries[0].segmentId, entryCooldown)
    }
    combat.attackActive = overrides?.attackActive ?? false
    combat.isDead = overrides?.isDead ?? false

    const state = createTestCharacterState({
        id,
        config: {speed: 0, jumpHeight: 0, scale: 1},
        combat,
        rowText: '',
    })
    state.physics.isOnGround = true
    state.ai.combatStrategy = combatStrategy
    return {
        state,
        body: {
            translation: () => ({x, y: overrides?.y ?? 0, z}),
            linvel: () => overrides?.linvel ?? {x: 0, y: 0, z: 0},
        } as unknown as CharacterEntity['body'],
        mainCollider: undefined as unknown as RAPIER.Collider,
        mesh: null!, wireframe: undefined, appearanceGroup: null!,
        colliders: [],
        stateMachine: null!,
    }
}

const makeCtx = (combatStrategy: CombatSubStrategy = 'tactical', targetId?: number): AIContext => {
    const combatConfig = DEFAULT_COMBAT_CONFIGS[combatStrategy] as CombatConfig
    return {
        characterId: 0,
        spawnPoint: {x: 0, y: 0, z: 0},
        origin: {x: 0, y: 0, z: 0},
        originStrategy: 'resident',
        originConfig: DEFAULT_ORIGIN_CONFIGS.resident,
        originTimer: 0,
        losChecker: null,
        nav: createNavRunContext(true),
        navSensor: null,
        activeFsm: 'combat',
        perceptionTimer: 0,
        combatTargetVisible: targetId !== undefined,
        stallTimer: 0,
        stallAnchorX: 0,
        stallAnchorZ: 0,
        combatReentryTimer: 0,
        combatStallRetries: 0,
        combatDetourX: 0,
        combatDetourZ: 0,
        combatDetourTimer: 0,
        combatState: 'chase',
        combatStateTime: 0,
        combatTargetId: targetId,
        combatStrafeDir: 0,
        combatStrafeTimer: 0,
        combatFleeDir: {x: 0, z: 0},
        combatKiteMinDist: -1,
        combatBurstAttackCount: 0,
        combatStrategy,
        combatConfig,
        combatRetargetTimer: 0,
        combatShotTimer: 0,
        combatAimActive: false,
        combatBlockTimer: 0,
        combatBlockCooldownTimer: 0,
        peaceState: 'patrol',
        peaceStateTime: 0,
        peaceConfig: DEFAULT_PEACE_CONFIGS.patrol,
        waypoint: {x: 0, y: 0, z: 0},
        waitTimer: 0,
        buildTimer: 0,
    }
}

// ── 战斗 FSM 单元测试 ──

describe('AI 状态转换 — chase (近战)', () => {
    it.each([
        ['melee', 1, true], ['melee', 3, false], ['ranged', 5, false],
    ] as const)('追逐中 %s 在距离 %i 时按攻击范围和类型判定', (kind, distance, expected) => {
        const char = makeChar(1, 0, 0, 0, kind)
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'chase'
        const enemies = [makeChar(2, distance, 0, 1, kind)]
        const guard = chaseHandler.transitions.find(t => t.to === 'attack')!
        expect(guard.guard(ctx, char, enemies)).toBe(expected)
    })

    it('超出脱战阈值（侦测范围 × 滞回系数）回到 inactive', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'chase'
        /* 长剑 detRange=8，脱战阈值 16：17m 超出 */
        const enemies = [makeChar(2, 17, 0, 1, 'melee')]
        const allInactive = chaseHandler.transitions.filter(t => t.to === 'inactive')
        const guard = allInactive[allInactive.length - 1]
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('超出侦测范围但未达脱战阈值 → 保持战斗（距离滞回，受击仇恨目标超距时不闪退）', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'chase'
        /* 12m：在 detRange(8)〜脱战阈值(16) 之间 */
        const enemies = [makeChar(2, 12, 0, 1, 'melee')]
        const allInactive = chaseHandler.transitions.filter(t => t.to === 'inactive')
        const guard = allInactive[allInactive.length - 1]
        expect(guard.guard(ctx, char, enemies)).toBe(false)
    })

    it('追逐超时回到 inactive', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'chase'
        ctx.combatStateTime = 11
        const enemies = [makeChar(2, 3, 0, 1, 'melee')]
        const guard = chaseHandler.transitions.find(t => t.to === 'inactive')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })
})

describe('AI 状态转换 — chase (aggressive)', () => {
    it('aggressive 远程在攻击距离内进入攻击', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged', {cooldownTimer: 0}, 'aggressive')
        const ctx = makeCtx('aggressive', 2)
        ctx.combatState = 'chase'
        const enemies = [makeChar(2, 5, 0, 1, 'ranged')]
        const guard = chaseHandler.transitions.find(t => t.to === 'attack')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })
})

describe('AI 状态转换 — chase (远程)', () => {
    it('进入逼近状态', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged', {cooldownTimer: 0})
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'chase'
        const enemies = [makeChar(2, 8, 0, 1, 'ranged')]
        const guard = chaseHandler.transitions.find(t => t.to === 'approach')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })
})

describe('AI 状态转换 — approach', () => {
    it('进入扫射状态', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged', {cooldownTimer: 0})
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'approach'
        const enemies = [makeChar(2, 5, 0, 1, 'ranged')]
        const guard = approachHandler.transitions.find(t => t.to === 'volley')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('目标拉远回到追逐', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'approach'
        const enemies = [makeChar(2, 12, 0, 1, 'ranged')]
        const allChase = approachHandler.transitions.filter(t => t.to === 'chase')
        const guard = allChase[allChase.length - 1]
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('超出侦测范围回到 inactive', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'approach'
        const enemies = [makeChar(2, 45, 0, 1, 'ranged')]
        const guard = approachHandler.transitions.find(t => t.to === 'inactive')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('逼近超时回到追逐', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'approach'
        ctx.combatStateTime = 5
        const enemies = [makeChar(2, 5, 0, 1, 'ranged')]
        const guard = approachHandler.transitions.find(t => t.to === 'chase')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })
})

describe('AI 状态转换 — approach (aggressive)', () => {
    it('aggressive 进入攻击而非扫射', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged', {cooldownTimer: 0}, 'aggressive')
        const ctx = makeCtx('aggressive', 2)
        ctx.combatState = 'approach'
        const enemies = [makeChar(2, 8, 0, 1, 'ranged')]
        const guard = approachHandler.transitions.find(t => t.to === 'attack')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })
})

describe('AI 状态转换 — volley', () => {
    it('进入后撤状态', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'volley'
        const enemies = [makeChar(2, 2, 0, 1, 'ranged')]
        const guard = volleyHandler.transitions.find(t => t.to === 'kite')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('目标拉远回到逼近', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'volley'
        const enemies = [makeChar(2, 12, 0, 1, 'ranged')]
        const guard = volleyHandler.transitions.find(t => t.to === 'approach')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('扫射超时回到追逐', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'volley'
        ctx.combatStateTime = 9
        const enemies = [makeChar(2, 6, 0, 1, 'ranged')]
        const guard = volleyHandler.transitions.find(t => t.to === 'chase')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })
})

describe('AI 状态转换 — kite', () => {
    it('退回安全距离回到扫射', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'kite'
        const enemies = [makeChar(2, 8, 0, 1, 'ranged')]
        const guard = kiteHandler.transitions.find(t => t.to === 'volley')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('后退超时、未拉开距离且目标在射程外 → 回到追逐', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'kite'
        ctx.combatStateTime = 4
        const enemies = [makeChar(2, 12, 0, 1, 'ranged')]
        const guard = kiteHandler.transitions.find(t => t.to === 'chase')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('后退超时、未拉开距离且目标在射程内 → 回头攻击（无法风筝时不再空耗）', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'kite'
        ctx.combatStateTime = 4
        ctx.combatKiteMinDist = 5
        const enemies = [makeChar(2, 5, 0, 1, 'ranged')]
        const guard = kiteHandler.transitions.find(t => t.to === 'attack')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('后退超时但仍在有效拉开距离 → 超时不打断风筝', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'kite'
        ctx.combatStateTime = 4
        /* 最近接近点为 3m，当前 4m：已拉开 1m ≥ 进度阈值 */
        ctx.combatKiteMinDist = 3
        const enemies = [makeChar(2, 4, 0, 1, 'ranged')]
        const toAttack = kiteHandler.transitions.find(t => t.to === 'attack')!
        const toChase = kiteHandler.transitions.find(t => t.to === 'chase')!
        expect(toAttack.guard(ctx, char, enemies)).toBe(false)
        expect(toChase.guard(ctx, char, enemies)).toBe(false)
    })
})

describe('AI 状态转换 — attack (近战)', () => {
    it('超出攻击距离回到追逐', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'attack'
        const enemies = [makeChar(2, 3, 0, 1, 'melee')]
        const allChase = attackHandler.transitions.filter(t => t.to === 'chase')
        const guard = allChase[allChase.length - 1]
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('超出侦测范围回到 inactive', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'attack'
        const enemies = [makeChar(2, 17, 0, 1, 'melee')]
        const guard = attackHandler.transitions.find(t => t.to === 'inactive')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('攻击超时回到追逐', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'attack'
        ctx.combatStateTime = 4
        const enemies = [makeChar(2, 1, 0, 1, 'melee')]
        const guard = attackHandler.transitions.find(t => t.to === 'chase')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })
})

describe('AI 状态转换 — attack (cowardly)', () => {
    it('cowardly 攻击后逃跑', () => {
        const char = makeChar(1, 0, 0, 0, 'melee', undefined, 'cowardly')
        const ctx = makeCtx('cowardly', 2)
        ctx.combatState = 'attack'
        ctx.combatStateTime = 2
        const enemies = [makeChar(2, 1, 0, 1, 'melee')]
        const guard = attackHandler.transitions.find(t => t.to === 'flee')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })
})

describe('AI 状态转换 — flee', () => {
    it('逃跑超时且有目标 → 进入攻击', () => {
        const char = makeChar(1, 0, 0, 0, 'melee', undefined, 'cowardly')
        const ctx = makeCtx('cowardly', undefined)
        ctx.combatState = 'flee'
        ctx.combatStateTime = 3
        const enemies = [makeChar(2, 3, 0, 1, 'melee')]
        const guard = fleeHandler.transitions.find(t => t.to === 'attack')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
        expect(ctx.combatTargetId).toBe(2)
        expect(ctx.combatBurstAttackCount).toBe(1)
    })

    it('逃跑超时且无目标 → inactive', () => {
        const char = makeChar(1, 0, 0, 0, 'melee', undefined, 'cowardly')
        const ctx = makeCtx('cowardly', undefined)
        ctx.combatState = 'flee'
        ctx.combatStateTime = 3
        /* 目标需超出脱战滞回范围（detectionRange × 2 = 16）才算「无目标」 */
        const enemies = [makeChar(2, 17, 0, 1, 'melee')]
        const guard = fleeHandler.transitions.find(t => t.to === 'inactive')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('没有敌人在侦测范围内 → inactive', () => {
        const char = makeChar(1, 0, 0, 0, 'melee', undefined, 'cowardly')
        const ctx = makeCtx('cowardly', undefined)
        ctx.combatState = 'flee'
        ctx.combatStateTime = 1
        const allInactive = fleeHandler.transitions.filter(t => t.to === 'inactive')
        const guard = allInactive[allInactive.length - 1]
        expect(guard.guard(ctx, char, [])).toBe(true)
    })

    it('目标仍在脱战滞回范围内（detRange..detRange×2）→ 不退出、不还击（避免边界逐帧抖动）', () => {
        /* 长剑 detectionRange = 8，滞回阈值 = 16；目标在 12 → 既不退出也不回头攻击 */
        const char = makeChar(1, 0, 0, 0, 'melee', undefined, 'cowardly')
        const ctx = makeCtx('cowardly', undefined)
        ctx.combatState = 'flee'
        ctx.combatStateTime = 1
        const enemies = [makeChar(2, 12, 0, 1, 'melee')]
        for (const g of fleeHandler.transitions.filter(t => t.to === 'inactive')) {
            expect(g.guard(ctx, char, enemies)).toBe(false)
        }
        const attack = fleeHandler.transitions.find(t => t.to === 'attack')!
        expect(attack.guard(ctx, char, enemies)).toBe(false)
    })

    it('目标超出脱战滞回范围（> detRange×2）→ inactive', () => {
        const char = makeChar(1, 0, 0, 0, 'melee', undefined, 'cowardly')
        const ctx = makeCtx('cowardly', undefined)
        ctx.combatState = 'flee'
        ctx.combatStateTime = 1
        const allInactive = fleeHandler.transitions.filter(t => t.to === 'inactive')
        const guard = allInactive[allInactive.length - 1]
        expect(guard.guard(ctx, char, [makeChar(2, 17, 0, 1, 'melee')])).toBe(true)
    })
})

describe('AI 顶层调度器', () => {
    it('无敌人时运行和平 FSM', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        ctx.activeFsm = 'peace'
        const inputs: Array<{dx: number; dz: number; attack: boolean}> = []
        updateAI(0.016, ctx, char, [], (dx, dz, attack) => inputs.push({dx, dz, attack}))
        expect(ctx.activeFsm).toBe('peace')
    })

    it('发现敌人时切换到 combat', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        ctx.activeFsm = 'peace'
        const enemies = [makeChar(2, 3, 0, 1, 'melee')]
        updateAI(0.016, ctx, char, enemies, () => {})
        expect(ctx.activeFsm).toBe('combat')
    })

    it('cowardly 发现敌人直接进 flee', () => {
        const char = makeChar(1, 0, 0, 0, 'melee', undefined, 'cowardly')
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'cowardly')
        ctx.activeFsm = 'peace'
        const enemies = [makeChar(2, 3, 0, 1, 'melee')]
        updateAI(0.016, ctx, char, enemies, () => {})
        expect(ctx.activeFsm).toBe('combat')
        expect(ctx.combatState).toBe('flee')
    })

    it('持盾 AI 面对连续出手的敌人仍保留出手窗口（反应式举盾为限时窗口 + 冷却）', () => {
        /* 敌人持续 attackActive；若无窗口/冷却，blocking（优先级高于 attacking）会让 AI 永不挥砍 */
        const self = makeChar(1, 0, 0, 0, 'melee', undefined, 'tactical', 'shield_small')
        const enemy = makeChar(2, 0, 1, 1, 'melee')
        enemy.state.combat.attackActive = true
        enemy.state.combat.attackDirX = 0
        enemy.state.combat.attackDirZ = -1
        const ctx = createAIMachine(self, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        let blockFrames = 0
        let attackWindows = 0
        for (let i = 0; i < 600; i++) {
            let attack = false
            let block = false
            updateAI(1 / 60, ctx, self, [self, enemy], (_dx, _dz, a, _adx, _adz, b) => {
                attack = a
                block = b ?? false
            })
            if (block) blockFrames++
            /* 攻击意图成立且未举盾 = 底层的出手窗口（blocking 不会抢走该帧） */
            if (attack && !block) attackWindows++
            if (blockFrames && attackWindows) break
        }
        expect(blockFrames).toBeGreaterThan(0)
        expect(attackWindows).toBeGreaterThan(0)
    })
})

describe('AI 攻击检测箱（attackDetectChecker）', () => {
    it('chase→attack：checker 判定未命中时不出招（即使在圆形距离内）', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'chase'
        ctx.attackDetectChecker = () => false
        const enemies = [makeChar(2, 1.0, 0, 1, 'melee')]
        const guard = chaseHandler.transitions.find(t => t.to === 'attack')!
        expect(guard.guard(ctx, char, enemies)).toBe(false)
    })

    it('chase→attack：checker 判定命中才进攻击（即使超出圆形距离）', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'chase'
        ctx.attackDetectChecker = () => true
        const enemies = [makeChar(2, 3, 0, 1, 'melee')]
        const guard = chaseHandler.transitions.find(t => t.to === 'attack')!
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('chase update：近战进入攻击检测箱后停止移动（冷却期也不顶向目标）', () => {
        const char = makeChar(1, 0, 0, 0, 'melee', {cooldownTimer: 1})
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'chase'
        ctx.attackDetectChecker = () => true
        const enemy = makeChar(2, 1, 0, 1, 'melee')
        let captured: {dx: number; dz: number; attack: boolean} | undefined
        chaseHandler.update(0.016, ctx, char, [char, enemy], (dx, dz, attack) => {
            captured = {dx, dz, attack}
        })
        expect(captured).toEqual({dx: 0, dz: 0, attack: false})
    })

    it('近战从实际收招开始停顿，耗尽后等到角色配置的恢复比例才再出招', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const enemy = makeChar(2, 0, 1, 1, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'attack'
        ctx.attackDetectChecker = () => true
        const {ai, stamina, combat} = char.state
        ai.aiMeleePause = 0.25
        ai.aiResumeRatio = 0.65
        const attackIntent = (dt: number): boolean | undefined => {
            let result: boolean | undefined
            updateAI(dt, ctx, char, [char, enemy], (_x, _z, attack) => { result = attack })
            return result
        }
        expect(attackIntent(0.01)).toBe(true)
        combat.attackActive = true
        attackIntent(0.5)
        combat.attackActive = false
        expect(attackIntent(0.125)).toBe(false)
        expect(attackIntent(0.125)).toBe(true)
        stamina.current = 1
        expect(attackIntent(0.01)).toBe(true)
        stamina.current = 0
        expect(attackIntent(0.01)).toBe(false)
        stamina.current = stamina.max * 0.5
        expect(attackIntent(0.01)).toBe(false)
        stamina.current = stamina.max * ai.aiResumeRatio
        expect(attackIntent(0.01)).toBe(true)
    })

    it('attack update：近战原地出招，只把目标方向作为攻击意图', () => {
        const char = makeChar(1, 0, 0, 0, 'melee', {attackActive: true})
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'attack'
        ctx.attackDetectChecker = () => true
        const enemy = makeChar(2, 1, 0, 1, 'melee')
        let captured: {dx: number; dz: number; attack: boolean; attackDX?: number; attackDZ?: number} | undefined
        attackHandler.update(0.016, ctx, char, [char, enemy], (dx, dz, attack, attackDX, attackDZ) => {
            captured = {dx, dz, attack, attackDX, attackDZ}
        })
        expect(captured?.dx).toBe(0)
        expect(captured?.dz).toBe(0)
        expect(captured?.attack).toBe(true)
        expect(captured?.attackDX).toBeCloseTo(1, 6)
        expect(captured?.attackDZ).toBeCloseTo(0, 6)
    })

    it('attack update：checker 命中才发攻击输入', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'attack'
        const enemies = [makeChar(2, 1.0, 0, 1, 'melee')]

        const captured: {dx: number; dz: number; attack: boolean}[] = []
        const capture = (dx: number, dz: number, attack: boolean): void => {
            captured.push({dx, dz, attack})
        }

        ctx.attackDetectChecker = () => true
        attackHandler.update(0.016, ctx, char, enemies, capture)
        expect(captured.pop()?.attack).toBe(true)

        ctx.attackDetectChecker = () => false
        attackHandler.update(0.016, ctx, char, enemies, capture)
        expect(captured.pop()?.attack).toBe(false)
    })

    it('attack→chase：checker 判定出箱则回追击', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'attack'
        ctx.attackDetectChecker = () => false
        /* 目标在侦测范围内但出了攻击检测箱 */
        const enemies = [makeChar(2, 1.0, 0, 1, 'melee')]
        const allChase = attackHandler.transitions.filter(t => t.to === 'chase')
        const guard = allChase[allChase.length - 1]
        expect(guard.guard(ctx, char, enemies)).toBe(true)
    })

    it('checker 缺失时回退圆形距离判定', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'chase'
        const inRange = [makeChar(2, 1.0, 0, 1, 'melee')]
        const outRange = [makeChar(2, 3, 0, 1, 'melee')]
        const guard = chaseHandler.transitions.find(t => t.to === 'attack')!
        expect(guard.guard(ctx, char, inRange)).toBe(true)
        expect(guard.guard(ctx, char, outRange)).toBe(false)
    })
})

describe('AI 远程瞄准门控', () => {
    it.each([[Math.PI, false], [0, true]] as const)('远程攻击按朝向 %f 判断是否对准目标', (yaw, expected) => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'attack'
        ctx.getFacingAngle = () => yaw
        const enemies = [makeChar(2, 0, 5, 1, 'ranged')]
        let fired: boolean | undefined
        attackHandler.update(0.016, ctx, char, enemies, (_dx, _dz, attack) => { fired = attack })
        expect(fired).toBe(expected)
    })

    it('近战不受瞄准门控影响（朝向未注入时视为已对准）', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'attack'
        const enemies = [makeChar(2, 0, 1, 1, 'melee')]
        const captured: Array<{dx: number; dz: number; attack: boolean}> = []
        attackHandler.update(0.016, ctx, char, enemies, (dx, dz, attack) => captured.push({dx, dz, attack}))
        expect(captured.pop()?.attack).toBe(true)
    })
})

describe('远程 AI 弹道提前量（leadAimDirection）', () => {
    const out = {x: 0, z: 0}

    it('静止目标：瞄准方向直指目标', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const target = makeChar(2, 0, 8, 1, 'ranged')
        leadAimDirection(char, target, 20, 0, out)
        expect(out.x).toBeCloseTo(0, 5)
        expect(out.z).toBeCloseTo(1, 5)
    })

    it('横向移动目标：按目标速度与飞行时间给出提前量', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        /* 目标在 +Z 8m，向 +X 以 4m/s 移动；弹速 20 → 飞行 0.4s → 提前 1.6m */
        const target = makeChar(2, 0, 8, 1, 'ranged', {linvel: {x: 4, y: 0, z: 0}})
        leadAimDirection(char, target, 20, 0, out)
        expect(out.x).toBeGreaterThan(0)
        expect(out.z).toBeGreaterThan(0)
        expect(out.x / out.z).toBeCloseTo(1.6 / 8, 5)
    })

    it('抛掷角计入水平弹速：水平弹速越低，提前量越大', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const target = makeChar(2, 0, 10, 1, 'ranged', {linvel: {x: 4, y: 0, z: 0}})
        const flat = {x: 0, z: 0}
        const arc = {x: 0, z: 0}
        leadAimDirection(char, target, 10, 0, flat)
        leadAimDirection(char, target, 10, Math.PI / 3, arc)
        expect(arc.x / arc.z).toBeGreaterThan(flat.x / flat.z)
    })

    it('与目标重合：退化为 +Z 方向，不产生 NaN', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const target = makeChar(2, 0, 0, 1, 'ranged', {linvel: {x: 3, y: 0, z: 0}})
        leadAimDirection(char, target, 20, 0, out)
        expect(out).toEqual({x: 0, z: 1})
    })
})

describe('flee 逃跑 / 回身射击交替', () => {
    it('按战斗目标（与朝向锁定一致）判定瞄准并回身射击，而非背后最近的敌人', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged', undefined, 'cowardly')
        const ctx = makeCtx('cowardly', 2)
        ctx.activeFsm = 'combat'
        ctx.combatState = 'flee'
        ctx.combatStateTime = 1.6
        /* 朝向 +Z：战斗目标在正前方，另有一个更近的敌人在背后 */
        ctx.getFacingAngle = () => 0
        ctx.combatShotTimer = 0
        const aimTarget = makeChar(2, 0, 4, 1, 'ranged')
        const nearestBehind = makeChar(3, 0, -1, 1, 'ranged')
        const all = [char, aimTarget, nearestBehind]

        let captured: {dx: number; dz: number; attack: boolean; attackDX?: number; attackDZ?: number} | undefined
        fleeHandler.update(0.016, ctx, char, all, (dx, dz, attack, attackDX, attackDZ) => {
            captured = {dx, dz, attack, attackDX, attackDZ}
        })

        expect(captured?.attack).toBe(true)
        /* 射击方向指向战斗目标（+Z），而不是背后最近的敌人（-Z） */
        expect(captured?.attackDX).toBeCloseTo(0, 5)
        expect(captured?.attackDZ).toBeCloseTo(1, 5)
        expect(ctx.combatAimActive).toBe(true)
        expect(ctx.combatShotTimer).toBeCloseTo(COMBAT_SHOT_INTERVAL, 5)
    })

    it('射击后进入逃跑相位：开火节流未到点则不开火并输出逃跑移动（面朝移动方向）', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged', undefined, 'cowardly')
        const ctx = makeCtx('cowardly', 2)
        ctx.activeFsm = 'combat'
        ctx.combatState = 'flee'
        ctx.combatStateTime = 1.6
        ctx.getFacingAngle = () => 0
        /* 上一发刚开火：开火节流未到点 */
        ctx.combatShotTimer = COMBAT_SHOT_INTERVAL
        const aimTarget = makeChar(2, 0, 4, 1, 'ranged')
        const all = [char, aimTarget]

        let captured: {dx: number; dz: number; attack: boolean} | undefined
        fleeHandler.update(0.016, ctx, char, all, (dx, dz, attack) => {
            captured = {dx, dz, attack}
        })

        expect(captured?.attack).toBe(false)
        /* 逃跑方向 = 远离最近敌人（目标在 +Z → 逃向 -Z） */
        expect(captured?.dz).toBeLessThan(0)
        /* 逃跑相位不锁定朝向：面朝移动方向 */
        expect(ctx.combatAimActive).toBe(false)
    })

    it('战斗期计时到点后全向重选目标：绕到背后的更近敌人会被重新选中', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.activeFsm = 'combat'
        ctx.combatState = 'attack'
        /* 面朝 +Z：战斗目标（前方较远）在视锥内，另一敌人（背后更近）在盲区 */
        ctx.getFacingAngle = () => 0
        const front = makeChar(2, 0, 6, 1, 'ranged')
        const behind = makeChar(3, 0, -2, 1, 'ranged')
        const all = [char, front, behind]

        ctx.combatRetargetTimer = 0.05
        updateAI(0.016, ctx, char, all, () => {})
        expect(ctx.combatTargetId).toBe(2)

        for (let i = 0; i < 5; i++) updateAI(0.016, ctx, char, all, () => {})
        expect(ctx.combatTargetId).toBe(3)
    })
})

describe('远程回身射击流程（站定转身 → 开火）', () => {
    it('aimAndFireAt：未对准时站定转身（combatAimActive=true），对准后原地开火', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        const target = makeChar(2, 0, 5, 1, 'ranged')
        const captured: Array<{dx: number; dz: number; attack: boolean; attackDX?: number; attackDZ?: number}> = []
        const setInput: AISetInput = (dx, dz, attack, attackDX, attackDZ) => {
            captured.push({dx, dz, attack, attackDX, attackDZ})
        }

        ctx.getFacingAngle = () => Math.PI
        expect(aimAndFireAt(ctx, char, target, setInput)).toBe('aiming')
        expect(ctx.combatAimActive).toBe(true)
        expect(captured.pop()).toMatchObject({dx: 0, dz: 0, attack: false})

        ctx.getFacingAngle = () => 0
        expect(aimAndFireAt(ctx, char, target, setInput)).toBe('firing')
        expect(captured.pop()).toMatchObject({dx: 0, dz: 0, attack: true, attackDX: 0, attackDZ: 1})
    })

    it('kite：开火节流未到点（或目标在射程外）时面朝移动方向后撤，不锁朝向', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'kite'
        const target = makeChar(2, 0, 20, 1, 'ranged')
        let captured: {dx: number; dz: number; attack: boolean} | undefined
        kiteHandler.update(0.016, ctx, char, [char, target], (dx, dz, attack) => { captured = {dx, dz, attack} })
        expect(captured?.attack).toBe(false)
        expect(captured?.dz).toBeLessThan(0)
        expect(ctx.combatAimActive).toBe(false)
    })

    it('kite：射程内且节流到点但未对准时边后撤边转身（不清零移动），对准后边后撤边开火', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged')
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'kite'
        ctx.combatShotTimer = 0
        const target = makeChar(2, 0, 5, 1, 'ranged')
        let captured: {dx: number; dz: number; attack: boolean; attackDZ?: number} | undefined
        const setInput: AISetInput = (dx, dz, attack, _attackDX, attackDZ) => { captured = {dx, dz, attack, attackDZ} }

        ctx.getFacingAngle = () => Math.PI
        kiteHandler.update(0.016, ctx, char, [char, target], setInput)
        /* 未对准：仍远离目标（-Z）后撤，不停下 */
        expect(captured).toMatchObject({attack: false})
        expect(captured!.dz).toBeLessThan(0)
        expect(ctx.combatAimActive).toBe(true)

        ctx.getFacingAngle = () => 0
        kiteHandler.update(0.016, ctx, char, [char, target], setInput)
        /* 对准：沿后撤方向移动的同时开火，弹道指向目标 */
        expect(captured).toMatchObject({attack: true, attackDZ: 1})
        expect(captured!.dz).toBeLessThan(0)
        expect(ctx.combatShotTimer).toBeCloseTo(COMBAT_SHOT_INTERVAL, 5)
    })

    it('kite：射击动作期间继续后撤，并保证动作结束后仍有整速后撤窗口', () => {
        const char = makeChar(1, 0, 0, 0, 'ranged', {attackActive: true})
        const ctx = makeCtx('tactical', 2)
        ctx.combatState = 'kite'
        ctx.combatShotTimer = 0
        const target = makeChar(2, 0, 5, 1, 'ranged')
        let captured: {dx: number; dz: number; attack: boolean; sprint?: boolean} | undefined
        const setInput: AISetInput = (dx, dz, attack, _attackDX, _attackDZ, _block, sprint) => { captured = {dx, dz, attack, sprint} }

        kiteHandler.update(0.016, ctx, char, [char, target], setInput)
        /* 射击动作不再原地站定：继续远离目标 */
        expect(captured!.attack).toBe(false)
        expect(captured!.dz).toBeLessThan(0)
        expect(ctx.combatAimActive).toBe(true)
        /* 动作结束后至少保留 KITE_RETREAT_WINDOW 秒整速（跑步）后撤 */
        expect(ctx.combatShotTimer).toBeGreaterThanOrEqual(KITE_RETREAT_WINDOW)
        expect(captured!.sprint).toBe(true)
    })
})

describe('AI direct vision gate', () => {
    const run = (x: number, z: number, facing: number, visible: boolean, y = 0): 'combat' | 'peace' => {
        const self = makeChar(1, 0, 0, 0, 'melee')
        const ctx = createAIMachine(self, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        ctx.getFacingAngle = () => facing
        const target = makeChar(2, x, z, 1, 'melee', {y})
        if (!visible) ctx.losChecker = {hasLOS: () => false, collectBlockers: () => {}, hasLOSPrepared: () => false}
        updateAI(0.016, ctx, self, [self, target], () => {})
        return ctx.activeFsm
    }

    it('包含球形侦测边界与后方盲区边界，盲区随角色朝向旋转', () => {
        expect(run(0, 8, 0, true)).toBe('combat')
        expect(run(0, 8.01, 0, true)).toBe('peace')
        expect(run(5.656854, -5.656854, 0, true)).toBe('combat')
        expect(run(0, -3, 0, true)).toBe('peace')
        expect(run(3, 0, -Math.PI / 2, true)).toBe('peace')
    })

    it('可发现头顶与脚下的目标，斜后方目标按空间夹角进入或离开盲区', () => {
        for (const sign of [-1, 1]) {
            expect(run(0, 0, 0, true, sign * 8)).toBe('combat')
            expect(run(0, -3, 0, true, sign * 2.9)).toBe('peace')
            expect(run(0, -3, 0, true, sign * 3)).toBe('combat')
            expect(run(0, -3, 0, true, sign * 3.1)).toBe('combat')
            expect(run(0, 7, 0, true, sign * 5)).toBe('peace')
        }
    })

    it('目标升高时维持视线，超出球形脱战范围后全向重选也无法恢复', () => {
        const self = makeChar(1, 0, 0, 0, 'melee')
        const position = {y: 0}
        const target = makeChar(2, 0, 2, 1, 'melee', position)
        const ctx = createAIMachine(self, 0, 0, 0)
        const tick = () => updateAI(0.1, ctx, self, [self, target], () => {})
        tick()
        expect(ctx.combatTargetVisible).toBe(true)
        position.y = 5
        ctx.combatRetargetTimer = 0
        tick()
        expect(ctx.combatTargetVisible).toBe(true)
        expect(self.state.ai.lastSeenTarget.y).toBe(5)
        position.y = 12
        ctx.combatRetargetTimer = 0
        tick()
        expect(ctx.combatTargetId).toBeUndefined()
    })

    it('遮挡仍会挡住前方和正上方的目标', () => {
        expect(run(0, 3, 0, false)).toBe('peace')
        expect(run(0, 0, 0, false, 3)).toBe('peace')
    })
})
describe('AI lost-sight memory', () => {
    it('investigates the saved position without following a hidden target', () => {
        const self = makeChar(1, 0, 0, 0, 'melee')
        const target = makeChar(2, 3, 0, 1, 'melee')
        const targetPos = {x: 3, y: 0, z: 0}
        target.body = {translation: () => targetPos, linvel: () => ({x: 0, y: 0, z: 0})} as unknown as CharacterEntity['body']
        const ctx = createAIMachine(self, 0, 0, 0, {
            hasLOS: () => false,
            collectBlockers: () => {},
            hasLOSPrepared: () => false,
        }, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        notifyAIDamaged(ctx, self, [self, target], target.state.identity.id)
        targetPos.x = 0
        targetPos.z = 9
        let moveX = 0
        let moveZ = 0
        updateAI(0.1, ctx, self, [self, target], (dx, dz) => { moveX = dx; moveZ = dz })
        expect(moveX).toBeGreaterThan(0)
        expect(moveZ).toBeCloseTo(0)
        expect(self.state.ai.lastSeenTarget.x).toBe(3)
        expect(self.state.ai.lastSeenTarget.z).toBe(0)
    })
})

describe('AI current target stability', () => {
    it('keeps a visible current target when another enemy moves slightly closer', () => {
        const self = makeChar(1, 0, 0, 0, 'melee')
        const current = makeChar(2, 0, 5, 1, 'melee')
        const other = makeChar(3, 0, 4.9, 1, 'melee')
        const ctx = createAIMachine(self, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        ctx.activeFsm = 'combat'
        ctx.combatTargetId = 2
        ctx.combatTargetVisible = true
        ctx.combatState = 'chase'
        updateAI(0.016, ctx, self, [self, current, other], () => {})
        expect(ctx.combatTargetId).toBe(2)
        expect(ctx.combatTargetVisible).toBe(true)
    })
})

describe('AI target reacquisition and invalidation', () => {
    it('refreshes the last-seen snapshot when sight returns', () => {
        const self = makeChar(1, 0, 0, 0, 'melee')
        const target = makeChar(2, 3, 0, 1, 'melee')
        const targetPos = {x: 3, y: 0, z: 0}
        target.body = {translation: () => targetPos, linvel: () => ({x: 0, y: 0, z: 0})} as unknown as CharacterEntity['body']
        let visible = false
        const ctx = createAIMachine(self, 0, 0, 0, {
            hasLOS: () => visible,
            collectBlockers: () => {},
            hasLOSPrepared: () => visible,
        }, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        notifyAIDamaged(ctx, self, [self, target], target.state.identity.id)
        updateAI(0.1, ctx, self, [self, target], () => {})
        targetPos.x = 6
        targetPos.z = 2
        visible = true
        updateAI(0.1, ctx, self, [self, target], () => {})
        expect(ctx.combatTargetVisible).toBe(true)
        expect(self.state.ai.lastSeenTarget.x).toBe(6)
        expect(self.state.ai.lastSeenTarget.z).toBe(2)
    })

    it('releases a dead target on the next perception step', () => {
        const self = makeChar(1, 0, 0, 0, 'melee')
        const target = makeChar(2, 3, 0, 1, 'melee')
        const ctx = createAIMachine(self, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        notifyAIDamaged(ctx, self, [self, target], target.state.identity.id)
        target.state.combat.isDead = true
        updateAI(0.1, ctx, self, [self, target], () => {})
        expect(ctx.combatTargetId).toBeUndefined()
        expect(self.state.ai.lostSightTimer).toBe(0)
    })
})

describe('AI perception cadence and memory expiry', () => {
    it('collects blockers once during the first perception window', () => {
        const self = makeChar(1, 0, 0, 0, 'melee')
        let collections = 0
        const ctx = createAIMachine(self, 0, 0, 0, {
            hasLOS: () => true,
            collectBlockers: () => { collections++ },
            hasLOSPrepared: () => true,
        }, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        const target = makeChar(2, 0, 3, 1, 'melee')
        updateAI(0.016, ctx, self, [self, target], () => {})
        updateAI(0.016, ctx, self, [self, target], () => {})
        updateAI(0.016, ctx, self, [self, target], () => {})
        expect(collections).toBe(1)
    })

    it('clears the remembered target after 1.5 seconds of fixed-step time', () => {
        const self = makeChar(1, 0, 0, 0, 'melee')
        const target = makeChar(2, 3, 0, 1, 'melee')
        const ctx = createAIMachine(self, 0, 0, 0, {
            hasLOS: () => false,
            collectBlockers: () => {},
            hasLOSPrepared: () => false,
        }, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        notifyAIDamaged(ctx, self, [self, target], target.state.identity.id)
        for (let i = 0; i < 15; i++) updateAI(0.1, ctx, self, [self, target], () => {})
        expect(ctx.combatTargetId).toBeUndefined()
        expect(self.state.ai.lostSightTimer).toBe(0)
    })
})

describe('AI direct line of sight filtering', () => {
    it('accepts an upper sample when the center point is blocked', () => {
        const self = makeChar(1, 0, 0, 0, 'melee')
        const ctx = createAIMachine(self, 0, 0, 0, {
            hasLOS: () => true,
            collectBlockers: () => {},
            hasLOSPrepared: (_fx, _fy, _fz, _tx, targetY) => targetY > 0.1,
        }, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        const target = makeChar(2, 0, 3, 1, 'melee')
        updateAI(0.016, ctx, self, [self, target], () => {})
        expect(ctx.activeFsm).toBe('combat')
    })

    it('rejects a candidate when its direct points are blocked', () => {
        const self = makeChar(1, 0, 0, 0, 'melee')
        const ctx = createAIMachine(self, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        const target = makeChar(2, 0, 3, 1, 'melee')
        ctx.losChecker = {hasLOS: () => false, collectBlockers: () => {}, hasLOSPrepared: () => false}
        updateAI(0.016, ctx, self, [self, target], () => {})
        expect(ctx.activeFsm).toBe('peace')
    })
})

describe('静止检测与卡死自愈', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    /** 构造位置可变的角色（测试中可模拟移动/静止） */
    const makeMovableChar = (id: number, faction: number, skillType: 'melee' | 'ranged') => {
        const char = makeChar(id, 0, 0, faction, skillType)
        const pos = {x: 0, y: 0, z: 0}
        char.body = {translation: () => pos} as unknown as CharacterEntity['body']
        return {char, pos}
    }

    it('peace：有移动意图但长时间无位移 → 重掷路点', () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.9)
        const {char} = makeMovableChar(1, 0, 'melee')
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        ctx.activeFsm = 'peace'
        ctx.waypoint = {x: 10, y: 0, z: 10}

        /* STALL_TIMEOUT = 2.0s：4 帧 × 0.5s 后触发恢复 */
        for (let i = 0; i < 4; i++) updateAI(0.5, ctx, char, [char], () => {})

        /* 路点已重掷（mock random = 0.9 → 出生点 + 0.4 × patrolRadius × 0.8 × 2 = 3.2） */
        expect(ctx.waypoint.x).toBeCloseTo(3.2)
        expect(ctx.waypoint.z).toBeCloseTo(3.2)
        expect(ctx.stallTimer).toBe(0)
    })

    it('peace：正常移动不累积静止计时', () => {
        const {char, pos} = makeMovableChar(1, 0, 'melee')
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        ctx.activeFsm = 'peace'
        ctx.waypoint = {x: 10, y: 0, z: 10}

        for (let i = 0; i < 6; i++) {
            pos.x += 0.3
            updateAI(0.5, ctx, char, [char], () => {})
        }

        /* 位移持续超过锚点阈值，未触发恢复，路点不变 */
        expect(ctx.waypoint.x).toBe(10)
        expect(ctx.waypoint.z).toBe(10)
    })

    it('combat：卡死先横向绕行重试，连续卡死达上限才放弃并进入接敌冷却', () => {
        const {char} = makeMovableChar(1, 0, 'melee')
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        const enemy = makeChar(2, 3, 0, 1, 'melee')

        /* 第一帧发现敌人进入 combat chase */
        updateAI(0.5, ctx, char, [char, enemy], () => {})
        expect(ctx.activeFsm).toBe('combat')
        expect(ctx.combatState).toBe('chase')

        /* 卡死累积 2.0s → 第 1 次重试：保持战斗，输出绕行脉冲 */
        for (let i = 0; i < 4; i++) updateAI(0.5, ctx, char, [char, enemy], () => {})
        expect(ctx.activeFsm).toBe('combat')
        expect(ctx.combatState).toBe('chase')
        expect(ctx.combatStallRetries).toBe(1)
        expect(ctx.combatDetourTimer).toBeGreaterThan(0)

        /* 第 2 次卡死继续重试，仍不放弃 */
        for (let i = 0; i < 4; i++) updateAI(0.5, ctx, char, [char, enemy], () => {})
        expect(ctx.activeFsm).toBe('combat')
        expect(ctx.combatStallRetries).toBe(2)

        /* 第 3 次卡死达上限 → 放弃战斗 + 接敌冷却 */
        for (let i = 0; i < 4; i++) updateAI(0.5, ctx, char, [char, enemy], () => {})
        expect(ctx.activeFsm).toBe('peace')
        expect(ctx.combatState).toBe('inactive')
        expect(ctx.combatReentryTimer).toBeGreaterThan(0)

        /* 冷却期内敌人仍在侦测范围也不重新接敌 */
        updateAI(0.5, ctx, char, [char, enemy], () => {})
        expect(ctx.activeFsm).toBe('peace')
    })

    it('combat：nav stuck 逃逸期间的倒退位移不重置静止检测（重试计数持续累计，达上限后放弃战斗）', () => {
        /* 回归：坑底/墙角中 nav stuck 每 2s 输出"反向+跳跃"逃逸脉冲，倒退位移若被计入
         * "确认在动"会持续重置锚点与 combatStallRetries，导致永不放弃战斗（无限向后连跳） */
        const {char, pos} = makeMovableChar(1, 0, 'melee')
        const enemyPos = {x: 3, y: 0, z: 0}
        const enemy = makeChar(2, 3, 0, 1, 'melee')
        enemy.body = {translation: () => enemyPos} as unknown as CharacterEntity['body']
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        ctx.activeFsm = 'combat'
        ctx.combatState = 'chase'
        ctx.combatTargetId = 2
        /* 模拟 nav FSM 处于 stuck：逃逸脉冲输出期间意图方向恒为追击方向（向前） */
        ctx.nav.state = 'stuck'

        /* 首帧接敌：无位移，stallTimer 开始累计 */
        updateAI(0.5, ctx, char, [char, enemy], () => {})
        expect(ctx.activeFsm).toBe('combat')
        expect(ctx.combatStallRetries).toBe(0)

        /* 每帧向后倒退 1.2m（逃逸脉冲的向后跳跃位移），目标同步后退保持相对距离 3m：
         * nav stuck 期间该位移不计入"确认在动" → stallTimer 持续累计 */
        const step = (): void => {
            pos.x -= 1.2
            enemyPos.x -= 1.2
            updateAI(0.5, ctx, char, [char, enemy], () => {})
        }

        /* 累计 2.0s（首帧 0.5 + 3 帧 × 0.5）→ 触发第 1 次卡死恢复：横向绕行，重试计数 = 1
         * （旧逻辑会被倒退位移重置为 0，导致永不放弃战斗） */
        for (let i = 0; i < 3; i++) step()
        expect(ctx.combatStallRetries).toBe(1)
        expect(ctx.combatDetourTimer).toBeGreaterThan(0)

        /* 继续 4 帧 → 第 2 次重试 */
        for (let i = 0; i < 4; i++) step()
        expect(ctx.combatStallRetries).toBe(2)

        /* 再 4 帧 → 达上限（3 次）→ 放弃战斗 + 接敌冷却 */
        for (let i = 0; i < 4; i++) step()
        expect(ctx.activeFsm).toBe('peace')
        expect(ctx.combatState).toBe('inactive')
        expect(ctx.combatReentryTimer).toBeGreaterThan(0)
    })

    it('combat：绕行重试期间 chase 按偏转方向输出移动输入', () => {
        const {char} = makeMovableChar(1, 0, 'melee')
        const ctx = makeCtx('tactical', 2)
        ctx.combatDetourX = 0
        ctx.combatDetourZ = 1
        ctx.combatDetourTimer = 0.8
        const enemy = makeChar(2, 3, 0, 1, 'melee')
        let gotDX = 99
        let gotDZ = 99
        const setInput: AISetInput = (dx, dz) => { gotDX = dx; gotDZ = dz }

        updateCombatFSM(0.5, ctx, char, [char, enemy], setInput)

        /* 绕行阶段不朝目标（+X）而是按偏转方向（+Z）移动，并消耗计时 */
        expect(gotDX).toBe(0)
        expect(gotDZ).toBe(1)
        expect(ctx.combatDetourTimer).toBeCloseTo(0.3)
    })

    it('combat：flee 卡死仅重掷逃跑方向，不放弃战斗', () => {
        const {char} = makeMovableChar(1, 0, 'melee')
        const ctx = makeCtx('cowardly', 2)
        ctx.combatState = 'flee'
        ctx.activeFsm = 'combat'
        /* 拉长 fleeDuration，排除超时转出的干扰 */
        ctx.combatConfig = {...DEFAULT_COMBAT_CONFIGS.cowardly, fleeDuration: 100}
        ctx.combatFleeDir = {x: 1, z: 0}
        const enemy = makeChar(2, 3, 0, 1, 'melee')

        for (let i = 0; i < 5; i++) updateAI(0.5, ctx, char, [char, enemy], () => {})

        expect(ctx.activeFsm).toBe('combat')
        expect(ctx.combatState).toBe('flee')
    })

    it('combat：面对面持续交火（有攻击意图）不被静止检测误判为卡死', () => {
        const {char} = makeMovableChar(1, 0, 'melee')
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        /* 敌人距 1m：在回退检测范围 1.5 内 → chase→attack，持续输出攻击意图 */
        const enemy = makeChar(2, 1, 0, 1, 'melee')

        /* 首帧接敌 */
        updateAI(0.016, ctx, char, [char, enemy], () => {})
        expect(ctx.activeFsm).toBe('combat')

        /* 位移始终为零（被接触闸门阻断的峙峙态）但持续交火：
         * 远超过 STALL_TIMEOUT 2s 也不应放弃战斗 */
        for (let i = 0; i < 60; i++) updateAI(0.05, ctx, char, [char, enemy], () => {})
        expect(ctx.activeFsm).toBe('combat')
        expect(ctx.combatState).not.toBe('inactive')
    })

    it('combat：追击超出活动半径 → 放弃并进入接敌冷却，冷却期内不重新接敌', () => {
        const {char, pos} = makeMovableChar(1, 0, 'melee')
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'aggressive')
        /* 被同速目标拖到距出生点 25m（> CHASE_LEASH_RADIUS 20），敌人仍在侦测范围 */
        pos.x = 25
        const enemy = makeChar(2, 26, 0, 1, 'melee')
        /* 预置为追击中（模拟已被拖远的既成状态） */
        ctx.activeFsm = 'combat'
        ctx.combatState = 'chase'
        ctx.combatTargetId = 2

        /* leash 生效：放弃战斗 + 冷却，且后续帧敌人再近也不接敌 */
        for (let i = 0; i < 3; i++) updateAI(0.5, ctx, char, [char, enemy], () => {})
        expect(ctx.activeFsm).toBe('peace')
        expect(ctx.combatState).toBe('inactive')
        expect(ctx.combatReentryTimer).toBeGreaterThan(0)
    })
})

describe('受击转战斗（仇恨）', () => {
    it('peace 态被敌方击中 → 强制进入 combat 并锁定攻击者', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        ctx.activeFsm = 'peace'
        ctx.combatReentryTimer = 2.5
        const attacker = makeChar(2, 0, -2, 1, 'melee')

        notifyAIDamaged(ctx, char, [char, attacker], 2)

        /* 接敌冷却被清除，强制 combat 且目标锁定为攻击者（即使攻击来自背后盲区） */
        expect(ctx.combatReentryTimer).toBe(0)
        expect(ctx.activeFsm).toBe('combat')
        expect(ctx.combatState).toBe('chase')
        expect(ctx.combatTargetId).toBe(2)
    })

    it('同阵营误伤不强制开战', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        ctx.activeFsm = 'peace'
        const ally = makeChar(3, 1, 0, 0, 'melee')

        notifyAIDamaged(ctx, char, [char, ally], 3)

        expect(ctx.activeFsm).toBe('peace')
        expect(ctx.combatTargetId).toBeUndefined()
    })

    it('攻击者已死亡时不锁定（冷却仍被清除）', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        ctx.activeFsm = 'peace'
        ctx.combatReentryTimer = 2.5
        const dead = makeChar(2, 1, 0, 1, 'melee', {isDead: true})

        notifyAIDamaged(ctx, char, [char, dead], 2)

        expect(ctx.combatReentryTimer).toBe(0)
        expect(ctx.activeFsm).toBe('peace')
    })

    it('peace 态被侦测范围外的攻击者击中 → 进入 combat 且持续追击不闪退（距离滞回）', () => {
        const char = makeChar(1, 0, 0, 0, 'melee')
        const ctx = createAIMachine(char, 0, 0, 0, null, DEFAULT_PEACE_CONFIGS.patrol, 'tactical')
        ctx.activeFsm = 'peace'
        /* 攻击者在 12m：超出侦测半径 8（findNearestEnemy 看不见），但未达脱战阈值 16 */
        const attacker = makeChar(2, 12, 0, 1, 'ranged')

        notifyAIDamaged(ctx, char, [char, attacker], 2)
        expect(ctx.activeFsm).toBe('combat')
        expect(ctx.combatTargetId).toBe(2)

        /* 后续帧：敌情检查看不到攻击者，但 chase 距离滞回维持战斗，持续向目标追击 */
        for (let i = 0; i < 5; i++) updateAI(0.1, ctx, char, [char, attacker], () => {})
        expect(ctx.activeFsm).toBe('peace')
    })
})

describe('nav stuck 倒退逃逸', () => {
    /** 永远报墙且两侧无通路的传感器 */
    const blockedSensor: NavSensor = {
        sense: (): NavSenseOutput => ({
            result: 'blocked_wall',
            obstacleDistance: 1,
            obstacleHeight: 2,
            leftClear: false,
            rightClear: false,
            groundAhead: false,
        }),
        isForwardClear: () => false,
    }
    const navChar = {body: {translation: () => ({x: 0, y: 0, z: 0})}} as unknown as CharacterEntity

    it('stuck 超时前保持零输出', () => {
        const ctx = createNavRunContext(true)
        ctx.state = 'stuck'
        const out = processNav(0.5, ctx, navChar, blockedSensor, 1, 0)
        expect(out).toEqual({dx: 0, dz: 0, jump: false})
    })

    it('卡住超过 stuckTimeout → 意图反向倒退 + 跳跃的逃逸脉冲', () => {
        const ctx = createNavRunContext(true)
        ctx.state = 'stuck'
        /* stuckTimeout = 2.0：前 3 帧累计 1.5s，保持静止 */
        for (let i = 0; i < 3; i++) {
            const out = processNav(0.5, ctx, navChar, blockedSensor, 1, 0)
            expect(out.jump).toBe(false)
            expect(out.dx).toBe(0)
        }
        /* 第 4 帧累计 2.0s → 触发逃逸（意图 +X → 朝 -X 倒退） */
        const out = processNav(0.5, ctx, navChar, blockedSensor, 1, 0)
        expect(out.dx).toBe(-1)
        expect(out.dz).toBeCloseTo(0)
        expect(out.jump).toBe(true)
    })
})
