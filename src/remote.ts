import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import { kinds } from './model.js'
import type { Action, RemotePairing } from './model.js'
import type { Recording } from './session.js'

const commands = new Set<Action>(['next', 'previous', 'audio', 'quote-audio', 'visibility', 'highlight'])

export function localAddresses() {
  return Object.entries(networkInterfaces()).flatMap(([name, interfaces]) =>
    (interfaces ?? []).filter((item) => item.family === 'IPv4' && !item.internal &&
      /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(item.address))
      .map(({ address }) => ({ name, address })),
  )
}

export class RemoteControl {
  private server: Server | null = null
  private key: Buffer | null = null
  private pairing: RemotePairing | null = null
  private retryAfter = 0
  private failures = 0

  constructor(private recording: Recording) {}

  async start(address: string, port = 17379) {
    if (!this.recording.info.active) throw new Error('Activa el modo grabación para usar el control remoto.')
    if (this.pairing) return this.pairing
    if (this.server) throw new Error('El control remoto se está iniciando.')
    const code = String(randomInt(100000, 1000000))
    const server = createServer({ requestTimeout: 5000, headersTimeout: 5000, maxHeaderSize: 2048 },
      (request, response) => this.handle(request, response))
    this.server = server
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, address, () => {
          server.removeListener('error', reject)
          resolve()
        })
      })
      const bound = server.address()
      if (!this.recording.info.active || this.server !== server || !bound || typeof bound === 'string') {
        throw new Error('Activa el modo grabación para usar el control remoto.')
      }
      this.key = Buffer.from(randomBytes(32).toString('hex'))
      this.pairing = { address: `${address}:${bound.port}`, code }
      return this.pairing
    } catch (error) {
      if (this.server === server) this.stop()
      if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
        throw new Error('El puerto 17379 del control remoto está ocupado.')
      }
      throw error
    }
  }

  stop() {
    const server = this.server
    this.server = null
    this.key = null
    this.pairing = null
    this.retryAfter = 0
    this.failures = 0
    server?.close()
    server?.closeAllConnections()
  }

  private handle(request: IncomingMessage, response: ServerResponse) {
    response.setHeader('Cache-Control', 'no-store')
    const authorization = request.headers['x-margen-token']
    const token = typeof authorization === 'string' ? Buffer.from(authorization) : Buffer.alloc(0)
    const info = this.recording.info
    const emptyPost = request.method === 'POST' && !request.headers['transfer-encoding'] &&
      (!request.headers['content-length'] || request.headers['content-length'] === '0')
    if (!this.key || !info.stage) {
      response.writeHead(403).end()
      return
    }
    if (emptyPost && request.url === '/pair') {
      this.pair(request, response, this.key)
      return
    }
    if (token.length !== this.key.length || !timingSafeEqual(token, this.key)) {
      response.writeHead(403).end()
      return
    }
    const action = request.url?.slice(1) as Action
    if (emptyPost && commands.has(action)) {
      if (request.headers['x-margen-revision'] !== String(info.stage.revision)) {
        this.status(response, 409)
        return
      }
      this.recording.act(action)
    } else if (request.method !== 'GET' || request.url !== '/status') {
      response.writeHead(404).end()
      return
    }
    this.status(response, 200)
  }

  private pair(request: IncomingMessage, response: ServerResponse, key: Buffer) {
    const now = Date.now()
    if (now < this.retryAfter) {
      response.writeHead(429).end()
      return
    }
    const code = request.headers['x-margen-code']
    if (code !== this.pairing?.code) {
      if (++this.failures === 5) {
        this.retryAfter = now + 60_000
        this.failures = 0
      }
      response.writeHead(403).end()
      return
    }
    this.status(response, 200, key.toString())
  }

  private status(response: ServerResponse, status: number, token?: string) {
    const { stage, index, total, audio, playback } = this.recording.info
    if (!stage) { response.writeHead(410).end(); return }
    const { card, hidden, highlighted, revision } = stage
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({
      revision, index, total, kind: kinds[card.kind], title: card.title.trim().slice(0, 100),
      hidden, highlighted, audio, playback, hasAudio: !!card.audio, hasVideo: !!card.video, canHighlight: !!card.highlight, token,
      focusPhrase: card.highlightMode === 'expand' && card.highlight
        ? card.text.slice(card.highlight.start, card.highlight.end).slice(0, 60) : '',
    }))
  }
}
