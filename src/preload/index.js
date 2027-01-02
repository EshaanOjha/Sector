import { contextBridge, ipcRenderer } from 'electron'

const call = (channel) => async (...args) => {
  const { value, error } = await ipcRenderer.invoke(channel, ...args)
  if (error) throw new Error(error)
  return value
}

const listen = (channel) => (fn) => {
  const handler = (_event, payload) => fn(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

contextBridge.exposeInMainWorld('sector', {
  platform: process.platform,
  load: call('load'),
  run: call('run'),
  chat: {
    send: call('chat:send'),
    stop: call('chat:stop'),
    clear: call('chat:clear'),
    undo: call('chat:undo'),
    models: call('chat:models'),
    configure: call('chat:configure'),
    removeKey: call('chat:remove-key')
  },
  onState: listen('state'),
  onChat: listen('chat'),
  onOpenSettings: listen('open-settings'),
  onOpenView: listen('open-view'),
  onFocusSector: listen('focus-sector')
})
