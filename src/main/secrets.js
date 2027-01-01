import { safeStorage } from 'electron'
import { MODELS } from '../shared/models.js'
import { readJson, writeJson } from './files.js'

// The API key is encrypted with the system keychain (Keychain on macOS, DPAPI on
// Windows) and never leaves the main process.
export class Secrets {
  constructor(path) {
    this.path = path
    this.data = readJson(path, (v) => ({ key: v.key ?? null, model: v.model })) ?? {}
  }

  hasKey() {
    return Boolean(this.data.key)
  }

  async key() {
    if (!this.data.key) throw new Error('Add an API key in settings first')
    try {
      const { result } = await safeStorage.decryptStringAsync(Buffer.from(this.data.key, 'base64'))
      return result
    } catch {
      throw new Error('The saved API key could not be unlocked. Enter it again in settings.')
    }
  }

  async setKey(key) {
    if (!(await safeStorage.isAsyncEncryptionAvailable()))
      throw new Error('The system keychain is not available, so the key was not saved')
    this.data.key = (await safeStorage.encryptStringAsync(key)).toString('base64')
    writeJson(this.path, this.data)
  }

  clearKey() {
    this.data.key = null
    writeJson(this.path, this.data)
  }

  model() {
    return MODELS.some((m) => m.id === this.data.model) ? this.data.model : MODELS[0].id
  }

  setModel(model) {
    this.data.model = model
    writeJson(this.path, this.data)
  }
}
