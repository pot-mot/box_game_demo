import {defineConfig} from 'vitest/config'
import vue from '@vitejs/plugin-vue'

// 只把无需角色注册表、模型和 DOM 的模块放入纯逻辑组。
const logic = [
    'src/{physics,skeleton,world}/**/*.test.ts',
    'src/inventory/grid.test.ts',
    'src/entity/building_generator/{grid,generators}/**/*.test.ts',
]
const stress = ['src/**/*.stress.test.ts']
const perf = ['src/**/*.perf.test.ts', 'src/entity/character/pose_processing/performance.test.ts']
const scene = {environment: 'happy-dom', setupFiles: ['./src/test_setup.ts']}

export default defineConfig(({mode}) => ({
    plugins: [vue()],
    test: {
        globals: true,
        ...(mode === 'stress' || mode === 'grounding-perf'
            ? {...scene, include: mode === 'stress' ? stress : perf}
            : {projects: [
                {extends: true, test: {name: 'logic', environment: 'node', include: logic, exclude: [...stress, ...perf]}},
                {extends: true, test: {name: 'scene', ...scene, include: ['src/**/*.test.ts'], exclude: [...logic, ...stress, ...perf]}},
            ]}),
    },
}))
