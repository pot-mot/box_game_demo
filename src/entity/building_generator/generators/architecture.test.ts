import {describe, it, expect} from 'vitest'
import {
    stairs,
    spiralStairs,
    pitchedRoof,
    corridor,
    dougong,
    pillar,
    rotateQuarter,
    floorSlab,
    pointedArchOpening,
    crenellationWall,
    flyingButtress,
    gothicSpire,
    weatheringErode,
} from './architecture.ts'
import type {BlockWriter} from './structures.ts'
import type {SurfaceMaterialId} from '../../../render/materials/index.ts'

const recorder = (): {writer: BlockWriter; blocks: Map<string, SurfaceMaterialId>} => {
    const blocks = new Map<string, SurfaceMaterialId>()
    const key = (x: number, y: number, z: number): string => `${x},${y},${z}`
    return {
        blocks,
        writer: {
            set: (x, y, z, material) => { blocks.set(key(x, y, z), material) },
            clear: (x, y, z) => { blocks.delete(key(x, y, z)) },
        },
    }
}

describe('建筑结构原语', () => {
    it('rotateQuarter 覆盖四个方向', () => {
        expect(rotateQuarter(1, 0, 0)).toEqual([1, 0])
        expect(rotateQuarter(1, 0, 1)).toEqual([0, 1])
        expect(rotateQuarter(1, 0, 2)).toEqual([-1, 0])
        expect(rotateQuarter(1, 0, 3)).toEqual([0, -1])
    })

    it('直跑楼梯每级高度递增 1、可连续攀爬', () => {
        const {writer, blocks} = recorder()
        stairs(writer, 0, 0, 0, 0, 6, 3, 'brick')
        for (let i = 0; i < 6; i++) {
            expect(blocks.has(`${i},${i},0`)).toBe(true)
        }
    })

    it('旋转楼梯连续生成且高度覆盖行程', () => {
        const {writer, blocks} = recorder()
        spiralStairs(writer, 0, 0, 0, 3, 8, 'rock')
        expect(blocks.size).toBeGreaterThan(0)
        const ys = new Set([...blocks.keys()].map(k => Number(k.split(',')[1])))
        expect(ys.has(0)).toBe(true)
        expect(ys.has(7)).toBe(true)
    })

    it('斜屋顶首层檐口比墙体宽（外扩）', () => {
        const {writer, blocks} = recorder()
        pitchedRoof(writer, 0, 5, 0, 4, 4, 3, 'tile', 'x')
        /* y=5 层 x 范围应超出 [0,3]（外扩檐口） */
        const xsAtBase = [...blocks.keys()].filter(k => k.split(',')[1] === '5').map(k => Number(k.split(',')[0]))
        expect(Math.min(...xsAtBase)).toBeLessThan(0)
        expect(Math.max(...xsAtBase)).toBeGreaterThan(3)
    })

    it('廊桥两端连通且生成支柱', () => {
        const {writer, blocks} = recorder()
        corridor(writer, 0, 0, 5, 0, 3, 1, 'wood')
        expect(blocks.has('0,3,0')).toBe(true)
        expect(blocks.has('5,3,0')).toBe(true)
        /* 支柱：从 y=0 到桥面 */
        expect(blocks.has('0,0,0')).toBe(true)
    })

    it('斗拱与支柱生成实心结构', () => {
        const {writer, blocks} = recorder()
        pillar(writer, 0, 0, 0, 4, 'wood')
        expect(blocks.has('0,3,0')).toBe(true)
        dougong(writer, 0, 4, 0, 'wood')
        expect(blocks.has('1,6,1')).toBe(true)
    })

    it('地台填满矩形', () => {
        const {writer, blocks} = recorder()
        floorSlab(writer, 0, 0, 0, 3, 3, 'rock')
        expect(blocks.size).toBe(9)
    })

    it('哥特尖拱在实墙上开出尖顶通道并生成框边', () => {
        const {writer, blocks} = recorder()
        for (let x = -3; x <= 3; x++) {
            for (let y = 0; y <= 6; y++) writer.set(x, y, 0, 'dark_stone')
        }
        pointedArchOpening(writer, 0, 0, 0, 'x', 4, 5, 1, 'gilded_stone')
        expect(blocks.has('0,0,0')).toBe(false)
        expect(blocks.has('0,3,0')).toBe(false)
        expect(blocks.get('0,5,0')).toBe('gilded_stone')
    })

    it('锯齿垛口城墙生成交替垛头与马道', () => {
        const {writer, blocks} = recorder()
        crenellationWall(writer, 0, 0, 0, 0, 6, 4, 3, 'dark_stone', 'cracked_brick')
        expect(blocks.has('0,5,0')).toBe(true)
        expect(blocks.has('1,5,0')).toBe(false)
        expect(blocks.has('2,5,0')).toBe(true)
    })

    it('飞扶壁跨越高度并保持连续阶面', () => {
        const {writer, blocks} = recorder()
        flyingButtress(writer, 0, 2, 0, 0, 6, 4, 1, 'dark_stone', 'slate')
        expect(blocks.get('0,2,0')).toBe('slate')
        expect(blocks.get('5,6,0')).toBe('slate')
    })

    it('哥特尖塔屋顶逐层收尖并带锻铁顶尖', () => {
        const {writer, blocks} = recorder()
        gothicSpire(writer, 0, 6, 0, 5, 5, 6, 'slate', 'dark_stone')
        expect(blocks.get('2,13,2')).toBe('wrought_iron')
        expect(blocks.get('-1,6,0')).toBe('dark_stone')
    })

    it('风化侵蚀算子只作用于候选列表且结果确定性', () => {
        const run = (): Map<string, SurfaceMaterialId> => {
            const {writer, blocks} = recorder()
            const candidates: Array<readonly [number, number, number]> = []
            for (let x = 0; x < 40; x++) {
                writer.set(x, 0, 0, 'dark_stone')
                candidates.push([x, 0, 0])
            }
            writer.set(99, 0, 0, 'dark_stone')
            weatheringErode(writer, candidates, 42, 0.5)
            return blocks
        }
        const a = run()
        const b = run()
        expect([...a.entries()]).toEqual([...b.entries()])
        expect(a.get('99,0,0')).toBe('dark_stone')
        expect(a.size).toBeLessThan(41)
    })
})
