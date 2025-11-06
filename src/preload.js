const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  selectSourceFolder: () => ipcRenderer.invoke('select-source-folder'),
  selectOutputFolder: () => ipcRenderer.invoke('select-output-folder'),
  scanFolder: (folderPath) => ipcRenderer.invoke('scan-folder', folderPath),
  organizeFiles: (options) => ipcRenderer.invoke('organize-files', options),
  onOrganizeProgress: (callback) => {
    ipcRenderer.on('organize-progress', (event, data) => callback(data));
  }
});
