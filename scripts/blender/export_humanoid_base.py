"""将人型基础模型按人形骨架的挂载部位导出。仅供 Blender 后台运行。"""
from pathlib import Path
import json

import bpy


OUTPUT = (Path(__file__).resolve().parents[2] /
          'src/entity/character/body_form/humanoid/appearance/humanoid_base.json')
# 建模单位为厘米。按作者静止姿态对齐纵向关节，运行时再乘游戏骨架段长。
HIP, KNEE, SHOULDER, ELBOW, GRIP = 91, 47, 139, 115, 86
NECK, CROWN = 151, 183.8
BOTH_SIDES = {
    '短袖': 'ArmShoulder', '袖口': 'ArmShoulder', '折袖': 'ArmShoulder',
    '前臂': 'ArmElbow', '掌': 'HandPivot', '手指': 'HandPivot', '拇指': 'HandPivot',
    '靴底': 'LegKnee', '鞋面': 'LegKnee', '包头': 'LegKnee',
    '长靴': 'LegKnee', '翻折靴口': 'LegKnee',
}
# 以材质分组，阵营颜色在运行时覆盖衣裤，保留其余顶点的原始颜色。
CLOTH = {'松青斜纹布': 1, '青灰包边': .66, '下摆内衬': .38}
SKIN = {'暖褐肤色', '耳与指节', '眼睑', '上唇', '下唇'}
# 对应初始阵营的皮肤与头发色。保留原稿的明暗差异，眼白与瞳孔不参与换色。
BASE_SKIN = (240, 200, 160)
BASE_HAIR = (58, 34, 24)


def surface(kind, material):
    name = material.name
    rgb = material.diffuse_color[:3]
    if name in CLOTH:
        return 'bodyColor', (CLOTH[name],) * 3
    if name == '烟棕色亚麻':
        return 'legColor', (1,) * 3
    if name in SKIN or kind == 'hair':
        base = BASE_SKIN if name in SKIN else BASE_HAIR
        factor = [c / ((v / 255 + .055) / 1.055) ** 2.4 for c, v in zip(rgb, base)]
        return ('skinColor' if name in SKIN else 'hairColor'), factor
    return 'fixed', rgb
parts = {}
indices = {}


def region(obj, triangle, points):
    name = obj.name.split('.')[0]
    if name in ('亚麻上衣', '下摆包边', '圆领', '裤腰'):
        return 'spine'
    if name in ('发冠', '发束'):
        return 'hair'
    if name == '长裤':
        # 沿最接近膝盖的完整边环拆分，保留跨边界的相同蒙皮权重。
        return 'LegHip' if max(points[i].z for i in triangle.vertices) > KNEE + 2 else 'LegKnee'
    if name in BOTH_SIDES:
        return BOTH_SIDES[name]
    if obj.users_collection[0].name.startswith('01'):
        return 'headNeck'
    raise ValueError(obj.name)


def coordinates(region_id, v, sign):
    x, y, h = v
    if region_id in ('headNeck', 'hair'):
        return x, (h - CROWN) / (CROWN - NECK), -y
    if region_id == 'spine':
        # 衣摆略向外放，裤腰在上衣内侧。
        flare = max(0, min(1, (104 - h) / 16))
        return x, (h - HIP) / (NECK - HIP), -y * (1 + .12 * flare)
    if region_id.startswith('Leg'):
        # 将双脚由自然分立姿势收回到两条骨骼轴。脚尖保留原有外旋。
        x -= sign * (13.4 + (min(h, HIP) - KNEE) * (-.119 if h > KNEE else -.028))
        x += sign * (1.2 + 1.82 * max(0, min(1, (HIP - h) / (HIP - KNEE))))
        return x, (h - KNEE) / (KNEE if h < KNEE else HIP - KNEE), -y
    if region_id == 'HandPivot':
        return x - sign * 29.7, (h - GRIP) / (ELBOW - GRIP), -y - 5.1
    u = (h - ELBOW) / (SHOULDER - ELBOW if h > ELBOW else ELBOW - GRIP)
    # 前臂在原稿中略向外倾，握点回到武器挂点。
    shoulder = max(0, min(1, (h - 131) / 15))
    x -= sign * (26 - u * (3 if u > 0 else 4) + 3.7 * shoulder)
    return x, u - .15 * shoulder, -y - .5 + min(u, 0) * 4.6


def export_mesh(obj):
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.data
    mesh.calc_loop_triangles()
    matrix = evaluated.matrix_world
    points = [matrix @ v.co * 100 for v in mesh.vertices]
    sign = 1 if sum(v.x for v in points) > 0 else -1
    for triangle in mesh.loop_triangles:
        vertices = [points[i] for i in triangle.vertices]
        kind = region(obj, triangle, points)
        key = kind if kind[0].islower() else ('left' if sign > 0 else 'right') + kind
        part = parts.setdefault(key, dict(points=[], surfaces={}))
        lookup = indices.setdefault(key, {})
        material = mesh.materials[triangle.material_index]
        channel, rgb = surface(kind, material)
        faces = part['surfaces'].setdefault(channel, [])
        color = [round(c * 65535) for c in rgb]
        for p, loop in zip(vertices, triangle.loops):
            # 压缩为定点数，保留眼部薄片深度与面部平滑法线。
            x, h, z = coordinates(kind, p, sign)
            normal = mesh.corner_normals[loop].vector
            vertex = (round(x * 1000), round(h * 100000), round(z * 1000),
                      *(round(n * 127) for n in (normal.x, normal.z, -normal.y)), *color)
            if vertex not in lookup:
                lookup[vertex] = len(lookup)
                part['points'].extend(vertex)
            faces.append(lookup[vertex])


for obj in bpy.context.scene.objects:
    if obj.type == 'MESH' and obj.name != '无缝背景':
        export_mesh(obj)
OUTPUT.write_text(json.dumps(parts, separators=(',', ':')), encoding='utf-8')

