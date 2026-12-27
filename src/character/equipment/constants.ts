export const DEFAULT_LOAD_CAPACITY = 40

/** 各档上界包含等号。旧档超过上限时仍应用沉重档。 */
export const LOAD_TIERS = [
    {id: 'light', limit: 0.25, walk: 1, sprint: 1, jump: 1, swim: 1, fly: 1},
    {id: 'normal', limit: 0.5, walk: 0.98, sprint: 0.95, jump: 0.95, swim: 0.95, fly: 0.95},
    {id: 'heavy', limit: 0.75, walk: 0.95, sprint: 0.9, jump: 0.85, swim: 0.85, fly: 0.85},
    {id: 'burdened', limit: 1, walk: 0.9, sprint: 0.8, jump: 0.75, swim: 0.7, fly: 0.7},
] as const
