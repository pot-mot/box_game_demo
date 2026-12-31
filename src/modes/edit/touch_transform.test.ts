import {expect, it} from 'vitest'
import {MathUtils, Object3D, PerspectiveCamera, Vector3} from 'three'
import type {EntityInfoSource} from '../../entity/common/types/entity_info.ts'
import {beginTouchTransform} from './touch_transform.ts'

const scene = (width: number, height: number) => {
    const camera = new PerspectiveCamera(60, width / height)
    camera.position.set(4, 2, 7)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const mesh = new Object3D()
    mesh.rotation.set(0.2, 0.6, -0.1)
    const setTransform: EntityInfoSource['setTransform'] = (_, pos, rot) => {
        mesh.position.set(pos.x, pos.y, pos.z)
        mesh.rotation.set(MathUtils.degToRad(rot.x), MathUtils.degToRad(rot.y), MathUtils.degToRad(rot.z))
    }
    const source = {getEntityList: () => [{id: 1, mesh}], setTransform}
    return {mesh, camera, viewport: {width, height}, target: {source, id: 1}}
}

it.each([[390, 844], [844, 390]])('自由拖拽保持按下的表面点跟随手指 %i × %i', (width, height) => {
    const {mesh, camera, viewport, target} = scene(width, height)
    const hit = new Vector3(0.5, 0.2, 0.3)
    const drag = beginTouchTransform(target, hit, camera, viewport, {mode: 'move', axis: 'free'})!
    drag.update(5, -10)
    drag.update(38, -42)
    const delta = hit.clone().add(mesh.position).project(camera).sub(hit.project(camera))
    expect(delta.x * width / 2).toBeCloseTo(38)
    expect(-delta.y * height / 2).toBeCloseTo(-42)
    drag.restore()
    expect(mesh.position.length()).toBe(0)
})

it('局部轴移动和旋转遵循初始朝向，取消旋转保留之前的位移', () => {
    const {mesh, camera, viewport, target} = scene(400, 800)
    const rotation = mesh.quaternion.clone()
    const up = new Vector3(0, 1, 0).applyQuaternion(rotation)
    beginTouchTransform(target, new Vector3(), camera, viewport, {mode: 'move', axis: 'y'})!.update(0, -50)
    const origin = mesh.position.clone()
    expect(origin.clone().normalize().dot(up)).toBeCloseTo(1)
    const turn = beginTouchTransform(target, origin, camera, viewport, {mode: 'rotate', axis: 'y'})!
    turn.update(140, 15)
    expect(mesh.quaternion.angleTo(rotation)).toBeGreaterThan(0)
    expect(new Vector3(0, 1, 0).applyQuaternion(mesh.quaternion).dot(up)).toBeCloseTo(1)
    turn.restore()
    expect(mesh.quaternion.angleTo(rotation)).toBeCloseTo(0)
    expect(mesh.position.equals(origin)).toBe(true)
})
