import { app, BrowserWindow, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { loadSaveFromDir, writeSaveToDir } from './saveStore';
import type { SaveData } from '../src/shared/saveSchema';

let verificationSaveDir: string | undefined;

function getSaveDir(): string {
  if (verificationSaveDir) return verificationSaveDir;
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
  win.webContents.setAudioMuted(true);
  win.webContents.setFrameRate(30);
  win.webContents.on('paint', (_event, _dirty, image) => {
    latestFrame = image;
  });

  const saveShot = async (filename: string) => {
    log(`capture ${filename}`);
    await delay(420);
    const img = latestFrame ?? (await win.webContents.capturePage());
    const png = img.toPNG();
    fs.writeFileSync(path.join(outDir, filename), png);
    return png;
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

  // 1. Main menu screenshot & enter live empty battlefield
  const menuShot = await saveShot('00-main-menu.png');
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-open-almanac').click()`
  );
  await saveShot('00-oc-portrait.png');
  const portraitOk = await win.webContents.executeJavaScript(
    `document.querySelector('.pvz-almanac-name')?.textContent === '伊斯塔' &&
     document.querySelectorAll('.pvz-almanac-card').length === 1 &&
     document.querySelector('.oc-portrait')?.naturalWidth > 0 &&
     document.querySelector('.pvz-almanac-avatar img')?.naturalWidth > 0`
  );
  await win.webContents.executeJavaScript(
    `document.querySelector('[data-close="modal-almanac"]').click()`
  );
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-start-lawn').click()`
  );
  await delay(250);
  const battleStartDebug = await readDebug();
  const courtyardShot = await saveShot('01-battle-start-empty.png');
  await delay(1350);
  await saveShot('01-place-shooter.png');
  await delay(3000);
  const coinShot = await saveShot('01-first-gold.png');
  const firstCoinDebug = await readDebug();
  const openingOk = !courtyardShot.equals(menuShot) && !coinShot.equals(courtyardShot) &&
    firstCoinDebug.includes('掉落: 1') && firstCoinDebug.includes('资源: 100');
  log(`Opening frames updated: ${openingOk}; ${firstCoinDebug}`);

  // Preserve five-lane interaction coverage in the isolated F3 regression battle.
  await win.webContents.executeJavaScript(`document.getElementById('btn-regression').click()`);
  // 2. Tactical pause, exclusive selection, cooldown and double-shovel checks.
  await clickWorld(1243, 42); // HUD Pause button
  await delay(150);
  const pausedBeforeDebug = await readDebug();
  const pauseBannerVisible = (await win.webContents.executeJavaScript(
    `!document.getElementById('pause-banner').classList.contains('hidden')`
  )) as boolean;

  // Unaffordable 200 clears prior 50 selection
  await clickWorld(188, 69); // Amber (50)
  await clickWorld(275, 69); // Blocker (200) -> insufficient
  await clickWorld(731, 490);
  const pausedInsufficientDebug = await readDebug();

  // Edge hover preview at (731, 490) -> snapped [2, 4] ghost only
  await clickWorld(188, 69);
  await moveWorld(731, 490);
  const edgeHoverDebug = await readDebug();
  await saveShot('02-paused-edge-preview.png');

  // Same-point deploy while paused -> tick stays frozen, resource drops 150 -> 100
  await clickWorld(731, 490);
  const samePointDeployDebug = await readDebug();

  // Re-click cooling-down card clears selection and reports cooldown
  await clickWorld(362, 69); // Star (100)
  await clickWorld(188, 69); // Amber (50, on cooldown)
  const cooldownRejectDebug = await readDebug();

  // Occupied cell blocked preview with Star (100)
  await clickWorld(362, 69);
  await moveWorld(781, 490);
  const occupiedHoverDebug = await readDebug();

  // Outside grid cursor preview
  await moveWorld(1440, 490);
  const outsideGridDebug = await readDebug();

  // Right-click cancel -> zero residue
  const outPt = await toClientDipPoint(1440, 490);
  await clickDip(outPt.x, outPt.y, 'right');
  const afterCancelDebug = await readDebug();

  // Double shovel withdraw refunds 50% exactly once (100 -> 125 -> 125)
  await clickWorld(938, 68);
  await clickWorld(781, 490);
  const afterFirstShovelDebug = await readDebug();
  await clickWorld(938, 68);
  await clickWorld(781, 490);
  const afterSecondShovelDebug = await readDebug();
  const pausedAfterWaitDebug = await readDebug();

  // Closing a menu must restore a pre-existing tactical pause.
  await clickWorld(1510, 42);
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-resume-lawn').click()`
  );
  await delay(250);
  const afterMenuDebug = await readDebug();

  // Exercise defeat first, with no prior save in this verification run.
  await clickWorld(1510, 42);
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-back-title').click();
     document.getElementById('btn-start-lawn').click()`
  );
  await clickWorld(1376, 42);
  const lossDeadline = Date.now() + 90000;
  let defeatVisible = false;
  while (Date.now() < lossDeadline) {
    defeatVisible = await win.webContents.executeJavaScript(
      `!document.getElementById('modal-result').classList.contains('hidden')`
    );
    if (defeatVisible) break;
    await delay(250);
  }
  if (!defeatVisible) throw new Error('Empty battle failed to reach the result screen');
  await delay(1050);
  await saveShot('09-defeat-modal.png');
  const defeatDebug = await readDebug();
  const goldLabel = await win.webContents.executeJavaScript(
    `document.getElementById('result-resource').textContent`
  );
  const defeatHint = await win.webContents.executeJavaScript(
    `document.querySelector('#result-note:not(.hidden)')?.textContent`
  );
  const defeatTitle = await win.webContents.executeJavaScript(
    `document.getElementById('result-title').textContent`
  );
  const filesAfterDefeat = fs.readdirSync(getSaveDir());
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-result-restart').click()`
  );
  await delay(150);
  const filesAfterRestart = fs.readdirSync(getSaveDir());
  const defeatCleanOk = !!defeatHint?.includes('金币') &&
    goldLabel === '100 GP' && defeatDebug.includes('资源: 100') && defeatDebug.includes('状态: lost') && defeatTitle === '防线失守' &&
    filesAfterDefeat.length === 0 && filesAfterRestart.length === 0 &&
    (await readDebug()).includes('状态: running');

  // Full live level_01_test victory playback at 2x speed with blur auto-pause check
  await clickWorld(1376, 42); // Speed 2x
  const readTick = async () => {
    const txt = await readDebug();
    const match = /Tick:\s*(\d+)/.exec(txt);
    return match ? Number(match[1]) : -1;
  };

  const waitForTick = async (targetTick: number, maxWaitMs: number) => {
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
      const t = await readTick();
      if (t >= targetTick) return t;
      const positions = await win.webContents.executeJavaScript(
        `JSON.parse(document.getElementById('debug-coord').dataset.drops)`
      ) as [number, number][];
      for (const [x, y] of positions) await moveWorld(x, y);
      const modalOpen = (await win.webContents.executeJavaScript(
        `!document.getElementById('modal-result').classList.contains('hidden')`
      )) as boolean;
      if (modalOpen) return t;
      await delay(120);
    }
    return await readTick();
  };

  // Play the same one-lane fight as the player. Never inject money or units.
  const openingBalanceDebug = await readDebug();
  await clickWorld(188, 69);
  await clickWorld(309, 358);
  const lockedLaneDebug = await readDebug();
  await clickWorld(309, 490);
  const firstDeployDebug = await readDebug();
  await waitForTick(271, 10000);
  await saveShot('03-live-combat-early.png');

  // Test blur auto-pause and no auto-resume on focus
  await win.webContents.executeJavaScript(`window.dispatchEvent(new Event('blur'))`);
  await delay(160);
  const blurTickBefore = await readTick();
  const blurBannerText = (await win.webContents.executeJavaScript(
    `document.getElementById('pause-banner-text').textContent`
  )) as string;
  await saveShot('04-blur-auto-paused.png');
  await delay(600);
  const blurTickAfterWait = await readTick();
  await win.webContents.executeJavaScript(`window.dispatchEvent(new Event('focus'))`);
  await delay(300);
  const blurTickAfterFocus = await readTick();
  const blurPauseOk =
    blurBannerText.includes('失焦') &&
    blurTickBefore >= 0 &&
    blurTickBefore === blurTickAfterWait &&
    blurTickBefore === blurTickAfterFocus;

  // Resume manually via banner button
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-banner-resume').click()`
  );

  await waitForTick(655, 25000);
  const pickedUpDebug = await readDebug();
  const startCard = await toClientDipPoint(188, 69);
  const targetCell = await toClientDipPoint(427, 490);
  win.webContents.sendInputEvent({ type: 'mouseDown', ...startCard, button: 'left', clickCount: 1 });
  win.webContents.sendInputEvent({ type: 'mouseMove', ...targetCell, modifiers: ['leftbuttondown'] });
  await delay(100);
  win.webContents.sendInputEvent({ type: 'mouseUp', ...targetCell, button: 'left', clickCount: 1 });
  await delay(170);
  const secondDeployDebug = await readDebug();
  await waitForTick(1220, 18000);
  await saveShot('05-last-wave.png');
  await waitForTick(1490, 16000);
  await saveShot('05-live-combat-mid.png');
  const pickupsOk = openingBalanceDebug.includes('资源: 100') && pickedUpDebug.includes('资源: 100') &&
    lockedLaneDebug.includes('守方: 0') && lockedLaneDebug.includes('选中: oc_161:base') &&
    firstDeployDebug.includes('守方: 1') && firstDeployDebug.includes('资源: 0 ') &&
    secondDeployDebug.includes('守方: 2') && secondDeployDebug.includes('资源: 0 ');

  // Wait for victory modal
  const victoryDeadline = Date.now() + 35000;
  let victoryVisible = false;
  while (Date.now() < victoryDeadline) {
    victoryVisible = (await win.webContents.executeJavaScript(
      `!document.getElementById('modal-result').classList.contains('hidden')`
    )) as boolean;
    if (victoryVisible) break;
    await delay(200);
  }
  await delay(1150);
  const resultTitleText = (await win.webContents.executeJavaScript(
    `document.getElementById('result-title').textContent`
  )) as string;
  const resultSummaryText = (await win.webContents.executeJavaScript(
    `document.getElementById('result-time').textContent + ' | ' + document.getElementById('result-spawns').textContent`
  )) as string;
  await saveShot('06-victory-modal.png');

  // Verify restart clears state cleanly
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-result-restart').click()`
  );
  await delay(200);
  const afterRestartDebug = await readDebug();
  const restartCleanOk =
    afterRestartDebug.includes('模式: battle') &&
    afterRestartDebug.includes('守方: 0') &&
    afterRestartDebug.includes('攻方: 0') &&
    afterRestartDebug.includes('资源: 100') && afterRestartDebug.includes('出场: 0/5');

  // Verify F3 isolated showcase shows real artwork AND missing-art placeholder with name & HP bar
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-toggle-scene').click()`
  );
  await delay(350);
  await saveShot('07-f3-showcase-missing-art.png');

  // The five-lane test covers corner placements and cooldowns on a full deck.
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-regression').click()`
  );
  await delay(200);
  await clickWorld(1243, 42); // Pause for static grid overlay shot
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-toggle-grid').click()`
  );
  await saveShot('08-battle-grid-overlay.png');
  await win.webContents.executeJavaScript(
    `document.getElementById('btn-toggle-grid').click()`
  );

  // Verify saved clearedLevels on disk inside isolated userData
  const savedAfterWin = loadSaveFromDir(getSaveDir());
  const victorySavedOk =
    savedAfterWin.data.clearedLevels.includes('level_01_test');

  // Multi-window-size & 125% zoom regression checks inside live tactically paused battle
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

    const resetPaused = async () => {
      await win.webContents.executeJavaScript(
        `document.getElementById('btn-reset-lawn').click()`
      );
      await delay(100);
      await clickWorld(1243, 42); // Pause immediately at Tick 0
      await delay(80);
    };

    await resetPaused();

    // A. Insufficient resource rule: 150 -> click 50 -> click 200 -> click empty (2,4) -> stays 150 & 0 units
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

    await resetPaused();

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

    // Closing the menu preserves the manual pause from resetPaused().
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

    // D. Deploy & shovel at corners + center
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
      await resetPaused();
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

  const parseField = (txt: string, label: string) => {
    const match = new RegExp(`${label}:\\s*(\\d+)`).exec(txt);
    return match ? Number(match[1]) : -1;
  };
  const pausedTick = parseField(pausedBeforeDebug, 'Tick');
  const pausedResource = parseField(pausedBeforeDebug, '资源');
  const menuPauseOk = afterMenuDebug.includes('状态: paused(manual)') &&
    parseField(afterMenuDebug, 'Tick') === pausedTick;

  const pausedAndExclusivityOk =
    battleStartDebug.includes('模式: battle') &&
    battleStartDebug.includes('守方: 0') &&
    battleStartDebug.includes('出场: 0/5') &&
    pauseBannerVisible &&
    pausedTick >= 0 &&
    pausedBeforeDebug.includes('状态: paused(manual)') &&
    pausedInsufficientDebug.includes('选中: 无') &&
    parseField(pausedInsufficientDebug, '资源') === pausedResource &&
    edgeHoverDebug.includes('网格: [2, 4]') &&
    edgeHoverDebug.includes('预览: grid-ghost') &&
    samePointDeployDebug.includes('守方: 1') &&
    parseField(samePointDeployDebug, '资源') === pausedResource - 50 &&
    cooldownRejectDebug.includes('指令: cooldown') &&
    cooldownRejectDebug.includes('选中: 无') &&
    occupiedHoverDebug.includes('预览: grid-blocked') &&
    outsideGridDebug.includes('预览: cursor-held') &&
    afterCancelDebug.includes('预览: none') &&
    parseField(afterFirstShovelDebug, '资源') === pausedResource - 25 &&
    parseField(afterSecondShovelDebug, '资源') === pausedResource - 25 &&
    afterSecondShovelDebug.includes('指令: empty') &&
    parseField(pausedAfterWaitDebug, 'Tick') === pausedTick;

  const liveVictoryOk =
    victoryVisible && resultTitleText === '防线大捷' && victorySavedOk;

  const report = {
    menuPauseOk,
    defeatCleanOk,
    defeatDebug,
    goldLabel,
    defeatHint,
    openingOk,
    firstCoinDebug,
    filesAfterDefeat,
    filesAfterRestart,
    verificationSaveDir,
    pausedAndExclusivityOk,
    blurPauseOk,
    liveVictoryOk,
    victorySavedOk,
    restartCleanOk,
    resultTitleText,
    resultSummaryText,
    savedClearedLevels: savedAfterWin.data.clearedLevels,
    battleStartDebug,
    edgeHoverDebug,
    samePointDeployDebug,
    cooldownRejectDebug,
    occupiedHoverDebug,
    outsideGridDebug,
    afterCancelDebug,
    afterFirstShovelDebug,
    afterSecondShovelDebug,
    blurTickBefore,
    blurTickAfterWait,
    blurTickAfterFocus,
    pickedUpDebug,
    lockedLaneDebug,
    firstDeployDebug,
    secondDeployDebug,
    pickupsOk,
    portraitOk,
    afterRestartDebug,
    matrixResults
  };
  fs.writeFileSync(
    path.join(outDir, 'verification_report.json'),
    JSON.stringify(report, null, 2),
    'utf-8'
  );

  return (
    menuPauseOk &&
    openingOk &&
    portraitOk &&
    pickupsOk &&
    defeatCleanOk &&
    pausedAndExclusivityOk &&
    blurPauseOk &&
    liveVictoryOk &&
    restartCleanOk &&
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
  // A scripted victory must never unlock a level in the player's real save.
  if (captureArg && !process.argv.includes('--smoke-check')) {
    const outDir = captureArg.slice('--verify-visuals='.length);
    fs.mkdirSync(outDir, { recursive: true });
    verificationSaveDir = fs.mkdtempSync(path.join(outDir, 'test-saves-'));
  }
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
              const realImg = await loadImg('./assets/ocs/oc_161.png');
              const earthImg = await loadImg('./assets/backgrounds/courtyard-earth.png');
              const actionImg = await loadImg('./assets/ocs/oc_161_actions.png');
              const courtyardImg = await loadImg('./assets/backgrounds/courtyard-ground.png');
              const menuImg = await loadImg('./assets/backgrounds/main-menu.png');
              const missingImg = await loadImg('./assets/ocs/not_found_placeholder.png');
              const runtime = await window.desktopBridge.getRuntimeInfo();
              const save = await window.desktopBridge.loadSave();
              const envText = document.querySelector('#env-badge')?.textContent || '';
              return { realImg, earthImg, actionImg, courtyardImg, menuImg, missingImg, runtime, saveStatus: save.status, envText };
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
            report.earthImg.ok && report.actionImg.ok &&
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
