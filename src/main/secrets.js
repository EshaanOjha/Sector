import { safeStorage } from 'electron'
import { PROVIDERS, providerInfo } from '../shared/providers.js'
import { readJson, writeJson } from './files.js'

// Before there was a choice of provider, the file was { key, model } for Claude.
export function upgradeSettings(saved) {
  if (saved.provider) return saved
  return {
    provider: 'claude',
    keys: saved.key ? { claude: saved.key } : {},
    models: saved.model ? { claude: saved.model } : {}
  }
}

// Which AI service is in use, its model, and a key for each service. Keys are
// encrypted with the system keychain (Keychain on macOS, DPAPI on Windows) and
// never leave the main process.
export class Secrets {
  constructor(path) {
    this.path = path
    const saved = readJson(path, upgradeSettings)
    this.data = {
      provider: providerInfo(saved?.provider) ? saved.provider : 'openrouter',
      keys: saved?.keys ?? {},
      models: saved?.models ?? {}
    }
  }

  get provider() {
    return this.data.provider
  }

  model(provider = this.provider) {
    return this.data.models[provider] ?? providerInfo(provider).defaultModel
  }

  hasKey(provider) {
    return Boolean(this.data.keys[provider])
  }

  ready() {
    const { id, needsKey } = providerInfo(this.provider)
    return (!needsKey || this.hasKey(id)) && Boolean(this.model())
  }

  summary() {
    return {
      provider: this.provider,
      ready: this.ready(),
      saved: Object.fromEntries(
        PROVIDERS.map(({ id }) => [id, { hasKey: this.hasKey(id), model: this.model(id) }])
      )
    }
  }

  async key(provider) {
    if (!providerInfo(provider).needsKey) return null
    if (!this.hasKey(provider)) throw new Error('Add an API key in settings first')
    try {
      const { result } = await safeStorage.decryptStringAsync(
        Buffer.from(this.data.keys[provider], 'base64')
      )
      return result
    } catch {
      throw new Error('The saved API key could not be unlocked. Enter it again in settings.')
    }
  }

  async setKey(provider, key) {
    if (!(await safeStorage.isAsyncEncryptionAvailable()))
      throw new Error('The system keychain is not available, so the key was not saved')
    this.data.keys[provider] = (await safeStorage.encryptStringAsync(key)).toString('base64')
    this.save()
  }

  clearKey(provider) {
    delete this.data.keys[provider]
    this.save()
  }

  choose(provider, model) {
    this.data.provider = provider
    this.data.models[provider] = model
    this.save()
  }

  save() {
    writeJson(this.path, this.data)
  }
}
