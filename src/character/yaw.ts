/** 朝向可连续累积多圈。返回从当前朝向到目标的最短有符号转角（弧度）。 */
export const yawDelta = (target: number, current: number): number => {
    const delta = target - current
    return Math.atan2(Math.sin(delta), Math.cos(delta))
}
