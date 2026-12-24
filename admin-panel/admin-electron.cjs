/**
 * Loopizz Pro - Standalone Electron Shell for Seller Admin Panel
 * Build separate exe via: npm run dist:admin
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { startAdminServer } = require('./admin-server.cjs');

let mainWindow = null;
let serverHandle = null;

function resolveIcon() {
  const candidates = [
    path.join(__dirname, '..', 'public', 'assets', 'aistudio', 'app-icon.ico'),
    path.join(__dirname, '..', 'public', 'assets', 'aistudio', 'app-icon-256.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

app.whenReady().then(async () => {
  const { server, url } = await startAdminServer({ port: 3099, autoOpen: false });
  serverHandle = server;

  const icon = resolveIcon();
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 820,
    minHeight: 600,
    title: 'Loopizz Pro — Admin Panel Penjual (Terpisah)',
    ...(icon ? { icon } : {}),
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.loadURL(url);
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (serverHandle) serverHandle.close();
  });
});

app.on('window-all-closed', () => {
  if (serverHandle) serverHandle.close();
  if (process.platform !== 'darwin') app.quit();
});
