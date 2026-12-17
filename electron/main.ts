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
  const logPath = path.join(outDir, 'verify.log');
  fs.writeFileSync(logPath, '', 'utf-8');
  const log = (msg: string) => {
    fs.appendFileSync(logPath, `${new Date().toISOString()} ${msg}\n`, 'utf-8');
  };
  log('start runVisualVerification');

  let latestFrame: Electron.NativeImage | null = null;
  win.webContents.setFrameRate(30);
  win.webContents.on('paint', (_event, _dirty, image) => {
    latestFrame = image;
  });

  const saveShot = async (filename: string) => {
    log(`capture ${filename}`);
    await delay(420);
    const img = latestFrame ?? (await win.webContents.capturePage());
    fs.writeFileSync(path.join(outDir, filename), img.toPNG());
  };

  const toClientDipPoint = async (worldX: number, worldY: number) => {
    const zoom = win.webContents.getZoomFactor();
    const cssPt = (await win.webContents.executeJavaScript(`(() => {
      const c = document.getElementById('game-canvas');
      const r = c.getBoundingClientRect();
      return {
        x: r.left + (${worldX} / 1600) * r.width,
        y: r.top + (${worldY} / 900) * r.height
      };
    })()`)) as { x: number; y: number };
    return {
      x: Math.round(cssPt.x * zoom),
      y: Math.round(cssPt.y * zoom)
    };
  };

  const moveDip = async (x: number, y: number) => {
    win.webContents.sendInputEvent({ type: 'mouseMove', x, y });
    await delay(70);
  };

  const clickDip = async (x: number, y: number, button: 'left' | 'right' = 'left') => {
    await moveDip(x, y);
    win.webContents.sendInputEvent({
      type: 'mouseDown',
      x,
      y,
      button,
      clickCount: 1
    });
    await delay(50);
    win.webContents.sendInputEvent({
      type: 'mouseUp',
      x,
      y,
      button,
      clickCount: 1
    });
    await delay(110);
  };

  const moveWorld = async (wx: number, wy: number) => {
    const pt = await toClientDipPoint(wx, wy);
    await moveDip(pt.x, pt.y);
  };

  const clickWorld = async (wx: number, wy: number) => {
    const pt = await toClientDipPoint(wx, wy);
    await clickDip(pt.x, pt.y, 'left');
  };

  const readDebug = () =>
    win.webContents.executeJavaScript(
      `document.getElementById('debug-coord').textContent`
    ) as Promise<string>;

  await delay(900);

  // 1. Main menu screenshot & enter battlefield
  await saveShot('00-main-menu.png');
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-start-lawn').click()`
  );
  await delay(450);

  // 2. Normal showcase screenshot (no debug overlay)
  await saveShot('01-normal-showcase.png');

  // Switch to empty battlefield for seam overlay & interaction screenshots
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-toggle-scene').click()`
  );
  await delay(150);

  // 3. Empty battlefield clean screenshot
  await saveShot('02-empty-clean.png');

  // 4. Empty battlefield WITH F3 5x9 grid overlay for all 45 cell seam check
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-toggle-grid').click()`
  );
  await saveShot('03-empty-grid-overlay.png');
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-toggle-grid').click()`
  );

  // 5. Edge hover preview (select 50-cost amber card, hover (731, 490) near Row 3 Col 5 left edge)
  await clickWorld(188, 69);
  await moveWorld(731, 490);
  const edgeHoverDebug = await readDebug();
  await saveShot('04-edge-hover-preview.png');

  // 6. Same-point deploy at (731, 490) -> verify unit snaps onto [2, 4] and resource=100
  await clickWorld(731, 490);
  const samePointDeployDebug = await readDebug();
  await saveShot('05-same-point-deploy-731-490.png');

  // 7. Hover occupied [2, 4] with selected card -> blocked only, no ghost/cursor duplicate
  await clickWorld(188, 69);
  await moveWorld(781, 490);
  const occupiedHoverDebug = await readDebug();
  await saveShot('06-occupied-cell-blocked.png');

  // 8. Move outside 5x9 grid onto right road (1440, 490) -> restores held cursor icon
  await moveWorld(1440, 490);
  const outsideGridDebug = await readDebug();
  await saveShot('07-outside-grid-cursor.png');

  // Right-click cancel -> no ghost/cursor remains
  const outPt = await toClientDipPoint(1440, 490);
  await clickDip(outPt.x, outPt.y, 'right');
  const afterCancelDebug = await readDebug();

  // Multi-window-size & 125% zoom regression checks
  const configs = [
    { w: 1280, h: 720, zoom: 1.0, label: '1280x720@100%' },
    { w: 1024, h: 640, zoom: 1.0, label: '1024x640@100%' },
    { w: 1280, h: 800, zoom: 1.25, label: '1280x800@125%' }
  ];

  const tablePoints = [
    { x: 781, y: 438, expected: '[2, 4]' },
    { x: 781, y: 572, expected: '[3, 4]' },
    { x: 731, y: 490, expected: '[2, 4]' },
    { x: 781, y: 490, expected: '[2, 4]' }
  ] as const;

  // ±2 logical px cleanly clears integer CSS-pixel quantization at 125% page zoom (1 CSS px ≈ 1.56 logical px)
  const seamPairs = [
    { x: 366, y: 490, expected: '[2, 0]' },
    { x: 370, y: 490, expected: '[2, 1]' },
    { x: 720, y: 490, expected: '[2, 3]' },
    { x: 724, y: 490, expected: '[2, 4]' },
    { x: 1192, y: 490, expected: '[2, 7]' },
    { x: 1196, y: 490, expected: '[2, 8]' },
    { x: 781, y: 290, expected: '[0, 4]' },
    { x: 781, y: 294, expected: '[1, 4]' },
    { x: 781, y: 422, expected: '[1, 4]' },
    { x: 781, y: 426, expected: '[2, 4]' },
    { x: 781, y: 686, expected: '[3, 4]' },
    { x: 781, y: 690, expected: '[4, 4]' }
  ] as const;

  const cornersAndCenter = [
    [0, 0],
    [0, 8],
    [4, 0],
    [4, 8],
    [2, 4]
  ] as const;

  const matrixResults: Array<{
    label: string;
    reportedDpr: string;
    tableChecksOk: boolean;
    seamChecksOk: boolean;
    cornersDeployAndShovelOk: boolean;
    insufficientRuleOk: boolean;
    marginAndMenuSafeOk: boolean;
  }> = [];

  for (const cfg of configs) {
    win.setContentSize(cfg.w, cfg.h);
    win.webContents.setZoomFactor(cfg.zoom);
    await delay(350);

    await win.webContents.executeJavaScript(
      `document.getElementById('btn-reset-lawn').click()`
    );
    await delay(150);

    // A. Insufficient resource rule: 150 -> click 50 -> click 200 -> click empty (2,4) -> stays 150 & 0 units!
    await clickWorld(188, 69);
    await clickWorld(275, 69);
    await clickWorld(781, 490);
    const afterUnaffordable = await readDebug();
    const insufficientStep1 =
      afterUnaffordable.includes('资源: 150') &&
      afterUnaffordable.includes('守方: 0') &&
      afterUnaffordable.includes('选中: 无');

    // Re-select 50 -> deploy (781,490) -> 100 & 1 unit -> shovel -> 125 & 0 units
    await clickWorld(188, 69);
    await clickWorld(781, 490);
    const afterRedeploy = await readDebug();
    await clickWorld(938, 68);
    await clickWorld(781, 490);
    const afterShovelBack = await readDebug();
    const insufficientRuleOk =
      insufficientStep1 &&
      afterRedeploy.includes('资源: 100') &&
      afterRedeploy.includes('守方: 1') &&
      afterShovelBack.includes('资源: 125') &&
      afterShovelBack.includes('守方: 0');

    // Reset clean to 150 for margin + corner/seam checks
    await win.webContents.executeJavaScript(
      `document.getElementById('btn-reset-lawn').click()`
    );
    await delay(120);

    // B. Margin & Menu safety
    await clickWorld(188, 69);
    await clickDip(10, 4); // Outside canvas padding in letterboxed views
    await clickWorld(1100, 50); // Sky space above lawn
    await clickWorld(1510, 42); // Menu button -> opens pause modal
    const afterMenuTxt = await readDebug();
    const modalVisible = (await win.webContents.executeJavaScript(
      `!document.getElementById('modal-pause').classList.contains('hidden')`
    )) as boolean;
    await win.webContents.executeJavaScript(
      `document.getElementById('btn-resume-lawn').click()`
    );
    await delay(100);
    const marginAndMenuSafeOk =
      modalVisible &&
      afterMenuTxt.includes('资源: 150') &&
      afterMenuTxt.includes('守方: 0');

    // Cancel leftover selection before corner deployment checks
    const escPt = await toClientDipPoint(1100, 50);
    await clickDip(escPt.x, escPt.y, 'right');

    // C. Codex table coordinates & inner seam pairs
    let tableChecksOk = true;
    for (const tp of tablePoints) {
      await moveWorld(tp.x, tp.y);
      const txt = await readDebug();
      if (!txt.includes(tp.expected)) {
        tableChecksOk = false;
        log(`${cfg.label} failed table point (${tp.x},${tp.y}) got: ${txt}`);
      }
    }

    let seamChecksOk = true;
    for (const sp of seamPairs) {
      await moveWorld(sp.x, sp.y);
      const txt = await readDebug();
      if (!txt.includes(sp.expected)) {
        seamChecksOk = false;
        log(`${cfg.label} failed seam point (${sp.x},${sp.y}) got: ${txt}`);
      }
    }

    // D. Deploy & shovel at corners + center (deploy 3 at a time within 150 resource, then shovel back)
    let cornersOk = true;
    for (const [r, c] of cornersAndCenter) {
      const cx = 250 + (c + 0.5) * 118;
      const cy = 160 + (r + 0.5) * 132;
      await clickWorld(188, 69);
      await clickWorld(cx, cy);
      const deployedTxt = await readDebug();
      if (!deployedTxt.includes('守方: 1') || !deployedTxt.includes(`[${r}, ${c}]`)) {
        cornersOk = false;
        log(`${cfg.label} failed deploy at [${r},${c}] got: ${deployedTxt}`);
      }
      await clickWorld(938, 68);
      await clickWorld(cx, cy);
      const removedTxt = await readDebug();
      if (!removedTxt.includes('守方: 0')) {
        cornersOk = false;
        log(`${cfg.label} failed shovel at [${r},${c}] got: ${removedTxt}`);
      }
      // Reset resource to 150 for next corner
      await win.webContents.executeJavaScript(
        `document.getElementById('btn-reset-lawn').click()`
      );
      await delay(80);
    }

    const dprVal = (await win.webContents.executeJavaScript(
      `window.devicePixelRatio`
    )) as number;

    matrixResults.push({
      label: cfg.label,
      reportedDpr: dprVal.toFixed(2),
      tableChecksOk,
      seamChecksOk,
      cornersDeployAndShovelOk: cornersOk,
      insufficientRuleOk,
      marginAndMenuSafeOk
    });
  }

  const previewExclusivityOk =
    edgeHoverDebug.includes('网格: [2, 4]') &&
    edgeHoverDebug.includes('预览: grid-ghost') &&
    samePointDeployDebug.includes('守方: 1') &&
    samePointDeployDebug.includes('资源: 100') &&
    occupiedHoverDebug.includes('预览: grid-blocked') &&
    outsideGridDebug.includes('预览: cursor-held') &&
    afterCancelDebug.includes('预览: none');

  const report = {
    previewExclusivityOk,
    edgeHoverDebug,
    samePointDeployDebug,
    occupiedHoverDebug,
    outsideGridDebug,
    afterCancelDebug,
    matrixResults
  };
  fs.writeFileSync(
    path.join(outDir, 'verification_report.json'),
    JSON.stringify(report, null, 2),
    'utf-8'
  );

  return (
    previewExclusivityOk &&
    matrixResults.every(
      (m) =>
        m.tableChecksOk &&
        m.seamChecksOk &&
        m.cornersDeployAndShovelOk &&
        m.insufficientRuleOk &&
        m.marginAndMenuSafeOk
    )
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
