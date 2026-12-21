import { contextBridge, ipcRenderer } from 'electron'
import type { MargenApi } from './model.js'

const api: MargenApi = {
  create: () => ipcRenderer.invoke('episodes:create'),
  list: () => ipcRenderer.invoke('episodes:list'),
  open: (id) => ipcRenderer.invoke('episodes:open', id),
  save: (episode) => ipcRenderer.invoke('episodes:save', episode),
  deleteEpisode: (id, dirty) => ipcRenderer.invoke('episodes:delete', id, dirty),
  importAudio: (id) => ipcRenderer.invoke('episodes:import', id),
  importImage: (id) => ipcRenderer.invoke('episodes:import-image', id),
  importVideo: (id) => ipcRenderer.invoke('episodes:import-video', id),
  readAudio: (id, asset) => ipcRenderer.invoke('episodes:read-audio', id, asset),
  saveClip: (id, bytes) => ipcRenderer.invoke('episodes:save-clip', id, bytes),
  importSong: (id) => ipcRenderer.invoke('episodes:import-song', id),
  saveSongWav: (id, name, bytes) => ipcRenderer.invoke('episodes:save-song-wav', id, name, bytes),
  saveSongPeaks: (id, song, bytes) => ipcRenderer.invoke('episodes:save-song-peaks', id, song, bytes),
  saveSongClip: (id, range, gain, bytes) => ipcRenderer.invoke('episodes:save-song-clip', id, range, gain, bytes),
  copySong: (from, to, song) => ipcRenderer.invoke('episodes:copy-song', from, to, song),
  paste: () => ipcRenderer.invoke('editor:paste'),
  readScript: () => ipcRenderer.invoke('editor:read-script'),
  start: (episode) => ipcRenderer.invoke('session:start', episode),
  stop: () => ipcRenderer.invoke('session:stop'),
  act: (action) => ipcRenderer.invoke('session:act', action),
  session: () => ipcRenderer.invoke('session:get'),
  onSession: (callback) => { ipcRenderer.on('session:changed', (_event, info) => callback(info)) },
  onLocalAudio: (callback) => { ipcRenderer.on('session:local-audio', (_event, cue) => callback(cue)) },
  reportLocalAudio: (cue, state) => ipcRenderer.invoke('session:report-local-audio', cue, state),
  copyUrl: () => ipcRenderer.invoke('session:copy'),
  remoteAddresses: () => ipcRenderer.invoke('remote:addresses'),
  startRemote: (address) => ipcRenderer.invoke('remote:start', address),
  stopRemote: () => ipcRenderer.invoke('remote:stop'),
  setDirty: (dirty) => ipcRenderer.invoke('editor:dirty', dirty),
  onSaveRequest: (callback) => { ipcRenderer.on('editor:save-request', (_event, id) => callback(id)) },
  saveDone: (id, saved) => ipcRenderer.invoke('editor:save-done', id, saved),
  cleanupReport: () => ipcRenderer.invoke('episodes:cleanup-report'),
}

contextBridge.exposeInMainWorld('margen', api)
