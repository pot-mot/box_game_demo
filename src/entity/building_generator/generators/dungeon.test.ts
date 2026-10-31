import {describe, it, expect} from 'vitest'
import type {SurfaceMaterialId} from '../../../render/materials/index.ts'
import {generateDungeonLayout, writeDungeon} from './dungeon.ts'
import type {BlockWriter} from './structures.ts'

const config = {recipe: 'dungeon', seed: 42, sizeX: 44, sizeY: 20, sizeZ: 44}

describe('地牢布局', () => {
    it('严格采用配置尺寸，生成多层、多个不规则且不重叠的房间', () => {
        const layout = generateDungeonLayout(config)
        expect(layout.sizeX).toBe(config.sizeX)
        expect(layout.sizeY).toBe(config.sizeY)
        expect(layout.sizeZ).toBe(config.sizeZ)
        expect(layout.levels).toBeGreaterThanOrEqual(2)
        expect(layout.rooms.length).toBeGreaterThanOrEqual(layout.levels * 3)
        expect(layout.doors.length).toBeGreaterThan(0)
        expect(layout.anchors.some(anchor => anchor.id.startsWith('door_'))).toBe(true)
        for (const level of Array.from({length: layout.levels}, (_, i) => i)) {
            const rooms = layout.rooms.filter(room => room.level === level)
            const top = level === layout.levels - 1
            const occupied = new Set<string>()
            for (const room of rooms) {
                /* 顶层天花板强制顶到 sizeY - 1，保证 +Y 边缘有砖块 */
                if (top) expect(room.floorY + room.wallHeight).toBe(layout.sizeY - 1)
                for (const [x, z] of room.list) {
                    const key = `${x},${z}`
                    expect(occupied.has(key)).toBe(false)
                    occupied.add(key)
                    expect(x).toBeGreaterThanOrEqual(3)
                    expect(z).toBeGreaterThanOrEqual(3)
                    expect(x).toBeLessThan(layout.sizeX - 3)
                    expect(z).toBeLessThan(layout.sizeZ - 3)
                }
            }
        }
    })

    it('矩形尺寸分别生效，不再压成正方形', () => {
        const rectangular = {...config, sizeX: 30, sizeY: 12, sizeZ: 20}
        const layout = generateDungeonLayout(rectangular)
        expect(layout.sizeX).toBe(30)
        expect(layout.sizeY).toBe(12)
        expect(layout.sizeZ).toBe(20)
        expect(layout.levels).toBe(1)
        expect(layout.rooms.length).toBeGreaterThan(0)
        for (const room of layout.rooms) {
            /* 单层时首层即顶层，天花板必须顶到 sizeY - 1 */
            expect(room.floorY + room.wallHeight).toBe(rectangular.sizeY - 1)
            for (const [x, z] of room.list) {
                expect(x).toBeGreaterThanOrEqual(0)
                expect(x).toBeLessThan(rectangular.sizeX)
                expect(z).toBeGreaterThanOrEqual(0)
                expect(z).toBeLessThan(rectangular.sizeZ)
            }
        }
        for (const anchor of layout.anchors) {
            expect(anchor.position[0]).toBeGreaterThanOrEqual(0)
            expect(anchor.position[0]).toBeLessThan(rectangular.sizeX)
            expect(anchor.position[2]).toBeGreaterThanOrEqual(0)
            expect(anchor.position[2]).toBeLessThan(rectangular.sizeZ)
        }
    })

    it('同种子布局确定，且存在垂直交通', () => {
        const a = generateDungeonLayout(config)
        const b = generateDungeonLayout(config)
        expect(a.rooms.map(room => room.id)).toEqual(b.rooms.map(room => room.id))
        expect(a.doors.map(door => door.position)).toEqual(b.doors.map(door => door.position))
        expect(a.elevators.length + a.spirals.length).toBeGreaterThan(0)
    })

    it('写入体素且包含房间地板与墙体', () => {
        const blocks = new Map<string, SurfaceMaterialId>()
        const writer: BlockWriter = {
            set: (x, y, z, material) => { blocks.set(`${x},${y},${z}`, material) },
            clear: (x, y, z) => { blocks.delete(`${x},${y},${z}`) },
        }
        writeDungeon(config, writer)
        expect(blocks.size).toBeGreaterThan(1000)
        expect([...blocks.values()].some(material => material === 'brick')).toBe(true)
        expect([...blocks.values()].some(material => material === 'rock')).toBe(true)
    })

    it('底面铺满请求范围，且全部体素不越界', () => {
        const rectangular = {...config, sizeX: 30, sizeY: 12, sizeZ: 20}
        const blocks = new Map<string, SurfaceMaterialId>()
        const writer: BlockWriter = {
            set: (x, y, z, material) => { blocks.set(`${x},${y},${z}`, material) },
            clear: (x, y, z) => { blocks.delete(`${x},${y},${z}`) },
        }
        writeDungeon(rectangular, writer)

        let maxY = Number.NEGATIVE_INFINITY
        for (const cell of blocks.keys()) {
            const [x, y, z] = cell.split(',').map(Number)
            expect(x).toBeGreaterThanOrEqual(0)
            expect(x).toBeLessThan(rectangular.sizeX)
            expect(y).toBeGreaterThanOrEqual(0)
            expect(y).toBeLessThan(rectangular.sizeY)
            expect(z).toBeGreaterThanOrEqual(0)
            expect(z).toBeLessThan(rectangular.sizeZ)
            maxY = Math.max(maxY, y)
        }
        /* 顶层天花板顶到 sizeY - 1，保证 +Y 边缘有砖块 */
        expect(maxY).toBe(rectangular.sizeY - 1)

        /* 底面 y=0 必须铺满完整 X/Z 范围，四边与原点都有砖块贴合 */
        for (let x = 0; x < rectangular.sizeX; x++) {
            for (let z = 0; z < rectangular.sizeZ; z++) {
                expect(blocks.get(`${x},0,${z}`)).toBe('rock')
            }
        }
    })

    it('极小尺寸仍只生成请求范围内的底面', () => {
        const tiny = {...config, sizeX: 2, sizeY: 1, sizeZ: 3}
        const blocks = new Map<string, SurfaceMaterialId>()
        const writer: BlockWriter = {
            set: (x, y, z, material) => { blocks.set(`${x},${y},${z}`, material) },
            clear: (x, y, z) => { blocks.delete(`${x},${y},${z}`) },
        }
        writeDungeon(tiny, writer)
        expect(blocks.size).toBe(6)
        for (const cell of blocks.keys()) {
            const [x, y, z] = cell.split(',').map(Number)
            expect(x).toBeGreaterThanOrEqual(0)
            expect(x).toBeLessThan(tiny.sizeX)
            expect(y).toBeGreaterThanOrEqual(0)
            expect(y).toBeLessThan(tiny.sizeY)
            expect(z).toBeGreaterThanOrEqual(0)
            expect(z).toBeLessThan(tiny.sizeZ)
        }
    })
})
