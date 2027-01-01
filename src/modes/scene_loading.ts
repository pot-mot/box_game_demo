import {ref} from 'vue'
import {mountVue} from '../ui/mount.ts'
import SceneLoading from './SceneLoading.vue'

export const showSceneLoading = () => {
    const failed = ref(false)
    const handle = mountVue(SceneLoading, {failed})
    let rendered = false
    return {
        close: handle.unmount,
        /** 就绪画面提交后再等一次刷新，确保首帧始终在遮罩下绘制。 */
        finishFrame: (): boolean => {
            if (!rendered) {
                rendered = true
                return false
            }
            handle.unmount()
            return true
        },
        fail: (error: unknown) => {
            console.error('场景加载失败', error)
            failed.value = true
        },
    }
}
