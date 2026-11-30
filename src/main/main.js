const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fsp = require('fs/promises');
const fs = require('fs');
const { spawn } = require('child_process');
const chokidar = require('chokidar');
const fileService = require('./fileService');

let mainWindow = null;
let activeChildProcess = null;
const watchedFiles = new Map(); // filePath -> chokidar.FSWatcher
const selfSavedAt = new Map(); // filePath -> timestamp

const SESSION_PATH = () => path.join(app.getPath('userData'), 'aetherpad-session.json');

const isSmokeTestMode = process.argv.includes('--smoke-test');
if (isSmokeTestMode) {
  app.setPath('userData', path.join(require('os').tmpdir(), 'aetherpad-smoke-userdata'));
}

const gotSingleInstanceLock = isSmokeTestMode ? true : app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

function getInitialFileArg(argv) {
  const args = argv.slice(app.isPackaged ? 1 : 2);
  for (const arg of args) {
    if (!arg.startsWith('-') && fs.existsSync(arg) && fs.statSync(arg).isFile()) {
      return path.resolve(arg);
    }
  }
  return null;
}

async function loadSessionFile() {
  try {
    const raw = await fsp.readFile(SESSION_PATH(), 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function saveSessionFile(data) {
  try {
    await fsp.mkdir(path.dirname(SESSION_PATH()), { recursive: true });
    await fsp.writeFile(SESSION_PATH(), JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

async function createWindow() {
  const session = await loadSessionFile();
  const bounds = session?.windowBounds || { width: 1420, height: 880 };

  const isSmokeTest = process.argv.includes('--smoke-test');

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 880,
    minHeight: 560,
    frame: false,
    backgroundColor: '#0b0e14',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });

  if (session?.isMaximized && !isSmokeTest) {
    mainWindow.maximize();
  }

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  if (isSmokeTest) {
    const errors = [];
    const smokeOutPath = path.join(require('os').tmpdir(), 'aetherpad-smoke.json');
    mainWindow.webContents.on('console-message', (event) => {
      const level = event.level;
      const message = event.message;
      if (level === 'error' || level >= 2) errors.push(`[renderer:${level}] ${message}`);
    });
    mainWindow.webContents.once('did-finish-load', async () => {
      setTimeout(async () => {
        try {
          const check = await mainWindow.webContents.executeJavaScript(`({
            hasAPI: Boolean(window.aetherAPI),
            hasTransforms: Boolean(window.AetherTransforms),
            hasMonaco: Boolean(window.monaco),
            tabCount: document.querySelectorAll('.tab-item').length,
            theme: document.documentElement.getAttribute('data-theme'),
          })`);
          fs.writeFileSync(smokeOutPath, JSON.stringify({ check, errors }, null, 2));
          app.exit(check.hasAPI && check.hasTransforms && check.hasMonaco && check.tabCount >= 1 && errors.length === 0 ? 0 : 1);
        } catch (err) {
          fs.writeFileSync(smokeOutPath, JSON.stringify({ error: err.message, errors }, null, 2));
          app.exit(1);
        }
      }, 2000);
    });
  }

  mainWindow.once('ready-to-show', () => {
    if (!isSmokeTest) {
      mainWindow.show();
    }
    const initialFile = getInitialFileArg(process.argv);
    if (initialFile) {
      mainWindow.webContents.send('app:open-file', initialFile);
    }
  });

  const emitWindowState = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send('window:state', {
      isMaximized: mainWindow.isMaximized(),
      isAlwaysOnTop: mainWindow.isAlwaysOnTop(),
    });
  };

  mainWindow.on('maximize', emitWindowState);
  mainWindow.on('unmaximize', emitWindowState);

  mainWindow.on('close', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const isMax = mainWindow.isMaximized();
    const currentBounds = isMax ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    const existing = (await loadSessionFile()) || {};
    await saveSessionFile({
      ...existing,
      windowBounds: currentBounds,
      isMaximized: isMax,
    });
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    for (const watcher of watchedFiles.values()) {
      watcher.close().catch(() => {});
    }
    watchedFiles.clear();
  });
}

app.on('second-instance', (_event, argv) => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    const fileArg = getInitialFileArg(argv);
    if (fileArg) {
      mainWindow.webContents.send('app:open-file', fileArg);
    }
  }
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (activeChildProcess) {
    activeChildProcess.kill();
    activeChildProcess = null;
  }
  if (process.platform !== 'darwin') app.quit();
});

// ---------------- IPC HANDLERS ----------------

ipcMain.handle('window:control', (_e, action) => {
  if (!mainWindow) return null;
  switch (action) {
    case 'minimize':
      mainWindow.minimize();
      break;
    case 'maximize':
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
      break;
    case 'close':
      mainWindow.close();
      break;
    case 'toggle-pin':
      mainWindow.setAlwaysOnTop(!mainWindow.isAlwaysOnTop());
      break;
    case 'devtools':
      mainWindow.webContents.toggleDevTools();
      break;
    default:
      break;
  }
  return {
    isMaximized: mainWindow.isMaximized(),
    isAlwaysOnTop: mainWindow.isAlwaysOnTop(),
  };
});

ipcMain.handle('window:get-state', () => {
  if (!mainWindow) return { isMaximized: false, isAlwaysOnTop: false };
  return {
    isMaximized: mainWindow.isMaximized(),
    isAlwaysOnTop: mainWindow.isAlwaysOnTop(),
  };
});

ipcMain.handle('dialog:open-files', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Open File(s)',
    properties: ['openFile', 'multiSelections'],
  });
  if (res.canceled) return [];
  const results = [];
  for (const fp of res.filePaths) {
    results.push(await fileService.readTextFile(fp));
  }
  return results;
});

ipcMain.handle('dialog:open-folder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Workspace Folder',
    properties: ['openDirectory'],
  });
  if (res.canceled || !res.filePaths.length) return null;
  const folderPath = res.filePaths[0];
  const tree = await fileService.readDirTree(folderPath);
  return { folderPath, name: path.basename(folderPath), tree };
});

ipcMain.handle('fs:read-file', async (_e, filePath, encoding) => {
  return fileService.readTextFile(filePath, encoding);
});

ipcMain.handle('fs:save-file', async (_e, filePath, content, encoding) => {
  selfSavedAt.set(filePath, Date.now());
  return fileService.writeTextFile(filePath, content, encoding);
});

ipcMain.handle('dialog:save-file', async (_e, defaultPath, content, encoding) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Save File As',
    defaultPath: defaultPath || 'untitled.txt',
  });
  if (res.canceled || !res.filePath) return null;
  selfSavedAt.set(res.filePath, Date.now());
  return fileService.writeTextFile(res.filePath, content, encoding);
});

ipcMain.handle('fs:read-dir-tree', async (_e, dirPath) => {
  return fileService.readDirTree(dirPath);
});

ipcMain.handle('fs:create-entry', async (_e, parentDir, name, isDirectory) => {
  const target = path.join(parentDir, name);
  if (isDirectory) {
    await fsp.mkdir(target, { recursive: true });
  } else {
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.writeFile(target, '', 'utf8');
  }
  return target;
});

ipcMain.handle('fs:rename-entry', async (_e, oldPath, newName) => {
  const newPath = path.join(path.dirname(oldPath), newName);
  await fsp.rename(oldPath, newPath);
  return newPath;
});

ipcMain.handle('fs:delete-entry', async (_e, targetPath) => {
  await shell.trashItem(targetPath);
  return true;
});

ipcMain.handle('fs:reveal', (_e, targetPath) => {
  shell.showItemInFolder(targetPath);
  return true;
});

ipcMain.handle('fs:search-in-folder', async (_e, options) => {
  return fileService.searchInFolder(options);
});

ipcMain.handle('fs:watch-file', (_e, filePath) => {
  if (!filePath || watchedFiles.has(filePath)) return true;
  const watcher = chokidar.watch(filePath, {
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 200, pollInterval: 50 },
  });
  watcher.on('change', () => {
    const lastSave = selfSavedAt.get(filePath) || 0;
    if (Date.now() - lastSave < 1500) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('fs:external-change', { filePath, event: 'change' });
    }
  });
  watcher.on('unlink', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('fs:external-change', { filePath, event: 'unlink' });
    }
  });
  watchedFiles.set(filePath, watcher);
  return true;
});

ipcMain.handle('fs:unwatch-file', async (_e, filePath) => {
  const watcher = watchedFiles.get(filePath);
  if (watcher) {
    await watcher.close();
    watchedFiles.delete(filePath);
  }
  return true;
});

ipcMain.handle('session:load', async () => loadSessionFile());

ipcMain.handle('session:save', async (_e, sessionData) => {
  const existing = (await loadSessionFile()) || {};
  return saveSessionFile({
    ...existing,
    ...sessionData,
    windowBounds: existing.windowBounds,
    isMaximized: existing.isMaximized,
  });
});

ipcMain.handle('export:html', async (_e, defaultName, htmlContent) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Export to HTML',
    defaultPath: `${defaultName || 'document'}.html`,
    filters: [{ name: 'HTML Document', extensions: ['html'] }],
  });
  if (res.canceled || !res.filePath) return null;
  await fsp.writeFile(res.filePath, htmlContent, 'utf8');
  return res.filePath;
});

ipcMain.handle('export:pdf', async (_e, defaultName, htmlContent) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Export to PDF',
    defaultPath: `${defaultName || 'document'}.pdf`,
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });
  if (res.canceled || !res.filePath) return null;

  const printWin = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true },
  });
  await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
  const pdfBuffer = await printWin.webContents.printToPDF({
    printBackground: true,
    margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 },
  });
  await fsp.writeFile(res.filePath, pdfBuffer);
  printWin.close();
  return res.filePath;
});

ipcMain.handle('util:hashes', (_e, text) => fileService.computeHashes(text));

ipcMain.handle('app:info', () => ({
  name: 'AetherPad Pro',
  version: app.getVersion(),
  electron: process.versions.electron,
  node: process.versions.node,
  platform: process.platform,
  arch: process.arch,
}));

// ---------------- TERMINAL / SCRIPT RUNNER ----------------

function spawnShellCommand(command, cwd) {
  if (activeChildProcess) {
    activeChildProcess.kill();
    activeChildProcess = null;
  }

  const workingDir = cwd && fs.existsSync(cwd) ? cwd : process.cwd();
  const shellExe = process.platform === 'win32' ? 'powershell.exe' : '/bin/bash';
  const shellArgs = process.platform === 'win32' ? ['-NoProfile', '-Command', command] : ['-c', command];

  const child = spawn(shellExe, shellArgs, {
    cwd: workingDir,
    env: process.env,
  });
  activeChildProcess = child;

  child.stdout.on('data', (chunk) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('term:output', { type: 'stdout', text: chunk.toString() });
    }
  });

  child.stderr.on('data', (chunk) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('term:output', { type: 'stderr', text: chunk.toString() });
    }
  });

  child.on('close', (code) => {
    if (activeChildProcess === child) activeChildProcess = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('term:exit', code ?? 0);
    }
  });

  child.on('error', (err) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('term:output', { type: 'stderr', text: `${err.message}\n` });
      mainWindow.webContents.send('term:exit', 1);
    }
  });

  return true;
}

ipcMain.handle('term:run', (_e, command, cwd) => {
  return spawnShellCommand(command, cwd);
});

ipcMain.handle('term:run-file', (_e, filePath, cwd) => {
  if (!filePath) return false;
  const ext = path.extname(filePath).toLowerCase();
  const quoted = `"${filePath}"`;
  const runners = {
    '.js': `node ${quoted}`,
    '.mjs': `node ${quoted}`,
    '.cjs': `node ${quoted}`,
    '.py': `python ${quoted}`,
    '.ps1': `& ${quoted}`,
    '.bat': `cmd /c ${quoted}`,
    '.cmd': `cmd /c ${quoted}`,
    '.sh': `bash ${quoted}`,
    '.rb': `ruby ${quoted}`,
    '.php': `php ${quoted}`,
    '.go': `go run ${quoted}`,
  };
  const cmd = runners[ext];
  if (!cmd) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('term:output', {
        type: 'stderr',
        text: `No direct runner configured for ${ext || 'this file type'}.\n`,
      });
      mainWindow.webContents.send('term:exit', 1);
    }
    return false;
  }
  return spawnShellCommand(cmd, cwd || path.dirname(filePath));
});

ipcMain.handle('term:kill', () => {
  if (activeChildProcess) {
    activeChildProcess.kill();
    activeChildProcess = null;
    return true;
  }
  return false;
});
