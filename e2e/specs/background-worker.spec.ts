import { test, expect } from '../fixtures/extension'
import {
  getStorageValue,
  waitForExtensionWorker,
} from '../fixtures/extensionRuntime'
import { TOGGLE_SHORTCUT_STORAGE_KEY } from '../../src/shared/shortcut'

// The service worker mirrors the resolved command binding into storage on every
// background start. Nothing else writes that key, so its presence is the one
// observable proof that the background entry — rather than some other chunk —
// is what `service-worker-loader.js` actually imported. A worker that failed to
// evaluate still registers and still answers `evaluate`, so every other spec
// stays green while the command listener is missing.
test('the background entry runs and mirrors the command binding', async ({
  extensionContext,
}) => {
  await expect
    .poll(async () =>
      getStorageValue<string>(extensionContext, TOGGLE_SHORTCUT_STORAGE_KEY),
    )
    .toEqual(expect.any(String))
})

// A test cannot press a browser command, so this runs the command handler's
// two calls from the worker instead. They are the calls that need permission:
// `tabs.query` must see the TikTok tab's URL and `tabs.sendMessage` must reach
// its content script, both through the host permission alone, without
// `activeTab`.
test('the worker can find and toggle the active TikTok tab', async ({
  extensionContext,
  clearSettings,
  seedSettings,
  newTikTokPage,
  readSettings,
}) => {
  await clearSettings()
  await seedSettings({
    active: true,
    home: true,
    explore: false,
    live: false,
    overlay: true,
  })

  const page = await newTikTokPage()
  await page.goto('https://www.tiktok.com/')
  await page.bringToFront()
  await expect(page.locator('html')).toHaveAttribute('data-ttfb-home-blocked')

  const worker = await waitForExtensionWorker(extensionContext)
  const url = await worker.evaluate(
    () =>
      new Promise<string | undefined>(resolve => {
        chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
          if (tab?.id !== undefined) {
            chrome.tabs.sendMessage(tab.id, {
              action: 'toggleCurrentPageBlock',
            })
          }
          resolve(tab?.url)
        })
      }),
  )

  expect(url).toBe('https://www.tiktok.com/')
  await expect.poll(readSettings).toMatchObject({ home: false })
  await expect(page.locator('html')).not.toHaveAttribute(
    'data-ttfb-home-blocked',
  )
})
