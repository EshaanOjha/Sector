import { expect, it, vi } from 'vitest'
import { pickOpenRouterModels } from '../src/main/providers/chat-completions.js'
import { upgradeSettings } from '../src/main/secrets.js'

vi.mock('electron', () => ({ safeStorage: {} }))

it('keeps a Claude key saved before there was a choice of service', () => {
  expect(upgradeSettings({ key: 'abc', model: 'claude-haiku-5-5' })).toEqual({
    provider: 'claude',
    keys: { claude: 'abc' },
    models: { claude: 'claude-haiku-5-5' }
  })
  const current = { provider: 'ollama', keys: {}, models: { ollama: 'deepseek-r1:8b' } }
  expect(upgradeSettings(current)).toBe(current)
})

it('offers free models first, and only ones that can use tools', () => {
  const model = (id, price, extra) => ({
    id,
    name: id,
    supported_parameters: ['tools'],
    pricing: { prompt: price, completion: price },
    ...extra
  })
  const ids = pickOpenRouterModels([
    model('deepseek/paid', '0.000001'),
    model('deepseek/paid:batch', '0.000001'),
    model('other/paid', '0.000001'),
    model('other/one:free', '0'),
    model('other/no-tools:free', '0', { supported_parameters: [] }),
    model('other/gone:free', '0', { expiration_date: '2020-01-01' }),
    model('openrouter/free', '0'),
    model('deepseek/new:free', '0')
  ]).map((m) => m.id)
  expect(ids).toEqual(['deepseek/new:free', 'openrouter/free', 'other/one:free', 'deepseek/paid'])
})
