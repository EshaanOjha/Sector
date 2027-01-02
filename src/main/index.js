import { app, BrowserWindow, dialog, ipcMain, Menu, Notification, shell } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { toDay } from '../shared/dates.js'
import { PROVIDERS } from '../shared/providers.js'
import { Assistant } from './assistant.js'
import { writeJson } from './files.js'
import { createProviders } from './providers/index.js'
import { Secrets } from './secrets.js'
import { Store } from './store.js'

const isMac = process.platform === 'darwin'

// Development and tests only: a separate data folder and a stand-in API server.
if (!app.isPackaged && process.env.SECTOR_DATA_DIR)
  app.setPath('userData', process.env.SECTOR_DATA_DIR)
const standIn = app.isPackaged ? undefined : process.env.SECTOR_API_URL
const baseURLs = standIn
  ? Object.fromEntries(PROVIDERS.map(({ id }) => [id, `${standIn}/${id}`]))
  : undefined

let window = null
let store
let assistant

const send = (channel, payload) => {
  if (window && !window.isDestroyed()) window.webContents.send(channel, payload)
}

function createWindow() {
  window = new BrowserWindow({
    width: 1240,
    height: 840,
    minWidth: 920,
    minHeight: 640,
    backgroundColor: '#161616',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true
    }
  })
  window.on('closed', () => (window = null))

  // The window only ever shows the app. Course links open in the browser.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL)
    window.loadURL(process.env.ELECTRON_RENDERER_URL)
  else window.loadFile(join(__dirname, '../renderer/index.html'))
}

function notifyPhaseEnd(ended, state) {
  const next = state.timer.phase
  const body =
    ended === 'focus'
      ? `Time for a ${state.timerSettings[next]} minute break.`
      : 'Ready for the next round.'
  new Notification({ title: ended === 'focus' ? 'Focus finished' : 'Break over', body }).show()
}

async function exportData() {
  const { filePath } = await dialog.showSaveDialog({
    defaultPath: `sector-${toDay(new Date())}.json`
  })
  if (filePath) writeJson(filePath, store.state)
}

async function importData() {
  const { filePaths } = await dialog.showOpenDialog({
    filters: [{ name: 'Sector data', extensions: ['json'] }],
    properties: ['openFile']
  })
  if (!filePaths[0]) return
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    message: 'Replace everything in Sector with this file?',
    detail: 'Your current courses, tasks, notes and focus history will be overwritten.',
    buttons: ['Replace', 'Cancel'],
    defaultId: 1,
    cancelId: 1
  })
  if (response !== 0) return
  try {
    store.replaceAll(JSON.parse(readFileSync(filePaths[0], 'utf8')))
  } catch {
    dialog.showErrorBox('Import failed', 'That file is not a Sector export. Nothing was changed.')
  }
}

function buildMenu() {
  const sectors = ['Courses', 'Calendar', 'Today', 'Timer', 'Assistant']
  const settings = {
    label: 'Settings…',
    accelerator: 'CmdOrCtrl+,',
    click: () => send('open-settings')
  }
  return Menu.buildFromTemplate([
    ...(isMac
      ? [
          {
            role: 'appMenu',
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              settings,
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' }
            ]
          }
        ]
      : []),
    {
      label: 'File',
      submenu: [
        { label: 'Export Data…', click: exportData },
        { label: 'Import Data…', click: importData },
        ...(isMac ? [] : [{ type: 'separator' }, settings]),
        { type: 'separator' },
        { role: isMac ? 'close' : 'quit' }
      ]
    },
    { role: 'editMenu' },
    {
      label: 'Go',
      submenu: sectors.map((label, i) => ({
        label,
        accelerator: `CmdOrCtrl+${i + 1}`,
        click: () => send('focus-sector', i + 1)
      }))
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }])
      ]
    },
    { role: 'windowMenu' }
  ])
}

// Errors cross as data, so the interface shows our wording, not Electron's wrapper.
function handle(channel, fn) {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return { value: await fn(...args) }
    } catch (error) {
      return { error: error.message }
    }
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!window) return createWindow()
    if (window.isMinimized()) window.restore()
    window.focus()
  })

  app.whenReady().then(() => {
    const file = (name) => join(app.getPath('userData'), name)
    store = new Store({
      path: file('data.json'),
      onChange: (state) => {
        send('state', state)
        if (assistant) send('chat', assistant.view())
      },
      onPhaseEnd: notifyPhaseEnd,
      openView: (view) => send('open-view', view),
      onDamaged: (path) =>
        dialog.showErrorBox(
          'Your data file could not be read',
          `Sector started empty. The old file was kept at:\n${path}`
        )
    })
    assistant = new Assistant({
      path: file('chat.json'),
      store,
      secrets: new Secrets(file('settings.json')),
      providers: createProviders(baseURLs),
      onChange: (view) => send('chat', view)
    })

    handle('load', () => ({ state: store.state, chat: assistant.view() }))
    handle('run', (name, input) => store.run(name, input))
    handle('chat:send', (text) => void assistant.send(String(text)))
    handle('chat:stop', () => assistant.stop())
    handle('chat:clear', () => assistant.clear())
    handle('chat:undo', () => assistant.undo())
    handle('chat:configure', (options) => assistant.configure(options))
    handle('chat:models', (provider) => assistant.models(provider))
    handle('chat:remove-key', (provider) => assistant.removeKey(provider))

    Menu.setApplicationMenu(buildMenu())
    createWindow()
    app.on('activate', () => window ?? createWindow())
  })

  app.on('window-all-closed', () => {
    if (!isMac) app.quit()
  })
  app.on('will-quit', () => {
    assistant?.stop()
    store?.close()
  })
}
