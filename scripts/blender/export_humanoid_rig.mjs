import {writeFile} from 'node:fs/promises'
import {buildHumanoidRig} from '../../src/entity/character/body_form/humanoid/skeleton/v2/rig.ts'

const [output, extra] = process.argv.slice(2)
if (extra !== undefined) throw new Error('用法：pnpm export:humanoid-rig [输出文件.json]')
const data = JSON.stringify(buildHumanoidRig(), undefined, 4) + '\n'
if (output === undefined) process.stdout.write(data)
else await writeFile(output, data, 'utf8')
