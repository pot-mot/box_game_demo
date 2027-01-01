"""将 V2 人形完整模型（头颈发型 + 全身）按游戏人形骨架挂载部位导出。仅供 Blender 后台运行。"""
from pathlib import Path
import json

import bpy


OUTPUT = (Path(__file__).resolve().parents[2] /
          'src/entity/character/body_form/humanoid/appearance/humanoid_base.json')
# 沿用游戏端既有纵向比例常数（厘米），运行时由 humanoid_base.ts 乘实际骨架段长。
NECK, CROWN = 151, 183.8

V2_SOURCE = Path(bpy.data.filepath).with_name('humanoid_calibrated_v2.blend')
V2_FACE = '面部 · 眉弓与口鼻'
V2_CROWN, V2_NECK, V2_CENTER = 1.801, 1.505, -.046
# 颈根下沿伸入领口，戴盔缩回标准头高时也要覆盖颈根。
COLLAR_START, COLLAR_OVERLAP = 1.56, .08
V2_SKIN = (.612, .259, .117)
V2_HAIR = (.096, .048, .027)
V2_BODY = (.0705, .0762, .0722)
V2_LEG = (.0949, .0580, .0347)

BODY_COLOR_NAMES = {'贴身上衣', '开叉衣摆', '右上袖', '左上袖', '右袖口', '左袖口'}
LEG_COLOR_NAMES = {'裤腰', '右大腿', '左大腿', '右小腿', '左小腿'}
SKIN_COLOR_NAMES = {
    '右前臂', '左前臂', '右手掌', '左手掌',
    '右拇指', '右食指', '右中指', '右无名指', '右小指',
    '左拇指', '左食指', '左中指', '左无名指', '左小指',
}

parts = {}
indices = {}


def bone_head(arm, name):
    return arm.matrix_world @ arm.data.bones[name].head_local


def v2_body_channel(name):
    if name in BODY_COLOR_NAMES:
        return 'bodyColor', V2_BODY
    if name in LEG_COLOR_NAMES:
        return 'legColor', V2_LEG
    if name in SKIN_COLOR_NAMES:
        return 'skinColor', V2_SKIN
    return 'fixed', (1.0, 1.0, 1.0)


def v2_section_for(obj):
    owner = obj.vertex_groups[0].name if obj.vertex_groups else ''
    if owner in ('chest', 'spine', 'pelvis', 'leftWaistMount', 'rightWaistMount', 'headNeck'):
        return 'spine'
    if owner in ('leftArmShoulder', 'rightArmShoulder', 'leftArmElbow', 'rightArmElbow',
                 'leftLegHip', 'rightLegHip', 'leftLegKnee', 'rightLegKnee'):
        return owner
    if owner == 'leftWristPivot':
        return 'leftHandPivot'
    if owner == 'rightWristPivot':
        return 'rightHandPivot'
    if owner in ('leftFoot', 'leftToe'):
        return 'leftLegKnee'
    if owner in ('rightFoot', 'rightToe'):
        return 'rightLegKnee'
    raise ValueError(f'未映射的 V2 身体对象: {obj.name} (owner={owner})')


def v2_body_coords(section, p, pivots):
    x, y, z = p.x, p.y, p.z
    cx = 100.0
    if section == 'spine':
        pelvis = pivots['pelvis']
        neck = pivots['headNeck']
        h = (z - pelvis.z) / (neck.z - pelvis.z)
        return (x - pelvis.x) * cx, h, -(y - pelvis.y) * cx

    if section.endswith('ArmShoulder'):
        side = 'left' if section.startswith('left') else 'right'
        sign = 1.0 if side == 'left' else -1.0
        sh = pivots[side + 'ArmShoulder']
        el = pivots[side + 'ArmElbow']
        # 游戏骨架肩关节高于 V2 真实肩心且向外留有 ARM_X_GAP：
        # 1) 纵向以 sh_top=sh.z+0.042 对齐肩峰，避免耸肩；
        # 2) 横向在肩袖上半部向躯干内收 4.2cm（肘部衰减为 0），保证稳固插入上衣肩部且不与前臂错位。
        sh_top = sh.z + 0.042
        t = (sh_top - z) / (sh_top - el.z)
        tc = max(0.0, min(1.0, t))
        ax = sh.x + (el.x - sh.x) * tc
        ay = sh.y + (el.y - sh.y) * tc
        tuck = sign * 4.2 * ((1.0 - tc) ** 1.2)
        return (x - ax) * cx - tuck, 1.0 - t, -(y - ay) * cx

    if section.endswith('ArmElbow'):
        side = 'left' if section.startswith('left') else 'right'
        el = pivots[side + 'ArmElbow']
        gr = pivots[side + 'HandPivot']
        # height=0 在肘关节(y=0)，height=-1 在握点(y=-forearmH)
        t = (el.z - z) / (el.z - gr.z)
        tc = max(0.0, min(1.0, t))
        ax = el.x + (gr.x - el.x) * tc
        ay = el.y + (gr.y - el.y) * tc
        return (x - ax) * cx, -t, -(y - ay) * cx

    if section.endswith('HandPivot'):
        side = 'left' if section.startswith('left') else 'right'
        el = pivots[side + 'ArmElbow']
        gr = pivots[side + 'HandPivot']
        h = (z - gr.z) / (el.z - gr.z)
        return (x - gr.x) * cx, h, -(y - gr.y) * cx

    if section.endswith('LegHip'):
        side = 'left' if section.startswith('left') else 'right'
        hp = pivots[side + 'LegHip']
        kn = pivots[side + 'LegKnee']
        # height=1 在髋关节(y=0)，height=0 在膝关节(y=-thighH)
        t = (hp.z - z) / (hp.z - kn.z)
        tc = max(0.0, min(1.0, t))
        ax = hp.x + (kn.x - hp.x) * tc
        ay = hp.y + (kn.y - hp.y) * tc
        return (x - ax) * cx, 1.0 - t, -(y - ay) * cx

    if section.endswith('LegKnee'):
        side = 'left' if section.startswith('left') else 'right'
        kn = pivots[side + 'LegKnee']
        ft = pivots[side + 'Foot']
        # height=0 在膝关节(y=0)，height=-1 在脚底(z=0)
        t = (kn.z - z) / kn.z
        tc = max(0.0, min(1.0, t))
        ax = kn.x + (ft.x - kn.x) * tc
        ay = kn.y + (ft.y - kn.y) * tc
        return (x - ax) * cx, -t, -(y - ay) * cx

    raise ValueError(f'未知 section: {section}')


def build_knee_seam_overrides(pivots):
    """为左右膝部边环（大腿 ring6 与小腿 ring0）生成严格共享的导出顶点坐标，确保屈膝时零裂开。"""
    overrides = {}
    for cn_side, en_side in (('左', 'left'), ('右', 'right')):
        thigh = bpy.data.objects[cn_side + '大腿']
        shin = bpy.data.objects[cn_side + '小腿']
        kn_z = pivots[en_side + 'LegKnee'].z
        t_pts = {i: thigh.matrix_world @ thigh.data.vertices[i].co for i in range(60, 70)}
        s_pts = {i: shin.matrix_world @ shin.data.vertices[i].co for i in range(0, 10)}
        # 一对一最近邻贪心匹配
        pairs = []
        used_t = set()
        for si, sp in s_pts.items():
            best_ti = min((ti for ti in t_pts if ti not in used_t), key=lambda ti: (t_pts[ti] - sp).length)
            used_t.add(best_ti)
            pairs.append((best_ti, si))
        th_map = {}
        sh_map = {}
        for ti, si in pairs:
            tp = t_pts[ti]
            sp = s_pts[si]
            # 统一落在膝关节水平高度 kn_z，取两者 xy 中点，确保大腿/小腿导出后坐标严格重合
            shared = tp.lerp(sp, 0.5)
            shared.z = kn_z
            th_map[ti] = shared
            sh_map[si] = shared
        overrides[thigh.name] = th_map
        overrides[shin.name] = sh_map
    return overrides


def export_v2_body(obj, pivots, seam_overrides):
    section = v2_section_for(obj)
    mesh = obj.data
    mesh.calc_loop_triangles()
    layer = mesh.color_attributes.active_color
    channel, base = v2_body_channel(obj.name)
    part = parts.setdefault(section, dict(points=[], surfaces={}))
    lookup = indices.setdefault(section, {})
    faces = part['surfaces'].setdefault(channel, [])
    mw = obj.matrix_world
    ov = seam_overrides.get(obj.name, {})
    for tri in mesh.loop_triangles:
        normal = tri.normal
        for index, loop in zip(tri.vertices, tri.loops):
            p = ov[index] if index in ov else (mw @ mesh.vertices[index].co)
            x, h, z = v2_body_coords(section, p, pivots)
            rgb = layer.data[loop].color
            cr = max(0.0, min(1.35, rgb[0] / base[0])) if channel != 'fixed' else max(0.0, min(1.0, rgb[0]))
            cg = max(0.0, min(1.35, rgb[1] / base[1])) if channel != 'fixed' else max(0.0, min(1.0, rgb[1]))
            cb = max(0.0, min(1.35, rgb[2] / base[2])) if channel != 'fixed' else max(0.0, min(1.0, rgb[2]))
            vertex = (
                round(x * 1000), round(h * 100000), round(z * 1000),
                *(round(n * 127) for n in (normal.x, normal.z, -normal.y)),
                round(cr * 65535), round(cg * 65535), round(cb * 65535),
            )
            if vertex not in lookup:
                lookup[vertex] = len(lookup)
                part['points'].extend(vertex)
            faces.append(lookup[vertex])


def export_head(obj):
    key = 'headNeck' if obj.name in (V2_FACE, '颈部') else 'hair'
    mesh = obj.data
    mesh.calc_loop_triangles()
    layer = mesh.color_attributes.active_color
    palette = mesh.attributes['palette'] if obj.name == V2_FACE else None
    part = parts.setdefault(key, dict(points=[], surfaces={}))
    lookup = indices.setdefault(key, {})
    scale = (CROWN - NECK) / (V2_CROWN - V2_NECK)
    for tri in mesh.loop_triangles:
        channel = 'hairColor' if key == 'hair' else 'skinColor'
        if palette:
            channel = ('skinColor', 'fixed', 'hairColor')[palette.data[tri.polygon_index].value]
        base = {'hairColor': V2_HAIR, 'skinColor': V2_SKIN, 'fixed': (1, 1, 1)}[channel]
        faces = part['surfaces'].setdefault(channel, [])
        normal = tri.normal
        for index, loop in zip(tri.vertices, tri.loops):
            x, y, z = obj.matrix_world @ mesh.vertices[index].co
            if obj.name == '颈部':
                z -= COLLAR_OVERLAP * max(0, min(1, (COLLAR_START - z) / (COLLAR_START - V2_NECK)))
            rgb = layer.data[loop].color
            vertex = (round(x * scale * 1000), round((z - V2_CROWN) / (V2_CROWN - V2_NECK) * 100000),
                      round((V2_CENTER - y) * scale * 1000),
                      *(round(n * 127) for n in (normal.x, normal.z, -normal.y)),
                      *(round(rgb[i] / base[i] * 65535) for i in range(3)))
            if vertex not in lookup:
                lookup[vertex] = len(lookup)
                part['points'].extend(vertex)
            faces.append(lookup[vertex])


if V2_SOURCE.exists() and Path(bpy.data.filepath).resolve() != V2_SOURCE.resolve():
    bpy.ops.wm.open_mainfile(filepath=str(V2_SOURCE))

arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
pivots = {b.name: bone_head(arm, b.name) for b in arm.data.bones}
seam_overrides = build_knee_seam_overrides(pivots)

for obj in bpy.context.scene.objects:
    if obj.type != 'MESH':
        continue
    if obj.name == '颈部' or (obj.vertex_groups and obj.vertex_groups[0].name == 'head'):
        export_head(obj)
    else:
        export_v2_body(obj, pivots, seam_overrides)

if not {'fixed', 'skinColor', 'hairColor'} <= parts['headNeck']['surfaces'].keys():
    raise ValueError('缺少 V2 头部配色通道')
expected_sections = {
    'headNeck', 'hair', 'spine',
    'leftArmShoulder', 'rightArmShoulder', 'leftArmElbow', 'rightArmElbow',
    'leftHandPivot', 'rightHandPivot',
    'leftLegHip', 'rightLegHip', 'leftLegKnee', 'rightLegKnee',
}
missing = expected_sections - set(parts.keys())
if missing:
    raise ValueError(f'缺少导出部位: {sorted(missing)}')

OUTPUT.write_text(json.dumps(parts, separators=(',', ':')), encoding='utf-8')
print('EXPORTED:', OUTPUT, {k: len(v['points']) // 9 for k, v in sorted(parts.items())})
