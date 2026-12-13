import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import { loadSaveFromDir, writeSaveToDir } from './saveStore';
import type { SaveData } from '../src/shared/saveSchema';

function getSaveDir(): string {
  // Isolate dev and packaged userData save folders so testing never pollutes player progress.
  const folderName = app.isPackaged ? 'saves' : 'saves-dev';
  return path.join(app.getPath('userData'), folderName);
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 960,
    minHeight: 540,
    title: '北地之龙 · OC 同人防线 (Phase 0A)',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  const devServerUrl = process.env['ELECTRON_RENDERER_URL'];
  if (!app.isPackaged && devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  return win;
}

app.whenReady().then(() => {
  ipcMain.handle('app:get-runtime-info', () => ({
    isPackaged: app.isPackaged,
    saveDir: getSaveDir(),
    appVersion: app.getVersion()
  }));

  ipcMain.handle('save:load', () => loadSaveFromDir(getSaveDir()));

  ipcMain.handle('save:write', (_event, data: SaveData) =>
    writeSaveToDir(getSaveDir(), data)
  );

  const win = createMainWindow();

  if (process.argv.includes('--smoke-check')) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const report = await win.webContents.executeJavaScript(`
            (async () => {
              const loadImg = (src) => new Promise((res) => {
                const img = new Image();
                img.onload = () => res({ ok: true, w: img.naturalWidth, h: img.naturalHeight });
                img.onerror = () => res({ ok: false, w: 0, h: 0 });
                img.src = src;
              });
              const realImg = await loadImg('./assets/ocs/test_dragon.png');
              const missingImg = await loadImg('./assets/ocs/not_found_placeholder.png');
              const runtime = await window.desktopBridge.getRuntimeInfo();
              const save = await window.desktopBridge.loadSave();
              const envText = document.querySelector('#env-badge')?.textContent || '';
              return { realImg, missingImg, runtime, saveStatus: save.status, envText };
            })()
          `);
          console.log('SMOKE_CHECK_RESULT:', JSON.stringify(report));
          const reportArg = process.argv.find((arg) =>
            arg.startsWith('--smoke-report=')
          );
          if (reportArg) {
            const reportPath = reportArg.slice('--smoke-report='.length);
            const fs = await import('node:fs');
            fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf-8');
          }
          const ok =
            report.realImg.ok &&
            report.realImg.w === 128 &&
            !report.missingImg.ok &&
            Boolean(report.runtime) &&
            typeof report.saveStatus === 'string';
          app.exit(ok ? 0 : 1);
        } catch (err) {
          console.error('SMOKE_CHECK_ERROR:', err);
          app.exit(1);
        }
      }, 600);
    });
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
