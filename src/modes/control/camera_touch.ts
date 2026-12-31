import {PLAYER_CLICK_DRAG_THRESHOLD} from './constants.ts'

interface CameraGestures {
    orbit: (dx: number, dy: number) => void
    pan?: (dx: number, dy: number) => void
    zoom: (ratio: number) => void
}

/** 只跟踪从场景画布开始的触点。增减手指时重新取样，避免切换手势引起跳变。 */
export const bindCameraTouch = (canvas: HTMLElement, gestures: CameraGestures, signal?: AbortSignal): () => void => {
    let count = 0, x = 0, y = 0, span = 0
    let moved = false
    const reset = () => { count = 0 }
    const sample = (event: TouchEvent) => {
        const touches = event.targetTouches
        const n = touches.length
        if (event.type !== 'touchstart' && !count) return
        if (event.type === 'touchstart' && n === 1) moved = false
        if (n > 1) moved = true
        if (moved && event.type !== 'touchmove' && event.cancelable) event.preventDefault()
        if (n === 0 || n > 2) {
            count = n
            return
        }
        const a = touches[0], b = touches[n - 1]
        const cx = (a.clientX + b.clientX) / 2, cy = (a.clientY + b.clientY) / 2
        const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
        if (event.type === 'touchmove' && count === n) {
            const dx = cx - x, dy = cy - y
            if (!moved && Math.hypot(dx, dy) < PLAYER_CLICK_DRAG_THRESHOLD) return
            if (event.cancelable) event.preventDefault()
            if (n === 1) {
                moved = true
                gestures.orbit(dx, dy)
            } else {
                if (span && distance) gestures.zoom(span / distance)
                gestures.pan?.(dx, dy)
            }
        }
        count = n
        x = cx
        y = cy
        span = distance
    }
    for (const type of ['touchstart', 'touchmove', 'touchend'] as const)
        canvas.addEventListener(type, sample, {passive: false, signal})
    canvas.addEventListener('touchcancel', reset, {signal})
    window.addEventListener('blur', reset, {signal})
    window.addEventListener('resize', reset, {signal})
    document.addEventListener('visibilitychange', reset, {signal})
    return reset
}
