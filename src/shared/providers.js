// What the settings page shows for each AI service. The code that talks to them
// is in src/main/providers.
export const PROVIDERS = [
  {
    id: 'ollama',
    label: 'Ollama (free, runs on this computer)',
    about:
      'Runs DeepSeek and other open models on this computer. Free, needs no key, and nothing you type leaves the machine. Small local models make more mistakes than the online ones.',
    needsKey: false,
    defaultModel: null,
    link: { label: 'get Ollama', url: 'https://ollama.com/download' }
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (free online models)',
    about:
      'One key for many companies’ models, some of them free with a daily limit. What you ask, and the courses, tasks and notes the assistant reads, go to OpenRouter and the company running the model. Free hosts may keep or train on it.',
    needsKey: true,
    defaultModel: 'openrouter/free',
    link: { label: 'get a key', url: 'https://openrouter.ai/settings/keys' }
  },
  {
    id: 'deepseek',
    label: 'DeepSeek (paid, low cost)',
    about:
      'DeepSeek’s own API, billed to your DeepSeek balance. What you ask, and the courses, tasks and notes the assistant reads, are sent to DeepSeek.',
    needsKey: true,
    defaultModel: 'deepseek-flash',
    link: { label: 'get a key', url: 'https://platform.deepseek.com/api_keys' }
  },
  {
    id: 'claude',
    label: 'Claude (paid)',
    about:
      'Runs on Claude, billed to your Anthropic account. What you ask, and the courses, tasks and notes the assistant reads, are sent to Anthropic.',
    needsKey: true,
    defaultModel: 'claude-opus-5-6',
    link: { label: 'get a key', url: 'https://platform.claude.com/settings/keys' }
  }
]

export const providerInfo = (id) => PROVIDERS.find((p) => p.id === id)
