import {ShaderMaterial, Color, Vector2, Vector3, DoubleSide, type Material} from 'three'
import type {AreaShape} from '../../types/index.ts'
import type {AreaMaterialId} from '../../constants.ts'
import {getWaterNormalMap} from '../water_normal_map.ts'
import {
    WATER_COLOR_DEEP, WATER_COLOR_SHALLOW, WATER_OPACITY,
    WAVE_STRENGTH, REFRACTION_STRENGTH,
    ENV_TOP_COLOR, ENV_BOTTOM_COLOR, WATER_FOAM_COLOR,
    WATER_DEPTH_ABSORB, WATER_FOAM_DEPTH, WATER_SUN_DIRECTION,
    AIR_COLOR, AIR_EDGE_COLOR, AIR_OPACITY,
    FORCE_FIELD_COLOR, FORCE_FIELD_EDGE_COLOR, FORCE_FIELD_OPACITY,
} from '../constants.ts'

/** 形状沿局部 Y 的完整高度（供水体深度插值归一） */
export const shapeHeightOf = (shape: AreaShape): number => {
    if (shape.kind === 'box') return shape.height
    if (shape.kind === 'sphere') return shape.radius * 2
    return shape.height
}

const waterVertex = `
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec3 vViewPos;
varying vec3 vLocalPos;
void main() {
    vLocalPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 viewPos = viewMatrix * worldPos;
    vViewPos = viewPos.xyz;
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewPos;
}
`

const waterFragment = `
uniform float uTime;
uniform vec3 uColorDeep;
uniform vec3 uColorShallow;
uniform vec3 uFoamColor;
uniform float uOpacity;
uniform float uSizeY;
uniform vec2 uViewportSize;
uniform vec2 uWorldOrigin;
uniform sampler2D uRefractionTex;
uniform sampler2D uSceneDepthTex;
uniform float uHasDepth;
uniform vec2 uCameraNearFar;
uniform sampler2D uNormalMap;
uniform sampler2D uWaveSimTex;
uniform vec2 uWaveSimOrigin;
uniform float uWaveSimSize;
uniform vec2 uFlowVel;
uniform vec3 uEnvTopColor;
uniform vec3 uEnvBottomColor;
uniform float uWaveStrength;
uniform float uRefractionStrength;
uniform float uDepthAbsorb;
uniform float uFoamDepth;
uniform vec3 uSunDir;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec3 vViewPos;
varying vec3 vLocalPos;

float linearizeDepth(float depth) {
    float near = uCameraNearFar.x;
    float far = uCameraNearFar.y;
    float z = depth * 2.0 - 1.0;
    return (2.0 * near * far) / (far + near - z * (far - near));
}

void main() {
    vec3 N = normalize(vNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(vViewDir);
    vec2 worldXZ = vWorldPos.xz + uWorldOrigin;

    /* 三层非整数比缩放 + 不同旋转角的程序化无缝法线贴图卷动，彻底消除周期网格感 */
    mat2 rot1 = mat2(0.7986, -0.6018, 0.6018, 0.7986);  /* 37° */
    mat2 rot2 = mat2(0.4848, 0.8746, -0.8746, 0.4848);  /* -61° */
    vec2 flow = uFlowVel;

    vec4 n0 = texture2D(uNormalMap, worldXZ * 0.075 + flow * uTime * 0.35);
    vec4 n1 = texture2D(uNormalMap, (rot1 * worldXZ) * 0.163 + vec2(0.37, -0.21) * uTime * 0.09 + flow * uTime * 0.55);
    vec4 n2 = texture2D(uNormalMap, (rot2 * worldXZ) * 0.389 + vec2(-0.19, 0.43) * uTime * 0.14 + flow * uTime * 0.85);

    vec2 g0 = (n0.rg * 2.0 - 1.0);
    vec2 g1 = rot1 * (n1.rg * 2.0 - 1.0);
    vec2 g2 = rot2 * (n2.rg * 2.0 - 1.0);
    vec2 gradXZ = g0 * 0.55 + g1 * 0.35 + g2 * 0.22;
    float noiseH = (n0.a * 0.5 + n1.a * 0.3 + n2.a * 0.2);

    /* 实时 2D 波动方程 FBO（仅水平顶面采样，带窗口边缘平滑淡出） */
    float topMask = smoothstep(0.2, 0.8, abs(N.y));
    float simFoam = 0.0;
    if (uWaveSimSize > 0.0 && topMask > 0.001) {
        vec2 simUV = (worldXZ - uWaveSimOrigin) / uWaveSimSize + 0.5;
        vec2 edge = min(simUV, 1.0 - simUV);
        float simFade = smoothstep(0.0, 0.12, min(edge.x, edge.y)) * topMask;
        if (simFade > 0.001) {
            vec4 sim = texture2D(uWaveSimTex, simUV);
            gradXZ += sim.ba * 2.4 * simFade;
            simFoam = smoothstep(0.20, 0.60, abs(sim.r) + length(sim.ba) * 0.65) * simFade * 0.45;
        }
    }

    vec3 T = abs(N.y) > 0.99 ? vec3(-1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), N));
    vec3 B = abs(N.y) > 0.99 ? vec3(0.0, 0.0, -1.0) : normalize(cross(N, T));
    vec3 perturbedN = normalize(N + (T * gradXZ.x + B * gradXZ.y) * uWaveStrength);

    /* 深度感知折射与岸边接触泡沫（复用半分辨率折射 DepthTexture，无额外 Pass） */
    vec2 screenUV = gl_FragCoord.xy / uViewportSize;
    float surfaceDepth = -vViewPos.z;
    float waterDepth = uSizeY * (1.0 - clamp((vLocalPos.y / uSizeY) * 0.5 + 0.5, 0.0, 1.0));
    vec2 refrUV = screenUV;
    float shoreFade = 1.0;
    float shoreFoam = 0.0;

    if (uHasDepth > 0.5) {
        float sceneDepth = linearizeDepth(texture2D(uSceneDepthTex, screenUV).r);
        waterDepth = max(0.0, sceneDepth - surfaceDepth);
        float depthRefrScale = smoothstep(0.0, 0.45, waterDepth);
        vec2 candUV = clamp(screenUV + gradXZ * uRefractionStrength * depthRefrScale, vec2(0.001), vec2(0.999));
        float refrSceneDepth = linearizeDepth(texture2D(uSceneDepthTex, candUV).r);
        if (refrSceneDepth >= surfaceDepth) {
            refrUV = candUV;
            waterDepth = max(0.0, refrSceneDepth - surfaceDepth);
        }
        shoreFade = smoothstep(0.0, 0.06, waterDepth);
        float band = 1.0 - smoothstep(0.0, uFoamDepth, waterDepth);
        shoreFoam = band * smoothstep(0.42, 0.72, noiseH + band * 0.25) * 0.48;
    } else {
        refrUV = clamp(screenUV + gradXZ * uRefractionStrength, vec2(0.001), vec2(0.999));
    }

    vec3 refrColor = texture2D(uRefractionTex, refrUV).rgb;

    /* Beer-Lambert 水深吸收：浅水清透、深水适度沉色 */
    float absorb = 1.0 - exp(-waterDepth * uDepthAbsorb);
    vec3 shallowTint = mix(refrColor, refrColor * vec3(0.84, 0.94, 0.98), clamp(waterDepth * 0.3, 0.0, 1.0));
    vec3 bodyColor = mix(shallowTint, uColorDeep, clamp(absorb, 0.0, 0.78));
    bodyColor = mix(bodyColor, uColorShallow, (1.0 - absorb) * 0.14);

    /* 天空菲涅尔反射 + 锐利太阳高光 */
    float ndotv = max(dot(perturbedN, V), 0.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - ndotv, 5.0);
    vec3 reflectDir = reflect(-V, perturbedN);
    float skyMix = smoothstep(-0.15, 0.65, reflectDir.y);
    vec3 envColor = mix(uEnvBottomColor, uEnvTopColor, skyMix);

    vec3 H = normalize(normalize(uSunDir) + V);
    float sunSpec = pow(max(dot(perturbedN, H), 0.0), 240.0);

    vec3 finalColor = mix(bodyColor, envColor, clamp(fresnel * 0.72, 0.0, 0.78));
    finalColor += vec3(1.0, 0.97, 0.90) * sunSpec * 1.15;

    float totalFoam = clamp(shoreFoam + simFoam, 0.0, 0.65);
    finalColor = mix(finalColor, uFoamColor, totalFoam);

    float alpha = clamp((uOpacity + absorb * 0.22 + fresnel * 0.38 + totalFoam * 0.32) * shoreFade, 0.0, 0.92);
    gl_FragColor = vec4(finalColor, alpha);
}
`

const volumeVertex = `
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vViewDir;
void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 viewPos = viewMatrix * worldPos;
    vViewDir = normalize(-viewPos.xyz);
    gl_Position = projectionMatrix * viewPos;
}
`

const volumeFragment = `
uniform float uTime;
uniform vec3 uColor;
uniform vec3 uEdgeColor;
uniform float uOpacity;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vViewDir;
void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewDir);
    float fresnel = pow(1.0 - abs(dot(N, V)), 2.0);
    /* 缓慢流动的能量条纹，增强「体积场」观感 */
    float bands = sin(vWorldPos.y * 2.0 - uTime * 1.2) * 0.5 + 0.5;
    vec3 color = mix(uColor, uEdgeColor, fresnel * 0.8 + bands * 0.2);
    float alpha = uOpacity * (0.5 + fresnel * 0.5) * (0.85 + bands * 0.15);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
}
`

/** 水体材质（三层无缝法线 + 实时 2D 波动 FBO + 深度折射与岸边泡沫），支持 box / sphere / cylinder */
const createWaterMaterial = (shape: AreaShape): ShaderMaterial => new ShaderMaterial({
    uniforms: {
        uTime: {value: 0},
        uColorDeep: {value: new Color(WATER_COLOR_DEEP)},
        uColorShallow: {value: new Color(WATER_COLOR_SHALLOW)},
        uFoamColor: {value: new Color(WATER_FOAM_COLOR)},
        uOpacity: {value: WATER_OPACITY},
        uSizeY: {value: shapeHeightOf(shape)},
        uViewportSize: {value: new Vector2(1024, 768)},
        uWorldOrigin: {value: new Vector2()},
        uRefractionTex: {value: null},
        uSceneDepthTex: {value: null},
        uHasDepth: {value: 0},
        uCameraNearFar: {value: new Vector2(0.1, 1000)},
        uNormalMap: {value: getWaterNormalMap()},
        uWaveSimTex: {value: null},
        uWaveSimOrigin: {value: new Vector2()},
        uWaveSimSize: {value: 0},
        uFlowVel: {value: new Vector2(0.18, 0.11)},
        uEnvTopColor: {value: new Color(ENV_TOP_COLOR)},
        uEnvBottomColor: {value: new Color(ENV_BOTTOM_COLOR)},
        uWaveStrength: {value: WAVE_STRENGTH},
        uRefractionStrength: {value: REFRACTION_STRENGTH},
        uDepthAbsorb: {value: WATER_DEPTH_ABSORB},
        uFoamDepth: {value: WATER_FOAM_DEPTH},
        uSunDir: {value: new Vector3(...WATER_SUN_DIRECTION).normalize()},
    },
    vertexShader: waterVertex,
    fragmentShader: waterFragment,
    transparent: true,
    side: DoubleSide,
    depthWrite: false,
})

/** 体积材质（空气 / 力场）：半透明 + 边缘菲涅尔 + 流动条纹 */
const createVolumeMaterial = (color: number, edgeColor: number, opacity: number): ShaderMaterial => new ShaderMaterial({
    uniforms: {
        uTime: {value: 0},
        uColor: {value: new Color(color)},
        uEdgeColor: {value: new Color(edgeColor)},
        uOpacity: {value: opacity},
    },
    vertexShader: volumeVertex,
    fragmentShader: volumeFragment,
    transparent: true,
    side: DoubleSide,
    depthWrite: false,
})

/** 按视觉材质标识创建材质 */
export const createAreaMaterial = (material: AreaMaterialId, shape: AreaShape): Material => {
    if (material === 'water') return createWaterMaterial(shape)
    if (material === 'air') return createVolumeMaterial(AIR_COLOR, AIR_EDGE_COLOR, AIR_OPACITY)
    return createVolumeMaterial(FORCE_FIELD_COLOR, FORCE_FIELD_EDGE_COLOR, FORCE_FIELD_OPACITY)
}
