import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

type Manifest = Record<string, unknown>

const loadManifest = async (target = '') => {
  vi.resetModules()
  vi.stubEnv('EXT_TARGET', target)

  const module = await import('../manifest.config')
  return module.default as unknown as Manifest
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('the Chrome manifest', () => {
  it('uses a module service worker', async () => {
    const manifest = await loadManifest()

    expect(manifest.background).toEqual({
      service_worker: 'src/background/worker.ts',
      type: 'module',
    })
  })

  // The key means nothing to Chrome, and shipping it would put an add-on id in
  // the Chrome Web Store package for no reason.
  it('carries no Gecko settings', async () => {
    const manifest = await loadManifest()

    expect(manifest).not.toHaveProperty('browser_specific_settings')
  })

  it('is what any value other than firefox builds', async () => {
    expect(await loadManifest('chrome')).toEqual(await loadManifest())
  })
})

describe('the Firefox manifest', () => {
  it('uses a background script, because Gecko has no service workers', async () => {
    const manifest = await loadManifest('firefox')

    expect(manifest.background).toEqual({
      scripts: ['src/background/worker.ts'],
    })
  })

  // Changing this id does not rename the add-on: it creates a different one and
  // strands every installed user.
  it('declares the permanent add-on id', async () => {
    const manifest = await loadManifest('firefox')

    expect(manifest.browser_specific_settings).toEqual({
      gecko: {
        id: 'tiktok-feed-blocker@shbernal.github.io',
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['none'] },
      },
    })
  })
})

// One source tree, one set of assets, and a manifest that differs in exactly
// two places. Anything else diverging means the two packages are no longer the
// same extension.
describe('the two targets', () => {
  it('differ only in the background entry and the Gecko settings', async () => {
    const chrome = await loadManifest()
    const firefox = await loadManifest('firefox')

    const shared = ({
      background: _background,
      browser_specific_settings: _gecko,
      ...rest
    }: Manifest) => rest

    expect(shared(firefox)).toEqual(shared(chrome))
  })
})

// The in-page keydown fallback answers `DEFAULT_TOGGLE_SHORTCUT` while the
// command is unbound, so it has to spell the same key the manifest suggests.
describe('the toggle shortcut', () => {
  it('matches the default in src/shared/shortcut.ts', async () => {
    const manifest = await loadManifest()
    const commands = manifest.commands as Record<
      string,
      { suggested_key: { default: string } }
    >
    const suggested =
      commands['toggle-current-page-block'].suggested_key.default

    const source = readFileSync(
      resolve(process.cwd(), 'src/shared/shortcut.ts'),
      'utf8',
    )

    expect(source).toContain(
      `export const DEFAULT_TOGGLE_SHORTCUT = '${suggested}'`,
    )
  })
})
