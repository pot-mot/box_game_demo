import {
    BoxGeometry,
    Group,
    Mesh,
    MeshBasicMaterial,
    SphereGeometry,
    Vector3,
    type Object3D,
} from 'three'
import {reactive} from 'vue'
import type {ShowcaseModule} from '../module.ts'
import {setupShowcaseScene} from '../scene.ts'
import {setupClickFocus} from '../focus.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupBuildingGenerator} from '../../../entity/building_generator/world.ts'
import {
    CASTLE_PREFAB_SPECS,
    findCastlePrefabSpec,
    generateCastlePrefabLayout,
    type CastlePrefabId,
    type CastlePrefabLayout,
} from '../../../entity/building_generator/types/index.ts'
import {BUILDING_PROP_KINDS} from '../../../entity/building_generator/props/kinds.ts'
import {createPropMesh, disposePropMesh} from '../../../entity/building_generator/render/prop_mesh.ts'
import {RECIPE_LABELS} from '../../../entity/building_generator/ui/labels.ts'
import {SURFACE_MATERIAL_IDS, getSurfaceMaterial} from '../../../render/materials/index.ts'
import {mountVue} from '../../../ui/mount.ts'
import CastlePrefabsPanel, {type PrefabGalleryItem} from './CastlePrefabsPanel.vue'

interface PlacedPrefabEntry {
    readonly id: CastlePrefabId
    readonly worldId: number
    readonly origin: readonly [number, number, number]
    readonly layout: CastlePrefabLayout
}

const SOCKET_COLORS: Record<string, number> = {
    passage: 0x38bdf8,
    one_way: 0xf59e0b,
    locked: 0xf97316,
    rooftop: 0x4ade80,
    vertical: 0x60a5fa,
    world_portal: 0xc084fc,
}

const ANCHOR_COLORS: Record<string, number> = {
    bonfire: 0xfbbf24,
    loot: 0xfde047,
    boss: 0xef4444,
    patrol: 0xf87171,
    sniper: 0xfb7185,
    ambush: 0xe11d48,
    key_guard: 0xd946ef,
    ladder: 0x38bdf8,
    elevator: 0x60a5fa,
    switch: 0x2dd4bf,
    gate: 0xf59e0b,
    one_way_door: 0xf59e0b,
    locked_door: 0xf97316,
    teleport: 0xa855f7,
    breakable: 0xa3a3a3,
}

/**
 * 城堡预制结构图鉴子模块：
 * 统一预览全部 11 类史东薇尔参数化预制结构、15 种程序化表面材质与 13 种装饰模型，
 * 并可视化 Socket 接口与语义锚点，支持全景展台 / 单模块精览切换。
 */
export const castlePrefabsModule: ShowcaseModule = {
    id: 'castle_prefabs',
    title: 'showcase.module.castle_prefabs.title',
    description: 'showcase.module.castle_prefabs.desc',
    setup: host => {
        const sceneCtx = setupShowcaseScene(host.renderer)
        const shared = createSharedWorld()
        const building = setupBuildingGenerator(sceneCtx.scene, shared)

        sceneCtx.orbit.target.set(0, 8, 0)
        sceneCtx.orbit.setDistance(68)

        const overlayRoot = new Group()
        const assetStandRoot = new Group()
        sceneCtx.scene.add(overlayRoot, assetStandRoot)

        const placed: PlacedPrefabEntry[] = []
        const disposableGeos: Array<BoxGeometry | SphereGeometry> = []
        const disposableMats: MeshBasicMaterial[] = []
        const propGroups: Group[] = []

        const state = reactive<{
            mode: 'gallery' | 'single'
            selectedId: CastlePrefabId
            seed: string
            sizeX: string
            sizeY: string
            sizeZ: string
            showSockets: boolean
            showAnchors: boolean
        }>({
            mode: 'gallery',
            selectedId: 'gatehouse',
            seed: '101',
            sizeX: '20',
            sizeY: '16',
            sizeZ: '12',
            showSockets: true,
            showAnchors: true,
        })

        const items: PrefabGalleryItem[] = CASTLE_PREFAB_SPECS.map(spec => {
            const layout = spec.generateLayout({
                recipe: spec.recipeId,
                seed: 101,
                sizeX: spec.defaultSize.sizeX,
                sizeY: spec.defaultSize.sizeY,
                sizeZ: spec.defaultSize.sizeZ,
            })
            return {
                id: spec.id,
                labelKey: RECIPE_LABELS[spec.recipeId] ?? 'recipe.keep',
                category: spec.category,
                minLabel: `${spec.minSize.sizeX}×${spec.minSize.sizeY}×${spec.minSize.sizeZ}`,
                socketCount: layout.sockets.length,
                anchorCount: layout.anchors.length,
                propCount: layout.props.length,
            }
        })

        const clearDisposableVisuals = (): void => {
            overlayRoot.clear()
            assetStandRoot.clear()
            for (const g of propGroups) disposePropMesh(g)
            propGroups.length = 0
            for (const geo of disposableGeos) geo.dispose()
            disposableGeos.length = 0
            for (const mat of disposableMats) mat.dispose()
            disposableMats.length = 0
        }

        const clearWorlds = (): void => {
            for (const entry of placed) building.remove(entry.worldId)
            placed.length = 0
            clearDisposableVisuals()
        }

        const rebuildOverlays = (): void => {
            overlayRoot.clear()
            for (const entry of placed) {
                const [ox, oy, oz] = entry.origin
                if (state.showSockets) {
                    for (const socket of entry.layout.sockets) {
                        const geo = new BoxGeometry(0.9, 0.9, 0.9)
                        const mat = new MeshBasicMaterial({
                            color: SOCKET_COLORS[socket.kind] ?? 0x38bdf8,
                            wireframe: true,
                        })
                        disposableGeos.push(geo)
                        disposableMats.push(mat)
                        const mesh = new Mesh(geo, mat)
                        mesh.position.set(ox + socket.position[0] + 0.5, oy + socket.position[1] + 0.5, oz + socket.position[2] + 0.5)
                        overlayRoot.add(mesh)
                    }
                }
                if (state.showAnchors) {
                    for (const anchor of entry.layout.anchors) {
                        const geo = new SphereGeometry(0.45, 8, 6)
                        const mat = new MeshBasicMaterial({
                            color: ANCHOR_COLORS[anchor.kind] ?? 0xfbbf24,
                            wireframe: true,
                        })
                        disposableGeos.push(geo)
                        disposableMats.push(mat)
                        const mesh = new Mesh(geo, mat)
                        mesh.position.set(ox + anchor.position[0] + 0.5, oy + anchor.position[1] + 0.5, oz + anchor.position[2] + 0.5)
                        overlayRoot.add(mesh)
                    }
                }
            }
        }

        /** 前排陈列：全部 15 种表面材质展示块 + 全部 13 种哥特装饰道具模型 */
        const buildAssetStand = (zRow: number): void => {
            const matStep = 2.6
            const matStartX = -((SURFACE_MATERIAL_IDS.length - 1) * matStep) / 2
            SURFACE_MATERIAL_IDS.forEach((matId, idx) => {
                const geo = new BoxGeometry(1.6, 1.6, 1.6)
                disposableGeos.push(geo)
                const mesh = new Mesh(geo, getSurfaceMaterial(matId))
                mesh.castShadow = true
                mesh.receiveShadow = true
                mesh.position.set(matStartX + idx * matStep, 0.8, zRow)
                assetStandRoot.add(mesh)
            })

            const propStep = 3.0
            const propStartX = -((BUILDING_PROP_KINDS.length - 1) * propStep) / 2
            BUILDING_PROP_KINDS.forEach((kind, idx) => {
                const material = kind === 'tattered_banner' ? 'banner_cloth'
                    : kind === 'brazier' || kind === 'iron_cage' || kind === 'wall_torch' ? 'wrought_iron'
                        : kind === 'scaffold' || kind === 'barrel_stack' ? 'aged_wood'
                            : 'dark_stone'
                const group = createPropMesh(kind, material, 0)
                group.position.set(propStartX + idx * propStep, 1.1, zRow + 4.5)
                propGroups.push(group)
                assetStandRoot.add(group)
            })
        }

        const spawnPrefab = (id: CastlePrefabId, ox: number, oy: number, oz: number, sizeOverride?: {x: number; y: number; z: number}, seed = 101): PlacedPrefabEntry => {
            const spec = findCastlePrefabSpec(id)
            const cfg = {
                recipe: spec.recipeId,
                seed,
                sizeX: sizeOverride?.x ?? spec.defaultSize.sizeX,
                sizeY: sizeOverride?.y ?? spec.defaultSize.sizeY,
                sizeZ: sizeOverride?.z ?? spec.defaultSize.sizeZ,
            }
            const world = building.add(cfg, ox, oy, oz, 0)
            const layout = generateCastlePrefabLayout(cfg)!
            for (const prop of layout.props) {
                building.placeProp(world.id, prop.kind, prop.material, prop.position[0], prop.position[1], prop.position[2], prop.yawQuarter)
            }
            const entry: PlacedPrefabEntry = {id, worldId: world.id, origin: [ox, oy, oz], layout}
            placed.push(entry)
            return entry
        }

        const focusEntry = (entry: PlacedPrefabEntry): void => {
            const cx = entry.origin[0] + entry.layout.sizeX / 2
            const cy = entry.origin[1] + entry.layout.sizeY / 2
            const cz = entry.origin[2] + entry.layout.sizeZ / 2
            const radius = Math.max(entry.layout.sizeX, entry.layout.sizeY, entry.layout.sizeZ) * 0.65
            sceneCtx.orbit.target.set(cx, cy, cz)
            sceneCtx.orbit.setDistance(Math.max(18, radius * 2.2))
        }

        const buildGallery = (): void => {
            clearWorlds()
            const cols = 4
            const cellX = 36
            const cellZ = 36
            const offsetX = -((cols - 1) * cellX) / 2
            const offsetZ = -34
            CASTLE_PREFAB_SPECS.forEach((spec, idx) => {
                const col = idx % cols
                const row = Math.floor(idx / cols)
                const ox = Math.round(offsetX + col * cellX - spec.defaultSize.sizeX / 2)
                const oz = Math.round(offsetZ + row * cellZ - spec.defaultSize.sizeZ / 2)
                spawnPrefab(spec.id, ox, 0, oz, undefined, 101 + idx * 7)
            })
            buildAssetStand(-60)
            rebuildOverlays()
        }

        const buildSingle = (): void => {
            clearWorlds()
            const spec = findCastlePrefabSpec(state.selectedId)
            const seed = Number.parseInt(state.seed, 10)
            const sizeX = Number.parseInt(state.sizeX, 10) || spec.defaultSize.sizeX
            const sizeY = Number.parseInt(state.sizeY, 10) || spec.defaultSize.sizeY
            const sizeZ = Number.parseInt(state.sizeZ, 10) || spec.defaultSize.sizeZ
            const entry = spawnPrefab(
                spec.id,
                -Math.floor(sizeX / 2),
                0,
                -Math.floor(sizeZ / 2),
                {x: sizeX, y: sizeY, z: sizeZ},
                Number.isFinite(seed) ? seed : 101,
            )
            rebuildOverlays()
            focusEntry(entry)
        }

        const focus = setupClickFocus<CastlePrefabId>({
            scene: sceneCtx.scene,
            camera: sceneCtx.camera,
            domElement: host.renderer.domElement,
            orbit: sceneCtx.orbit,
            getObjects: () => building.getMeshes(),
            resolve: hit => {
                const worlds = building.getAll()
                let node: Object3D | null = hit.object
                while (node !== null && !worlds.some(w => w.group === node)) node = node.parent
                if (node === null) return undefined
                const world = worlds.find(w => w.group === node)
                if (world === undefined) return undefined
                const entry = placed.find(p => p.worldId === world.id)
                if (entry === undefined) return undefined
                const size = Math.max(entry.layout.sizeX, entry.layout.sizeY, entry.layout.sizeZ)
                return {
                    point: hit.point.clone(),
                    value: entry.id,
                    distance: Math.max(18, size * 1.4),
                    marker: new Vector3(
                        entry.origin[0] + entry.layout.sizeX / 2,
                        entry.origin[1] + 0.04,
                        entry.origin[2] + entry.layout.sizeZ / 2,
                    ),
                    markerScale: size * 0.45,
                }
            },
            onFocus: id => {
                if (id !== null) state.selectedId = id
            },
        })

        const syncSingleForm = (id: CastlePrefabId): void => {
            const spec = findCastlePrefabSpec(id)
            state.sizeX = String(spec.defaultSize.sizeX)
            state.sizeY = String(spec.defaultSize.sizeY)
            state.sizeZ = String(spec.defaultSize.sizeZ)
        }

        const onSelectPrefab = (id: CastlePrefabId): void => {
            state.selectedId = id
            syncSingleForm(id)
            if (state.mode === 'single') {
                buildSingle()
                return
            }
            const entry = placed.find(p => p.id === id)
            if (entry !== undefined) focusEntry(entry)
        }

        const onSwitchMode = (mode: 'gallery' | 'single'): void => {
            if (state.mode === mode) return
            state.mode = mode
            if (mode === 'gallery') {
                focus.select(null)
                sceneCtx.orbit.target.set(0, 8, 0)
                sceneCtx.orbit.setDistance(68)
                buildGallery()
            } else {
                syncSingleForm(state.selectedId)
                buildSingle()
            }
        }

        buildGallery()

        const panelHost = document.createElement('div')
        document.body.appendChild(panelHost)
        const panelHandle = mountVue(CastlePrefabsPanel, {
            items,
            state,
            onSwitchMode,
            onSelectPrefab,
            onApplySingle: buildSingle,
            onToggleOverlays: rebuildOverlays,
        }, panelHost)

        return {
            updater: (dt: number) => {
                building.updateView(sceneCtx.camera, dt)
                sceneCtx.followGrid()
                sceneCtx.orbit.update(dt)
                focus.update(dt)
                host.renderer.render(sceneCtx.scene, sceneCtx.camera)
            },
            dispose: () => {
                focus.dispose()
                panelHandle.unmount()
                panelHost.remove()
                clearWorlds()
                sceneCtx.scene.remove(overlayRoot, assetStandRoot)
                sceneCtx.dispose()
            },
        }
    },
}
