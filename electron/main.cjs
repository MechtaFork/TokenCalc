// Desktop shell of TokenCalc: the same web/ files in an Electron window.
//
// TC_TEST=1 - test mode: the window is never shown, cannot take focus and sits off screen;
// every permission request (camera, notifications...) is refused. Tests drive it through Playwright
// without a single visible window on the user's screen.
'use strict';
const { app, BrowserWindow, Menu, screen, session, shell, protocol, net } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const WindowState = require('./window-state.cjs');

const TEST = process.env.TC_TEST === '1';
const SIZE = { width: 1320, height: 900, minWidth: 360, minHeight: 480 };
const WEB = path.join(__dirname, '..', 'web');
// The page is ES modules (and loads pdf.js, tokenizers with import()): from file:// Chromium refuses them, so the
// files are served from app://tokencalc/ - the same as from a local server in the browser version
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
function serveWeb() {
  protocol.handle('app', async (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.normalize(path.join(WEB, rel));
    if (!file.startsWith(WEB + path.sep)) return new Response('forbidden', { status: 403 });
    const res = await net.fetch(pathToFileURL(file).href);
    const headers = new Headers(res.headers);
    if (/\.m?js$/.test(file)) headers.set('Content-Type', 'text/javascript');
    return new Response(res.body, { status: res.status, headers });
  });
}
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
let win = null;

function createWindow() {
  const primary = screen.getPrimaryDisplay();
  const areas = [primary, ...screen.getAllDisplays().filter((d) => d.id !== primary.id)].map((d) => d.workArea);
  const placed = WindowState.restore(WindowState.load(stateFile()), areas, SIZE);
  win = new BrowserWindow({
    ...(TEST ? { x: -20000, y: -20000 } : placed.x !== undefined ? { x: placed.x, y: placed.y } : {}),
    width: placed.width,
    height: placed.height,
    minWidth: SIZE.minWidth,
    minHeight: SIZE.minHeight,
    title: 'TokenCalc',
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    backgroundColor: '#0f1a1c', // основа темы по умолчанию «MechtaFork тёмная» (П-698) - без вспышки до первой отрисовки
    show: false,
    focusable: !TEST,
    skipTaskbar: TEST,
    paintWhenInitiallyHidden: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.loadURL('app://tokencalc/index.html');
  if (!TEST) {
    if (placed.maximized) win.maximize();
    win.once('ready-to-show', () => win.show());
  }
  const remember = () => { if (win && !win.isDestroyed() && !win.isMinimized() && !win.isFullScreen() && !TEST) WindowState.save(stateFile(), WindowState.capture(win)); };
  for (const event of ['resized', 'moved', 'maximize', 'unmaximize']) win.on(event, remember);
  win.on('close', () => { if (win && !TEST && !win.isFullScreen()) WindowState.save(stateFile(), WindowState.capture(win)); });
  win.on('closed', () => { win = null; });
  // F11 - full screen; links (GitHub, model sites) open in the system browser, never inside the app;
  // the page itself cannot be navigated away
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { e.preventDefault(); win.setFullScreen(!win.isFullScreen()); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!TEST && /^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    e.preventDefault();
    if (!TEST && /^https:\/\//.test(url)) shell.openExternal(url);
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  Menu.setApplicationMenu(null);
  app.on('second-instance', () => {
    if (!win || TEST) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    // The calculator needs one permission: writing the comparison table to the clipboard ("Copy").
    // Camera, notifications, reading the clipboard and the rest are refused (pasting with Ctrl+V needs none).
    session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'clipboard-sanitized-write'));
    serveWeb();
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
