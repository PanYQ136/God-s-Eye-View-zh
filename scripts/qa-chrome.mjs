/**
 * The browser for gates that drive an installed Chrome. These gates were
 * written against macOS Google Chrome, which Windows and Linux do not have.
 */
import { existsSync } from 'node:fs';

export const MACOS_CHROME =
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/** Installed-Chrome candidates per platform, most specific first. */
function chromeCandidates(platform, env) {
  if (platform === 'darwin') {
    return [MACOS_CHROME, '/Applications/Chromium.app/Contents/MacOS/Chromium'];
  }
  if (platform === 'win32') {
    const candidates = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    ];
    if (env.LOCALAPPDATA) {
      candidates.push(
        `${env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
      );
    }
    return candidates;
  }
  return [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    '/snap/bin/chromium',
  ];
}

/**
 * CHROME_PATH (then PUPPETEER_EXECUTABLE_PATH) when set and present, then the
 * platform's installed Chrome/Chromium when one is found. Otherwise
 * undefined, so Puppeteer launches the browser it manages. An env path that
 * does not exist is skipped rather than handed to Puppeteer to fail on, so a
 * stale override cannot mask a working installed browser.
 */
export function chromeExecutablePath({
  env = process.env,
  exists = existsSync,
  platform = process.platform,
} = {}) {
  for (const key of ['CHROME_PATH', 'PUPPETEER_EXECUTABLE_PATH']) {
    if (env[key] && exists(env[key])) return env[key];
  }
  for (const candidate of chromeCandidates(platform, env)) {
    if (exists(candidate)) return candidate;
  }
  return undefined;
}

/** Restore an owned test window before capture: focus emulation alone does not
 * unminimize the native compositor, so CDP screenshots can otherwise stall. */
export async function captureQaScreenshot(
  page,
  options,
  { headful = true } = {},
) {
  if (headful) {
    const session = await page.createCDPSession();
    try {
      const { windowId, bounds } = await session.send(
        'Browser.getWindowForTarget',
      );
      if (bounds.windowState === 'minimized') {
        await session.send('Browser.setWindowBounds', {
          windowId,
          bounds: { windowState: 'normal' },
        });
      }
      await page.bringToFront();
    } finally {
      await session.detach();
    }
  }
  return page.screenshot(options);
}
