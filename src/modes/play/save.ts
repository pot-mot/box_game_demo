import type {ModeInfoJSON} from '../../save_load/types.ts'

/** play 模式的持久化附加数据（存于 modeInfo.play） */
export type PlaySaveData = Pick<NonNullable<ModeInfoJSON['play']>, 'inventory' | 'teleports'>
