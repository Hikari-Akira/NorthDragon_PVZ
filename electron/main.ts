import { app, BrowserWindow, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { loadSaveFromDir, writeSaveToDir } from './saveStore';
import type { SaveData } from '../src/shared/saveSchema';

function getSaveDir(): string {
  // Isolate dev and packaged userData save folders so testing never pollutes player progress.
  const folderName = app.isPackaged ? 'saves' : 'saves-dev';
  return path.join(app.getPath('userData'), folderName);
}

function createMainWindow(offscreenVerify = false): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    useContentSize: true,
    show: !offscreenVerify,
    minWidth: 960,
    minHeight: 540,
    title: '北地之龙 · OC 防线',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      offscreen: offscreenVerify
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

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function runVisualVerification(
  win: BrowserWindow,
  outDir: string
): Promise<boolean> {
  fs.mkdirSync(outDir, { recursive: true });
  const log = (msg: string) => {
    fs.appendFileSync(path.join(outDir, 'verify.log'), `${new Date().toISOString()} ${msg}\n`, 'utf-8');
  };
  log('start runVisualVerification');

  let latestFrame: Electron.NativeImage | null = null;
  win.webContents.setFrameRate(30);
  win.webContents.on('paint', (_event, _dirty, image) => {
    latestFrame = image;
  });

  const saveShot = async (filename: string) => {
    log(`before capture ${filename}`);
    await delay(450);
    const img = latestFrame ?? (await win.webContents.capturePage());
    fs.writeFileSync(path.join(outDir, filename), img.toPNG());
    log(`saved ${filename}`);
  };

  const toClientPoint = async (worldX: number, worldY: number) => {
    return win.webContents.executeJavaScript(`(() => {
      const c = document.getElementById('game-canvas');
      const r = c.getBoundingClientRect();
      return {
        x: Math.round(r.left + (${worldX} / 1600) * r.width),
        y: Math.round(r.top + (${worldY} / 900) * r.height)
      };
    })()`) as Promise<{ x: number; y: number }>;
  };

  const sendClick = async (x: number, y: number) => {
    win.webContents.sendInputEvent({ type: 'mouseMove', x, y });
    await delay(60);
    win.webContents.sendInputEvent({
      type: 'mouseDown',
      x,
      y,
      button: 'left',
      clickCount: 1
    });
    await delay(50);
    win.webContents.sendInputEvent({
      type: 'mouseUp',
      x,
      y,
      button: 'left',
      clickCount: 1
    });
    await delay(120);
  };

  const clickWorld = async (wx: number, wy: number) => {
    const pt = await toClientPoint(wx, wy);
    await sendClick(pt.x, pt.y);
  };

  // Wait for initial assets and first paint
  await delay(900);

  // 1. Main menu screenshot
  await saveShot('01-main-menu.png');

  // Enter battlefield
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-start-lawn').click()`
  );
  await delay(500);

  // 3. Multi-OC + clones showcase screenshot (default mode)
  await saveShot('03-multi-oc-and-clones.png');

  // 4. Card hover preview screenshot: select card 2 (demo_with_art, cost 100) and hover cell (2, 4)
  await clickWorld(148 + 2 * 87 + 40, 69);
  const cell24 = await toClientPoint(250 + 4.5 * 118, 160 + 2.5 * 132);
  win.webContents.sendInputEvent({
    type: 'mouseMove',
    x: cell24.x,
    y: cell24.y
  });
  await saveShot('04-card-hover-preview.png');

  // Cancel selection via right click
  win.webContents.sendInputEvent({
    type: 'mouseDown',
    x: cell24.x,
    y: cell24.y,
    button: 'right',
    clickCount: 1
  });
  win.webContents.sendInputEvent({
    type: 'mouseUp',
    x: cell24.x,
    y: cell24.y,
    button: 'right',
    clickCount: 1
  });
  await delay(150);

  // 2. Empty battlefield screenshot (no defenders, no clones, keep HUD & sweepers)
  await win.webContents.executeJavaScript(`(() => {
    document.getElementById('btn-toggle-scene').click();
  })()`);
  await saveShot('02-empty-battlefield.png');
  const emptyStatus = (await win.webContents.executeJavaScript(
    `document.getElementById('debug-coord').textContent`
  )) as string;

  // 6. Pause menu screenshot
  await clickWorld(1510, 42);
  await saveShot('06-pause-menu.png');

  // 5. OC Almanac screenshot
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-pause-almanac').click()`
  );
  await saveShot('05-almanac.png');
  await win.webContents.executeJavaScript(
    `document.querySelector('[data-close="modal-almanac"]').click()`
  );
  await delay(150);

  // Interactive multi-window-size grid accuracy & boundary test
  const checkSizes = [
    { w: 1280, h: 720, label: '1280x720' },
    { w: 1024, h: 640, label: '1024x640' }
  ];
  const sizeResults: Array<{
    label: string;
    deployedOk: boolean;
    removedOk: boolean;
    marginIgnoredOk: boolean;
    finalDebug: string;
  }> = [];

  const testCells = [
    [0, 0],
    [0, 8],
    [4, 0],
    [4, 8],
    [2, 4]
  ] as const;

  for (const sz of checkSizes) {
    win.setContentSize(sz.w, sz.h);
    await delay(300);

    await win.webContents.executeJavaScript(`(() => {
      document.getElementById('btn-reset-lawn').click();
    })()`);
    await delay(150);

    // Select card 0 (cost 50) & click outside canvas letterbox margin / blank sky above grid
    await clickWorld(188, 69);
    await sendClick(20, 4);
    await clickWorld(1100, 50);
    const afterMarginTxt = (await win.webContents.executeJavaScript(
      `document.getElementById('debug-coord').textContent`
    )) as string;
    const marginIgnoredOk =
      afterMarginTxt.includes('守方: 0') && afterMarginTxt.includes('资源: 150');

    // Clear selection via Escape before loop so each iteration cleanly selects card 0
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    await delay(80);

    // Deploy 3 x 50-cost units across tested corners + center
    const centerCell = testCells[4];
    const sampleSubset: readonly (readonly [number, number])[] =
      sz.label === '1280x720'
        ? [testCells[0], testCells[1], centerCell]
        : [testCells[2], testCells[3], centerCell];

    for (const cell of sampleSubset) {
      await clickWorld(188, 69);
      await clickWorld(
        250 + (cell[1] + 0.5) * 118,
        160 + (cell[0] + 0.5) * 132
      );
    }

    const afterDeployTxt = (await win.webContents.executeJavaScript(
      `document.getElementById('debug-coord').textContent`
    )) as string;
    const deployedCountOk =
      afterDeployTxt.includes('守方: 3') && afterDeployTxt.includes('资源: 0');

    // Verify shovel removal & 50% refund (+25) on last deployed cell
    await clickWorld(938, 68);
    await clickWorld(
      250 + (centerCell[1] + 0.5) * 118,
      160 + (centerCell[0] + 0.5) * 132
    );
    const afterShovelTxt = (await win.webContents.executeJavaScript(
      `document.getElementById('debug-coord').textContent`
    )) as string;
    const removedOk =
      afterShovelTxt.includes('守方: 2') && afterShovelTxt.includes('资源: 25');

    // Verify all 5 reference grid cells hit exact coordinates
    const cellChecks: boolean[] = [];
    for (const [r, c] of testCells) {
      await clickWorld(250 + (c + 0.5) * 118, 160 + (r + 0.5) * 132);
      const txt = (await win.webContents.executeJavaScript(
        `document.getElementById('debug-coord').textContent`
      )) as string;
      cellChecks.push(txt.includes(`[${r}, ${c}]`));
    }

    sizeResults.push({
      label: sz.label,
      deployedOk: deployedCountOk && cellChecks.every(Boolean),
      removedOk,
      marginIgnoredOk,
      finalDebug: afterShovelTxt
    });
  }

  const report = {
    emptyStatus,
    shots: [
      '01-main-menu.png',
      '02-empty-battlefield.png',
      '03-multi-oc-and-clones.png',
      '04-card-hover-preview.png',
      '05-almanac.png',
      '06-pause-menu.png'
    ],
    sizeResults
  };
  fs.writeFileSync(
    path.join(outDir, 'verification_report.json'),
    JSON.stringify(report, null, 2),
    'utf-8'
  );
  return (
    emptyStatus.includes('守方: 0') &&
    emptyStatus.includes('攻方: 0') &&
    sizeResults.every((s) => s.deployedOk && s.removedOk && s.marginIgnoredOk)
  );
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

  const captureArg = process.argv.find((arg) =>
    arg.startsWith('--verify-visuals=')
  );
  const win = createMainWindow(Boolean(captureArg));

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
              const courtyardImg = await loadImg('./assets/backgrounds/courtyard-ground.png');
              const menuImg = await loadImg('./assets/backgrounds/main-menu.png');
              const missingImg = await loadImg('./assets/ocs/not_found_placeholder.png');
              const runtime = await window.desktopBridge.getRuntimeInfo();
              const save = await window.desktopBridge.loadSave();
              const envText = document.querySelector('#env-badge')?.textContent || '';
              return { realImg, courtyardImg, menuImg, missingImg, runtime, saveStatus: save.status, envText };
            })()
          `);
          console.log('SMOKE_CHECK_RESULT:', JSON.stringify(report));
          const reportArg = process.argv.find((arg) =>
            arg.startsWith('--smoke-report=')
          );
          if (reportArg) {
            const reportPath = reportArg.slice('--smoke-report='.length);
            fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf-8');
          }
          const ok =
            report.realImg.ok &&
            report.realImg.w >= 128 &&
            report.courtyardImg.ok &&
            report.courtyardImg.w === 1600 &&
            report.menuImg.ok &&
            report.menuImg.w === 1600 &&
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
  } else if (captureArg) {
    const outDir = captureArg.slice('--verify-visuals='.length);
    win.webContents.once('did-finish-load', () => {
      void runVisualVerification(win, outDir)
        .then((ok) => app.exit(ok ? 0 : 1))
        .catch((err) => {
          fs.mkdirSync(outDir, { recursive: true });
          fs.appendFileSync(
            path.join(outDir, 'verify.log'),
            `ERROR: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`,
            'utf-8'
          );
          app.exit(1);
        });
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
