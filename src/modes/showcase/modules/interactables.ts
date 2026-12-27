import {DEFAULT_CHARACTER_MAX_HEALTH} from '../../../character/combat/constants.ts'
import type {ShowcaseModule} from '../module.ts'
import {Vector3, type Object3D} from 'three'
import {ref} from 'vue'
import {setupShowcaseStage} from '../scene.ts'
import {setupClickFocus} from '../focus.ts'
import {createInteractableRangeView} from './interactable_ranges.ts'
import {setupShowcasePlayer} from '../player.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities, type CharacterEntitySystem} from '../../../entity/character/physics/world.ts'
import {setupBuildingGenerator} from '../../../entity/building_generator/world.ts'
import {setupItemEntities} from '../../../entity/item/physics/world.ts'
import {createItemModel} from '../../play/inventory_ui/silhouette.ts'
import {
    buildLadderClimbState,
    setupInteractables,
    defaultInteractableConfig,
    INTERACTABLE_LABELS,
    type InteractableConfig,
    type InteractableContext,
} from '../../../entity/interactable/index.ts'
import {addItem, consumeItemByDefId, createInventory, hasItem} from '../../../inventory/inventory.ts'
import type {CharacterSaveConfig} from '../../../save_load/types.ts'
import {isTextEntryTarget} from '../../../input/registry.ts'
import {
    INTERACTABLE_SPACING,
    INTERACTABLE_ROW_Z,
    INTERACTABLE_CAMERA_DISTANCE,
    INTERACTABLE_RESPAWN_DELAY,
    PLAYER_SPEED,
    PLAYER_JUMP_HEIGHT,
    PLAYER_SPAWN_Z,
} from '../constants.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {mountVue} from '../../../ui/mount.ts'
import InteractablesPanel, {type InteractableShowcaseRow} from './InteractablesPanel.vue'

interface ShowcaseInteractableDef {
    readonly labelKey: StringLocaleKey
    readonly config: InteractableConfig
    /** 可选固定坐标（缺省按前排等距排布） */
    readonly pos?: readonly [number, number, number]
    readonly yawQuarter?: number
}

const DEMO_KEY_ID = 'key_stormveil_tower'

const buildShowcaseDefs = (): readonly ShowcaseInteractableDef[] => [
    {labelKey: INTERACTABLE_LABELS.save_point, config: defaultInteractableConfig('save_point')},
    {labelKey: INTERACTABLE_LABELS.teleport, config: defaultInteractableConfig('teleport')},
    {labelKey: INTERACTABLE_LABELS.teleport, config: defaultInteractableConfig('teleport')},
    {labelKey: INTERACTABLE_LABELS.switch, config: {...defaultInteractableConfig('switch'), channel: 'showcase_gate'}},
    {labelKey: INTERACTABLE_LABELS.push_door_single, config: defaultInteractableConfig('push_door_single')},
    {labelKey: INTERACTABLE_LABELS.push_door_double, config: defaultInteractableConfig('push_door_double')},
    {labelKey: INTERACTABLE_LABELS.gate, config: {...defaultInteractableConfig('gate'), channel: 'showcase_gate'}},
    {labelKey: INTERACTABLE_LABELS.elevator, config: defaultInteractableConfig('elevator')},
    /* 单向门（仅允许从 +Z 侧开启，开启后永久常开） */
    {
        labelKey: 'showcase.interact.one_way_door',
        config: {
            kind: 'push_door_double',
            material: 'aged_wood',
            size: [2.2, 2.5, 0.24],
            channel: '',
            hingeQuarter: 0,
            oneWaySide: '+z',
            lockOpen: true,
        },
    },
    /* 锁钥门（需拾取前方地上的塔楼旧钥匙解锁） */
    {
        labelKey: 'showcase.interact.locked_door',
        config: {
            kind: 'push_door_double',
            material: 'wrought_iron',
            size: [2.2, 2.5, 0.24],
            channel: '',
            hingeQuarter: 0,
            requiredKeyId: DEMO_KEY_ID,
            consumeKey: false,
            lockOpen: true,
        },
    },
    /* 战利品宝箱与可破坏道具 */
    {
        labelKey: INTERACTABLE_LABELS.chest,
        config: {
            kind: 'chest',
            material: 'aged_wood',
            size: [1.1, 0.85, 0.75],
            channel: '',
            capacity: 12,
            initialLoot: [
                {defId: 'consumable_flask', count: 2},
                {defId: 'weapon_longbow', count: 1},
            ],
        },
    },
    {
        labelKey: INTERACTABLE_LABELS.breakable,
        config: {
            kind: 'breakable',
            material: 'aged_wood',
            size: [0.95, 0.95, 0.95],
            channel: '',
            health: 20,
            breakableBy: ['melee', 'roll', 'explosion'],
        },
    },
    /* 常规攀爬梯（挂在后方 4m 石台左侧，可上下攀爬） */
    {
        labelKey: INTERACTABLE_LABELS.ladder,
        config: {
            kind: 'ladder',
            material: 'aged_wood',
            size: [0.85, 4, 0.22],
            channel: '',
            climbHeight: 4,
            initiallyDeployed: true,
        },
        pos: [-2.5, 0, INTERACTABLE_ROW_Z - 4.4],
        yawQuarter: 0,
    },
    /* 可踢落捷径梯（挂在 4m 石台右侧：爬上左梯后在顶部按 F 踢落） */
    {
        labelKey: 'showcase.interact.kick_ladder',
        config: {
            kind: 'ladder',
            material: 'aged_wood',
            size: [0.85, 4, 0.22],
            channel: '',
            climbHeight: 4,
            initiallyDeployed: false,
        },
        pos: [2.5, 0, INTERACTABLE_ROW_Z - 4.4],
        yawQuarter: 0,
    },
]

const PLAYER_CONFIG: CharacterSaveConfig = {
    speed: PLAYER_SPEED,
    jumpHeight: PLAYER_JUMP_HEIGHT,
    scale: 1,
    equipment: {limb: {}, weapon: {main_hand: 'long_sword'}, armor: {}},
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 0,
    maxHealth: DEFAULT_CHARACTER_MAX_HEALTH,
    isPlayer: true,
    flightEnabled: true,
    navEnabled: false,
}

const KILL_KEY = 'KeyK'

/**
 * 交互物交互效果子模块（全套交互物统一展示）：
 * 包含存档点 / 双传送点 / 开关联动闸门 / 单双推门 / 升降梯 / 单向门 / 锁钥门（配地上可拾取钥匙）/
 * 宝箱 / 可破坏木箱 / 常规攀爬梯与可踢落捷径梯（配 4m 实心石台）。
 */
export const interactablesModule: ShowcaseModule = {
    id: 'interactables',
    title: 'showcase.module.interactables.title',
    description: 'showcase.module.interactables.desc',
    setup: host => {
        const stage = setupShowcaseStage(host.renderer)
        const shared = createSharedWorld()
        const interactables: InteractableContext = setupInteractables(stage.scene, shared)
        const items = setupItemEntities(stage.scene, shared, createItemModel)
        const building = setupBuildingGenerator(stage.scene, shared)
        const characterSystem: CharacterEntitySystem = setupCharacterEntities(stage.scene, shared)

        /* 在交互物行后方搭建 8×4×4 石质高台，承托常规爬梯与可踢落捷径梯的顶部通道 */
        const platformWorld = building.add(
            {recipe: 'platform', seed: 1, sizeX: 8, sizeY: 4, sizeZ: 4},
            -4, 0, INTERACTABLE_ROW_Z - 8.5,
        )
        for (let x = 0; x < 8; x++) {
            for (let y = 0; y < 4; y++) {
                for (let z = 0; z < 4; z++) {
                    building.setBlock(platformWorld.id, x, y, z, 'dark_stone')
                }
            }
        }

        let playerId = characterSystem.add(PLAYER_CONFIG, 0, 0.6, PLAYER_SPAWN_Z).id
        characterSystem.markPlayer(playerId)
        characterSystem.setCollisionVisible(false)

        let showcaseBag = createInventory(6, 4)
        const player = setupShowcasePlayer(stage, host.renderer, shared, characterSystem, interactables, INTERACTABLE_CAMERA_DISTANCE, items)

        const rowsRef = ref<readonly InteractableShowcaseRow[]>([])
        const statusKey = ref<StringLocaleKey>('showcase.interact.hint')
        const setStatus = (key: StringLocaleKey): void => { statusKey.value = key }

        items.setPickupHandler((defId, count) => {
            const added = addItem(showcaseBag, defId, count).ok
            if (added) setStatus('showcase.interact.event_pickup_key')
            return added
        })

        interface Entry { id: number; labelKey: StringLocaleKey }
        let entries: Entry[] = []
        const teleportIds: number[] = []
        let keyDropId: number | undefined
        let respawnPos = {x: 0, y: 0.6, z: PLAYER_SPAWN_Z}

        const spawnAll = (): void => {
            teleportIds.length = 0
            if (keyDropId !== undefined) {
                items.remove(keyDropId)
                keyDropId = undefined
            }
            showcaseBag = createInventory(6, 4)
            const defs = buildShowcaseDefs()
            const rowDefs = defs.filter(d => d.pos === undefined)
            let rowIdx = 0
            entries = defs.map(def => {
                const pos: readonly [number, number, number] = def.pos ?? [
                    (rowIdx++ - (rowDefs.length - 1) / 2) * (INTERACTABLE_SPACING * 0.88),
                    0,
                    INTERACTABLE_ROW_Z,
                ]
                const {id} = interactables.add(def.config, pos[0], pos[1], pos[2], def.yawQuarter ?? 0)
                if (def.config.kind === 'teleport') teleportIds.push(id)
                /* 在锁钥门正前方 2.2m 投放配套钥匙掉落物，走近按 F 拾取后即可解锁 */
                if ((def.config.kind === 'push_door_double' || def.config.kind === 'push_door_single') && def.config.requiredKeyId === DEMO_KEY_ID) {
                    keyDropId = items.drop(DEMO_KEY_ID, 1, pos[0], 0.35, pos[2] + 2.2)?.id
                }
                return {id, labelKey: def.labelKey}
            })
            rowsRef.value = entries.map(entry => ({id: entry.id, labelKey: entry.labelKey}))
        }
        spawnAll()

        interactables.setHooks({
            onSavePoint: (e) => {
                respawnPos = {x: e.base.x + 1.5, y: 0.6, z: e.base.z + 1.5}
                setStatus('showcase.interact.event_save')
            },
            onTeleport: (e) => {
                setStatus('showcase.interact.event_teleport')
                const otherId = teleportIds.find(id => id !== e.id)
                const target = otherId === undefined ? undefined : interactables.getById(otherId)
                if (target === undefined) return
                const p = characterSystem.getPlayerCharacter()
                if (p === undefined) return
                p.body.setTranslation({x: target.base.x, y: target.base.y + 0.6, z: target.base.z + 1.4}, true)
                p.body.setLinvel({x: 0, y: 0, z: 0}, true)
                p.body.wakeUp()
            },
            hasKey: (keyDefId) => hasItem(showcaseBag, keyDefId, 1),
            consumeKey: (keyDefId) => consumeItemByDefId(showcaseBag, keyDefId, 1),
            onUnlock: () => setStatus('showcase.interact.event_unlock'),
            onBlocked: (_e, reason) => setStatus(reason === 'wrong_side' ? 'showcase.interact.event_one_way_blocked' : 'showcase.interact.event_locked'),
            onUseLadder: (e, _direction, entry) => {
                const climb = buildLadderClimbState(e, characterSystem.getPlayerLadderClearance())
                if (climb !== undefined) {
                    characterSystem.startPlayerLadderClimb(climb, entry)
                }
            },
        })

        let respawnTimer = 0
        const killPlayer = (): void => {
            const p = characterSystem.getPlayerCharacter()
            if (p === undefined || p.state.timers.isDying) return
            characterSystem.updateCharacterConfig(p.state.identity.id, {}, undefined, undefined, undefined, undefined, 0)
            respawnTimer = INTERACTABLE_RESPAWN_DELAY
        }
        const respawnPlayer = (): void => {
            characterSystem.remove(playerId)
            playerId = characterSystem.add(PLAYER_CONFIG, respawnPos.x, respawnPos.y, respawnPos.z).id
            characterSystem.markPlayer(playerId)
            characterSystem.setCollisionVisible(false)
        }
        const rangesVisible = ref(false)
        const ranges = createInteractableRangeView(stage.scene)
        const panelHandle = mountVue(InteractablesPanel, {
            rangesVisible,
            rows: rowsRef,
            moduleKey: player.moduleKey,
            statusKey,
            onActivate: (id: number) => { interactables.activate(id) },
            onKill: killPlayer,
            onReset: () => {
                for (const entry of entries) interactables.remove(entry.id)
                spawnAll()
                setStatus('showcase.interact.hint')
            },
        })

        const events = new AbortController()
        window.addEventListener('keydown', (e: KeyboardEvent) => {
            if (isTextEntryTarget(e.target)) return
            if (e.code === KILL_KEY && !e.repeat) killPlayer()
        }, {signal: events.signal})

        const focusPoint = new Vector3()
        const markerPoint = new Vector3()
        const focus = setupClickFocus<number>({
            scene: stage.scene,
            camera: stage.camera,
            domElement: host.renderer.domElement,
            orbit: player.orbit,
            getObjects: () => interactables.getMeshes(),
            resolve: hit => {
                const all = interactables.getAll()
                let node: Object3D | null = hit.object
                while (node !== null && !all.some(e => e.group === node)) node = node.parent
                if (node === null) return undefined
                const entity = all.find(e => e.group === node)
                if (entity === undefined) return undefined
                const size = Math.max(entity.config.size[0], entity.config.size[1], entity.config.size[2])
                focusPoint.set(
                    entity.group.position.x,
                    entity.group.position.y + entity.config.size[1] / 2,
                    entity.group.position.z,
                )
                markerPoint.set(entity.group.position.x, entity.group.position.y + 0.02, entity.group.position.z)
                return {
                    point: focusPoint.clone(),
                    value: entity.id,
                    distance: size * 2 + 3,
                    marker: markerPoint,
                    markerScale: size * 0.8,
                }
            },
            onFocus: () => {},
        })

        const updater = (dt: number): void => {
            building.updateView(stage.camera, dt)
            player.update(dt)
            if (respawnTimer > 0) {
                respawnTimer -= dt
                if (respawnTimer <= 0) respawnPlayer()
            }
            stage.followGrid()
            focus.update(dt)
            ranges.update(rangesVisible.value, interactables.getAll())
            host.renderer.render(stage.scene, stage.camera)
        }

        return {
            updater,
            dispose: () => {
                events.abort()
                focus.dispose()
                ranges.dispose()
                panelHandle.unmount()
                stage.dispose()
            },
        }
    },
}
