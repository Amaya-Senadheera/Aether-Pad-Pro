const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aetherAPI', {
  // Window controls
  windowControl: (action) => ipcRenderer.invoke('window:control', action),
  getWindowState: () => ipcRenderer.invoke('window:get-state'),
  onWindowState: (cb) => {
    const listener = (_e, state) => cb(state);
    ipcRenderer.on('window:state', listener);
    return () => ipcRenderer.removeListener('window:state', listener);
  },

  // File dialogs & I/O
  openFilesDialog: () => ipcRenderer.invoke('dialog:open-files'),
  openFolderDialog: () => ipcRenderer.invoke('dialog:open-folder'),
  readFile: (filePath, encoding = 'utf8') => ipcRenderer.invoke('fs:read-file', filePath, encoding),
  saveFile: (filePath, content, encoding = 'utf8') => ipcRenderer.invoke('fs:save-file', filePath, content, encoding),
  saveFileDialog: (defaultPath, content, encoding = 'utf8') =>
    ipcRenderer.invoke('dialog:save-file', defaultPath, content, encoding),
  readDirTree: (dirPath) => ipcRenderer.invoke('fs:read-dir-tree', dirPath),
  createEntry: (parentDir, name, isDirectory) =>
    ipcRenderer.invoke('fs:create-entry', parentDir, name, isDirectory),
  renameEntry: (oldPath, newName) => ipcRenderer.invoke('fs:rename-entry', oldPath, newName),
  deleteEntry: (targetPath) => ipcRenderer.invoke('fs:delete-entry', targetPath),
  revealInExplorer: (targetPath) => ipcRenderer.invoke('fs:reveal', targetPath),
  searchInFolder: (options) => ipcRenderer.invoke('fs:search-in-folder', options),

  // File watching
  watchFile: (filePath) => ipcRenderer.invoke('fs:watch-file', filePath),
  unwatchFile: (filePath) => ipcRenderer.invoke('fs:unwatch-file', filePath),
  onExternalFileChange: (cb) => {
    const listener = (_e, payload) => cb(payload);
    ipcRenderer.on('fs:external-change', listener);
    return () => ipcRenderer.removeListener('fs:external-change', listener);
  },

  // Open file via OS / CLI args
  onOpenExternalFile: (cb) => {
    const listener = (_e, filePath) => cb(filePath);
    ipcRenderer.on('app:open-file', listener);
    return () => ipcRenderer.removeListener('app:open-file', listener);
  },

  // Session & exports
  loadSession: () => ipcRenderer.invoke('session:load'),
  saveSession: (sessionData) => ipcRenderer.invoke('session:save', sessionData),
  exportHtml: (defaultName, htmlContent) => ipcRenderer.invoke('export:html', defaultName, htmlContent),
  exportPdf: (defaultName, htmlContent) => ipcRenderer.invoke('export:pdf', defaultName, htmlContent),

  // Crypto & utilities
  computeHashes: (text) => ipcRenderer.invoke('util:hashes', text),
  getAppInfo: () => ipcRenderer.invoke('app:info'),

  // Integrated terminal / command runner
  runCommand: (command, cwd) => ipcRenderer.invoke('term:run', command, cwd),
  runActiveFile: (filePath, cwd) => ipcRenderer.invoke('term:run-file', filePath, cwd),
  killProcess: () => ipcRenderer.invoke('term:kill'),
  onTerminalOutput: (cb) => {
    const listener = (_e, data) => cb(data);
    ipcRenderer.on('term:output', listener);
    return () => ipcRenderer.removeListener('term:output', listener);
  },
  onTerminalExit: (cb) => {
    const listener = (_e, code) => cb(code);
    ipcRenderer.on('term:exit', listener);
    return () => ipcRenderer.removeListener('term:exit', listener);
  },
});
