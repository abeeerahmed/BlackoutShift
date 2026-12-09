const path = require('node:path');
const { app, BrowserWindow, Menu } = require('electron');

const isSmokeTest = process.argv.includes('--smoke-test');

function createWindow() {
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 390,
    minHeight: 600,
    title: 'BLACKOUT SHIFT',
    backgroundColor: '#05070a',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../www/assets/icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      allowRunningInsecureContent: false,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  // Window-scoped F11 fullscreen toggle (does not hijack F11 in other OS apps)
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11' && !input.isAutoRepeat) {
      event.preventDefault();
      if (!win.isDestroyed()) {
        win.setFullScreen(!win.isFullScreen());
      }
    }
  });

  const consoleErrors = [];
  win.webContents.on('console-message', (details, legacyLevel, legacyMsg) => {
    const level = typeof details === 'object' && details !== null && 'level' in details ? details.level : legacyLevel;
    const msg = typeof details === 'object' && details !== null && 'message' in details ? details.message : legacyMsg;
    if (level >= 3 || level === 'error') consoleErrors.push(msg);
  });

  win.loadFile(path.join(__dirname, '../www/index.html'));

  win.webContents.once('did-finish-load', async () => {
    if (!isSmokeTest) return;
    try {
      const info = await win.webContents.executeJavaScript(`({
        title: document.title,
        hasCanvas: Boolean(document.getElementById('gameCanvas')),
        bodyBg: getComputedStyle(document.body).backgroundColor
      })`);
      console.log('ELECTRON_SMOKE_OK', JSON.stringify({ ...info, consoleErrors }));
      app.exit(consoleErrors.length > 0 ? 1 : 0);
    } catch (err) {
      console.error('ELECTRON_SMOKE_FAIL', err);
      app.exit(1);
    }
  });

  return win;
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
