import {GROUND_Y} from '../../../physics/constants.ts'
import {flightLifetime, launchSpeed} from './trajectory.ts'
import RAPIER from '@dimforge/rapier3d-compat'
import {Quaternion, Vector3, type Scene} from 'three'
import {v3Set, v3Length, type RapVector3, type RapQuaternion} from '../../../physics/rapier_utils.ts'
import {createColliderForBody, setBodyMass} from '../../../physics/rapier_utils.ts'
import type {SharedWorld} from '../../../physics/world.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import {applyDamage, isDamageImmune} from '../../../character/combat/damage.ts'
import {applyExplosionDamage} from '../../../character/combat/explosion.ts'
import {segmentIntersectsHurt} from '../../../character/combat/shapes.ts'
import {EXPLOSION_DEFAULT_IMPACT, EXPLOSION_DEFAULT_POISE_DAMAGE} from '../../../character/combat/constants.ts'
import type {WorldDamageTarget} from '../../../character/combat/world_targets.ts'
import {
    collisionCategoryMask, collisionCategoryOf, isBlockingGeometry, maskIncludesCategory, matchesCategoryMask,
} from '../../../physics/collision_category.ts'
import {downgradeImpact} from '../../../character/combat/impact.ts'
import {DEFAULT_BULLET_PASS_THROUGH_CATEGORIES, DEFAULT_PROJECTILE_GRAVITY_SCALE} from '../../../character/weapon/ranged_weapon.ts'
import {chargeDamageScale} from '../../../character/weapon/charge_tuning.ts'
import {RANGED_DEFAULT_IMPACT, RANGED_DEFAULT_POISE_DAMAGE} from '../../../character/weapon/ranged_attacks.ts'
import {createObjectPool, type ObjectPool} from './pool.ts'
import {createProjectileVisualPool, projectileColorOf} from './mesh.ts'
import {createImpactEffects} from './impact_effect.ts'
import type {Projectile, ProjectileSpawn, ProjectileSystem} from './types.ts'
import {
    EFFECT_IMPACT_SURFACE_OFFSET, PROJECTILE_COLLISION_GROUP, PROJECTILE_COLLISION_MASK,
    PROJECTILE_GROUND_DETONATE_Y, PROJECTILE_HIT_COLOR, PROJECTILE_HIT_RADIUS, PROJECTILE_KILL_Y,
    PROJECTILE_MASS, PROJECTILE_MIN_SPEED, PROJECTILE_POOL_MAX, PROJECTILE_RADIUS,
    PROJECTILE_SPAWN_FORWARD, PROJECTILE_SPAWN_HEIGHT, THROWN_SPIN_SPEED,
} from './constants.ts'

/** 子弹恒不旋转的形状扫描用恒等旋转 */
const IDENTITY_ROTATION: RapQuaternion = {x: 0, y: 0, z: 0, w: 1}

/** 无受击子块时的兜底命中块 id */
const FALLBACK_HURT_BLOCK: readonly string[] = ['body']

/** 复用入参（避免逐帧分配） */
const _sweepOrigin: RapVector3 = {x: 0, y: 0, z: 0}
const _sweepVelocity: RapVector3 = {x: 0, y: 0, z: 0}
const _tmpVec: RapVector3 = {x: 0, y: 0, z: 0}
const _upVec = new Vector3(0, 1, 0)
const _dirVec = new Vector3()
const _quat = new Quaternion()
const _spinAxis = new Vector3()

/**
 * 形状扫描过滤：是否为「会挡下子弹」的碰撞体。
 * 1. 落在可穿过类别掩码内 → 放行（子弹穿过）；
 * 2. 其它已标注类别的场景几何（箱子 / 碎片 / 地形 / 世界地面）→ 阻挡；
 * 3. 角色类别与未标注类别的碰撞体（武器、其它子弹）→ 不参与扫描（角色另走宽容半径判定）。
 * 注：盾遮挡体解析为「已标注类别」→ 阻挡（fail-closed）；敌对盾由命中半径前 / 半径内的分阵营
 * 逻辑优先处理并结算减免，此处仅覆盖「未走盾判定」的兜底（见 `physics/physics.md`）。
 */
const blocksBullet = (collider: RAPIER.Collider, passThroughMask: number): boolean => {
    const groups = collider.collisionGroups()
    if (matchesCategoryMask(groups, passThroughMask)) return false
    return isBlockingGeometry(groups)
}

/**
 * 弹丸系统 —— 物理刚体 / 视觉 / 生命期 / 命中 / 引爆 / 特效的唯一归属。
 * 全部对象（记录 / 视觉 / 刚体 / 特效槽）池化复用；`ranged_executor` 只负责开火时机与方向。
 */
export const createProjectileSystem = (
    shared: SharedWorld,
    scene: Scene,
    getWorldTargets?: () => readonly WorldDamageTarget[],
    /** 盾遮挡体 handle → 持盾角色 id（供盾格挡按阵营过滤归属；缺省则不做盾判定） */
    getShieldOwner?: (colliderHandle: number) => number | undefined,
): ProjectileSystem => {
    const {world} = shared
    const visualPool = createProjectileVisualPool(scene)
    const effects = createImpactEffects(scene)
    const bulletShape = new RAPIER.Ball(PROJECTILE_RADIUS)
    const groundHandle = shared.groundBody.collider(0).handle
    const groundContact = GROUND_Y + PROJECTILE_RADIUS
    const active: Projectile[] = []

    const createProjectile = (): Projectile => {
        const bodyDesc = RAPIER.RigidBodyDesc.dynamic().setLinearDamping(0)
        const body = world.createRigidBody(bodyDesc)
        const colliderDesc = RAPIER.ColliderDesc.ball(PROJECTILE_RADIUS)
            .setRestitution(0)
            .setDensity(0)
            .setCollisionGroups((PROJECTILE_COLLISION_GROUP << 16) | (PROJECTILE_COLLISION_MASK & 0xFFFF))
            .setSensor(true)
        const collider = createColliderForBody(world, colliderDesc, body)
        setBodyMass(body, PROJECTILE_MASS)
        body.setEnabled(false)
        return {
            body,
            collider,
            visual: undefined,
            ownerId: 0,
            ownerFaction: 0,
            ownerAttackTendency: () => false,
            damage: 0,
            damageType: 'physical',
            impact: 'light',
            poiseDamage: 0,
            knockbackForce: 0,
            lifetime: 0,
            homingStrength: 0,
            explosionRadius: 0,
            explosionStyle: 'frag',
            explosionImpact: EXPLOSION_DEFAULT_IMPACT,
            explosionPoise: EXPLOSION_DEFAULT_POISE_DAMAGE,
            explosionColor: PROJECTILE_HIT_COLOR,
            impactColor: PROJECTILE_HIT_COLOR,
            passThroughMask: 0,
            pierceRemaining: 0,
            hitCharacterIds: new Set<number>(),
            chainCount: 0,
            chainRadius: 0,
            chainFalloff: 1,
            elapsed: 0,
            prevX: 0,
            prevY: 0,
            prevZ: 0,
        }
    }

    const projectilePool: ObjectPool<Projectile> = createObjectPool<Projectile>(
        createProjectile,
        (p) => {
            p.body.setEnabled(false)
        },
        (p) => {
            world.removeRigidBody(p.body)
        },
        PROJECTILE_POOL_MAX,
    )

    const spawn = (args: ProjectileSpawn): void => {
        const {owner, direction, weapon, throwAngle, charge, impact, poiseDamage, origin} = args
        const spec = weapon.projectile
        const p = projectilePool.acquire()
        p.body.setEnabled(true)

        /* 蓄力缩放（仅玩家提供 charge 时）：速度控制射程/投掷远近，伤害与生命期同向缩放 */
        const curve = weapon.charge
        const chargeT = charge !== undefined ? Math.max(0, Math.min(1, charge)) : 0
        const scaling = curve !== undefined && charge !== undefined
        const damageScale = scaling ? chargeDamageScale(curve, chargeT) : 1
        const speed = launchSpeed(weapon, charge)

        const spawnPos = owner.body.translation()
        const sx = origin !== undefined ? origin.x : spawnPos.x + direction.x * PROJECTILE_SPAWN_FORWARD
        const sy = origin !== undefined ? origin.y : spawnPos.y + PROJECTILE_SPAWN_HEIGHT
        const sz = origin !== undefined ? origin.z : spawnPos.z + direction.z * PROJECTILE_SPAWN_FORWARD
        p.body.setTranslation({x: sx, y: sy, z: sz}, true)
        p.body.setGravityScale(weapon.projectileGravityScale ?? DEFAULT_PROJECTILE_GRAVITY_SCALE, true)

        const visual = visualPool.acquire(spec, weapon.mesh)
        p.visual = visual

        const hSpeed = speed * Math.cos(throwAngle)
        const vSpeed = speed * Math.sin(throwAngle)
        const vx = direction.x * hSpeed
        const vy = vSpeed
        const vz = direction.z * hSpeed
        p.body.setLinvel({x: vx, y: vy, z: vz}, true)

        /* 朝向初始化：物理朝向（投掷物）沿速度对齐并自旋；其余置恒等，逐帧由速度 / 外观驱动 */
        if (visual.orientation === 'physics') {
            _dirVec.set(vx, vy, vz).normalize()
            _quat.setFromUnitVectors(_upVec, _dirVec)
            p.body.setRotation({x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w}, true)
            if (spec.spin === true) {
                _spinAxis.crossVectors(_upVec, _dirVec)
                if (_spinAxis.lengthSq() < 1e-6) _spinAxis.set(1, 0, 0)
                _spinAxis.normalize().multiplyScalar(THROWN_SPIN_SPEED)
                p.body.setAngvel({x: _spinAxis.x, y: _spinAxis.y, z: _spinAxis.z}, true)
            } else {
                p.body.setAngvel({x: 0, y: 0, z: 0}, true)
            }
        } else {
            p.body.setRotation(IDENTITY_ROTATION, true)
            p.body.setAngvel({x: 0, y: 0, z: 0}, true)
        }

        const isMagic = spec.kind === 'magic_orb'
        const color = projectileColorOf(spec, weapon.mesh)
        p.ownerId = owner.state.identity.id
        p.ownerFaction = owner.state.combat.faction
        p.ownerAttackTendency = owner.state.combat.attackTendency
        p.damage = (weapon.damage + owner.state.combat.attackBonus[weapon.damageType]) * damageScale
        p.damageType = weapon.damageType
        p.impact = impact ?? RANGED_DEFAULT_IMPACT
        p.poiseDamage = poiseDamage ?? RANGED_DEFAULT_POISE_DAMAGE
        p.knockbackForce = weapon.knockbackForce
        p.lifetime = flightLifetime(weapon, charge)
        p.homingStrength = weapon.homingStrength ?? 0
        p.homingTargetId = owner.state.combat.rangedTarget?.targetId
        p.explosionRadius = weapon.explosionRadius ?? 0
        p.explosionStyle = spec.explosionStyle ?? (weapon.damageType === 'magic' ? 'magic' : 'frag')
        p.explosionImpact = weapon.explosionImpact ?? EXPLOSION_DEFAULT_IMPACT
        p.explosionPoise = weapon.explosionPoise ?? EXPLOSION_DEFAULT_POISE_DAMAGE
        p.explosionColor = isMagic ? color : PROJECTILE_HIT_COLOR
        p.impactColor = isMagic ? color : PROJECTILE_HIT_COLOR
        p.passThroughMask = collisionCategoryMask(
            weapon.passThroughCategories ?? DEFAULT_BULLET_PASS_THROUGH_CATEGORIES,
        )
        p.pierceRemaining = weapon.pierceCount ?? 0
        p.hitCharacterIds.clear()
        p.chainCount = weapon.chainCount ?? 0
        p.chainRadius = weapon.chainRadius ?? 0
        p.chainFalloff = weapon.chainFalloff ?? 1
        p.elapsed = 0
        p.prevX = sx
        p.prevY = sy
        p.prevZ = sz
        visual.group.position.set(sx, sy, sz)

        active.push(p)
    }

    const getOwnerEntity = (ownerId: number, allCharacters: readonly CharacterEntity[]): CharacterEntity | undefined =>
        allCharacters.find(c => c.state.identity.id === ownerId)

    /** 雷电链：从命中点向附近未命中目标传导，伤害逐跳衰减 */
    const chainFrom = (
        p: Projectile,
        startX: number,
        startY: number,
        startZ: number,
        allCharacters: readonly CharacterEntity[],
    ): void => {
        if (p.chainCount <= 0 || p.chainRadius <= 0) return
        let cx = startX
        let cy = startY
        let cz = startZ
        let damage = p.damage
        for (let hop = 0; hop < p.chainCount; hop++) {
            damage *= p.chainFalloff
            let nearest: CharacterEntity | undefined
            let nearestDist = p.chainRadius
            for (const target of allCharacters) {
                if (target.state.identity.id === p.ownerId || target.state.combat.isDead) continue
                if (p.hitCharacterIds.has(target.state.identity.id)) continue
                if (!p.ownerAttackTendency(p.ownerFaction, target.state.combat.faction)) continue
                if (isDamageImmune(target.state.combat)) continue
                const tp = target.body.translation()
                const dist = Math.hypot(tp.x - cx, tp.y - cy, tp.z - cz)
                if (dist > nearestDist) continue
                nearest = target
                nearestDist = dist
            }
            if (nearest === undefined) return
            const tp = nearest.body.translation()
            p.hitCharacterIds.add(nearest.state.identity.id)
            effects.hit(tp.x, tp.y, tp.z, p.impactColor)
            applyDamage(nearest.state.combat, {
                sourceId: p.ownerId,
                targetId: nearest.state.identity.id,
                damageType: p.damageType,
                baseAmount: damage,
                finalAmount: damage,
                skillId: 'ranged',
                impact: p.impact,
                poiseDamage: p.poiseDamage * p.chainFalloff,
            })
            cx = tp.x
            cy = tp.y
            cz = tp.z
        }
    }

    /** 消失前结算范围伤害（爆炸半径 0 的子弹为空操作）并生成爆炸特效 */
    const detonateAt = (
        p: Projectile,
        x: number,
        y: number,
        z: number,
        allCharacters: readonly CharacterEntity[],
    ): void => {
        if (p.explosionRadius <= 0) return
        effects.explode(x, y, z, p.explosionRadius, p.explosionStyle, p.explosionColor)
        const owner = getOwnerEntity(p.ownerId, allCharacters)
        if (!owner) return
        applyExplosionDamage(
            x, y, z,
            p.explosionRadius, p.damage, p.damageType, p.knockbackForce,
            owner, allCharacters, getWorldTargets?.() ?? [],
            p.explosionImpact, p.explosionPoise,
        )
    }

    const release = (idx: number): void => {
        const p = active[idx]
        active.splice(idx, 1)
        if (p.visual !== undefined) {
            visualPool.release(p.visual)
            p.visual = undefined
        }
        projectilePool.release(p)
    }

    const syncVisual = (p: Projectile, dt: number, px: number, py: number, pz: number): void => {
        const visual = p.visual
        if (visual === undefined) return
        p.elapsed += dt
        visual.group.position.set(px, py, pz)
        if (visual.orientation === 'velocity') {
            const lv = p.body.linvel()
            const speed = v3Length(lv)
            if (speed > 1e-4) {
                _dirVec.set(lv.x, lv.y, lv.z).multiplyScalar(1 / speed)
                _quat.setFromUnitVectors(_upVec, _dirVec)
                visual.group.quaternion.copy(_quat)
            }
        } else if (visual.orientation === 'physics') {
            const r = p.body.rotation()
            visual.group.quaternion.set(r.x, r.y, r.z, r.w)
        }
        visual.animate?.(p.elapsed)
        visual.trail?.update(dt, px, py, pz)
    }

    /**
     * 盾格挡结算：命中盾遮挡体 → 命中特效 + 按格挡减免结算（伤害 / 削韧 / 击退 / 扣格挡槽）并消耗子弹。
     * 与近战共用规则：`knockdown` 击穿格挡不降级，其余降一级。
     */
    const resolveShieldBlock = (
        p: Projectile,
        owner: CharacterEntity,
        hx: number,
        hy: number,
        hz: number,
        index: number,
    ): void => {
        effects.hit(hx, hy, hz, p.impactColor)
        const block = owner.state.combat.block
        if (block !== undefined) {
            const blockedDamage = p.damage * block.blockDamageMultiplier
            v3Set(_tmpVec, owner.body.translation().x - hx, 0, owner.body.translation().z - hz)
            const blen = v3Length(_tmpVec)
            const hasDir = blen > 0.0001
            const dirX = hasDir ? _tmpVec.x / blen : 0
            const dirZ = hasDir ? _tmpVec.z / blen : 0
            applyDamage(owner.state.combat, {
                sourceId: p.ownerId,
                targetId: owner.state.identity.id,
                damageType: p.damageType,
                blocked: true,
                baseAmount: blockedDamage,
                finalAmount: blockedDamage,
                skillId: 'ranged',
                impact: p.impact === 'knockdown' ? p.impact : downgradeImpact(p.impact),
                poiseDamage: p.poiseDamage * block.poiseMultiplier,
                ...(hasDir ? {dirX, dirZ} : {}),
            })
            owner.state.combat.guard = Math.max(0, owner.state.combat.guard - blockedDamage)
            if (p.knockbackForce > 0 && hasDir) {
                const kb = p.knockbackForce * block.blockKnockbackMultiplier
                owner.body.applyImpulseAtPoint(
                    {x: dirX * kb, y: 1, z: dirZ * kb},
                    owner.body.translation(),
                    true,
                )
            }
        }
        release(index)
    }

    const update = (dt: number, allCharacters: readonly CharacterEntity[]): void => {
        effects.update(dt)
        for (let i = active.length - 1; i >= 0; i--) {
            const p = active[i]
            p.lifetime -= dt

            const bulletPos = p.body.translation()

            if (p.lifetime <= 0 || bulletPos.y < PROJECTILE_KILL_Y) {
                detonateAt(p, bulletPos.x, bulletPos.y, bulletPos.z, allCharacters)
                release(i)
                continue
            }

            if (p.homingStrength > 0) {
                let nearestDist = Infinity
                let nearest: CharacterEntity | undefined
                for (const target of allCharacters) {
                    if (p.homingTargetId !== undefined && target.state.identity.id !== p.homingTargetId) continue
                    if (target.state.identity.id === p.ownerId || target.state.combat.isDead) continue
                    if (!p.ownerAttackTendency(p.ownerFaction, target.state.combat.faction)) continue
                    const tp = target.body.translation()
                    const dx = tp.x - bulletPos.x
                    const dy = tp.y - bulletPos.y
                    const dz = tp.z - bulletPos.z
                    const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
                    if (d < nearestDist) {
                        nearestDist = d
                        nearest = target
                    }
                }
                if (nearest && nearestDist < 15 && nearestDist > 0.0001) {
                    // 持续追踪预计相遇点，避免制导把发射时的横向提前量拉回目标身后。
                    const lv = p.body.linvel()
                    const speed = v3Length(lv)
                    if (speed > 0.1) {
                        const to = nearest.body.translation()
                        const velocity = nearest.body.linvel()
                        const time = nearestDist / speed
                        _dirVec.set(to.x - bulletPos.x + velocity.x * time, to.y - bulletPos.y,
                            to.z - bulletPos.z + velocity.z * time).normalize().multiplyScalar(speed)
                        const steer = Math.min(1, p.homingStrength * dt * 4)
                        p.body.setLinvel({
                            x: lv.x + (_dirVec.x - lv.x) * steer,
                            y: lv.y + (_dirVec.y - lv.y) * steer,
                            z: lv.z + (_dirVec.z - lv.z) * steer,
                        }, true)
                    }
                }
            }

            syncVisual(p, dt, bulletPos.x, bulletPos.y, bulletPos.z)

            let hit = false

            /* 0) 盾格挡 —— 举盾目标先于角色宽容半径拦截：沿位移形状扫描盾遮挡体（阵营过滤），
             * 命中即按格挡减免结算并消耗子弹；爆炸弹丸不触发盾判定（爆炸无视盾） */
            if (p.explosionRadius <= 0 && getShieldOwner !== undefined
                && !maskIncludesCategory(p.passThroughMask, 'shield')) {
                const sdx = bulletPos.x - p.prevX
                const sdy = bulletPos.y - p.prevY
                const sdz = bulletPos.z - p.prevZ
                if (sdx !== 0 || sdy !== 0 || sdz !== 0) {
                    v3Set(_sweepOrigin, p.prevX, p.prevY, p.prevZ)
                    v3Set(_sweepVelocity, sdx, sdy, sdz)
                    const sweep = world.castShape(
                        _sweepOrigin, IDENTITY_ROTATION, _sweepVelocity, bulletShape,
                        0, 1, true,
                        undefined, undefined, p.collider, p.body,
                        (collider) => {
                            if (collisionCategoryOf(collider.collisionGroups()) !== 'shield') return false
                            const ownerId = getShieldOwner(collider.handle)
                            if (ownerId === undefined || ownerId === p.ownerId) return false
                            const owner = allCharacters.find(c => c.state.identity.id === ownerId)
                            if (owner === undefined || owner.state.combat.isDead) return false
                            if (!owner.state.combat.blocking || owner.state.combat.guard <= 0) return false
                            return p.ownerAttackTendency(p.ownerFaction, owner.state.combat.faction)
                        },
                    )
                    if (sweep) {
                        const ownerId = getShieldOwner(sweep.collider.handle)
                        const owner = ownerId !== undefined ? allCharacters.find(c => c.state.identity.id === ownerId) : undefined
                        if (owner !== undefined) {
                            const toi = sweep.time_of_impact
                            resolveShieldBlock(
                                p, owner,
                                p.prevX + sdx * toi,
                                p.prevY + sdy * toi,
                                p.prevZ + sdz * toi,
                                i,
                            )
                            hit = true
                        }
                    }
                }
            }

            /* 1) 角色命中 —— 宽容半径判定（角色类别不参与形状扫描）。
             * 命中角色即消失；仅敌对阵营结算伤害 / 击退 / 爆炸；
             * 翻滚无敌目标视为穿过（不消耗、不结算，可命中其后目标） */
            if (!hit && !maskIncludesCategory(p.passThroughMask, 'character')) {
                for (const target of allCharacters) {
                    if (target.state.identity.id === p.ownerId || target.state.combat.isDead) continue

                    const tp = target.body.translation()
                    v3Set(_tmpVec,
                        bulletPos.x - tp.x,
                        bulletPos.y - tp.y,
                        bulletPos.z - tp.z,
                    )
                    const dist = v3Length(_tmpVec)

                    /* 命中判定：有受击子块时按「本帧位移线段（prev→cur）× 任一子块」扫掠检测
                     * （避免高速弹单点采样跨过较小的肢体受击块而漏判）；无则回退宽容半径 */
                    const blocks = target.state.hurtBlocks
                    let hitHurtBlocks: readonly string[] | undefined
                    if (blocks !== undefined && blocks.length > 0) {
                        let hit: string[] | undefined
                        for (const b of blocks) {
                            if (segmentIntersectsHurt(p.prevX, p.prevY, p.prevZ, bulletPos.x, bulletPos.y, bulletPos.z, b)) {
                                if (hit === undefined) hit = []
                                hit.push(b.id)
                            }
                        }
                        hitHurtBlocks = hit
                    } else if (dist <= PROJECTILE_HIT_RADIUS) {
                        hitHurtBlocks = FALLBACK_HURT_BLOCK
                    }
                    if (hitHurtBlocks === undefined) continue
                    if (p.hitCharacterIds.has(target.state.identity.id)) continue

                    if (p.ownerAttackTendency(p.ownerFaction, target.state.combat.faction)) {
                        if (isDamageImmune(target.state.combat)) continue

                        /* 盾格挡补扫 —— 盾遮挡体位于宽容半径内，正面来弹跨入半径的当帧未必扫到盾（盾在角色
                         * 中心之前、半径之内）。命中举盾目标时，沿「弹丸 → 身体中心」补做一次盾形状扫描，
                         * 命中即按格挡结算并消耗子弹（爆炸弹丸无视盾）。 */
                        if (p.explosionRadius <= 0 && getShieldOwner !== undefined
                            && target.state.combat.block !== undefined && target.state.combat.blocking && target.state.combat.guard > 0
                            && !maskIncludesCategory(p.passThroughMask, 'shield')) {
                            v3Set(_sweepOrigin, bulletPos.x, bulletPos.y, bulletPos.z)
                            v3Set(_sweepVelocity, tp.x - bulletPos.x, tp.y - bulletPos.y, tp.z - bulletPos.z)
                            const blockSweep = world.castShape(
                                _sweepOrigin, IDENTITY_ROTATION, _sweepVelocity, bulletShape,
                                0, 1, true,
                                undefined, undefined, p.collider, p.body,
                                (collider) => {
                                    if (collisionCategoryOf(collider.collisionGroups()) !== 'shield') return false
                                    return getShieldOwner(collider.handle) === target.state.identity.id
                                },
                            )
                            if (blockSweep) {
                                const toi = blockSweep.time_of_impact
                                resolveShieldBlock(
                                    p, target,
                                    _sweepOrigin.x + _sweepVelocity.x * toi,
                                    _sweepOrigin.y + _sweepVelocity.y * toi,
                                    _sweepOrigin.z + _sweepVelocity.z * toi,
                                    i,
                                )
                                hit = true
                                break
                            }
                        }

                        if (p.explosionRadius > 0) {
                            detonateAt(p, bulletPos.x, bulletPos.y, bulletPos.z, allCharacters)
                        } else {
                            /* 命中闪光贴到目标表面（沿「目标 → 弹丸」方向偏移），
                             * 避免高速弹在距目标最远 1 个宽容半径处生成悬空闪光 */
                            const surfaceOffset = dist > 1e-4
                                ? Math.min(dist, EFFECT_IMPACT_SURFACE_OFFSET) / dist
                                : 0
                            effects.hit(
                                tp.x + _tmpVec.x * surfaceOffset,
                                tp.y + _tmpVec.y * surfaceOffset,
                                tp.z + _tmpVec.z * surfaceOffset,
                                p.impactColor,
                            )
                            /* 冲击方向 = 弹丸 → 目标（水平）：伤害事件携带并与击退共用 */
                            v3Set(_tmpVec, tp.x - bulletPos.x, 0, tp.z - bulletPos.z)
                            const len = v3Length(_tmpVec)
                            const hasDir = len > 0.0001
                            const dirX = hasDir ? _tmpVec.x / len : 0
                            const dirZ = hasDir ? _tmpVec.z / len : 0

                            applyDamage(target.state.combat, {
                                sourceId: p.ownerId,
                                targetId: target.state.identity.id,
                                damageType: p.damageType,
                                baseAmount: p.damage,
                                finalAmount: p.damage,
                                skillId: 'ranged',
                                impact: p.impact,
                                poiseDamage: p.poiseDamage,
                                hitHurtBlocks,
                                ...(hasDir ? {dirX, dirZ} : {}),
                            })

                            if (p.knockbackForce > 0 && hasDir) {
                                target.body.applyImpulseAtPoint(
                                    {
                                        x: dirX * p.knockbackForce,
                                        y: 1,
                                        z: dirZ * p.knockbackForce,
                                    },
                                    target.body.translation(),
                                    true,
                                )
                            }
                            p.hitCharacterIds.add(target.state.identity.id)
                            chainFrom(p, tp.x, tp.y, tp.z, allCharacters)
                        }
                    }

                    /* 激光等穿透弹：命中后继续飞行，同一段可贯穿多个目标 */
                    if (p.explosionRadius <= 0 && p.pierceRemaining > 0 && p.hitCharacterIds.has(target.state.identity.id)) {
                        p.pierceRemaining -= 1
                        continue
                    }

                    release(i)
                    hit = true
                    break
                }
            }

            /* 2) 世界受击目标（可破坏道具）：按来源过滤，返回是否消费由目标决定 */
            if (!hit) {
                const worldTargets = getWorldTargets?.()
                if (worldTargets !== undefined) {
                    for (const wt of worldTargets) {
                        if (wt.dead) continue
                        if (Math.abs(bulletPos.x - wt.x) > wt.hx + PROJECTILE_HIT_RADIUS
                            || Math.abs(bulletPos.y - wt.y) > wt.hy + PROJECTILE_HIT_RADIUS
                            || Math.abs(bulletPos.z - wt.z) > wt.hz + PROJECTILE_HIT_RADIUS) continue
                        v3Set(_tmpVec, wt.x - bulletPos.x, 0, wt.z - bulletPos.z)
                        const wlen = v3Length(_tmpVec)
                        const hasDir = wlen > 0.0001
                        const dirX = hasDir ? _tmpVec.x / wlen : 0
                        const dirZ = hasDir ? _tmpVec.z / wlen : 0
                        if (wt.onAttacked('ranged', p.damageType, p.damage, dirX, dirZ)) {
                            if (p.explosionRadius > 0) {
                                detonateAt(p, bulletPos.x, bulletPos.y, bulletPos.z, allCharacters)
                            } else {
                                effects.hit(bulletPos.x, bulletPos.y, bulletPos.z, p.impactColor)
                            }
                            release(i)
                            hit = true
                            break
                        }
                    }
                }
            }

            /* 3) 场景几何命中 —— 扫描「上一帧位置 → 当前位置」整段位移，
             * 高速子弹不会穿过薄碰撞体；命中可穿过类别之外的场景几何即消失（爆炸子弹就地引爆） */
            if (!hit) {
                const dx = bulletPos.x - p.prevX
                const dy = bulletPos.y - p.prevY
                const dz = bulletPos.z - p.prevZ
                if (dx !== 0 || dy !== 0 || dz !== 0) {
                    v3Set(_sweepOrigin, p.prevX, p.prevY, p.prevZ)
                    v3Set(_sweepVelocity, dx, dy, dz)
                    const sweep = world.castShape(
                        _sweepOrigin, IDENTITY_ROTATION, _sweepVelocity, bulletShape,
                        0, 1, true,
                        undefined, undefined, p.collider, p.body,
                        collider => (collider.handle !== groundHandle || Math.min(p.prevY, bulletPos.y) <= groundContact)
                            && blocksBullet(collider, p.passThroughMask),
                    )
                    if (sweep) {
                        // 大地面盒的球扫掠可能提前数厘米接触。仅在穿越其顶面时按球底精确求交。
                        const toi = sweep.collider.handle === groundHandle && p.prevY > groundContact && bulletPos.y <= groundContact
                            ? (groundContact - p.prevY) / dy : sweep.time_of_impact
                        const hx = p.prevX + dx * toi
                        const hy = p.prevY + dy * toi
                        const hz = p.prevZ + dz * toi
                        if (p.explosionRadius > 0) {
                            detonateAt(p, hx, hy, hz, allCharacters)
                        } else {
                            effects.hit(hx, hy, hz, p.impactColor)
                        }
                        release(i)
                        hit = true
                    }
                }
            }

            if (hit) continue

            // 高速俯射先处理扫掠命中点，越过地面只作为无地形命中时的兜底。
            if (p.explosionRadius > 0 && bulletPos.y < PROJECTILE_GROUND_DETONATE_Y) {
                detonateAt(p, bulletPos.x, bulletPos.y, bulletPos.z, allCharacters)
                release(i)
                continue
            }
            p.prevX = bulletPos.x
            p.prevY = bulletPos.y
            p.prevZ = bulletPos.z

            const lv = p.body.linvel()
            if (v3Length(lv) < PROJECTILE_MIN_SPEED) {
                release(i)
            }
        }
    }

    const clear = (): void => {
        for (const p of active) {
            if (p.visual !== undefined) {
                visualPool.release(p.visual)
                p.visual = undefined
            }
            projectilePool.release(p)
        }
        active.length = 0
        effects.clear()
    }

    return {
        spawn,
        update,
        clear,
        count: () => active.length,
        visitFlights: visit => {
            for (const p of active) visit(p.body.translation(), p.body.linvel())
        },
        effectCount: () => effects.activeCount(),
        shiftOrigin: (dx, dz) => {
            for (const p of active) {
                p.prevX += dx
                p.prevZ += dz
                if (p.visual) {
                    p.visual.group.position.x += dx
                    p.visual.group.position.z += dz
                    p.visual.trail?.shiftOrigin(dx, dz)
                }
            }
            effects.shiftOrigin(dx, dz)
        },
    }
}
