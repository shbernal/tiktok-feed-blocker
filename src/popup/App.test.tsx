import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App'
import { SETTINGS_STORAGE_KEY } from '../shared/settings'
import { getChromeMock } from '../test/chrome'

describe('popup app', () => {
  it('loads stored settings into the page toggles', async () => {
    const chromeMock = getChromeMock()
    const storedSettings = {
      active: true,
      home: true,
      explore: false,
      live: true,
      overlay: true,
    }

    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: storedSettings,
    })

    render(<App />)

    expect(
      await screen.findByRole('checkbox', { name: 'Block all pages' }),
    ).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Block Home' })).toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: 'Block Explore' }),
    ).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Block Live' })).toBeChecked()

    expect(chromeMock.storage.local.set).toHaveBeenCalledWith({
      [SETTINGS_STORAGE_KEY]: storedSettings,
    })
  })

  it('toggles the overlay without touching the page sections', async () => {
    const user = userEvent.setup()
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: true,
        live: true,
        overlay: true,
      },
    })

    render(<App />)

    const overlayToggle = await screen.findByRole('checkbox', {
      name: 'Show overlay',
    })
    expect(overlayToggle).toBeChecked()

    await user.click(overlayToggle)

    expect(overlayToggle).not.toBeChecked()
    expect(chromeMock.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: true,
        live: true,
        overlay: false,
      },
    })

    // Blocking is untouched, so "Block all pages" stays on.
    expect(
      screen.getByRole('checkbox', { name: 'Block all pages' }),
    ).toBeChecked()
  })

  it('leaves the overlay preference alone when blocking all pages', async () => {
    const user = userEvent.setup()
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: false,
        home: false,
        explore: false,
        live: false,
        overlay: false,
      },
    })

    render(<App />)

    await user.click(
      await screen.findByRole('checkbox', { name: 'Block all pages' }),
    )

    expect(chromeMock.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: true,
        live: true,
        overlay: false,
      },
    })
  })

  it('toggles all page sections and persists the synced settings', async () => {
    const user = userEvent.setup()
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: true,
        live: true,
        overlay: true,
      },
    })

    render(<App />)

    const toggleAll = await screen.findByRole('checkbox', {
      name: 'Block all pages',
    })
    await user.click(toggleAll)

    const nextSettings = {
      active: false,
      home: false,
      explore: false,
      live: false,
      overlay: true,
    }

    expect(toggleAll).not.toBeChecked()
    expect(chromeMock.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_STORAGE_KEY]: nextSettings,
    })
  })

  it('toggles one section and keeps active true when any page is enabled', async () => {
    const user = userEvent.setup()
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: false,
        home: false,
        explore: false,
        live: false,
        overlay: true,
      },
    })

    render(<App />)

    const homeToggle = await screen.findByRole('checkbox', {
      name: 'Block Home',
    })
    await user.click(homeToggle)

    const nextSettings = {
      active: true,
      home: true,
      explore: false,
      live: false,
      overlay: true,
    }

    expect(homeToggle).toBeChecked()
    expect(chromeMock.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_STORAGE_KEY]: nextSettings,
    })
  })

  it('keeps active on when Live is switched off and other pages stay blocked', async () => {
    const user = userEvent.setup()
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: true,
        live: true,
        overlay: true,
      },
    })

    render(<App />)

    const liveToggle = await screen.findByRole('checkbox', {
      name: 'Block Live',
    })
    await user.click(liveToggle)

    expect(liveToggle).not.toBeChecked()
    expect(chromeMock.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: true,
        live: false,
        overlay: true,
      },
    })
  })

  it('follows a settings change made elsewhere while it is open', async () => {
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: true,
        live: true,
        overlay: true,
      },
    })

    render(<App />)

    const liveToggle = await screen.findByRole('checkbox', {
      name: 'Block Live',
    })
    expect(liveToggle).toBeChecked()

    act(() => {
      chromeMock.storage.onChanged.emit(
        {
          [SETTINGS_STORAGE_KEY]: {
            newValue: {
              active: true,
              home: true,
              explore: true,
              live: false,
              overlay: true,
            },
          },
        },
        'local',
      )
    })

    expect(liveToggle).not.toBeChecked()
  })

  it('ignores settings changes from other storage areas', async () => {
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: true,
        live: true,
        overlay: true,
      },
    })

    render(<App />)

    const liveToggle = await screen.findByRole('checkbox', {
      name: 'Block Live',
    })

    act(() => {
      chromeMock.storage.onChanged.emit(
        { [SETTINGS_STORAGE_KEY]: { newValue: { live: false } } },
        'sync',
      )
    })

    expect(liveToggle).toBeChecked()
  })

  // The content script merges a partial change onto the settings it holds, so
  // the popup has to as well, or the two disagree and the next popup click
  // writes the popup's reading back to storage.
  it('merges a partial settings change onto the current settings', async () => {
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: true,
        live: true,
        overlay: false,
      },
    })

    render(<App />)

    const homeToggle = await screen.findByRole('checkbox', {
      name: 'Block Home',
    })

    act(() => {
      chromeMock.storage.onChanged.emit(
        { [SETTINGS_STORAGE_KEY]: { newValue: { home: false } } },
        'local',
      )
    })

    expect(homeToggle).not.toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: 'Show overlay' }),
    ).not.toBeChecked()
  })
})
