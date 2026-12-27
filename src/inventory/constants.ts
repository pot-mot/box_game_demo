/** 标准方块和普通材料共用的单堆容量。 */
export const STANDARD_STACK_LIMIT = 64
/** 恢复药的单堆容量，其他消耗品由各自的目录条目指定。 */
export const FLASK_STACK_LIMIT = 20
/** 回复药按容量配置单次恢复量。 */
export const FLASK_HEALING = {small: 10, medium: 20, large: 40} as const
