const KEY = 'box_demo_camera_shake'

const load = (): boolean => {
    try {
        return localStorage.getItem(KEY) !== 'false'
    } catch {
        return true
    }
}

let enabled = load()

export const cameraShakeEnabled = (): boolean => enabled
export const setCameraShake = (value: boolean): void => {
    enabled = value
    try {
        localStorage.setItem(KEY, String(value))
    } catch {
        /* 存储受限时仍保留本次会话的选择。 */
    }
}
