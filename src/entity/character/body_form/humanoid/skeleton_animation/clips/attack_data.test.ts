import {describe, it, expect} from 'vitest'
import {ATTACK_CLIPS} from '../../../../../../entity/character/body_form/humanoid/skeleton_animation/attack_clips/index.ts'
import {orderedSegments, type AttackSegment} from '../../../../../../character/weapon/attack_chain.ts'
import {weaponAttacksOf, weaponsOfForm} from '../../../../../../character/weapon/catalog.ts'
import {HUMANOID_BODY_FORM_ID} from '../../../index.ts'
import {GAIT} from '../../skeleton/support.ts'
import {getAttackClipById} from './attack_clips.ts'
import {CHARACTER_JOINT_IDS} from './base_clips.ts'
import {compileAuthoredAttackClip} from '../../../common/skeleton_animation/authored_attack.ts'
import {buildCharacterSkeletonDefinition} from '../../skeleton/skeleton.ts'
import {SUPPORT_HAND_ATTACKS} from './generated/support_hand_attacks.ts'
import {needsBakedSupportHand, weaponOfClip} from './support_hand_bake.ts'

const segments = weaponsOfForm(HUMANOID_BODY_FORM_ID).flatMap(weapon =>
    weapon.attackModules.flatMap(module => orderedSegments(weaponAttacksOf(weapon, module.id))),
)

/** 段实际引用的 clip id（空手通过 poseRef 复用短剑段） */
const clipIdOf = (segment: AttackSegment): string => segment.poseId

describe('攻击段作者数据', () => {
    it('武器链段与作者数据一一对应（无孤儿、无缺失）', () => {
        const expected = new Set(segments.map(clipIdOf))
        const actual = new Set(Object.keys(ATTACK_CLIPS))
        expect([...expected].filter(id => !actual.has(id))).toEqual([])
        expect([...actual].filter(id => !expected.has(id))).toEqual([])
    })

    it('所有人型攻击声明骨盆和腿部轨道，落脚配置可供支撑链采样', () => {
        for (const segment of segments) {
            const id = segment.poseId
            const clip = ATTACK_CLIPS[id]!
            expect(clip.positions?.pelvis?.length, id).toBe(clip.times.length)
            for (const joint of ['rightLegHip', 'rightLegKnee', 'leftLegHip', 'leftLegKnee']) {
                expect(clip.joints[joint]?.length, id + '/' + joint).toBe(clip.times.length)
            }
            const step = {fixedHeight: 0, weight: 0, forward: 0, rear: 0, rearLift: 0, lift: 0, left: false}
            for (const time of clip.times) {
                expect(GAIT.attackStep?.(id, time / clip.duration, step), id).toBe(true)
                expect(Object.values(step).every(v => typeof v === 'boolean' || Number.isFinite(v)), id).toBe(true)
            }
        }
    })

    it('时间栅格合法，关节列长度一致，时长等于段总时长', () => {
        for (const segment of segments) {
            const clipId = clipIdOf(segment)
            const authored = ATTACK_CLIPS[clipId]
            expect(authored, clipId).toBeDefined()
            if (authored === undefined) continue
            expect(authored.times[0], clipId).toBe(0)
            expect(authored.times.at(-1), clipId).toBeCloseTo(segment.duration + segment.recovery, 6)
            for (let index = 1; index < authored.times.length; index++) {
                expect(authored.times[index], clipId).toBeGreaterThan(authored.times[index - 1]!)
            }
            for (const [jointId, rotations] of Object.entries(authored.joints)) {
                expect(rotations.length, `${clipId}/${jointId}`).toBe(authored.times.length)
            }
        }
    })

    it('编译后的 clip 只包含作者显式声明的关节与支撑手轨', () => {
        for (const segment of segments) {
            const clipId = clipIdOf(segment)
            const authored = ATTACK_CLIPS[clipId]!
            const expected = new Set(Object.keys(authored.joints))
            if (SUPPORT_HAND_ATTACKS[clipId] !== undefined) {
                expected.add('leftArmShoulder')
                expected.add('leftArmElbow')
            }
            const clip = getAttackClipById(clipId)
            expect(new Set(clip.jointTracks.map(track => track.targetId)), clipId).toEqual(expected)
        }
    })

    it('拒绝当前骨架不存在的作者关节', () => {
        expect(() => compileAuthoredAttackClip('bad', {
            duration: 1,
            times: [0, 1],
            joints: {notAJoint: [[0, 0, 0], [0, 0, 0]]},
        }, buildCharacterSkeletonDefinition(), CHARACTER_JOINT_IDS)).toThrow(/不存在的关节/)
    })

    it('双手段有支撑手数据，非双手段没有', () => {
        for (const segment of segments) {
            const clipId = clipIdOf(segment)
            const baked = needsBakedSupportHand(clipId)
            expect(SUPPORT_HAND_ATTACKS[clipId] !== undefined, clipId).toBe(baked)
            if (baked) expect(weaponOfClip(clipId), clipId).toBeDefined()
        }
    })

    it('事件轨落在段内，主/副手 on/off 成对', () => {
        for (const segment of segments) {
            const clipId = clipIdOf(segment)
            const records = getAttackClipById(clipId).eventTracks.flatMap(track => track.records)
            const active = new Set<string>()
            const seen = new Set<string>()
            for (const record of records) {
                expect(record.time, clipId).toBeGreaterThanOrEqual(0)
                expect(record.time, clipId).toBeLessThanOrEqual(segment.duration + segment.recovery)
                if (record.eventName !== 'hitbox_on' && record.eventName !== 'hitbox_off') continue
                const slot = String(record.params?.slotKey ?? 'main_hand').replace(/^weapon:/, '')
                const opening = record.eventName === 'hitbox_on'
                expect(active.has(slot), `${clipId}/${slot}@${record.time}`).toBe(!opening)
                if (opening) {
                    seen.add(slot)
                    active.add(slot)
                } else active.delete(slot)
            }
            expect(seen.has('main_hand'), clipId).toBe(true)
            expect(active.size, clipId).toBe(0)
        }
    })
})
