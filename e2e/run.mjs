// Drives the real built app: node e2e/run.mjs [screenshot folder]
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'
import { startMock } from './mock-api.mjs'

const executablePath = createRequire(import.meta.url)('electron')
const shots = process.argv[2]
const dir = mkdtempSync(join(tmpdir(), 'sector-e2e-'))
const mock = await startMock()
const errors = []
let app, page

async function launch() {
  app = await _electron.launch({
    executablePath,
    args: ['.'],
    env: { ...process.env, SECTOR_DATA_DIR: dir, SECTOR_API_URL: mock.url }
  })
  page = await app.firstWindow()
  page.setDefaultTimeout(5000)
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await sector(1).waitFor()
}
const sector = (n) => page.locator(`[data-sector="${n}"]`)
const button = (within, name) => within.getByRole('button', { name, exact: true })
const shot = (name) => shots && page.screenshot({ path: join(shots, `${name}.png`) })
const data = () => page.evaluate(async () => (await window.sector.load()).state)
async function until(check, what) {
  for (let i = 0; i < 50; i++) {
    if (await check()) return
    await new Promise((r) => setTimeout(r, 100))
  }
  assert.fail(`timed out: ${what}`)
}
async function step(name, fn) {
  await fn()
  console.log('ok  ', name)
}

try {
  await launch()

  await step('courses: starter, progress, current topic, edit', async () => {
    await shot('1-empty')
    await button(sector(1), 'CMU 15-213 / CS:APP').click()
    await sector(1).locator('.course').click()
    await sector(1).getByRole('checkbox').nth(0).click()
    await sector(1).getByText('1/12').waitFor()
    await sector(1).locator('.summary').getByText('Representing and Manipulating').waitFor()
    await button(sector(1), 'edit').click()
    await sector(1).getByLabel('Name').fill('CMU 15-213')
    await button(sector(1), 'Save').click()
    await sector(1).getByText('1/12').waitFor()
    await shot('2-course')
    await button(sector(1), 'back').click()
    await button(sector(1), 'add course').click()
    await sector(1).getByLabel('Name').fill('Bad link')
    await sector(1).getByLabel('Link').fill('nonsense')
    await button(sector(1), 'Add course').click()
    await page.getByRole('alert').getByText('must start with http').waitFor()
    await button(page.getByRole('alert'), 'dismiss').click()
    await button(sector(1), 'Cancel').click()
  })

  await step('tasks: add, edit, tick, delete', async () => {
    const input = sector(3).getByLabel('New task')
    for (const t of ['Read chapter 2', 'Datalab', 'Mistake']) {
      await input.fill(t)
      await input.press('Enter')
      await button(sector(3), t).waitFor()
    }
    await button(sector(3), 'Datalab').click()
    await sector(3).getByLabel('Edit task').fill('Finish datalab')
    await sector(3).getByLabel('Edit task').press('Enter')
    await sector(3).getByLabel('Finish datalab done').click()
    await sector(3).getByText('1/3').waitFor()
    await sector(3).getByText('Mistake').hover()
    await sector(3).getByLabel('Delete Mistake').click()
    await sector(3).getByText('1/2').waitFor()
  })

  await step('calendar: day page, notes, escape', async () => {
    await sector(2).locator('.is-today').click()
    await page.getByLabel('Notes', { exact: true }).pressSequentially('Two’s complement: -x = ~x + 1', { delay: 5 })
    await page.locator('.day-page').getByText('A Tour of Computer Systems').waitFor()
    await until(async () => Object.values((await data()).notes)[0]?.endsWith('~x + 1'), 'notes saved')
    await shot('3-day')
    await page.keyboard.press('Escape')
    await sector(2).waitFor()
  })

  await step('timer: start, pause, finish by itself', async () => {
    // One minute, so the jump below only crosses midnight in the day's last minute.
    await page.evaluate(() => window.sector.run('configure_timer', { focus: 1 }))
    await button(sector(4), 'Start').click()
    await button(sector(4), 'Pause').click()
    await button(sector(4), 'Resume').click()
    // Jump the main process clock past the end instead of waiting.
    await app.evaluate(() => {
      const real = Date.now
      Date.now = () => real() + 60_000
    })
    await page.evaluate(() => window.sector.run('configure_timer', { rounds: 4 }))
    await sector(4).getByText('Short break').first().waitFor()
    await sector(4).getByText('1 min today').waitFor()
    assert.equal((await data()).sessions.length, 1)
    await button(sector(4), 'Skip').click()
  })

  await step('settings: gear, key is checked and stored encrypted', async () => {
    const settings = page.locator('.settings-page')
    const gear = page.getByRole('button', { name: 'Settings', exact: true })
    await button(sector(5), 'Open settings').click()
    await settings.getByLabel('Service').selectOption('claude')
    await settings.getByLabel('API key').fill('wrong')
    await button(settings, 'Use this').click()
    await settings.getByText('The API key was rejected').waitFor()
    await shot('6-settings')
    await settings.getByLabel('API key').fill('test-key')
    await button(settings, 'Use this').click()
    await settings.getByText('Saved.', { exact: true }).waitFor()
    assert(!readFileSync(join(dir, 'settings.json'), 'utf8').includes('test-key'))
    await page.keyboard.press('Escape')
    await sector(5).getByLabel('Message the assistant').waitFor()

    // Opened over a day page, settings gives the day page back.
    await sector(2).locator('.is-today').click()
    await gear.click()
    await settings.getByLabel(/^Model/).selectOption('claude-sonnet-5-6')
    await button(settings, 'Save').click()
    await settings.getByText('Saved.', { exact: true }).waitFor()
    await gear.click()
    await page.locator('.day-page').waitFor()
    await page.keyboard.press('Escape')
    await sector(5).waitFor()

    await app.evaluate(({ Menu }) => {
      const items = Menu.getApplicationMenu().items.flatMap((m) => m.submenu.items)
      items.find((i) => i.label === 'Settings…').click()
    })
    await button(settings, 'back').click()
    await sector(5).waitFor()
  })

  const say = async (text) => {
    await sector(5).getByLabel('Message the assistant').fill(text)
    await sector(5).getByLabel('Message the assistant').press('Enter')
  }
  const idle = () => button(sector(5), 'Send').waitFor()

  await step('assistant: changes the app, recovers from a bad call, undoes', async () => {
    const courseId = (await data()).courses[0].id
    mock.script = [
      {
        text: 'Adding it.',
        tools: [
          ['create_course', { name: 'OST2 Arch 1001', topics: ['Registers', 'Stack', 'Control flow'] }],
          ['add_tasks', { tasks: [{ title: 'Watch stack videos' }] }],
          ['delete_course', { courseId: 'c_nope' }]
        ]
      },
      { tools: [['open_view', { view: 'course', courseId }]] },
      { text: 'Added the course with three topics and a task for today.' }
    ]
    await say('Add OST2 and plan today')
    await sector(5).getByText('Added the course with three topics').waitFor()
    await idle()
    await sector(3).getByText('Watch stack videos').waitFor()
    await sector(1).getByText('1/12').waitFor() // it opened the course it was told to
    await button(sector(1), 'back').click()
    await sector(1).getByText('OST2 Arch 1001').waitFor()
    await shot('4-assistant')
    assert.equal(mock.requests[0].model, 'claude-sonnet-5-6')
    const results = mock.requests[1].messages.at(-1).content
    assert.deepEqual(results.map((r) => Boolean(r.is_error)), [false, false, true])

    await button(sector(5), 'undo changes').click()
    await sector(5).getByText('Changes undone.').waitFor()
    assert.equal((await data()).courses.length, 1)
    assert.equal((await data()).sessions.length, 1)
  })

  await step('assistant: undo is withdrawn once the user edits', async () => {
    mock.script = [{ tools: [['add_tasks', { tasks: [{ title: 'From AI' }] }]] }, { text: 'Done.' }]
    await say('add a task')
    await button(sector(5), 'undo changes').waitFor()
    await sector(3).getByLabel('From AI done').click()
    await button(sector(5), 'undo changes').waitFor({ state: 'detached' })
  })

  await step('assistant: stop, refusal, then a normal message', async () => {
    mock.script = [{ text: 'Thinking about', hang: true }]
    await say('long one')
    await sector(5).getByText('Thinking about').waitFor()
    await button(sector(5), 'Stop').click()
    await sector(5).getByText('Stopped.').waitFor()
    await idle()
    const before = mock.requests.length
    mock.script = [{ text: 'no', stop: 'refusal' }]
    await say('refused one')
    await sector(5).getByText('declined to answer').waitFor()
    await idle()
    // The refused message is dropped from the end, so compare from before it.
    mock.requests.length = before
    mock.script = [{ text: 'Back to normal.' }]
    await say('hello')
    await sector(5).getByText('Back to normal.').waitFor()
    await idle()
    assert.deepEqual(mock.problems, [])
  })

  await step('small window: nothing overflows', async () => {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(920, 640))
    await page.waitForTimeout(300)
    await shot('5-small')
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll('.sector')]
        .filter((s) => s.scrollWidth > s.clientWidth || s.scrollHeight > s.clientHeight)
        .map((s) => s.dataset.sector)
    )
    assert.deepEqual(clipped, [])
  })

  await step('restart: everything is still there', async () => {
    const before = await data()
    await app.close()
    await launch()
    const after = await data()
    for (const k of ['courses', 'tasks', 'notes', 'sessions']) assert.deepEqual(after[k], before[k])
    await sector(5).getByText('Back to normal.').waitFor()
  })

  await step('other services: free OpenRouter, DeepSeek, and DeepSeek on Ollama', async () => {
    const settings = page.locator('.settings-page')
    const gear = page.getByRole('button', { name: 'Settings', exact: true })
    const choose = async (service, { key, model } = {}) => {
      mock.requests = [] // a new service starts a new conversation
      await gear.click()
      await settings.getByLabel('Service').selectOption(service)
      if (key) await settings.getByLabel('API key').fill(key)
      if (model) await settings.getByLabel(/^Model/).selectOption(model)
      await button(settings, 'Use this').click()
      await settings.getByText('Saved.', { exact: true }).waitFor()
      await gear.click()
    }
    // Two rounds each, so every service gets its own history sent back to it.
    const converse = async (name) => {
      const title = `Task by ${name}`
      mock.script = [
        { text: 'On it.', tools: [['add_tasks', { tasks: [{ title }] }], ['delete_course', { courseId: 'c_nope' }]] },
        { text: `${name} added it.` },
        { text: `${name} again.` }
      ]
      await say('add a task')
      await sector(5).getByText(`${name} added it.`).waitFor()
      await idle()
      await sector(3).getByText(title).waitFor()
      await say('thanks')
      await sector(5).getByText(`${name} again.`).waitFor()
      await idle()
      await button(sector(5), 'undo changes').click()
      await sector(3).getByText(title).waitFor({ state: 'detached' })
      assert.deepEqual(mock.problems, [])
    }

    await gear.click()
    await settings.getByLabel('Service').selectOption('openrouter')
    await settings.getByLabel(/^Model/).getByText('Any free model').waitFor({ state: 'attached' })
    await shot('7-openrouter')
    assert.deepEqual(await settings.getByLabel(/^Model/).locator('option').allTextContents(), [
      'Any free model (picked for you)',
      'Acme One (free)',
      'DeepSeek V9 (paid: $0.15 in, $0.6 out per 1M tokens)'
    ])
    await settings.getByLabel('API key').fill('wrong')
    await button(settings, 'Use this').click()
    await settings.getByText('The API key was rejected').waitFor()
    await gear.click()
    await choose('openrouter', { key: 'test-key' })
    await converse('OpenRouter')
    assert.equal(mock.requests.at(-1).model, 'openrouter/free')

    await choose('deepseek', { key: 'test-key', model: 'deepseek-v4-pro' })
    await converse('DeepSeek')
    assert.equal(mock.requests.at(-1).model, 'deepseek-v4-pro')

    mock.script = [{ tools: [['add_tasks', '{"tasks": [oops']] }, { text: 'Recovered.' }]
    await say('broken arguments')
    await sector(5).getByText('Recovered.').waitFor()
    await idle()
    assert.match(mock.requests.at(-1).messages.at(-1).content, /not valid JSON/)

    mock.script = [{ status: 402 }]
    await say('no money')
    await sector(5).getByText('Your DeepSeek balance is empty').waitFor()
    await idle()

    mock.script = [{ text: 'Going on and', hang: true }]
    await say('stop me')
    await sector(5).getByText('Going on and').waitFor()
    await button(sector(5), 'Stop').click()
    await sector(5).getByText('Stopped.').waitFor()
    await idle()

    await gear.click()
    await settings.getByLabel('Service').selectOption('ollama')
    await settings.getByText('ollama pull deepseek-r1:8b').waitFor()
    await shot('8-ollama')
    mock.ollamaModels = ['chat-only:1b', 'deepseek-v9:cloud', 'qwen:8b', 'deepseek-r1:8b']
    await button(settings, 'Reload list').click()
    await settings.getByLabel(/^Model/).getByText('qwen:8b').waitFor({ state: 'attached' })
    assert.deepEqual(await settings.getByLabel(/^Model/).locator('option').allTextContents(), ['deepseek-r1:8b', 'qwen:8b'])
    await gear.click()
    await choose('ollama')
    await converse('Ollama')
    assert.equal(mock.requests.at(-1).options.num_ctx, 16384)

    // Going back to a service keeps its key.
    await choose('claude')
    await converse('Claude')
  })

  assert.deepEqual(errors, [])
  console.log('all passed')
} catch (error) {
  await shot('failure')
  console.error(error, { errors, problems: mock.problems })
  process.exitCode = 1
} finally {
  await app?.close().catch(() => {})
  mock.close()
  rmSync(dir, { recursive: true, force: true })
}
