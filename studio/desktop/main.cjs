const { app, BrowserWindow, ipcMain } = require('electron');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { cameraUrl, openCamera } = require('./camera.cjs');

const workspacePage = join(__dirname, '..', 'dist', 'index.html');
const workspaceUrl = pathToFileURL(workspacePage).href;

let mainWindow;
let stopCamera;
const stopFeed = () => {
  stopCamera?.();
  stopCamera = undefined;
};

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 760,
    minHeight: 660,
    title: 'PresenceLink Studio',
    backgroundColor: '#191714',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  mainWindow = window;
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  const isWorkspaceMedia = (contents, permission, details) =>
    contents === window.webContents && permission === 'media' &&
    details.isMainFrame && details.requestingUrl === workspaceUrl;
  window.webContents.session.setPermissionRequestHandler((contents, permission, callback, details) => {
    callback(isWorkspaceMedia(contents, permission, details) &&
      details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'video');
  });
  window.webContents.session.setPermissionCheckHandler((contents, permission, _origin, details) =>
    isWorkspaceMedia(contents, permission, details) && details.mediaType === 'video');
  window.on('closed', () => {
    stopFeed();
    mainWindow = undefined;
  });
  window.loadFile(workspacePage);
}

function isMainFrame(event) {
  return event.sender === mainWindow?.webContents && event.senderFrame === event.sender.mainFrame;
}

ipcMain.handle('camera:connect', (event, id, address) => {
  if (!isMainFrame(event) || !Number.isSafeInteger(id)) throw new Error('Invalid camera request.');
  stopFeed();
  const url = cameraUrl(address);
  const send = (data) => {
    if (!event.sender.isDestroyed()) event.sender.send('camera:update', { id, ...data });
  };
  stopCamera = openCamera(url, {
    onFrame: (frame) => send({ frame: new Uint8Array(frame) }),
    onError: (error) => send({ error }),
  });
});

ipcMain.handle('camera:disconnect', event => {
  if (isMainFrame(event)) stopFeed();
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (!mainWindow) createWindow();
  });
});
app.on('window-all-closed', () => app.quit());
