import { readdir, readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'

const DIST = 'dist'
const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm',
}

/**
 * Serves the build like the real host does: a deploy replaces every file at once, and
 * the files of the version before it are gone.
 */
export class Host {
  private server: Server | null = null
  private version = 1
  private port = 0
  private names: string[] = []
  private headers: Record<string, string> = {}

  /** Added to the hash in every file name, as if all of them had changed */
  private get suffix(): string {
    return this.version === 1 ? '' : `v${this.version}`
  }

  private renamed(text: string): string {
    if (!this.suffix) return text
    return this.names.reduce((all, name) => all.replaceAll(name, `${name}${this.suffix}`), text)
      .replace(/"version":"\w+/, (version) => `${version}${this.suffix}`)
  }

  async start(): Promise<string> {
    this.names = (await readdir(path.join(DIST, 'assets'))).map((file) => file.replace(/(\.min)?\.\w+$/, ''))
    const { headers } = JSON.parse(await readFile('vercel.json', 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] }
    this.headers = Object.fromEntries(headers.flatMap((rule) => rule.headers.map(({ key, value }) => [key, value])))
    this.server = createServer((request, response) => {
      const url = decodeURIComponent((request.url ?? '/').split('?')[0])
      const wanted = url === '/' ? '/index.html' : url
      const file = this.suffix ? wanted.replace(new RegExp(`${this.suffix}(?=\\.)`), '') : wanted
      const isGone = url.startsWith('/assets/') && this.suffix !== '' && file === wanted
      readFile(path.join(DIST, file)).then((body) => {
        if (isGone) throw new Error('This file belongs to an earlier version')
        const extension = path.extname(file)
        response.writeHead(200, { ...this.headers, 'Content-Type': TYPES[extension] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' })
        response.end(/html|js$|css/.test(extension) ? this.renamed(body.toString()) : body)
      }).catch(() => {
        response.writeHead(404)
        response.end()
      })
    })
    await new Promise<void>((resolve) => this.server?.listen(this.port, 'localhost', resolve))
    this.port = (this.server.address() as AddressInfo).port
    return `http://localhost:${this.port}/`
  }

  deploy(): void {
    this.version++
  }

  async stop(): Promise<void> {
    const { server } = this
    this.server = null
    if (!server) return
    const closed = new Promise<void>((resolve) => server.close(() => resolve()))
    server.closeAllConnections()
    await closed
  }
}
