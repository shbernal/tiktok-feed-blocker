import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SETTINGS_STORAGE_KEY } from '../shared/settings'
import { TOGGLE_SHORTCUT_STORAGE_KEY } from '../shared/shortcut'
import { getChromeMock } from '../test/chrome'
import { clearAllBlocking } from './blocking'
import { cleanupContentScript, initContentScript } from './main'

const OVERLAY_ID = 'ttfb-feed-overlay'
const OVERLAY_TOGGLE_ID = 'ttfb-active-toggle'
const OVERLAY_TOGGLE_LABEL_ID = 'ttfb-active-toggle-label'
const OVERLAY_BLOCK_BUTTON_ID = 'ttfb-feed-overlay-block-button'

// Blocking now lives in a stylesheet and root attributes on `<html>`, neither
// of which the shared `document.body.innerHTML = ''` teardown reaches. This is
// the same pair the HMR dispose hook runs, so the tests tear down the way
// production does.
const teardownBlocking = () => {
  cleanupContentScript()
  clearAllBlocking()
}

// `clearAllBlocking` sets `data-ttfb-ready` on purpose, and the shared teardown
// only resets `document.body`. Each test needs the attribute back in its
// pre-script state, which is what a real page load starts from.
const resetDocumentRoot = () => {
  document.documentElement.removeAttribute('data-ttfb-ready')
}

const displayOf = (element: Element | null) => {
  return element === null ? null : window.getComputedStyle(element).display
}

const blockedAttributeFor = (section: 'home' | 'explore' | 'live') => {
  return `data-ttfb-${section}-blocked`
}

describe('content script', () => {
  afterEach(() => {
    teardownBlocking()
    resetDocumentRoot()
  })

  it('hides home targets, mutes managed media, and restores them when disabled', () => {
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: false,
        live: false,
        overlay: true,
      },
    })
    document.body.innerHTML = `
      <div id="column-list-container">
        <video></video>
      </div>
      <div class="progress-js-inner"></div>
    `

    const columnList = document.querySelector<HTMLElement>(
      '#column-list-container',
    )
    const video = document.querySelector<HTMLVideoElement>('video')

    video!.muted = false
    video!.volume = 0.75

    initContentScript()

    expect(displayOf(columnList)).toBe('none')
    expect(document.documentElement).toHaveAttribute(
      blockedAttributeFor('home'),
    )
    expect(video!.muted).toBe(true)
    expect(video!.volume).toBe(0)

    chromeMock.storage.local.set({
      [SETTINGS_STORAGE_KEY]: {
        active: false,
        home: false,
        explore: false,
        live: false,
        overlay: true,
      },
    })

    expect(displayOf(columnList)).toBe('block')
    expect(document.documentElement).not.toHaveAttribute(
      blockedAttributeFor('home'),
    )
    expect(video!.muted).toBe(false)
    expect(video!.volume).toBe(0.75)
  })

  it('shows no overlay on a Home page whose feed container is missing', () => {
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: false,
        live: false,
        overlay: true,
      },
    })
    document.body.innerHTML =
      '<div class="DivFeedNavigationContainer-fixture"></div>'

    initContentScript()

    expect(document.getElementById(OVERLAY_ID)).toBeNull()
  })

  it('restores the other media when one carries a tampered volume', () => {
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: false,
        live: false,
        overlay: true,
      },
    })
    document.body.innerHTML = `
      <div id="column-list-container">
        <video id="tampered"></video>
        <video id="intact"></video>
      </div>
    `
    const tampered = document.querySelector<HTMLVideoElement>('#tampered')!
    const intact = document.querySelector<HTMLVideoElement>('#intact')!
    intact.volume = 0.6

    initContentScript()
    tampered.setAttribute('data-ttfb-previous-volume', 'not-a-number')

    expect(() =>
      chromeMock.storage.local.set({
        [SETTINGS_STORAGE_KEY]: {
          active: false,
          home: false,
          explore: false,
          live: false,
          overlay: true,
        },
      }),
    ).not.toThrow()

    expect(intact.volume).toBe(0.6)
    expect(tampered).not.toHaveAttribute('data-ttfb-previous-volume')
  })

  it('hides an open home comments sidebar and restores it when disabled', () => {
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: false,
        live: false,
        overlay: true,
      },
    })
    document.body.innerHTML = `
      <div id="column-list-container"></div>
      <aside>
        <div class="DivCommentSidebarTransitionWrapper-fixture">
          <section class="SectionCommentSidebarContainer-fixture">
            Comments 3150
          </section>
        </div>
      </aside>
    `

    const commentWrapper = document.querySelector<HTMLElement>(
      '.DivCommentSidebarTransitionWrapper-fixture',
    )
    const commentSidebar = document.querySelector<HTMLElement>(
      '.SectionCommentSidebarContainer-fixture',
    )

    initContentScript()

    expect(displayOf(commentWrapper)).toBe('none')
    expect(displayOf(commentSidebar)).toBe('none')

    chromeMock.storage.local.set({
      [SETTINGS_STORAGE_KEY]: {
        active: false,
        home: false,
        explore: false,
        live: false,
        overlay: true,
      },
    })

    expect(displayOf(commentWrapper)).toBe('block')
    expect(displayOf(commentSidebar)).toBe('block')
  })

  it('renders an overlay for a blocked explore page and persists overlay toggles', () => {
    window.history.pushState({}, '', '/explore')
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: false,
        explore: true,
        live: false,
        overlay: true,
      },
    })
    document.body.innerHTML = '<main id="main-content-explore_page"></main>'

    initContentScript()

    const overlay = document.getElementById(OVERLAY_ID)
    const toggleLabel = document.getElementById(OVERLAY_TOGGLE_LABEL_ID)
    const toggle = document.getElementById(
      OVERLAY_TOGGLE_ID,
    ) as HTMLInputElement | null

    expect(overlay).toHaveClass('ttfb-overlay-blocked')
    expect(toggleLabel).toHaveTextContent('Block Explore')
    expect(toggle).toBeChecked()

    toggle!.checked = false
    fireEvent.change(toggle!)

    expect(chromeMock.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_STORAGE_KEY]: {
        active: false,
        home: false,
        explore: false,
        live: false,
        overlay: true,
      },
    })

    const availableOverlay = document.getElementById(OVERLAY_ID)
    const blockButton = document.getElementById(OVERLAY_BLOCK_BUTTON_ID)

    expect(availableOverlay).toHaveClass('ttfb-overlay-available')
    expect(blockButton).toHaveTextContent('Block Explore')
  })

  it('skips the overlay when the preference is off but still blocks', () => {
    window.history.pushState({}, '', '/explore')
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: false,
        explore: true,
        live: false,
        overlay: false,
      },
    })
    document.body.innerHTML = '<main id="main-content-explore_page"></main>'

    initContentScript()

    expect(document.getElementById(OVERLAY_ID)).toBeNull()

    const mainContent = document.getElementById('main-content-explore_page')
    expect(mainContent).toHaveStyle({ display: 'none' })
  })

  it('gives the overlay controls an accessible name in both states', () => {
    window.history.pushState({}, '', '/explore')
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: false,
        explore: true,
        live: false,
        overlay: true,
      },
    })
    document.body.innerHTML = '<main id="main-content-explore_page"></main>'

    initContentScript()

    // The input's own label element wraps only the slider span, so the name
    // has to come from the sibling paragraph via aria-labelledby.
    const toggle = screen.getByRole('checkbox', { name: 'Block Explore' })
    expect(toggle).toHaveAttribute('id', OVERLAY_TOGGLE_ID)

    // Flipping to the available state swaps in the block button, which names
    // itself with aria-label.
    ;(toggle as HTMLInputElement).checked = false
    fireEvent.change(toggle)

    expect(
      screen.getByRole('button', { name: 'Block Explore' }),
    ).toHaveAttribute('id', OVERLAY_BLOCK_BUTTON_ID)
  })

  // Opening a video from the Explore grid is a client-side navigation to
  // `/@user/video/<id>` that leaves `#main-content-explore_page` mounted and
  // visible behind the player modal, with the player itself outside it. The
  // overlay used to follow the container and offer "Block Explore" on a page
  // where blocking Explore changes nothing the user can see.
  describe('on a video opened from explore', () => {
    const seedExploreVideoPage = (explore: boolean) => {
      window.history.pushState({}, '', '/@creator/video/123')
      const chromeMock = getChromeMock()
      chromeMock.storage.local.seed({
        [SETTINGS_STORAGE_KEY]: {
          active: explore,
          home: false,
          explore,
          live: false,
          overlay: true,
        },
      })
      document.body.innerHTML = `
        <main id="main-content-explore_page">
          <video id="explore-grid-video"></video>
        </main>
        <div id="video-modal">
          <video id="modal-video"></video>
        </div>
      `

      return chromeMock
    }

    it('renders no overlay and leaves the toggle command a no-op', () => {
      const chromeMock = seedExploreVideoPage(false)
      const sendResponse = vi.fn()

      initContentScript()

      expect(document.getElementById(OVERLAY_ID)).toBeNull()

      const [listener] = chromeMock.runtime.onMessage.listeners()
      listener?.({ action: 'toggleCurrentPageBlock' }, {}, sendResponse)

      expect(sendResponse).toHaveBeenCalledWith({ success: false })
      // Only the save `initContentScript` always makes; the command wrote
      // nothing, so no section was silently flipped from a page that shows no
      // control for it.
      expect(chromeMock.storage.local.set).toHaveBeenCalledTimes(1)
    })

    it('keeps a blocked explore grid hidden and muted behind the player', () => {
      seedExploreVideoPage(true)

      initContentScript()

      // Detection follows the URL, hiding does not. Revealing the grid here
      // would put a second, audible feed behind the video being watched.
      expect(document.getElementById(OVERLAY_ID)).toBeNull()
      expect(
        displayOf(document.getElementById('main-content-explore_page')),
      ).toBe('none')
      expect(document.documentElement).toHaveAttribute(
        blockedAttributeFor('explore'),
      )

      const gridVideo = document.getElementById(
        'explore-grid-video',
      ) as HTMLVideoElement
      const modalVideo = document.getElementById(
        'modal-video',
      ) as HTMLVideoElement

      expect(gridVideo.muted).toBe(true)
      // The player sits outside the Explore container, so Explore blocking must
      // not reach it.
      expect(modalVideo.muted).toBe(false)
    })
  })

  it('renders a top-right corner overlay for an unblocked page and persists the block action', () => {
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
    document.body.innerHTML = '<div id="column-list-container"></div>'

    initContentScript()

    const columnList = document.querySelector<HTMLElement>(
      '#column-list-container',
    )
    const overlay = document.getElementById(OVERLAY_ID)
    const blockButton = document.getElementById(OVERLAY_BLOCK_BUTTON_ID)

    expect(displayOf(columnList)).toBe('block')
    expect(overlay).toHaveClass('ttfb-overlay-available')
    expect(blockButton).toHaveTextContent('Block Home')

    fireEvent.click(blockButton!)

    expect(chromeMock.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: false,
        live: false,
        overlay: true,
      },
    })
    expect(displayOf(columnList)).toBe('none')
    expect(document.documentElement).toHaveAttribute(
      blockedAttributeFor('home'),
    )
    expect(document.getElementById(OVERLAY_ID)).toHaveClass(
      'ttfb-overlay-blocked',
    )
  })

  it('handles runtime messages that toggle the current page section', () => {
    const chromeMock = getChromeMock()
    const sendResponse = vi.fn()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: false,
        live: false,
        overlay: true,
      },
    })
    document.body.innerHTML = '<div id="column-list-container"></div>'

    initContentScript()

    const [listener] = chromeMock.runtime.onMessage.listeners()
    const result = listener?.(
      {
        action: 'toggleCurrentPageBlock',
      },
      {},
      sendResponse,
    )

    expect(result).toBe(false)
    expect(sendResponse).toHaveBeenCalledWith({ success: true })
    expect(chromeMock.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_STORAGE_KEY]: {
        active: false,
        home: false,
        explore: false,
        live: false,
        overlay: true,
      },
    })
  })

  it('toggles the current page section from the focused page shortcut', () => {
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: false,
        live: false,
        overlay: true,
      },
    })
    document.body.innerHTML = '<div id="column-list-container"></div>'

    initContentScript()

    fireEvent.keyDown(document.body, {
      code: 'Digit8',
      ctrlKey: true,
      shiftKey: true,
    })

    expect(chromeMock.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_STORAGE_KEY]: {
        active: false,
        home: false,
        explore: false,
        live: false,
        overlay: true,
      },
    })
  })

  it('answers the mirrored binding after the command is rebound', () => {
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: false,
        live: false,
        overlay: true,
      },
      [TOGGLE_SHORTCUT_STORAGE_KEY]: 'Command+Shift+8',
    })
    document.body.innerHTML = '<div id="column-list-container"></div>'

    initContentScript()

    // The old hardcoded keys must no longer toggle once the real binding is
    // something else.
    fireEvent.keyDown(document.body, {
      code: 'Digit8',
      ctrlKey: true,
      shiftKey: true,
    })

    expect(chromeMock.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: false,
        live: false,
        overlay: true,
      },
    })

    fireEvent.keyDown(document.body, {
      code: 'Digit8',
      metaKey: true,
      shiftKey: true,
    })

    expect(chromeMock.storage.local.set).toHaveBeenLastCalledWith({
      [SETTINGS_STORAGE_KEY]: {
        active: false,
        home: false,
        explore: false,
        live: false,
        overlay: true,
      },
    })
  })

  it('hides the current live page container selector and restores media', () => {
    window.history.pushState({}, '', '/live')

    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: false,
        explore: false,
        live: true,
        overlay: true,
      },
    })
    document.body.innerHTML = `
      <main id="tiktok-live-main-container-id">
        <video></video>
      </main>
    `

    const liveContainer = document.getElementById(
      'tiktok-live-main-container-id',
    )
    const video = document.querySelector<HTMLVideoElement>('video')

    video!.muted = false
    video!.volume = 0.75

    initContentScript()

    expect(displayOf(liveContainer)).toBe('none')
    expect(document.documentElement).toHaveAttribute(
      blockedAttributeFor('live'),
    )
    expect(video!.muted).toBe(true)
    expect(video!.volume).toBe(0)

    chromeMock.storage.local.set({
      [SETTINGS_STORAGE_KEY]: {
        active: false,
        home: false,
        explore: false,
        live: false,
        overlay: true,
      },
    })

    expect(displayOf(liveContainer)).toBe('block')
    expect(document.documentElement).not.toHaveAttribute(
      blockedAttributeFor('live'),
    )
    expect(video!.muted).toBe(false)
    expect(video!.volume).toBe(0.75)
  })

  it('ignores the focused page shortcut inside editable fields', () => {
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: false,
        live: false,
        overlay: true,
      },
    })
    document.body.innerHTML = `
      <input id="search" />
      <div id="column-list-container"></div>
    `

    initContentScript()

    const search = document.getElementById('search')

    fireEvent.keyDown(search!, {
      code: 'Digit8',
      ctrlKey: true,
      shiftKey: true,
    })

    expect(chromeMock.storage.local.set).toHaveBeenCalledTimes(1)
  })

  it('coalesces a burst of DOM insertions into one deferred re-apply', async () => {
    const chromeMock = getChromeMock()
    chromeMock.storage.local.seed({
      [SETTINGS_STORAGE_KEY]: {
        active: true,
        home: true,
        explore: false,
        live: false,
        overlay: true,
      },
    })
    document.body.innerHTML = '<div id="column-list-container"></div>'

    initContentScript()

    vi.useFakeTimers()

    try {
      const scheduled = vi.spyOn(window, 'setTimeout')

      // Separate observer deliveries, not one batch: awaiting between the
      // insertions lets each MutationObserver callback run on its own, which is
      // what a scrolling feed produces and what used to schedule a timer each.
      for (let index = 0; index < 5; index += 1) {
        const inserted = document.createElement('nav')
        inserted.className = `DivFeedNavigationContainer-fixture-${index}`
        document.body.appendChild(inserted)
        await Promise.resolve()
      }

      const deferredApplies = scheduled.mock.calls.filter(
        ([, delay]) => delay === 100,
      )
      expect(deferredApplies).toHaveLength(1)

      // Hiding is a stylesheet gated on a root attribute that is already set,
      // so the burst is hidden as it mounts. Nothing here has advanced timers:
      // the pending sweep has not run, and does not need to for the elements
      // to be hidden. That window used to be up to 100ms of visible feed.
      const inserted = document.querySelectorAll<HTMLElement>(
        '[class*="DivFeedNavigationContainer"]',
      )
      expect(inserted).toHaveLength(5)
      inserted.forEach(element => {
        expect(displayOf(element)).toBe('none')
      })
    } finally {
      vi.useRealTimers()
    }
  })

  // The `document_start` half. The stylesheet the manifest injects hides every
  // blockable target while the root lacks `data-ttfb-ready`, so nothing the
  // user asked to block can paint before the settings are known. These cover
  // the three states that gate holds open, and the one that must never persist.
  describe('before the stored settings resolve', () => {
    // Hands back the storage callback instead of running it, so the test can
    // observe the window the real extension spends waiting on storage.
    const deferStorageRead = () => {
      const { get } = getChromeMock().storage.local
      const read = get.getMockImplementation()!
      let resolveRead: (() => void) | null = null

      get.mockImplementation((keys, callback) => {
        resolveRead = () => read(keys, callback)
      })

      return () => resolveRead?.()
    }

    it('hides blockable targets until the read lands, then reveals them', () => {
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
      document.body.innerHTML = '<div id="column-list-container"></div>'

      const columnList = document.querySelector<HTMLElement>(
        '#column-list-container',
      )
      const resolveRead = deferStorageRead()

      initContentScript()

      // Blocking is off in storage, but that is not known yet. Hiding first and
      // asking afterwards is the whole point: the alternative is a flash of the
      // feed for everyone who does block it.
      expect(displayOf(columnList)).toBe('none')
      expect(document.documentElement).not.toHaveAttribute('data-ttfb-ready')

      resolveRead()

      expect(document.documentElement).toHaveAttribute('data-ttfb-ready')
      expect(displayOf(columnList)).toBe('block')
    })

    it('opens the gate anyway if the read never calls back', () => {
      // The live container isolates the gate from the section rules: the jsdom
      // URL is not `/live`, so `data-ttfb-live-blocked` is never set and the
      // only thing that can hide this element is the not-ready rule.
      document.body.innerHTML = '<div id="tiktok-live-main-container-id"></div>'

      const liveContainer = document.querySelector<HTMLElement>(
        '#tiktok-live-main-container-id',
      )
      deferStorageRead()

      vi.useFakeTimers()

      try {
        initContentScript()

        expect(displayOf(liveContainer)).toBe('none')

        // An invalidated extension context never runs the callback, and can
        // make the `get` itself throw. The timer is armed before the call for
        // that reason: whatever happens, the gate opens and the page is usable.
        // Section state then follows the in-memory defaults, which is the old
        // behaviour — a page left blank forever would not be.
        vi.advanceTimersByTime(1500)

        expect(document.documentElement).toHaveAttribute('data-ttfb-ready')
        expect(displayOf(liveContainer)).toBe('block')
      } finally {
        vi.useRealTimers()
      }
    })

    it('starts without a body and picks up the observer once it exists', () => {
      const chromeMock = getChromeMock()
      chromeMock.storage.local.seed({
        [SETTINGS_STORAGE_KEY]: {
          active: true,
          home: true,
          explore: false,
          live: false,
          overlay: false,
        },
      })

      // What `run_at: 'document_start'` actually looks like: `<html>` exists,
      // `<body>` does not. Init has to get through the storage read here, or
      // the hiding gate stays shut until the parse finishes and the round buys
      // nothing.
      const body = document.body
      document.documentElement.removeChild(body)
      expect(document.body).toBeNull()

      initContentScript()

      expect(document.documentElement).toHaveAttribute('data-ttfb-ready')
      expect(document.documentElement).toHaveAttribute(
        blockedAttributeFor('home'),
      )

      document.documentElement.appendChild(body)
      document.body.innerHTML = '<div id="column-list-container"></div>'
      document.dispatchEvent(new Event('DOMContentLoaded'))

      expect(displayOf(document.querySelector('#column-list-container'))).toBe(
        'none',
      )
    })

    it('leaves the page visible after teardown', () => {
      document.body.innerHTML = '<div id="column-list-container"></div>'

      initContentScript()
      teardownBlocking()

      // The manifest stylesheet outlives the script, and its rules hide
      // everything while the root lacks the attribute. Teardown therefore has
      // to set it, not clear it.
      expect(document.documentElement).toHaveAttribute('data-ttfb-ready')
    })
  })
})
