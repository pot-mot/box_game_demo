import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import vue from '@vitejs/plugin-vue'
import {defineConfig, type Plugin} from 'vite'

const escapeRegExp = (value: string): string =>
    value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const safeInlineScript = (code: string): string =>
    code.replace(/<\/script/gi, '<\\/script')

const inlineFavicon = (html: string): string => {
    const faviconPath = resolve(process.cwd(), 'public/favicon.svg')
    const svg = readFileSync(faviconPath, 'utf8')
    const dataUri = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
    return html.replace(
        /<link\b[^>]*rel="icon"[^>]*href="[^"]*favicon\.svg"[^>]*\/?>/i,
        () => `<link rel="icon" type="image/svg+xml" href="${dataUri}" />`,
    )
}

const singleFilePlugin = (): Plugin => ({
    name: 'box-demo-singlefile',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
        // 晚于 Vite 内置 post 插件执行，确保 __VITE_PRELOAD__ 等占位符已完成替换
        order: 'post',
        handler(_options, bundle) {
        const htmlItem = bundle['index.html']
        if (htmlItem === undefined || htmlItem.type !== 'asset') {
            throw new Error('单文件打包未找到 index.html 产物')
        }
        let html = typeof htmlItem.source === 'string'
            ? htmlItem.source
            : Buffer.from(htmlItem.source).toString('utf8')

        const entryChunks = Object.values(bundle).filter(
            (item): item is Extract<typeof item, {type: 'chunk'}> =>
                item.type === 'chunk' && item.isEntry,
        )
        const workerAssets = Object.values(bundle).filter(
            item =>
                item.fileName.endsWith('.js')
                && !(item.type === 'chunk' && item.isEntry),
        )

        // 将独立 Worker 脚本内联为 Blob URL，确保单 HTML 在 file:// 下也能启动分片线程池
        for (const worker of workerAssets) {
            const workerCode = worker.type === 'chunk'
                ? worker.code
                : typeof worker.source === 'string'
                    ? worker.source
                    : Buffer.from(worker.source).toString('utf8')
            const baseName = worker.fileName.split('/').pop() ?? worker.fileName
            const namePattern = `(?:\\.?\\/)?(?:${escapeRegExp(worker.fileName)}|${escapeRegExp(baseName)})`
            // Vite 在 base: './' 下会生成嵌套的 new URL(""+new URL("xxx.js",import.meta.url).href,""+import.meta.url)
            const nestedUrlPattern = new RegExp(
                `new URL\\((?:["'\`]{2}\\s*\\+\\s*)?new URL\\(["'\`]${namePattern}["'\`]\\s*,\\s*import\\.meta\\.url\\)\\.href\\s*,\\s*(?:["'\`]{2}\\s*\\+\\s*)?import\\.meta\\.url\\)`,
                'g',
            )
            const directUrlPattern = new RegExp(
                `new URL\\(["'\`]${namePattern}["'\`]\\s*,\\s*(?:["'\`]{2}\\s*\\+\\s*)?import\\.meta\\.url\\)`,
                'g',
            )
            const replacement = `URL.createObjectURL(new Blob([${JSON.stringify(workerCode)}],{type:"text/javascript"}))`
            let inlined = false
            for (const entry of entryChunks) {
                if (nestedUrlPattern.test(entry.code)) {
                    nestedUrlPattern.lastIndex = 0
                    entry.code = entry.code.replace(nestedUrlPattern, () => replacement)
                    inlined = true
                }
                if (directUrlPattern.test(entry.code)) {
                    directUrlPattern.lastIndex = 0
                    entry.code = entry.code.replace(directUrlPattern, () => replacement)
                    inlined = true
                }
            }
            if (inlined) {
                delete bundle[worker.fileName]
            } else {
                throw new Error(`单文件打包未能内联 Worker 资源：${worker.fileName}`)
            }
        }

        // 内联所有 CSS 资产
        for (const [fileName, item] of Object.entries(bundle)) {
            if (!fileName.endsWith('.css') || item.type !== 'asset') continue
            const css = typeof item.source === 'string'
                ? item.source
                : Buffer.from(item.source).toString('utf8')
            const linkPattern = new RegExp(
                `<link\\b[^>]*rel="stylesheet"[^>]*href="(?:\\.?\\/)?${escapeRegExp(fileName)}"[^>]*\\/?>`,
                'i',
            )
            if (linkPattern.test(html)) {
                html = html.replace(linkPattern, () => `<style>${css}</style>`)
                delete bundle[fileName]
            }
        }

        // 内联入口 JS
        for (const entry of entryChunks) {
            const scriptPattern = new RegExp(
                `<script\\b[^>]*src="(?:\\.?\\/)?${escapeRegExp(entry.fileName)}"[^>]*><\\/script>`,
                'i',
            )
            if (scriptPattern.test(html)) {
                const code = safeInlineScript(entry.code)
                html = html.replace(scriptPattern, () => `<script type="module">${code}</script>`)
                delete bundle[entry.fileName]
            }
        }

        // 内联 favicon.svg，避免输出目录残留外部文件
        html = inlineFavicon(html)
        const leftover = html.match(/__VITE_[A-Z_]+__/)
        if (leftover !== null) {
            throw new Error(`单文件打包残留未替换的 Vite 占位符：${leftover[0]}`)
        }
        htmlItem.source = html
        },
    },
})

export default defineConfig({
    base: './',
    plugins: [vue(), singleFilePlugin()],
    build: {
        outDir: 'dist-single',
        emptyOutDir: true,
        copyPublicDir: false,
        cssCodeSplit: false,
        modulePreload: false,
        assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    },
})
