"""从当前 Blender 工程导出刚性分件和局部线性蒙皮预览，不保存工程。"""
import json
import sys
from math import radians, sqrt
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "src/entity/character/body_form/humanoid/appearance/preview_v2.json"
SCENE = bpy.context.scene
RIG, = [obj for obj in SCENE.objects if obj.type == "ARMATURE"]
BONES = RIG.data.bones
MESHES = [obj for obj in SCENE.objects if obj.type == "MESH" and not obj.hide_render]
TO_GAME = Matrix.Rotation(radians(-90), 4, "X")
IDENTITY = Matrix.Identity(4)


def point(name):
    return RIG.matrix_world @ BONES[name].head_local


def rotate(angle):
    return Matrix.Rotation(radians(angle), 4, "X")


def around(name, rotation):
    pivot = point(name)
    return Matrix.Translation(pivot) @ rotation @ Matrix.Translation(-pivot)


def squat():
    # 用足部反推骨盆位移，避免屈膝时脚底悬空。
    pose = {"spine": rotate(28), "headNeck": rotate(-23)}
    for side in ("left", "right"):
        hip, knee, foot = (side + key for key in ("LegHip", "LegKnee", "Foot"))
        pose[hip], pose[knee], pose[foot] = rotate(-72), rotate(112), rotate(-40)
        pose[side + "ArmShoulder"] = rotate(-102)
        shift = point(foot) - around(hip, pose[hip]) @ around(knee, pose[knee]) @ point(foot)
        pose["pelvis"] = Matrix.Translation(shift)
    return pose


def sword():
    # 以武器挂点反推腕部，双圆交线确定肘部，保留原始骨长。
    pose = {}
    grip = rotate(-90)
    for side, sign, height in (("right", -1, 1.24), ("left", 1, 1.10)):
        shoulder, elbow, wrist, mount = (side + key for key in
                                         ("ArmShoulder", "ArmElbow", "WristPivot", "WeaponMount"))
        upper = point(elbow) - point(shoulder)
        lower = point(wrist) - point(elbow)
        target = Vector((0, -0.36, height)) - grip @ (point(mount) - point(wrist))
        span = target - point(shoulder)
        axis = span.normalized()
        pole = Vector((sign, 0, -1.5))
        perpendicular = (pole - pole.dot(axis) * axis).normalized()
        along = (upper.length_squared - lower.length_squared + span.length_squared) / (2 * span.length)
        arm = axis * along + perpendicular * sqrt(upper.length_squared - along ** 2)
        first = upper.rotation_difference(arm).to_matrix().to_4x4()
        second = (first @ lower).rotation_difference(span - arm).to_matrix().to_4x4() @ first
        pose[shoulder] = first
        pose[elbow] = first.inverted() @ second
        pose[wrist] = second.inverted() @ grip
    return pose


def values(vector):
    return [round(v, 7) for v in vector]


def vertex_weights(obj, vertex):
    weights = [(obj.vertex_groups[g.group].name, g.weight) for g in vertex.groups if g.weight > 0]
    if len(weights) not in (1, 2) or abs(sum(w for _, w in weights) - 1) > 1e-6:
        raise ValueError(f"{obj.name} 顶点 {vertex.index} 必须归一化且最多使用两根骨骼")
    owner = BONES[obj.vertex_groups[0].name]
    for name, _ in weights:
        bone = BONES[name]
        if not bone.use_deform or (bone != owner and bone not in owner.parent_recursive):
            raise ValueError(f"{obj.name} 不允许依赖 {name}")
    if len(weights) == 2:
        a, b = (BONES[name] for name, _ in weights)
        if a.parent != b and b.parent != a:
            raise ValueError(f"{obj.name} 只能在相邻骨骼间过渡")
    return weights


def geometry():
    batches = {}
    skins = {}
    # 同一主骨可能同时带有刚性附件，合批后须为这些顶点保留完整主骨权重。
    for obj in MESHES:
        if len(obj.vertex_groups) > 1:
            skins[obj.vertex_groups[0].name] = dict(indices=[], weights=[])
    for obj in MESHES:
        group = obj.vertex_groups[0]
        skin = skins.get(group.name)
        batch = batches.setdefault(group.name, dict(position=[], color=[]))
        mesh = obj.data
        layer = mesh.color_attributes.active_color
        if layer and layer.domain != "CORNER":
            raise ValueError(obj.name)
        for triangle in mesh.loop_triangles:
            for index in triangle.loops:
                vertex = mesh.vertices[mesh.loops[index].vertex_index]
                if skin is not None:
                    weights = WEIGHTS[obj.name][vertex.index]
                    skin["indices"].extend([BONES.find(name) for name, _ in weights] + [0] * (4 - len(weights)))
                    skin["weights"].extend([round(w, 7) for _, w in weights] + [0] * (4 - len(weights)))
                batch["position"].extend(values(TO_GAME @ (obj.matrix_world @ vertex.co - point(group.name))))
                color = layer.data[index].color if layer else obj.active_material.diffuse_color
                batch["color"].extend(values(color[:3]))
    return batches, skins


def sample(pose):
    # 去掉静止骨轴，预览节点统一以世界轴作为静止基底。
    offsets = {}
    for bone in BONES:
        parent = offsets[bone.parent.name] if bone.parent else IDENTITY
        offsets[bone.name] = parent @ around(bone.name, pose.get(bone.name, IDENTITY))
        rest = RIG.matrix_world @ bone.matrix_local
        RIG.pose.bones[bone.name].matrix_basis = rest.inverted() @ around(
            bone.name, pose.get(bone.name, IDENTITY)) @ rest
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    result = []
    reference = {}
    for bone in BONES:
        origin = point(bone.name)
        relative = Matrix.Translation(origin - (point(bone.parent.name) if bone.parent else Vector()))
        local = TO_GAME @ relative @ pose.get(bone.name, IDENTITY) @ TO_GAME.inverted()
        q = local.to_quaternion()
        result.append(values(local.translation) + values((q.x, q.y, q.z, q.w)))
    for obj in MESHES:
        evaluated = obj.evaluated_get(graph)
        name = obj.vertex_groups[0].name
        coords = reference.setdefault(name, [])
        for tri in obj.data.loop_triangles:
            for index in tri.vertices:
                actual = evaluated.matrix_world @ evaluated.data.vertices[index].co
                rest_point = obj.matrix_world @ obj.data.vertices[index].co
                expected = sum(((offsets[bone] @ rest_point) * weight
                                for bone, weight in WEIGHTS[obj.name][index]), Vector())
                if (actual - expected).length > 1e-5:
                    raise ValueError(f"{obj.name} 变换与 Blender 求值不符 {key} {name} {actual} {expected}")
                coords.extend(values(TO_GAME @ actual))
    return result, reference


poses = {"rest": {}, "bend": {"rightArmElbow": rotate(-90)},
         "deep": {"rightArmElbow": rotate(-130)}, "squat": squat(), "sword": sword()}
WEIGHTS = {obj.name: [vertex_weights(obj, v) for v in obj.data.vertices] for obj in MESHES}
batches, skins = geometry()
data = dict(bones=[dict(name=b.name, parent=b.parent.name if b.parent else "") for b in BONES],
            batches=batches, skins=skins, poses={})
references = {}
for key, frame in poses.items():
    data["poses"][key], references[key] = sample(frame)
if "--" in sys.argv:
    Path(sys.argv[sys.argv.index("--") + 1]).write_text(json.dumps(references), encoding="utf-8")
OUTPUT.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
print(OUTPUT, len(MESHES), len(BONES), len(poses))
