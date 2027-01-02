/** 体素 block 边长（世界单位） */
export const VOXEL_SIZE = 1
/** chunk 各轴体素数量（体素以边长为单位对齐，chunk 为立方体） */
export const CHUNK_SIZE = 16
/** 单个 chunk 的体素总数 */
export const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_SIZE * CHUNK_SIZE
/** 全细节渲染距离（chunk 数）：此范围内构建逐体素贪心网格，超出范围 + 滞回直接卸载不显示 */
export const RENDER_CHUNK_RADIUS = 10
/** 卸载滞回（chunk 数）：超出渲染半径后保留的范围，避免边界反复加载 / 卸载 */
export const UNLOAD_HYSTERESIS_CHUNKS = 2
/** 物理距离（chunk 数）：仅此范围内的 chunk 生成合并 trimesh collider */
export const PHYSICS_CHUNK_RADIUS = 2
/** 每帧最多构建的 chunk 网格数（摊还，避免跑图跨块尖峰） */
export const MAX_CHUNK_MESH_BUILDS_PER_FRAME = 2
/** 每帧最多构建的 chunk 碰撞体数 */
export const MAX_CHUNK_COLLIDER_BUILDS_PER_FRAME = 1
/** 相机局部坐标位移平方低于该阈值（1m²）且无脏块/待建队列时跳过全量 chunk 距离扫描 */
export const CHUNK_UPDATE_MOVE_THRESHOLD_SQ = 1
/** 建筑默认配置 */
export const BUILDING_CONFIG_DEFAULTS = {
    recipe: 'house',
    seed: 1,
    sizeX: 8,
    sizeY: 5,
    sizeZ: 8,
}
/** 建筑生成器允许的最大单轴尺寸（支持大型组合城堡箱庭统一体素世界） */
export const BUILDING_MAX_AXIS_SIZE = 192
/** 建造笔刷：按下 / 抬起超过此像素视为拖拽（旋转视角）而非点击放置 */
export const BRUSH_CLICK_THRESHOLD = 5
/** 区域填充单次操作的体素上限（防止误操作生成超大网格） */
export const MAX_FILL_BLOCKS = 65536

/** 每条相邻遮挡边对线性亮度的衰减。 */
export const CORNER_SHADE = 0.26

/** 坡道两端合计预留的水平接驳距离。 */
export const SLOPE_LANDING_SPAN = 4
/** 坡度独立抽样，避免改变道具和人口随机序列。 */
export const SLOPE_SEED_SALT = 0x52756e
/** 有足够空间时优先尝试 1:3 的概率。 */
export const GENTLE_SLOPE_CHANCE = 0.5

/** 主通道的候选净宽，按格计。 */
export const SLOPE_WIDTHS = [3, 4, 5, 6] as const
export const SLOPE_WIDTH_SEED_SALT = 0x576964
