import {describe, it, expect} from 'vitest'
import {z} from 'zod'
import {parseSaveData} from './validation.ts'
import {SAVE_FORMAT_VERSION} from './types.ts'

/** 默认只读取受版本控制的样本，显式选择个人目录时才加载本地文件。 */
const local = import.meta.env.MODE === 'local-saves'
const files = local
    ? import.meta.glob<string>('../../saved/*.json', {query: '?raw', import: 'default'})
    : import.meta.glob<string>('./fixtures/*.json', {query: '?raw', import: 'default'})
const entries = Object.entries(files)
const rawSave = z.object({
    entities: z.array(z.object({type: z.string(), config: z.record(z.string(), z.unknown()).optional()})),
})

describe(local ? '个人存档检查' : '存档样本兼容读取', () => {
    it('至少存在一个存档文件', () => {
        expect(entries.length).toBeGreaterThan(0)
    })

    it.each(entries)('%s 可完整解析（无跳过实体）', async (_path, load) => {
        const raw = JSON.parse(await load()) as unknown
        const parsed = parseSaveData(raw)
        expect(parsed.skipped).toEqual([])
        expect(parsed.data.version).toBeLessThanOrEqual(SAVE_FORMAT_VERSION)
        if (!local) {
            const {entities} = rawSave.parse(raw)
            expect(parsed.data.entities).toHaveLength(entities.length)
            for (const [index, entity] of entities.entries()) {
                if (entity.type !== 'character') continue
                expect(parsed.data.entities[index]).toMatchObject({
                    type: 'character',
                    config: {aiEnabled: true, ...entity.config},
                })
            }
        }
    })

    it.each(entries)('%s 的角色装备分层且不含旧字段', async (path, load) => {
        const data = rawSave.parse(JSON.parse(await load()) as unknown)
        for (const entity of data.entities) {
            if (entity.type !== 'character' || entity.config === undefined) continue
            expect(entity.config.bodyFormId, path).toBeTypeOf('string')
            expect(entity.config.equipment, path).toBeTypeOf('object')
            for (const legacy of ['attack', 'offhand', 'holdMode', 'handedness', 'armor', 'limb', 'breathModuleId']) {
                expect(entity.config, `${path} 仍含旧字段 ${legacy}`).not.toHaveProperty(legacy)
            }
        }
    })
})
