import {type WebGLRenderer, Scene, PerspectiveCamera, PlaneGeometry, ShadowMaterial, ShaderMaterial, Mesh, Color, DoubleSide, Vector2} from 'three'
import {
    GRID_SHADOW, GRID_CELL_SIZE, GRID_RADIUS, GRID_PLANE_SIZE, GRID_COLOR, GRID_CENTER_COLOR, GRID_CENTER_MULTIPLIER, GRID_LINE_HALF_WIDTH,
} from './constants.ts'

const vertexShader = `
varying vec3 vWorldPos;
varying vec2 vLocalPos;

void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vLocalPos = position.xz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`

const fragmentShader = `
uniform float uCellSize;
uniform vec2 uWorldOrigin;
uniform float uLineHalfWidth;
uniform float uCenterWeight;
uniform float uRadius;
uniform vec3 uLineColor;
uniform vec3 uCenterColor;

varying vec3 vWorldPos;
varying vec2 vLocalPos;

void main() {
    vec2 pos = vWorldPos.xz;
    vec2 abspos = abs(pos + uWorldOrigin);

    // --- Grid lines (fixed world-space width + screen-space AA) ---
    vec2 gridFrac = fract(pos / uCellSize);
    vec2 distToLine = min(gridFrac, 1.0 - gridFrac) * uCellSize; // world units
    vec2 aa = fwidth(pos) * 0.5; // half-pixel in world units

    float gridX = 1.0 - smoothstep(uLineHalfWidth - aa.x, uLineHalfWidth + aa.x, distToLine.x);
    float gridZ = 1.0 - smoothstep(uLineHalfWidth - aa.y, uLineHalfWidth + aa.y, distToLine.y);
    float grid = max(gridX, gridZ);

    // --- Center axes (world X=0, Z=0, thicker & brighter) ---
    vec2 axisAa = fwidth(pos) * 0.5;
    float axisHalfWidth = uLineHalfWidth * uCenterWeight;
    float centerX = 1.0 - smoothstep(axisHalfWidth - axisAa.x, axisHalfWidth + axisAa.x, abspos.x);
    float centerZ = 1.0 - smoothstep(axisHalfWidth - axisAa.y, axisHalfWidth + axisAa.y, abspos.y);
    float centerLine = max(centerX, centerZ);

    // --- Distance fade (camera-centered radius) ---
    float dist = length(vLocalPos);
    float fade = 1.0 - smoothstep(uRadius * 0.5, uRadius, dist);

    // --- Blend ---
    float alpha = max(grid * 0.5, centerLine) * fade;
    vec3 color = mix(uLineColor, uCenterColor, centerLine);

    gl_FragColor = vec4(color, alpha);
}
`

const createGrid = (signal: AbortSignal) => {
    const worldOrigin = new Vector2()
    const geo = new PlaneGeometry(GRID_PLANE_SIZE, GRID_PLANE_SIZE)
    geo.rotateX(-Math.PI / 2)

    const mat = new ShaderMaterial({
        uniforms: {
            uCellSize: {value: GRID_CELL_SIZE},
            uWorldOrigin: {value: worldOrigin},
            uLineHalfWidth: {value: GRID_LINE_HALF_WIDTH},
            uCenterWeight: {value: GRID_CENTER_MULTIPLIER},
            uRadius: {value: GRID_RADIUS},
            uLineColor: {value: new Color(GRID_COLOR)},
            uCenterColor: {value: new Color(GRID_CENTER_COLOR)},
        },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
    })

    const mesh = new Mesh(geo, mat)
    mesh.position.y = 0
    const receiver = new Mesh(geo, new ShadowMaterial({...GRID_SHADOW, depthWrite: false}))
    receiver.receiveShadow = true
    mesh.add(receiver)
    signal.addEventListener('abort', () => {
        receiver.material.dispose()
        mat.dispose()
        geo.dispose()
    }, {once: true})

    return {mesh, worldOrigin}
}

// 同一渲染器的网格共享几何和着色器。每个舞台仅持有自己的网格变换，绘制前更新原点。
const grids = new WeakMap<WebGLRenderer, ReturnType<typeof createGrid>>()

export const retainGrid = (renderer: WebGLRenderer, signal: AbortSignal): void => {
    grids.set(renderer, createGrid(signal))
    signal.addEventListener('abort', () => grids.delete(renderer), {once: true})
}

export const setupInfiniteGrid = (scene: Scene, camera: PerspectiveCamera, renderer: WebGLRenderer, signal: AbortSignal) => {
    const grid = grids.get(renderer) ?? createGrid(signal)
    const mesh = grid.mesh.clone()
    const worldOrigin = new Vector2()
    mesh.onBeforeRender = () => { grid.worldOrigin.copy(worldOrigin) }
    scene.add(mesh)
    signal.addEventListener('abort', () => mesh.removeFromParent(), {once: true})
    const update = (offset?: {readonly x: number; readonly z: number}): void => {
        worldOrigin.set(offset?.x ?? 0, offset?.z ?? 0)
        mesh.position.x = camera.position.x
        mesh.position.z = camera.position.z
    }
    return Object.assign(update, {
        setVisible: (visible: boolean): void => {
            mesh.visible = visible
        },
    })
}
