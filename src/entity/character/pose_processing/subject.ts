import type {CharacterEntity, CharacterState} from '../../../character/types.ts'

/** 姿态任务只读取动作和支撑所需数据。原地展示没有参与运动的刚体。 */
export interface PoseSubject {
    readonly body?: CharacterEntity['body']
    readonly previewVelocity?: {x: number; y: number; z: number}
    readonly mesh: Pick<CharacterEntity['mesh'], 'rotation'>
    readonly stateMachine: Pick<CharacterEntity['stateMachine'], 'currentState'>
    readonly state: {
        readonly config: Pick<CharacterState['config'], 'bodyFormId' | 'scale' | 'speed'>
        readonly identity: Pick<CharacterState['identity'], 'id'>
        readonly physics: Pick<CharacterState['physics'], 'isOnGround'>
        readonly combat: Pick<CharacterState['combat'], 'activeSegment'>
        readonly animation: {
            readonly params: Pick<CharacterState['animation']['params'],
                'attackTotalProgress' | 'horizontalSpeed' | 'verticalSpeed' | 'forwardSpeed' | 'handedness' | 'drive' | 'landing'>
        }
        support: CharacterState['support']
    }
}

const STATIONARY_VELOCITY = {x: 0, y: 0, z: 0} as const

export const poseVelocity = (subject: PoseSubject) =>
    subject.body?.linvel() ?? subject.previewVelocity ?? STATIONARY_VELOCITY
