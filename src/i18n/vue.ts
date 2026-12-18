import {readonly, ref, type DeepReadonly, type Ref} from 'vue'
import {getLocale, getLocales, onLocaleChange, setLocale, translate, type LocalKeyParam} from './index.ts'
import type {Locale} from './constants.ts'

const currentLocale = ref<Locale>(getLocale())

onLocaleChange(() => {
    currentLocale.value = getLocale()
})

/** 响应式当前语言（供 Vue 模板与计算属性直接订阅） */
export const reactiveLocale: DeepReadonly<Ref<Locale>> = readonly(currentLocale)

/** 响应式取文案：读取 `currentLocale.value` 建立依赖，语言切换时自动重渲染 */
export const t = (keyParam: LocalKeyParam): string => {
    void currentLocale.value
    return translate(keyParam)
}

export interface UseI18nResult {
    readonly locale: DeepReadonly<Ref<Locale>>
    readonly locales: readonly Locale[]
    readonly t: (keyParam: LocalKeyParam) => string
    readonly setLocale: (locale: Locale) => void
}

/** Vue 组件国际化组合函数 */
export const useI18n = (): UseI18nResult => ({
    locale: reactiveLocale,
    locales: getLocales(),
    t,
    setLocale,
})
