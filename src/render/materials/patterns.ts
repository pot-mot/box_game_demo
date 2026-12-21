import type {SurfaceMaterialDef} from './defs.ts'

/** mulberry32 伪随机（固定种子保证纹理图集内容稳定可复现） */
const createRng = (seed: number): (() => number) => {
    let state = seed >>> 0
    return () => {
        state = (state + 0x6D2B79F5) >>> 0
        let t = state
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

const clamp255 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)))

/** 调整颜色明暗（factor < 1 变暗，> 1 变亮） */
const shade = (color: number, factor: number): string => {
    const r = clamp255(((color >> 16) & 0xff) * factor)
    const g = clamp255(((color >> 8) & 0xff) * factor)
    const b = clamp255((color & 0xff) * factor)
    return `rgb(${r},${g},${b})`
}

const baseCss = (color: number): string => shade(color, 1)

/** 在 (ox, oy) 处绘制一块 size×size 的材质图案 */
export const drawMaterialTile = (
    ctx: CanvasRenderingContext2D,
    def: SurfaceMaterialDef,
    ox: number,
    oy: number,
    size: number,
    seed: number,
): void => {
    const rng = createRng(seed)
    ctx.save()
    ctx.translate(ox, oy)
    ctx.fillStyle = baseCss(def.baseColor)
    ctx.fillRect(0, 0, size, size)
    switch (def.pattern) {
        case 'rock': drawRock(ctx, def, size, rng); break
        case 'soil': drawSoil(ctx, def, size, rng); break
        case 'brick': drawBrick(ctx, def, size, rng); break
        case 'wood': drawWood(ctx, def, size, rng); break
        case 'rust': drawRust(ctx, def, size, rng); break
        case 'tile': drawTile(ctx, def, size, rng); break
        case 'cloth': drawCloth(ctx, def, size, rng); break
        case 'ashlar': drawAshlar(ctx, def, size, rng); break
        case 'mossy_stone': drawMossyStone(ctx, def, size, rng); break
        case 'cracked_brick': drawCrackedBrick(ctx, def, size, rng); break
        case 'slate': drawSlate(ctx, def, size, rng); break
        case 'aged_wood': drawAgedWood(ctx, def, size, rng); break
        case 'wrought_iron': drawWroughtIron(ctx, def, size, rng); break
        case 'gilded_stone': drawGildedStone(ctx, def, size, rng); break
        case 'banner_cloth': drawBannerCloth(ctx, def, size, rng); break
    }
    ctx.restore()
}

type Rng = () => number

const drawRock = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    for (let i = 0; i < 900; i++) {
        const f = 0.82 + rng() * 0.36
        ctx.fillStyle = shade(def.baseColor, f)
        const r = 1 + rng() * 2.5
        ctx.fillRect(rng() * size, rng() * size, r, r)
    }
    ctx.strokeStyle = shade(def.baseColor, 0.6)
    ctx.lineWidth = 1
    for (let c = 0; c < 5; c++) {
        ctx.beginPath()
        let x = rng() * size
        let y = rng() * size
        ctx.moveTo(x, y)
        for (let s = 0; s < 5; s++) {
            x += (rng() - 0.5) * size * 0.35
            y += (rng() - 0.5) * size * 0.35
            ctx.lineTo(x, y)
        }
        ctx.stroke()
    }
}

const drawSoil = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    for (let i = 0; i < 2400; i++) {
        const f = rng() > 0.5 ? 0.8 + rng() * 0.25 : 1.0 + rng() * 0.2
        ctx.fillStyle = shade(def.baseColor, f)
        ctx.fillRect(rng() * size, rng() * size, 1, 1)
    }
    for (let i = 0; i < 26; i++) {
        ctx.fillStyle = shade(def.baseColor, 0.7 + rng() * 0.5)
        const r = 1.5 + rng() * 3
        ctx.beginPath()
        ctx.arc(rng() * size, rng() * size, r, 0, Math.PI * 2)
        ctx.fill()
    }
}

const drawBrick = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    /* 灰浆底 */
    ctx.fillStyle = shade(def.baseColor, 0.55)
    ctx.fillRect(0, 0, size, size)
    const rows = 4
    const bh = size / rows
    const bw = size / 2
    const gap = Math.max(1, size / 64)
    for (let r = 0; r < rows; r++) {
        const offset = r % 2 === 0 ? 0 : -bw / 2
        for (let c = -1; c <= 2; c++) {
            const x = c * bw + offset
            const y = r * bh
            ctx.fillStyle = shade(def.baseColor, 0.85 + rng() * 0.3)
            ctx.fillRect(x + gap, y + gap, bw - gap * 2, bh - gap * 2)
        }
    }
}

const drawWood = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    const planks = 4
    const pw = size / planks
    for (let p = 0; p < planks; p++) {
        const f = 0.85 + rng() * 0.3
        ctx.fillStyle = shade(def.baseColor, f)
        ctx.fillRect(p * pw, 0, pw, size)
        ctx.strokeStyle = shade(def.baseColor, 0.55)
        ctx.lineWidth = Math.max(1, size / 96)
        ctx.beginPath()
        ctx.moveTo((p + 1) * pw, 0)
        ctx.lineTo((p + 1) * pw, size)
        ctx.stroke()
        ctx.strokeStyle = shade(def.baseColor, 0.7)
        ctx.lineWidth = 1
        for (let g = 0; g < 6; g++) {
            const gx = p * pw + (0.2 + 0.6 * rng()) * pw
            ctx.beginPath()
            ctx.moveTo(gx, 0)
            ctx.lineTo(gx + (rng() - 0.5) * 6, size)
            ctx.stroke()
        }
    }
}

const drawRust = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    ctx.fillStyle = shade(def.baseColor, 0.7)
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 40; i++) {
        const cx = rng() * size
        const cy = rng() * size
        const cr = 3 + rng() * 14
        const rust = rng() > 0.5 ? 0xd07a34 : 0x8a4a22
        for (let j = 0; j < 10; j++) {
            ctx.fillStyle = shade(rust, 0.7 + rng() * 0.5)
            const a = rng() * Math.PI * 2
            const d = rng() * cr
            ctx.beginPath()
            ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1 + rng() * 3, 0, Math.PI * 2)
            ctx.fill()
        }
    }
    ctx.strokeStyle = shade(0xc9c9c9, 0.9)
    ctx.lineWidth = 1
    for (let i = 0; i < 24; i++) {
        const x = rng() * size
        const y = rng() * size
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + (rng() - 0.5) * 20, y + (rng() - 0.5) * 20)
        ctx.stroke()
    }
}

const drawTile = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    ctx.fillStyle = shade(def.baseColor, 0.5)
    ctx.fillRect(0, 0, size, size)
    const n = 4
    const t = size / n
    const gap = Math.max(1, size / 64)
    for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
            ctx.fillStyle = shade(def.baseColor, 0.9 + rng() * 0.2)
            ctx.fillRect(c * t + gap, r * t + gap, t - gap * 2, t - gap * 2)
        }
    }
}

const drawCloth = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    for (let i = 0; i < 900; i++) {
        ctx.fillStyle = shade(def.baseColor, 0.85 + rng() * 0.3)
        ctx.fillRect(rng() * size, rng() * size, 1, 1)
    }
    const step = Math.max(3, Math.floor(size / 32))
    ctx.lineWidth = 1
    for (let i = 0; i < size; i += step) {
        ctx.strokeStyle = shade(def.baseColor, 0.8)
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke()
        ctx.strokeStyle = shade(def.baseColor, 1.15)
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke()
    }
}

/** 哥特大块砌石（深缝 + 粗粒风化肌理） */
const drawAshlar = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    ctx.fillStyle = shade(def.baseColor, 0.48)
    ctx.fillRect(0, 0, size, size)
    const rows = 3
    const rh = size / rows
    const gap = Math.max(1, size / 64)
    for (let r = 0; r < rows; r++) {
        const cols = r % 2 === 0 ? 2 : 3
        const cw = size / cols
        const offset = r % 2 === 0 ? 0 : -cw * 0.35
        for (let c = -1; c <= cols; c++) {
            const x = c * cw + offset
            const y = r * rh
            ctx.fillStyle = shade(def.baseColor, 0.84 + rng() * 0.28)
            ctx.fillRect(x + gap, y + gap, cw - gap * 2, rh - gap * 2)
            /* 顶边微弱高光 + 底边阴影 */
            ctx.fillStyle = shade(def.baseColor, 1.12)
            ctx.fillRect(x + gap, y + gap, cw - gap * 2, Math.max(1, gap))
        }
    }
    for (let i = 0; i < 650; i++) {
        ctx.fillStyle = shade(def.baseColor, 0.72 + rng() * 0.45)
        const s = 1 + rng() * 2
        ctx.fillRect(rng() * size, rng() * size, s, s)
    }
}

/** 苔藓岩（石块基底 + 潮湿绿苔斑块） */
const drawMossyStone = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    drawAshlar(ctx, {...def, baseColor: 0x575b58}, size, rng)
    for (let i = 0; i < 42; i++) {
        const cx = rng() * size
        const cy = rng() * size
        const r = 3 + rng() * (size * 0.12)
        for (let j = 0; j < 14; j++) {
            const moss = rng() > 0.4 ? 0x456338 : 0x344c2b
            ctx.fillStyle = shade(moss, 0.78 + rng() * 0.42)
            const a = rng() * Math.PI * 2
            const d = rng() * r
            ctx.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2 + rng() * 2.5, 2 + rng() * 2.5)
        }
    }
}

/** 残损砖石（风化错砖 + 深色裂纹） */
const drawCrackedBrick = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    drawBrick(ctx, def, size, rng)
    for (let i = 0; i < 500; i++) {
        ctx.fillStyle = shade(def.baseColor, 0.65 + rng() * 0.45)
        ctx.fillRect(rng() * size, rng() * size, 1.5, 1.5)
    }
    ctx.strokeStyle = shade(def.baseColor, 0.35)
    ctx.lineWidth = Math.max(1, size / 72)
    for (let c = 0; c < 7; c++) {
        ctx.beginPath()
        let x = rng() * size
        let y = rng() * size
        ctx.moveTo(x, y)
        for (let s = 0; s < 5; s++) {
            x += (rng() - 0.5) * size * 0.28
            y += (rng() - 0.5) * size * 0.28
            ctx.lineTo(x, y)
        }
        ctx.stroke()
    }
}

/** 哥特石板瓦（鱼鳞叠瓦） */
const drawSlate = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    ctx.fillStyle = shade(def.baseColor, 0.55)
    ctx.fillRect(0, 0, size, size)
    const rows = 5
    const cols = 4
    const rh = size / rows
    const cw = size / cols
    for (let r = 0; r < rows; r++) {
        const offset = r % 2 === 0 ? 0 : cw * 0.5
        for (let c = -1; c <= cols; c++) {
            const x = c * cw + offset
            const y = r * rh
            ctx.fillStyle = shade(def.baseColor, 0.85 + rng() * 0.32)
            ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2)
            ctx.fillStyle = shade(def.baseColor, 0.45)
            ctx.fillRect(x + 1, y + rh - 2, cw - 2, 2)
        }
    }
}

/** 朽木（深木纹 + 节疤与开裂） */
const drawAgedWood = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    drawWood(ctx, def, size, rng)
    ctx.fillStyle = shade(def.baseColor, 0.45)
    for (let i = 0; i < 6; i++) {
        ctx.beginPath()
        ctx.arc(rng() * size, rng() * size, 2 + rng() * 3.5, 0, Math.PI * 2)
        ctx.fill()
    }
    for (let i = 0; i < 420; i++) {
        ctx.fillStyle = shade(def.baseColor, 0.65 + rng() * 0.35)
        ctx.fillRect(rng() * size, rng() * size, 1, 2 + rng() * 3)
    }
}

/** 锻铁（锤击暗金属 + 铆钉点） */
const drawWroughtIron = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    for (let i = 0; i < 700; i++) {
        ctx.fillStyle = shade(def.baseColor, 0.78 + rng() * 0.48)
        const s = 1 + rng() * 2.5
        ctx.fillRect(rng() * size, rng() * size, s, s)
    }
    const step = size / 4
    for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
            const x = c * step + step * 0.5
            const y = r * step + step * 0.5
            ctx.fillStyle = shade(def.baseColor, 1.45)
            ctx.fillRect(x - 1.5, y - 1.5, 3, 3)
            ctx.fillStyle = shade(def.baseColor, 0.5)
            ctx.fillRect(x - 0.5, y + 1, 2, 1.5)
        }
    }
}

/** 鎏金浮雕石（暗金石框 + 几何回纹饰带） */
const drawGildedStone = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    drawAshlar(ctx, {...def, baseColor: 0x766c5a}, size, rng)
    const pad = Math.max(3, Math.floor(size * 0.12))
    const outerW = Math.max(2, Math.floor(size / 32))
    const drawFrame = (inset: number, thick: number, color: string): void => {
        ctx.fillStyle = color
        ctx.fillRect(inset, inset, size - inset * 2, thick)
        ctx.fillRect(inset, size - inset - thick, size - inset * 2, thick)
        ctx.fillRect(inset, inset, thick, size - inset * 2)
        ctx.fillRect(size - inset - thick, inset, thick, size - inset * 2)
    }
    drawFrame(pad, outerW, shade(0xd4b05c, 0.95))
    drawFrame(pad * 2, Math.max(1, Math.floor(size / 64)), shade(0xf0d27a, 0.9))
}

/** 残红战旗（深红粗织 + 金边纹饰） */
const drawBannerCloth = (ctx: CanvasRenderingContext2D, def: SurfaceMaterialDef, size: number, rng: Rng): void => {
    drawCloth(ctx, def, size, rng)
    const trim = Math.max(3, Math.floor(size * 0.1))
    ctx.fillStyle = shade(0xc9a14a, 0.85)
    ctx.fillRect(0, trim, size, Math.max(2, size / 32))
    ctx.fillRect(0, size - trim, size, Math.max(2, size / 32))
    /* 风化暗渍 */
    for (let i = 0; i < 160; i++) {
        ctx.fillStyle = shade(def.baseColor, 0.5 + rng() * 0.3)
        ctx.fillRect(rng() * size, rng() * size, 2, 2)
    }
}
