const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cameraFeed', {
  connect: (id, address) => ipcRenderer.invoke('camera:connect', id, address),
  disconnect: () => ipcRenderer.invoke('camera:disconnect'),
  onUpdate: (listener) => {
    const handler = (_event, update) => listener(update);
    ipcRenderer.on('camera:update', handler);
    return () => ipcRenderer.removeListener('camera:update', handler);
  },
});
