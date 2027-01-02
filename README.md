# Sector

A desktop study tracker in five sectors: courses, calendar, today's tasks, a pomodoro timer, and an assistant that can operate all of it.

## Run it

```bash
npm install
npx install-electron
npm run dev
```

| Command | Does |
|---|---|
| `npm test` | Tests the data rules |
| `npm run test:app` | Builds the app and drives it end to end against a stand-in API |
| `npm run dist:mac` | Makes `dist/Sector-*.dmg` |
| `npm run dist:win` | Makes the Windows installer |

## How it fits together

- `src/shared/commands.js` lists every change the app can make. The interface calls these commands and the assistant gets the same list as its tools. Add a command there and both can use it.
- `src/shared/model.js` has the rules: progress, current topic, timer phases.
- `src/main/` owns the data, the timer, the API keys and the conversation.
- `src/main/providers/` talks to each AI service: Ollama, OpenRouter, DeepSeek and Claude. To add one, follow the interface at the top of `index.js` there and list it in `src/shared/providers.js`.
- `src/renderer/` is the React interface. It only shows state and sends commands.

## Your data

Saved as JSON in `~/Library/Application Support/Sector` on macOS and `%APPDATA%\Sector` on Windows. File > Export Data makes a backup. API keys are encrypted through the system keychain.

The gear in the top-right corner (`Cmd/Ctrl+,`) opens settings. New groups of settings go in `src/renderer/src/Settings.jsx`.

`Cmd/Ctrl+1` to `5` jumps between sectors. `Esc` closes a day page or settings.
