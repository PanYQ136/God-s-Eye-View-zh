import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MACOS_CHROME,
  chromeExecutablePath,
  captureQaScreenshot,
} from '../scripts/qa-chrome.mjs';

test('gates keep macOS Chrome where it is installed', () => {
  assert.equal(
    chromeExecutablePath({
      env: {},
      exists: (p) => p === MACOS_CHROME,
      platform: 'darwin',
    }),
    MACOS_CHROME,
  );
});

test('gates fall back to Puppeteer’s browser without an installed Chrome', () => {
  assert.equal(
    chromeExecutablePath({ env: {}, exists: () => false, platform: 'linux' }),
    undefined,
  );
});

test('an explicit executable path wins', () => {
  assert.equal(
    chromeExecutablePath({
      env: { PUPPETEER_EXECUTABLE_PATH: 'C:\\Chrome\\chrome.exe' },
      exists: () => true,
      platform: 'win32',
    }),
    'C:\\Chrome\\chrome.exe',
  );
});

test('CHROME_PATH wins over PUPPETEER_EXECUTABLE_PATH and platform probes', () => {
  assert.equal(
    chromeExecutablePath({
      env: {
        CHROME_PATH: '/opt/chrome/chrome',
        PUPPETEER_EXECUTABLE_PATH: '/other/chrome',
      },
      exists: () => true,
      platform: 'linux',
    }),
    '/opt/chrome/chrome',
  );
});

test('a stale env path falls through to the platform probe', () => {
  assert.equal(
    chromeExecutablePath({
      env: { CHROME_PATH: '/gone/chrome' },
      exists: (p) => p === '/usr/bin/chromium',
      platform: 'linux',
    }),
    '/usr/bin/chromium',
  );
});

test('Windows and Linux probes find their installed Chrome', () => {
  assert.equal(
    chromeExecutablePath({
      env: {},
      exists: (p) => p.endsWith('chrome.exe'),
      platform: 'win32',
    }),
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  );
  assert.equal(
    chromeExecutablePath({
      env: {},
      exists: (p) => p === '/usr/bin/google-chrome-stable',
      platform: 'linux',
    }),
    '/usr/bin/google-chrome-stable',
  );
});

test('screenshots restore minimized test windows before capture and detach their session', async () => {
  const calls = [];
  const session = {
    send: async (method, params) => {
      calls.push([method, params]);
      return { windowId: 7, bounds: { windowState: 'minimized' } };
    },
    detach: async () => calls.push(['detach']),
  };
  const page = {
    createCDPSession: async () => session,
    bringToFront: async () => calls.push(['front']),
    screenshot: async (options) => {
      calls.push(['capture', options]);
      return 'pixels';
    },
  };
  assert.equal(
    await captureQaScreenshot(page, { path: 'proof.png' }),
    'pixels',
  );
  assert.deepEqual(
    calls.map((c) => c[0]),
    [
      'Browser.getWindowForTarget',
      'Browser.setWindowBounds',
      'front',
      'detach',
      'capture',
    ],
  );
  assert.deepEqual(calls[1][1], {
    windowId: 7,
    bounds: { windowState: 'normal' },
  });
});

test('headless capture does not manipulate a native window', async () => {
  const options = { path: 'proof.png' };
  const page = {
    screenshot: async (supplied) => {
      assert.equal(supplied, options);
      return 'pixels';
    },
  };
  assert.equal(
    await captureQaScreenshot(page, options, { headful: false }),
    'pixels',
  );
});
