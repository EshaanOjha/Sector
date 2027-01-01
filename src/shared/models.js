// fallback: whether the API can retry a declined request on another model.
export const MODELS = [
  { id: 'claude-opus-5-6', label: 'Opus 5.6 (most capable)', fallback: true },
  { id: 'claude-sonnet-5-6', label: 'Sonnet 5.6 (half the price)', fallback: true },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5 (cheapest)', fallback: false }
]
