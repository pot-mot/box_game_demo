import {
    BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial,
    MeshStandardMaterial, Points, PointsMaterial, ShaderMaterial, type Camera, type Scene, type WebGLRenderer,
} from 'three'

/** 仅描述程序选择所需的顶点属性，不上传顶点或加入实际场景。 */
const effectGeometry = (normals: boolean, colorSize?: 3 | 4): BufferGeometry => {
    const geometry = new BufferGeometry()
    const attribute = (size: number) => new BufferAttribute(new Float32Array(0), size)
    geometry.setAttribute('position', attribute(3))
    if (normals) geometry.setAttribute('normal', attribute(3))
    if (colorSize !== undefined) geometry.setAttribute('color', attribute(colorSize))
    return geometry
}

/** 在灯光就绪后提交编译，保留材质引用直到渲染器退出，避免首次攻击同步等待编译。 */
export const setupEffectPrograms = (
    renderer: WebGLRenderer, signal: AbortSignal,
): ((scene: Scene, camera: Camera, water?: Mesh) => void) => {
    const solid = effectGeometry(true)
    const breath = new MeshBasicMaterial({transparent: true, side: DoubleSide, vertexColors: true, toneMapped: false})
    breath.forceSinglePass = true
    const samples = [
        // 刀光与弹道没有法线，蓄力环与爆炸环有法线。双面透明编译同时覆盖单面闪光和碎屑。
        new Mesh(effectGeometry(false), new MeshBasicMaterial({transparent: true, side: DoubleSide})),
        new Mesh(solid, new MeshBasicMaterial({transparent: true, side: DoubleSide})),
        new Mesh(effectGeometry(false, 4), breath),
        // 箭矢、弩矢和子弹共用标准材质，魔法弹芯使用不透明基础材质。
        new Mesh(solid, new MeshStandardMaterial()),
        new Mesh(solid, new MeshBasicMaterial()),
        new Points(effectGeometry(false, 3), new PointsMaterial({transparent: true, vertexColors: true})),
    ]
    const group = new Group()
    group.add(...samples)
    const geometries = new Set(samples.map(sample => sample.geometry))
    const screen = new Set<boolean>()
    const background = new Set<boolean>()
    let waterSample: Mesh<BufferGeometry, ShaderMaterial> | undefined
    const waterVariants = new Set<boolean>()
    const reset = (): void => {
        waterVariants.clear()
        screen.clear()
        background.clear()
    }
    renderer.domElement.addEventListener('webglcontextrestored', reset, {signal})
    signal.addEventListener('abort', () => {
        waterSample?.material.dispose()
        for (const sample of samples) sample.material.dispose()
        for (const geometry of geometries) geometry.dispose()
    }, {once: true})

    return (scene, camera, water) => {
        // 主画面和水面折射使用不同输出色彩空间，流式场景还会启用线性雾。
        const prepared = renderer.getRenderTarget() === null ? screen : background
        const fog = scene.fog !== null
        if (!prepared.has(fog)) {
            renderer.compile(group, camera, scene)
            prepared.add(fog)
        }
        // 水面仅绘入主画面。保留源码和编译参数，不引用具体区域的纹理、尺寸和时间。
        if (water && !waterVariants.has(fog) && water.material instanceof ShaderMaterial) {
            const {vertexShader, fragmentShader, transparent, side} = water.material
            waterSample ??= new Mesh(solid, new ShaderMaterial({vertexShader, fragmentShader, transparent, side}))
            renderer.compile(waterSample, camera, scene)
            waterVariants.add(fog)
        }
    }
}
