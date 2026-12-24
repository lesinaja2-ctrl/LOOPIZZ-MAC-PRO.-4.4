const { contextBridge, webUtils, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('loopizzDesktop', {
  isElectron: true,
  getFilePath: (file) => {
    try {
      if (webUtils && typeof webUtils.getPathForFile === 'function') {
        return webUtils.getPathForFile(file);
      }
      return file && file.path ? file.path : undefined;
    } catch {
      return undefined;
    }
  },
  saveFileDialog: (opts) => ipcRenderer.invoke('loopizz:save-file-dialog', opts || {}),
  selectFolderDialog: (opts) => ipcRenderer.invoke('loopizz:select-folder-dialog', opts || {}),
  sunoSaveDialog: (opts) => ipcRenderer.invoke('loopizz:suno-save-dialog', opts || {}),
  openFolder: (opts) => ipcRenderer.invoke('loopizz:open-folder', opts || {}),
});
