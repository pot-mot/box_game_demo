const INT_PATTERN = /^-?\d+$/

/** 严格解析整数输入：空串、小数、非数字或超出安全整数范围均返回 undefined */
export const parseStrictInt = (raw: string | number): number | undefined => {
    const text = String(raw).trim()
    if (!INT_PATTERN.test(text)) return undefined
    const value = Number(text)
    return Number.isSafeInteger(value) ? value : undefined
}
