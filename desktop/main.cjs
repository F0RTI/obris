const { app, BrowserWindow } = require('electron');
const path = require('node:path');

app.whenReady().then(async () => {
  const editor = new BrowserWindow({
    width: 1280,
    height: 850,
    title: 'Obris',
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  editor.on('page-title-updated', (event) => event.preventDefault());
  editor.webContents.on('will-navigate', (event) => event.preventDefault());
  editor.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  await editor.loadFile(path.join(__dirname, 'index.html'));
});

app.on('window-all-closed', () => app.quit());
