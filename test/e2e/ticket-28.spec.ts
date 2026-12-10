import { expect, type ElectronApplication, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import type { CapturePanelInfo } from '../../src/shared/api'
import {
  test,
  FAST_POLL,
  editorText,
  isoDay,
  open,
  readTextOrEmpty,
  todayFile
} from './support'

interface CaptureTestBridge {
  testToggleGlobalCapture(): Promise<boolean>
  testGlobalCapturePanel(): Promise<CapturePanelInfo | null>
}

async function toggleCapture(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    (window as unknown as { orgx: CaptureTestBridge }).orgx.testToggleGlobalCapture()
  )
}

async function capturePanelInfo(page: Page): Promise<CapturePanelInfo | null> {
  return page.evaluate(() =>
    (window as unknown as { orgx: CaptureTestBridge }).orgx.testGlobalCapturePanel()
  )
}

function panelVisible(app: ElectronApplication): Promise<boolean> {
  return app.evaluate(({ BrowserWindow }) => {
    const panel = BrowserWindow.getAllWindows().find(
      (window) => window.getTitle() === 'orgx Quick Capture'
    )
    return panel?.isVisible() ?? false
  })
}

function mainWindowState(app: ElectronApplication): Promise<{
  title: string
  visible: boolean
  focused: boolean
}> {
  return app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((entry) => entry.getTitle() === 'orgx')
    return {
      title: window?.getTitle() ?? '',
      visible: window?.isVisible() ?? false,
      focused: window?.isFocused() ?? false
    }
  })
}

test('global capture floats over the app, writes one line and escapes cleanly', async ({
  box
}) => {
  writeFileSync(todayFile(box.workspace), '# Morning\n', 'utf8')
  const { app, window } = await open(box)

  const mainBefore = await mainWindowState(app)
  expect(mainBefore.visible).toBe(false)

  const panelPromise = app.waitForEvent('window')
  await expect(toggleCapture(window)).resolves.toBe(true)
  const panel = await panelPromise
  await panel.waitForSelector('.overlay-input')

  await expect(panel).toHaveTitle('orgx Quick Capture')
  await expect(window).toHaveTitle('orgx')
  await expect(panel.locator('.overlay')).toBeVisible()

  const info = await capturePanelInfo(window)
  expect(info).toMatchObject({
    title: 'orgx Quick Capture',
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    bounds: { width: 576, height: 64 }
  })

  if (process.platform === 'darwin') {
    expect(info?.type).toBe('panel')
    expect(info?.alwaysOnTopLevel).toBe('floating')
    expect(info?.visibleOnAllWorkspaces).toBe(true)
    expect(info?.workArea).not.toBeNull()
    expect(info?.bounds).not.toBeNull()
    // Anchored at 14% of the display work area.
    expect(
      Math.abs(info!.bounds!.y - (info!.workArea!.y + info!.workArea!.height * 0.14))
    ).toBeLessThanOrEqual(1)
  }

  // Summoning the panel never raises the main window.
  const mainAfterSummon = await mainWindowState(app)
  expect(mainAfterSummon.visible).toBe(mainBefore.visible)
  expect(mainAfterSummon.focused).toBe(false)

  const input = panel.locator('.overlay-input')
  await input.fill('pay rent tomorrow')
  await expect(panel.locator('.overlay-badge[data-state="TODO"]')).toHaveText('TODO')
  await expect(panel.locator('.overlay-badge[data-kind="date"]')).toBeVisible()

  await input.press('Enter')

  const deadline = isoDay(1)
  await expect
    .poll(() => readTextOrEmpty(todayFile(box.workspace)), FAST_POLL)
    .toContain(`# TODO pay rent\ndeadline:: ${deadline}`)
  await expect.poll(() => panelVisible(app), FAST_POLL).toBe(false)

  // The open main window reflects the captured Node live, with no banner.
  await expect.poll(() => editorText(window), FAST_POLL).toContain('pay rent')
  await expect(window.locator('#banner')).toBeHidden()
  await expect
    .poll(() => window.locator('#focus-rail').innerText(), FAST_POLL)
    .toContain('pay rent')

  const written = readTextOrEmpty(todayFile(box.workspace))

  // Esc dismisses the reused panel without writing.
  await expect(toggleCapture(window)).resolves.toBe(true)
  await expect.poll(() => panelVisible(app), FAST_POLL).toBe(true)
  await expect.poll(async () => input.inputValue(), FAST_POLL).toBe('')
  await input.fill('throwaway thought')
  await input.press('Escape')
  await expect.poll(() => panelVisible(app), FAST_POLL).toBe(false)
  expect(readTextOrEmpty(todayFile(box.workspace))).toBe(written)

  // A blank Enter also leaves today's file untouched.
  await expect(toggleCapture(window)).resolves.toBe(true)
  await expect.poll(() => panelVisible(app), FAST_POLL).toBe(true)
  await expect.poll(async () => input.inputValue(), FAST_POLL).toBe('')
  await input.press('Enter')
  await expect.poll(() => panelVisible(app), FAST_POLL).toBe(false)
  expect(readTextOrEmpty(todayFile(box.workspace))).toBe(written)

  await app.close()
})
