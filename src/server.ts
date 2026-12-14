import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { audioTypes, imageTypes, videoTypes } from './model.js'
import type { AudioState, OverlayMessage } from './model.js'
import type { Recording } from './session.js'
import type { EpisodeStore } from './store.js'

const staticFiles: Record<string, [string, string]> = {
  '/': ['ui/overlay.html', 'text/html; charset=utf-8'],
  '/overlay.js': ['overlay.js', 'text/javascript; charset=utf-8'],
  '/card.js': ['card.js', 'text/javascript; charset=utf-8'],
  '/model.js': ['model.js', 'text/javascript; charset=utf-8'],
  '/ui/card.css': ['ui/card.css', 'text/css; charset=utf-8'],
  '/ui/fonts/lora-latin-400-normal.woff2': ['ui/fonts/lora-latin-400-normal.woff2', 'font/woff2'],
  '/ui/fonts/lora-latin-400-italic.woff2': ['ui/fonts/lora-latin-400-italic.woff2', 'font/woff2'],
  '/ui/fonts/inter-latin-400-normal.woff2': ['ui/fonts/inter-latin-400-normal.woff2', 'font/woff2'],
  '/ui/fonts/inter-latin-500-normal.woff2': ['ui/fonts/inter-latin-500-normal.woff2', 'font/woff2'],
  '/ui/fonts/inter-latin-600-normal.woff2': ['ui/fonts/inter-latin-600-normal.woff2', 'font/woff2'],
  '/ui/fonts/cormorant-garamond-latin-500-normal.woff2': ['ui/fonts/cormorant-garamond-latin-500-normal.woff2', 'font/woff2'],
  '/ui/fonts/cormorant-garamond-latin-500-italic.woff2': ['ui/fonts/cormorant-garamond-latin-500-italic.woff2', 'font/woff2'],
  '/ui/fonts/cormorant-garamond-latin-600-italic.woff2': ['ui/fonts/cormorant-garamond-latin-600-italic.woff2', 'font/woff2'],
}
const reports = new Set(['playing', 'paused', 'ended', 'error'])

export class OverlayServer {
  private clients = new Map<ServerResponse, string>()
  private url = ''
  private server = createServer((request, response) => {
    void this.handle(request, response).catch(() => {
      if (response.headersSent) response.destroy()
      else response.writeHead(500).end()
    })
  })

  constructor(private folder: string, private recording: Recording, private store: EpisodeStore) {}

  async listen(port = 17378) {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject)
      this.server.listen(port, '127.0.0.1', () => {
        this.server.removeListener('error', reject)
        resolve()
      })
    })
    const address = this.server.address()
    if (!address || typeof address === 'string') throw new Error('No se pudo obtener la dirección local.')
    this.url = `http://127.0.0.1:${address.port}`
    return `${this.url}/`
  }

  close() {
    for (const client of this.clients.keys()) client.end()
    this.server.close()
  }

  broadcast(message: OverlayMessage) {
    const primary = this.clients.keys().next().value
    for (const client of this.clients.keys()) {
      if (message.type !== 'cue' || client === primary) this.event(client, message)
    }
  }

  private event(response: ServerResponse, data: object) {
    response.write(`data: ${JSON.stringify(data)}\n\n`)
  }

  private connect(response: ServerResponse) {
    const token = randomUUID()
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' })
    this.clients.set(response, token)
    this.event(response, { type: 'connection', token })
    this.event(response, { type: 'stage', stage: this.recording.stage })
    this.recording.connect(true)
    const heartbeat = setInterval(() => response.write(': margen\n\n'), 15000)
    response.on('close', () => {
      clearInterval(heartbeat)
      const primary = this.clients.keys().next().value === response
      this.clients.delete(response)
      if (primary) {
        this.recording.connect(false)
        if (this.clients.size) this.recording.connect(true)
      }
    })
  }

  private async handle(request: IncomingMessage, response: ServerResponse) {
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'")
    // Keep this loopback origin exclusive to the configured numeric Host.
    if (`http://${request.headers.host}` !== this.url || request.headers['sec-fetch-site'] === 'cross-site') {
      response.writeHead(403).end()
      return
    }
    const path = new URL(request.url ?? '/', this.url).pathname
    if (request.method === 'POST' && (path === '/audio-status' || path === '/audio-toggle')) {
      const primaryToken = this.clients.values().next().value
      if (request.headers.origin !== this.url || !primaryToken || request.headers['x-margen-source'] !== primaryToken) {
        response.writeHead(403).end()
        return
      }
      const { revision, command, state, playback } = Object.fromEntries(new URL(request.url!, this.url).searchParams)
      if (path === '/audio-toggle') {
        if (this.recording.stage?.revision === Number(revision)) this.recording.act(playback === 'audio' ? 'quote-audio' : 'audio')
      } else if (reports.has(state)) this.recording.report(Number(revision), Number(command), state as AudioState)
      response.writeHead(204).end()
      return
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405).end()
      return
    }
    if (path === '/events' && request.method === 'GET') {
      this.connect(response)
      return
    }
    const current = this.recording.asset
    if (current && path === `/audio/${current.asset.id}`) {
      await this.file(request, response, this.store.audioPath(current.id, current.asset), audioTypes[current.asset.extension], true)
      return
    }
    const image = this.recording.image
    if (image && path === `/image/${image.asset.id}`) {
      await this.file(request, response, this.store.imagePath(image.id, image.asset), imageTypes[image.asset.extension], false)
      return
    }
    const video = this.recording.video
    if (video && path === `/video/${video.asset.id}`) {
      await this.file(request, response, this.store.videoPath(video.id, video.asset), videoTypes[video.asset.extension], true)
      return
    }
    if (Object.hasOwn(staticFiles, path)) {
      const [name, type] = staticFiles[path]
      await this.file(request, response, join(this.folder, name), type, false)
      return
    }
    response.writeHead(404).end()
  }

  private async file(request: IncomingMessage, response: ServerResponse, file: string, type: string, media: boolean) {
    const info = await stat(file).catch(() => null)
    if (!info?.isFile()) {
      response.writeHead(404).end()
      return
    }
    let start = 0
    let end = info.size - 1
    const requestedRange = media ? request.headers.range : undefined
    if (media) response.setHeader('Accept-Ranges', 'bytes')
    if (requestedRange) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(requestedRange)
      if (match?.[1]) {
        start = Number(match[1])
        if (match[2]) end = Math.min(end, Number(match[2]))
      } else if (match?.[2]) {
        start = Math.max(0, info.size - Number(match[2]))
      } else {
        start = info.size
      }
      if (!Number.isSafeInteger(start) || start > end) {
        response.writeHead(416, { 'Content-Range': `bytes */${info.size}` }).end()
        return
      }
      response.setHeader('Content-Range', `bytes ${start}-${end}/${info.size}`)
    }
    response.writeHead(requestedRange ? 206 : 200, { 'Content-Type': type, 'Content-Length': end - start + 1 })
    if (request.method === 'HEAD' || info.size === 0) response.end()
    else await pipeline(createReadStream(file, { start, end }), response)
  }
}
