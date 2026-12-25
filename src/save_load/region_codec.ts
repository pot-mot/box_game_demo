import type {BlockCodec} from '../world'

/** 逐块使用浏览器流压缩。解压时按目录给出的未压缩长度限流。 */
const transform = async (
    stream: CompressionStream | DecompressionStream, bytes: Uint8Array<ArrayBuffer>, limit: number,
): Promise<Uint8Array> => {
    const output = new ReadableStream<Uint8Array<ArrayBuffer>>({
        start(controller) {
            controller.enqueue(bytes)
            controller.close()
        },
    }).pipeThrough(stream)
    const reader = output.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    while (true) {
        const part = await reader.read()
        if (part.done) break
        size += part.value.length
        if (size > limit) {
            await reader.cancel()
            throw new Error('解压长度超出目录声明')
        }
        chunks.push(part.value)
    }
    const result = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
        result.set(chunk, offset)
        offset += chunk.length
    }
    return result
}

export const regionCodec: BlockCodec = {
    encoding: 'gzip-base64-v1',
    compress: async bytes => {
        const compressed = await transform(new CompressionStream('gzip'), bytes, Infinity)
        let binary = ''
        for (const byte of compressed) binary += String.fromCharCode(byte)
        return btoa(binary)
    },
    decompress: async (encoded, length) => {
        const binary = atob(encoded)
        const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
        return transform(new DecompressionStream('gzip'), bytes, length)
    },
}
