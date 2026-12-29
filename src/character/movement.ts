/** 未计装备和负重的地面基础速度，单位为米/秒。 */
const defaults = {
    humanoid: {speed: 1, sprintSpeed: 3.2},
    horse: {speed: 2, sprintSpeed: 5.6},
    wolf: {speed: 1.5, sprintSpeed: 3.8},
    wyvern: {speed: 1.6, sprintSpeed: 3.6},
} as const

export const movementDefaults = (bodyFormId?: string): Readonly<{speed: number; sprintSpeed: number}> =>
    bodyFormId && Object.hasOwn(defaults, bodyFormId)
        ? defaults[bodyFormId as keyof typeof defaults]
        : defaults.humanoid
