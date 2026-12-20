/** 受击闪红持续时间（秒） */
export const DAMAGE_FLASH_DURATION = 0.15
/** 受击闪红：材质固有色 */
export const DAMAGE_FLASH_COLOR = 0xff0000
/** 受击闪红：自发光（暗红，避免纯色平面感） */
export const DAMAGE_FLASH_EMISSIVE = 0x330000

/** 翻滚无敌帧材质表现：半透明白（幽灵化） */
export const INVINCIBLE_FLASH_COLOR = 0xffffff
/** 翻滚无敌帧自发光（提高白度，弱光环境下也醒目） */
export const INVINCIBLE_FLASH_EMISSIVE = 0x666666
/** 翻滚无敌帧材质不透明度 */
export const INVINCIBLE_FLASH_OPACITY = 0.45

/** 攻击判定箱（武器命中箱）调试线框颜色（红色） */
export const ATTACK_HIT_BOX_COLOR = 0xff4422
/** 攻击判定箱未处于命中窗口时的不透明度（激活时恢复 100%） */
export const ATTACK_HIT_BOX_INACTIVE_OPACITY = 0.5
/** 受击箱调试线框颜色 */
export const TARGET_HIT_BOX_COLOR = 0x22ddff
/** 攻击检测箱调试线框颜色（橙色，区别于红色伤害判定箱） */
export const ATTACK_DETECT_BOX_COLOR = 0xff9922
/** 视线检测扇形调试线条颜色（蓝色） */
export const VISION_DEBUG_COLOR = 0x3366ff
