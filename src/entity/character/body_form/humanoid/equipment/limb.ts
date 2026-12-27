import type {LimbPieceConfig} from '../../../../../character/armor/types.ts'

/**
 * 肢体组件预设目录（骷髅 / 兽人 / 精灵 × 四槽位）：
 * - 复用护甲数值机制：逐类别防御、逐类别攻击加成、移速乘数，与护甲同一汇总口径；
 * - **默认 replace**：装备肢体即顶替对应槽位的人类肢体（空 / undefined / null 保留人类肢体）；
 * - 颜色随阵营：种族主色由配方声明，披挂 / 束带 / 发色取自角色阵营调色板（换阵营重着色）。
 * - 数值护栏：单件逐类别防御 ≤ 2、攻击加成 ≤ 1，避免与护甲叠加后过度膨胀。
 * - 种族倾向：骷髅法抗敏捷、兽人物防物攻厚重、精灵均衡魔攻灵动。
 */
const LIMB_PIECES: Record<string, LimbPieceConfig> = {
    /* ── 骷髅（骨白主色 / 法抗 · 敏捷） ── */
    skeleton_head: {
        id: 'skeleton_head', weight: 0, name: '骷髅头颅', slot: 'head',
        defense: {physical: 0, magic: 1},
        attack: {physical: 0, magic: 1},
        moveSpeedMultiplier: 1,
        mesh: {race: 'skeleton', color: 0xe6e2d3, accentColor: 0x8a8578},
        colliders: [],
        hurtBoxes: [],
    },
    skeleton_arms: {
        id: 'skeleton_arms', weight: 0, name: '骷髅臂骨', slot: 'arms',
        defense: {physical: 0, magic: 1},
        attack: {physical: 0, magic: 1},
        moveSpeedMultiplier: 1.02,
        mesh: {race: 'skeleton', color: 0xe6e2d3, accentColor: 0x8a8578},
        colliders: [],
        hurtBoxes: [],
    },
    skeleton_body: {
        id: 'skeleton_body', weight: 0, name: '骷髅躯干', slot: 'body',
        defense: {physical: 1, magic: 1},
        attack: {physical: 0, magic: 0},
        moveSpeedMultiplier: 1,
        mesh: {race: 'skeleton', color: 0xe6e2d3, accentColor: 0x8a8578},
        colliders: [],
        hurtBoxes: [],
    },
    skeleton_legs: {
        id: 'skeleton_legs', weight: 0, name: '骷髅腿骨', slot: 'legs',
        defense: {physical: 0, magic: 1},
        attack: {physical: 0, magic: 0},
        moveSpeedMultiplier: 1.05,
        mesh: {race: 'skeleton', color: 0xe6e2d3, accentColor: 0x8a8578},
        colliders: [],
        hurtBoxes: [],
    },

    /* ── 兽人（绿皮主色 / 物防 · 物攻厚重） ── */
    orc_head: {
        id: 'orc_head', weight: 0, name: '兽人头颅', slot: 'head',
        defense: {physical: 2, magic: 0},
        attack: {physical: 0, magic: 0},
        moveSpeedMultiplier: 0.98,
        mesh: {race: 'orc', color: 0x6f9a4a, accentColor: 0x35502a},
        colliders: [],
        hurtBoxes: [],
    },
    orc_arms: {
        id: 'orc_arms', weight: 0, name: '兽人臂膀', slot: 'arms',
        defense: {physical: 1, magic: 0},
        attack: {physical: 1, magic: 0},
        moveSpeedMultiplier: 0.97,
        mesh: {race: 'orc', color: 0x6f9a4a, accentColor: 0x35502a},
        colliders: [],
        hurtBoxes: [],
    },
    orc_body: {
        id: 'orc_body', weight: 0, name: '兽人躯干', slot: 'body',
        defense: {physical: 2, magic: 0},
        attack: {physical: 1, magic: 0},
        moveSpeedMultiplier: 0.95,
        mesh: {race: 'orc', color: 0x6f9a4a, accentColor: 0x35502a},
        colliders: [],
        hurtBoxes: [],
    },
    orc_legs: {
        id: 'orc_legs', weight: 0, name: '兽人腿脚', slot: 'legs',
        defense: {physical: 1, magic: 0},
        attack: {physical: 0, magic: 0},
        moveSpeedMultiplier: 0.96,
        mesh: {race: 'orc', color: 0x6f9a4a, accentColor: 0x35502a},
        colliders: [],
        hurtBoxes: [],
    },

    /* ── 精灵（苍白皮主色 / 均衡魔攻 · 灵动） ── */
    elf_head: {
        id: 'elf_head', weight: 0, name: '精灵头颅', slot: 'head',
        defense: {physical: 0, magic: 1},
        attack: {physical: 0, magic: 1},
        moveSpeedMultiplier: 1.02,
        mesh: {race: 'elf', color: 0xe8d3b0, accentColor: 0x8fbf6f},
        colliders: [],
        hurtBoxes: [],
    },
    elf_arms: {
        id: 'elf_arms', weight: 0, name: '精灵手臂', slot: 'arms',
        defense: {physical: 1, magic: 0},
        attack: {physical: 0, magic: 1},
        moveSpeedMultiplier: 1,
        mesh: {race: 'elf', color: 0xe8d3b0, accentColor: 0x8fbf6f},
        colliders: [],
        hurtBoxes: [],
    },
    elf_body: {
        id: 'elf_body', weight: 0, name: '精灵身躯', slot: 'body',
        defense: {physical: 1, magic: 2},
        attack: {physical: 0, magic: 0},
        moveSpeedMultiplier: 1,
        mesh: {race: 'elf', color: 0xe8d3b0, accentColor: 0x8fbf6f},
        colliders: [],
        hurtBoxes: [],
    },
    elf_legs: {
        id: 'elf_legs', weight: 0, name: '精灵腿脚', slot: 'legs',
        defense: {physical: 0, magic: 1},
        attack: {physical: 0, magic: 0},
        moveSpeedMultiplier: 1.08,
        mesh: {race: 'elf', color: 0xe8d3b0, accentColor: 0x8fbf6f},
        colliders: [],
        hurtBoxes: [],
    },
}

/** 人形肢体预设（数据随体形分包拥有；`character/armor/` 只保留跨体形目录与汇总） */
export const HUMANOID_LIMB_PIECES: readonly LimbPieceConfig[] = Object.values(LIMB_PIECES)
    .map(piece => ({...piece, allowedBodyFormIds: ['humanoid']}))
