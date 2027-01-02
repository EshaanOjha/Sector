import { claude } from './claude.js'
import { deepseek, openrouter } from './chat-completions.js'
import { ollama } from './ollama.js'

// Every provider has the same four functions, and keeps the conversation in
// whatever message format its service wants:
//
//   models()                       -> [{ id, label }]
//   check({ apiKey })              throws if the key does not work
//   userMessage(context, text)     -> message
//   step({ apiKey, model, system, tools, messages, signal, onText })
//        asks for one reply     -> { message, calls: [{ id, name, input }], problem }
//   toolResults([{ call, content, isError }]) -> messages
//
// `tools` is [{ name, description, schema }]. A call whose arguments were not
// valid JSON has `invalid` (the raw text) in place of `input`. `problem` is text
// to show, or 'refusal'; when it is set, nothing from the reply is kept.
// Failures are thrown as ProviderError with a message fit to show.
//
// Each is made with its base URL so tests can point it at a stand-in server.
export const createProviders = (baseURL = {}) => ({
  ollama: ollama(baseURL.ollama),
  openrouter: openrouter(baseURL.openrouter),
  deepseek: deepseek(baseURL.deepseek),
  claude: claude(baseURL.claude)
})
