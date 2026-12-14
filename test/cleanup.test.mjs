import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { cleanupMessage, EpisodeStore, newEpisode } from '../dist/store.js'
import { closeChoice, closeDialog, confirmClose } from '../dist/close.js'

const uuid = () => crypto.randomUUID()

async function temporaryRoot(t) {
  const root = await mkdtemp(join(tmpdir(), 'margen-limpieza-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

async function put(path, bytes = 1) {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, Buffer.alloc(bytes))
}

// Simula shell.trashItem: anota lo que se envía y lo saca de la carpeta.
function trash(failing = new Set()) {
  const moved = []
  const move = async (path) => {
    if (failing.has(path)) throw new Error('No se pudo')
    moved.push(path)
    await rm(path, { recursive: true, force: true })
  }
  return { moved, move }
}

async function savedEpisode(store, root) {
  const episode = newEpisode()
  const folder = join(root, episode.id)
  const song = { id: uuid(), name: 'Canción inventada.mp3', extension: 'mp3' }
  episode.song = { asset: song, duration: 120, peaks: `${song.id}.peaks` }
  const audio = { id: uuid(), name: 'Tramo.wav', extension: 'wav' }
  const image = { id: uuid(), name: 'Lámina.png', extension: 'png' }
  const video = { id: uuid(), name: 'Toma.mp4', extension: 'mp4' }
  episode.cards.splice(1, 0,
    { id: uuid(), kind: 'quote', title: 'Autor inventado', text: 'Un texto inventado para la prueba.', audio },
    { id: uuid(), kind: 'image', title: '', text: '', image },
    { id: uuid(), kind: 'video', title: '', text: '', video })
  const kept = [
    join(folder, 'song', `${song.id}.mp3`), join(folder, 'song', `${song.id}.peaks`),
    join(folder, 'audio', `${audio.id}.wav`), join(folder, 'images', `${image.id}.png`), join(folder, 'videos', `${video.id}.mp4`),
  ]
  for (const path of kept) await put(path)
  await store.save(episode)
  return { episode, folder, kept }
}

test('a folder without episode.json, with audio and song, goes to the trash whole', async (t) => {
  const root = await temporaryRoot(t)
  const folder = join(root, uuid())
  await put(join(folder, 'audio', `${uuid()}.wav`), 400)
  await put(join(folder, 'song', `${uuid()}.mp3`), 1000)
  await put(join(folder, 'song', `${uuid()}.peaks`), 100)
  await put(join(folder, `${uuid()}.tmp`), 10)
  const { moved, move } = trash()
  const report = await new EpisodeStore(root).trashUnsaved(move)
  assert.deepEqual(moved, [folder])
  assert.deepEqual(report, { files: 4, bytes: 1510, emptyFolders: 0, failed: 0 })
  assert.deepEqual(await readdir(root), [])
})

test('a folder without episode.json and with an unknown file at its root is left alone', async (t) => {
  const root = await temporaryRoot(t)
  const folder = join(root, uuid())
  await put(join(folder, 'audio', `${uuid()}.wav`))
  await put(join(folder, 'notas.txt'))
  const { moved, move } = trash()
  const report = await new EpisodeStore(root).trashUnsaved(move)
  assert.deepEqual(moved, [])
  assert.deepEqual(report, { files: 0, bytes: 0, emptyFolders: 0, failed: 0 })
  assert.equal(cleanupMessage(report), '')
})

test('folders with unknown subfolders, foreign file names or a non-id name are left alone', async (t) => {
  const root = await temporaryRoot(t)
  await put(join(root, uuid(), 'otra', `${uuid()}.wav`))
  await put(join(root, uuid(), 'audio', 'mi-audio.wav'))
  await put(join(root, uuid(), 'audio', 'anidada', `${uuid()}.wav`))
  await put(join(root, 'no-es-un-id', 'audio', `${uuid()}.wav`))
  const { moved, move } = trash()
  await new EpisodeStore(root).trashUnsaved(move)
  assert.deepEqual(moved, [])
})

test('a saved episode loses its unused files and .tmp files and keeps the song, its peaks and every card asset', async (t) => {
  const root = await temporaryRoot(t)
  const store = new EpisodeStore(root)
  const { folder, kept } = await savedEpisode(store, root)
  const unused = [
    join(folder, 'audio', `${uuid()}.wav`), join(folder, 'song', `${uuid()}.peaks`),
    join(folder, 'images', `${uuid()}.jpg`), join(folder, 'videos', `${uuid()}.webm`), join(folder, `${uuid()}.tmp`),
  ]
  for (const path of unused) await put(path, 2)
  const { moved, move } = trash()
  const report = await new EpisodeStore(root).trashUnsaved(move)
  assert.deepEqual(moved.toSorted(), unused.toSorted())
  assert.deepEqual(report, { files: 5, bytes: 10, emptyFolders: 0, failed: 0 })
  for (const path of kept) assert.ok((await readdir(join(path, '..'))).includes(path.split(/[\\/]/).at(-1)))
  assert.ok((await readdir(folder)).includes('episode.json'))
  // El episodio sigue abriéndose igual.
  await store.load(folder.split(/[\\/]/).at(-1))
})

test('an episode with an invalid episode.json is left alone', async (t) => {
  const root = await temporaryRoot(t)
  const folder = join(root, uuid())
  await put(join(folder, 'audio', `${uuid()}.wav`))
  await put(join(folder, `${uuid()}.tmp`))
  await writeFile(join(folder, 'episode.json'), '{ esto no es un episodio')
  const other = join(root, uuid())
  await put(join(other, 'audio', `${uuid()}.wav`))
  await writeFile(join(other, 'episode.json'), JSON.stringify({ version: 1, cards: [] }))
  const { moved, move } = trash()
  await new EpisodeStore(root).trashUnsaved(move)
  assert.deepEqual(moved, [])
})

test('if one file cannot be sent, the rest is sent and the failure is counted', async (t) => {
  const root = await temporaryRoot(t)
  const store = new EpisodeStore(root)
  const { folder } = await savedEpisode(store, root)
  const stuck = join(folder, 'audio', `${uuid()}.wav`)
  const loose = join(folder, 'images', `${uuid()}.png`)
  await put(stuck, 3)
  await put(loose, 5)
  const orphan = join(root, uuid())
  await put(join(orphan, 'videos', `${uuid()}.mp4`), 7)
  const { moved, move } = trash(new Set([stuck]))
  const report = await new EpisodeStore(root).trashUnsaved(move)
  assert.deepEqual(moved.toSorted(), [loose, orphan].toSorted())
  assert.deepEqual(report, { files: 2, bytes: 12, emptyFolders: 0, failed: 1 })
})

test('the status line counts what was sent, its size and what failed', () => {
  const mb = 1024 * 1024
  assert.equal(cleanupMessage({ files: 7, bytes: 52 * mb, emptyFolders: 0, failed: 0 }),
    'Se enviaron a la Papelera 7 archivos de episodios sin guardar (52 MB).')
  assert.equal(cleanupMessage({ files: 1, bytes: 0.4 * mb, emptyFolders: 0, failed: 0 }),
    'Se envió a la Papelera 1 archivo de episodios sin guardar (0,4 MB).')
  assert.equal(cleanupMessage({ files: 3, bytes: 5.25 * mb, emptyFolders: 0, failed: 2 }),
    'Se enviaron a la Papelera 3 archivos de episodios sin guardar (5,3 MB). No se pudieron enviar 2 archivos; quedan en la carpeta de episodios.')
  assert.equal(cleanupMessage({ files: 0, bytes: 0, emptyFolders: 0, failed: 1 }),
    'No se pudo enviar a la Papelera 1 archivo de episodios sin guardar; quedan en la carpeta de episodios.')
  assert.equal(cleanupMessage({ files: 0, bytes: 0, emptyFolders: 1, failed: 0 }),
    'Se envió a la Papelera una carpeta vacía de episodios sin guardar.')
})

test('the close dialog has Guardar, No guardar and Cancelar, with Cancelar as default and Esc', () => {
  assert.deepEqual(closeDialog.buttons, ['Guardar', 'No guardar', 'Cancelar'])
  assert.equal(closeDialog.defaultId, 2)
  assert.equal(closeDialog.cancelId, 2)
  assert.deepEqual([0, 1, 2].map(closeChoice), ['save', 'discard', 'cancel'])
})

test('closing without changes does not ask; with changes Cancelar keeps, No guardar closes and Guardar closes only if saving works', async () => {
  const calls = []
  const options = (choice, saved, dirty = true) => ({
    dirty,
    leaveRecording: () => calls.push('leave'),
    ask: async () => { calls.push('ask'); return choice },
    save: async () => { calls.push('save'); if (saved instanceof Error) throw saved; return saved },
  })
  assert.equal(await confirmClose(options('cancel', true, false)), true)
  assert.deepEqual(calls, [])
  assert.equal(await confirmClose(options('cancel', true)), false)
  assert.deepEqual(calls.splice(0), ['leave', 'ask'])
  assert.equal(await confirmClose(options('discard', true)), true)
  assert.deepEqual(calls.splice(0), ['leave', 'ask'])
  assert.equal(await confirmClose(options('save', true)), true)
  assert.deepEqual(calls.splice(0), ['leave', 'ask', 'save'])
  assert.equal(await confirmClose(options('save', false)), false)
  assert.equal(await confirmClose(options('save', new Error('Falta el archivo de audio de una cita.'))), false)
})
