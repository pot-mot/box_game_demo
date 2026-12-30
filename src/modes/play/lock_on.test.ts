import {describe, it, expect} from 'vitest'
import {PerspectiveCamera, BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3} from 'three'
import {screenCenterDirection, createPlayerLockOn, selectLockOnTarget, type LockOnCamera, type LockOnCharacterSource, type LockOnCandidate} from './lock_on.ts'
import type {LockPointConfig} from '../../character/lock_point.ts'
import {LOCK_ON_RADIUS, LOCK_ON_RELEASE_RADIUS} from './constants.ts'
import {createLineOfSightChecker, type LineOfSightChecker} from '../../entity/character/ai/line_of_sight.ts'

const candidate = (actorId: number, pointIndex: number, x: number, z: number, y = 0): LockOnCandidate => ({actorId, pointIndex, x, y, z})

/** 测试角色：位置可变，锁定校验逐帧读取 */
interface TestActor {
    readonly state: {
        readonly identity: {readonly id: number}
        readonly config: {speed: number; jumpHeight: number; scale: number}
        lockPoints: LockPointConfig[]
        readonly combat: {
            isDead: boolean
            faction: number
            attackTendency: (self: number, target: number) => boolean
        }
    }
    readonly body: {translation: () => {x: number; y: number; z: number}}
    readonly pos: {x: number; y: number; z: number}
    readonly appearanceGroup: Group
    readonly mesh: Group
}

const makeActor = (id: number, x: number, z: number, attackTendency: (self: number, target: number) => boolean = () => true, lockPoints: LockPointConfig[] = []): TestActor => {
    const pos = {x, y: 0.5, z}
    const appearanceGroup = new Group()
    appearanceGroup.position.set(x, pos.y - 0.5, z)
    return {
        state: {
            identity: {id},
            config: {speed: 0, jumpHeight: 0, scale: 1},
            lockPoints,
            combat: {isDead: false, faction: 0, attackTendency},
        },
        body: {translation: () => pos},
        pos,
        appearanceGroup,
        mesh: new Group(),
    }
}

/** 给角色外观根节点挂一个命名的关节 Group（模拟骨架层级） */
const addJoint = (actor: TestActor, jointId: string, x: number, y: number, z: number): Group => {
    const joint = new Group()
    joint.name = jointId
    joint.position.set(x, y, z)
    actor.appearanceGroup.add(joint)
    return joint
}

const makeSource = (player: TestActor | undefined, others: TestActor[], los?: LineOfSightChecker): LockOnCharacterSource => ({
    getPlayerCharacter: () => player,
    getAll: () => player ? [player, ...others] : others,
    getLineOfSight: () => los ?? null,
})

const makeCamera = (yaw: number, pitch = 0): LockOnCamera => ({
    getWorldDirection: (target: Vector3) => target.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)),
})

describe('selectLockOnTarget', () => {
    const playerPos = new Vector3()
    const forward = new Vector3(0, 0, 1)

    it('选择镜头前方偏角最小的锁定点（而非距离最近者）', () => {
        const nearlyAhead = candidate(1, 1, 8 * Math.sin(0.1), 8 * Math.cos(0.1))
        const offToTheSide = candidate(1, 0, 3 * Math.sin(Math.PI / 4), 3 * Math.cos(Math.PI / 4))
        expect(selectLockOnTarget(playerPos, forward, [offToTheSide, nearlyAhead])).toEqual(nearlyAhead)
    })

    it('超出搜索半径的锁定点不参与', () => {
        expect(selectLockOnTarget(playerPos, forward, [candidate(1, 0, 0, 8, 7)])).toBeUndefined()
        expect(selectLockOnTarget(playerPos, forward, [candidate(1, 0, 0, 8, 6)])?.actorId).toBe(1)
    })

    it('锁定圆锥包含 60° 边界，按空间偏角筛选斜上方目标', () => {
        const boundary = candidate(1, 0, 1, 1, Math.sqrt(2))
        const outside = candidate(2, 0, 1.5, 1, 1.5)
        expect(selectLockOnTarget(playerPos, forward, [boundary])).toBe(boundary)
        expect(selectLockOnTarget(playerPos, forward, [outside])).toBeUndefined()
    })

    it('偏角相同时取更近者', () => {
        const far = candidate(1, 0, 0, 8)
        const near = candidate(2, 0, 0, 4)
        expect(selectLockOnTarget(playerPos, forward, [far, near])?.actorId).toBe(2)
        expect(selectLockOnTarget(playerPos, forward, [near, far])?.actorId).toBe(2)
    })

    it('偏角以镜头三维朝向为基准', () => {
        const ahead = candidate(1, 0, 5, 0)
        const behindView = candidate(2, 0, 0, 5)
        const right = new Vector3(1, 0, 0)
        expect(selectLockOnTarget(playerPos, right, [ahead, behindView])?.actorId).toBe(1)
        expect(selectLockOnTarget(playerPos, right, [behindView])).toBeUndefined()
    })

    it('无候选锁定点返回 undefined', () => {
        expect(selectLockOnTarget(playerPos, forward, [])).toBeUndefined()
    })
})

describe('createPlayerLockOn', () => {
    it('切换锁定最接近镜头角度的敌人，再次切换解除', () => {
        const player = makeActor(1, 0, 0)
        const ahead = makeActor(2, 0, 5)
        const side = makeActor(3, 3, 4)
        const lockOn = createPlayerLockOn(makeSource(player, [side, ahead]), makeCamera(0))

        expect(lockOn.getAimPoint()).toBeUndefined()
        lockOn.toggle()
        expect(lockOn.getAimPoint()?.x).toBeCloseTo(0)
        expect(lockOn.getAimPoint()?.z).toBeCloseTo(5)

        /* 目标移动后瞄准点跟随（仍在脱锁半径内） */
        ahead.pos.z = 6
        expect(lockOn.getAimPoint()?.z).toBeCloseTo(6)

        lockOn.toggle()
        expect(lockOn.getAimPoint()).toBeUndefined()
    })

    it('默认锁定点为身体最中心', () => {
        const player = makeActor(1, 0, 0)
        const enemy = makeActor(2, 0, 5)
        const lockOn = createPlayerLockOn(makeSource(player, [enemy]), makeCamera(0))

        lockOn.toggle()
        const aim = lockOn.getAimPoint()
        expect(aim?.x).toBeCloseTo(0)
        expect(aim?.y).toBeCloseTo(0.5)
        expect(aim?.z).toBeCloseTo(5)
    })

    it('额外锁定点（关节 + 偏移）优先于身体中心被选中，并随关节移动', () => {
        const player = makeActor(1, 0, 0)
        /* 镜头抬起后正对额外点，身体中心的空间偏角更大。 */
        const enemy = makeActor(2, 0.5, 5, () => true, [{jointId: 'headNeck', offset: [-0.5, 0, 0]}])
        const joint = addJoint(enemy, 'headNeck', 0, 1.6, 0)
        const lockOn = createPlayerLockOn(makeSource(player, [enemy]), makeCamera(0, Math.atan2(1.1, 5)))

        lockOn.toggle()
        expect(lockOn.getAimPoint()?.x).toBeCloseTo(0)
        expect(lockOn.getAimPoint()?.y).toBeCloseTo(1.6)
        expect(lockOn.getAimPoint()?.z).toBeCloseTo(5)

        joint.position.y = 1.7
        expect(lockOn.getAimPoint()?.y).toBeCloseTo(1.7)
    })

    it('找不到关节的额外锁定点被跳过（仅剩默认身体中心点）', () => {
        const player = makeActor(1, 0, 0)
        const enemy = makeActor(2, 0, 5, () => true, [{jointId: 'no_such_joint', offset: [0, 10, 0]}])
        const lockOn = createPlayerLockOn(makeSource(player, [enemy]), makeCamera(0))

        lockOn.toggle()
        expect(lockOn.getAimPoint()?.y).toBeCloseTo(0.5)
    })

    it('锁定期间额外锁定点被移除时自动解除', () => {
        const player = makeActor(1, 0, 0)
        /* 抬头正对额外点，锁定下标 1。 */
        const enemy = makeActor(2, 0.5, 5, () => true, [{jointId: 'headNeck', offset: [0, 1, 0]}])
        addJoint(enemy, 'headNeck', -0.5, 0.6, 0)
        const lockOn = createPlayerLockOn(makeSource(player, [enemy]), makeCamera(0, Math.atan2(1.1, 5)))

        lockOn.toggle()
        expect(lockOn.getAimPoint()?.y).toBeCloseTo(1.6)
        enemy.state.lockPoints = []
        expect(lockOn.getAimPoint()).toBeUndefined()
    })

    it('玩家攻击倾向外的目标不参与锁定', () => {
        /* 玩家倾向判定与近战命中过滤一致：不攻击的目标不作为锁定候选 */
        const player = makeActor(1, 0, 0, (_self, target) => target !== 0)
        const allyFaction = makeActor(2, 0, 5)
        const enemyFaction = makeActor(3, 1, 5)
        enemyFaction.state.combat.faction = 1
        const lockOn = createPlayerLockOn(makeSource(player, [enemyFaction, allyFaction]), makeCamera(0))

        lockOn.toggle()
        const aim = lockOn.getAimPoint()
        expect(aim?.x).toBeCloseTo(1)
        expect(aim?.z).toBeCloseTo(5)
    })

    it.each([-1, 1])('随镜头俯仰锁定正下方或正上方，脱锁按球形距离判定（方向 %i）', sign => {
        const player = makeActor(1, 0, 0)
        player.pos.y = 20
        const enemy = makeActor(2, 0, 0)
        enemy.pos.y = player.pos.y + sign * LOCK_ON_RADIUS
        const source = makeSource(player, [enemy])
        const levelView = createPlayerLockOn(source, makeCamera(0))
        levelView.toggle()
        expect(levelView.getAimPoint()).toBeUndefined()

        const lockOn = createPlayerLockOn(source, makeCamera(0, sign * 80 * Math.PI / 180))
        lockOn.toggle()
        expect(lockOn.getAimPoint()?.y).toBe(enemy.pos.y)
        enemy.pos.y = player.pos.y + sign * LOCK_ON_RELEASE_RADIUS
        expect(lockOn.getAimPoint()?.y).toBe(enemy.pos.y)
        enemy.pos.y += sign * 0.01
        expect(lockOn.getAimPoint()).toBeUndefined()
    })

    it('楼板遮挡正上方目标，阻止索敌并解除已有锁定', () => {
        const player = makeActor(1, 0, 0)
        const enemy = makeActor(2, 0, 0)
        enemy.pos.y = 5
        const floor = new Mesh(new BoxGeometry(4, 0.2, 4), new MeshBasicMaterial())
        floor.position.y = 3
        floor.updateMatrixWorld()
        const blockers = [floor]
        const los = createLineOfSightChecker(() => blockers)
        const lockOn = createPlayerLockOn(makeSource(player, [enemy], los), makeCamera(0, Math.PI / 2))

        lockOn.toggle()
        expect(lockOn.getAimPoint()).toBeUndefined()
        blockers.length = 0
        lockOn.toggle()
        expect(lockOn.getAimPoint()?.y).toBe(enemy.pos.y)
        blockers.push(floor)
        expect(lockOn.getAimPoint()).toBeUndefined()
        floor.geometry.dispose()
        floor.material.dispose()
    })

    it('目标死亡或离开脱锁半径后自动解除', () => {
        const player = makeActor(1, 0, 0)
        const enemy = makeActor(2, 0, 5)
        const lockOn = createPlayerLockOn(makeSource(player, [enemy]), makeCamera(0))

        lockOn.toggle()
        expect(lockOn.getAimPoint()).toBeDefined()

        /* 搜索半径 10m 之外的迟滞区间（≤ 12m）内保持锁定 */
        enemy.pos.z = 11
        expect(lockOn.getAimPoint()).toBeDefined()

        enemy.pos.z = 13
        expect(lockOn.getAimPoint()).toBeUndefined()

        /* 已解除：目标回到范围内也不会自动重锁 */
        enemy.pos.z = 5
        expect(lockOn.getAimPoint()).toBeUndefined()

        lockOn.toggle()
        enemy.state.combat.isDead = true
        expect(lockOn.getAimPoint()).toBeUndefined()
    })

    it('目标从角色列表移除后自动解除', () => {
        const player = makeActor(1, 0, 0)
        const enemy = makeActor(2, 0, 5)
        const others = [enemy]
        const lockOn = createPlayerLockOn(makeSource(player, others), makeCamera(0))

        lockOn.toggle()
        expect(lockOn.getAimPoint()).toBeDefined()
        others.length = 0
        expect(lockOn.getAimPoint()).toBeUndefined()
    })

    it('无玩家时切换锁定为空操作', () => {
        const enemy = makeActor(1, 0, 5)
        const lockOn = createPlayerLockOn(makeSource(undefined, [enemy]), makeCamera(0))
        lockOn.toggle()
        expect(lockOn.getAimPoint()).toBeUndefined()
    })

    it('skips a blocked center point and locks the next visible point', () => {
        const player = makeActor(1, 0, 0)
        const enemy = makeActor(2, 0, 5, () => true, [{jointId: 'head', offset: [0, 0, 0]}])
        addJoint(enemy, 'head', 0, 1, 0)
        const los: LineOfSightChecker = {
            hasLOS: (_fx, _fy, _fz, _tx, ty) => ty > 0.5,
            collectBlockers: () => {},
            hasLOSPrepared: (_fx, _fy, _fz, _tx, ty) => ty > 0.5,
        }
        const lockOn = createPlayerLockOn(makeSource(player, [enemy], los), makeCamera(0))
        lockOn.toggle()
        expect(lockOn.getAimPoint()?.y).toBeCloseTo(1)
    })

})

it('俯视近敌以镜头为圆锥顶点，距离仍按玩家身体计算', () => {
    const eye = new Vector3(0, 6, -5)
    const player = new Vector3()
    const view = new Vector3(0, -6, 4).normalize()
    const near = candidate(1, 0, 0, -1)
    const far = candidate(2, 0, 0, LOCK_ON_RADIUS + 1)
    expect(selectLockOnTarget(player, view, [near])).toBeUndefined()
    expect(selectLockOnTarget(player, view, [near], eye)).toBe(near)
    expect(selectLockOnTarget(player, view, [far], eye)).toBeUndefined()
})

it('偏轴构图下，远程瞄准和锁定共用的射线投影回画面中心', () => {
    const camera = new PerspectiveCamera(55, 1.6, 0.05, 100)
    camera.setViewOffset(1600, 1000, 68, 41, 1600, 1000)
    camera.position.set(2, 4, -3)
    camera.lookAt(1, 1, 5)
    const direction = screenCenterDirection(camera, new Vector3())
    const screen = camera.position.clone().addScaledVector(direction, 6).project(camera)
    expect(screen.x).toBeCloseTo(0, 6)
    expect(screen.y).toBeCloseTo(0, 6)
})
