import {
  BattleSession,
  DEFAULT_BATTLE_SEED
} from '@/app/battleSession';
import { loadBundledContent, type ContentBundle } from '@/content/registry';
import { BattleSound } from '@/render/battleSound';
import { CourtyardMusic } from '@/render/courtyardMusic';
import { FIXED_TICK_RATE } from '@/core/constants';
import {
  compileWaveSchedule,
  evaluateWaveProgress,
  type CompiledWaveSchedule,
  type WaveProgressState
} from '@/core/waveProgress';
import {
  PvzRenderer,
  type ClonePreviewUnit,
  type PlacedPreviewUnit
} from '@/render/pvzRenderer';
import {
  HUD_LAYOUT,
  clientToWorld,
  getCardSlotRect,
  getShovelSlot,
  pointInRect,
  resizeCanvasToLogicalViewport,
  worldToGrid,
  type GridCoord,
  type WorldPoint
} from '@/render/viewport';
import type { SaveLoadStatus } from '@/shared/ipc';
import { createDefaultSaveData, type SaveData } from '@/shared/saveSchema';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildAlmanacCardsHtml(content: ContentBundle): string {
  const level = content.levels[0]!;
  return content.ocs
    .filter(oc => !level.cards ||
      oc.defenderForms.some(form => level.cards?.includes(`${oc.id}:${form.formId}`)) ||
      level.waves.some(w => w.prototypeId === oc.clonePrototype?.prototypeId))
    .map((oc) => {
      const firstForm = oc.defenderForms[0];
      const archetypeLabel =
        firstForm?.archetype === 'producer'
          ? '产费'
          : firstForm?.archetype === 'blocker'
            ? '阻挡'
            : firstForm?.archetype === 'shooter'
              ? '射手'
              : '';

      const defenderStatsHtml = firstForm
        ? `<span class="pvz-stat-pill">守方 · ${archetypeLabel}</span>
           <span class="pvz-stat-pill">费用 ${firstForm.cost} GP</span>
           <span class="pvz-stat-pill">生命 ${firstForm.maxHp}</span>`
        : '';

      const cloneStatsHtml = oc.clonePrototype
        ? `<span class="pvz-stat-pill">攻方原型</span>
           <span class="pvz-stat-pill">耐久 ${oc.clonePrototype.baseHp}</span>
           <span class="pvz-stat-pill">移速 ${oc.clonePrototype.baseSpeed}</span>`
        : '';

      const initial = escapeHtml(oc.name.slice(0, 1));
      const safeColor = escapeHtml(oc.themeColor);
      const safeArt = escapeHtml(oc.artwork);

      return `
        <article class="pvz-almanac-card parchment-surface">
          ${oc.portrait ? `<img class="oc-portrait" src="${escapeHtml(oc.portrait)}" alt="${escapeHtml(oc.name)}原立绘" />` : ''}
          <div class="pvz-almanac-head">
            <div class="pvz-almanac-avatar" style="background:${safeColor}">
              <img src="${safeArt}" alt="${escapeHtml(oc.name)}" onload="if(this.nextElementSibling)this.nextElementSibling.style.display='none'" onerror="this.remove()" />
              <span>${initial}</span>
            </div>
            <div>
              <div class="pvz-almanac-name">${escapeHtml(oc.name)}</div>
              <div class="pvz-almanac-author">${escapeHtml(oc.author ?? '群友')}</div>
            </div>
          </div>
          <p class="pvz-almanac-desc">${escapeHtml(oc.description)}</p>
          <div class="pvz-almanac-stats">
            ${defenderStatsHtml}
            ${cloneStatsHtml}
          </div>
        </article>
      `;
    })
    .join('');
}

export async function mountGameApp(root: HTMLElement): Promise<void> {
  const content = loadBundledContent();
  const defaultLevel = content.levels[0];
  if (!defaultLevel) {
    throw new Error('未找到任何可用关卡配置');
  }
  const defaultLevelId = defaultLevel.id;

  const urlParams = new URLSearchParams(window.location.search);
  const startInShowcase = urlParams.get('scene') === 'showcase';

  root.innerHTML = `
    <div class="game-root">
      <div class="viewport-frame" id="stage-wrap">
        <canvas id="game-canvas"></canvas>
      </div>

      <!-- Non-blocking tactical pause banner aligned below the 5x9 lawn -->
      <div class="pvz-stage-overlay">
        <div class="pvz-stage-box">
          <div class="pvz-pause-banner wood-surface hidden" id="pause-banner">
            <span id="pause-banner-text">已暂停 · 可布阵与撤回</span>
            <button class="pvz-pause-resume-btn" id="btn-banner-resume" type="button">继续战斗</button>
          </div>
        </div>
      </div>

      <!-- Hand-painted Scene Main Menu -->
      <section class="pvz-menu-overlay${startInShowcase ? ' hidden' : ''}" id="menu-overlay">
        <div class="pvz-menu-canvas-box">
          <img
            class="pvz-menu-bg"
            src="./assets/backgrounds/main-menu.png"
            alt="北地庭院"
            onerror="this.style.display='none'"
          />
          <div class="pvz-menu-layout">
            <div class="pvz-title-crest wood-surface">
              <h1>北地之龙 · OC 防线</h1>
              <span class="pvz-title-sub">潇洒的转转笔 同人衍生</span>
            </div>
            <div class="pvz-menu-signpost wood-surface">
              <button class="pvz-wood-btn primary" id="btn-start-lawn" type="button">庭院初巡</button>
              <button class="pvz-wood-btn parchment parchment-surface" id="btn-open-almanac" type="button">OC 图鉴</button>
              <button class="pvz-wood-btn parchment parchment-surface" id="btn-open-settings" type="button">选项设置</button>
            </div>
          </div>
        </div>
      </section>

      <!-- Almanac Modal -->
      <div class="pvz-modal-backdrop hidden" id="modal-almanac">
        <div class="pvz-wood-modal wood-surface">
          <div class="pvz-modal-header">
            <h2>群友 OC 图鉴</h2>
            <button class="pvz-close-btn" data-close="modal-almanac" type="button">关闭</button>
          </div>
          <div class="pvz-almanac-grid" id="almanac-grid">
            ${buildAlmanacCardsHtml(content)}
          </div>
        </div>
      </div>

      <!-- Pause / In-Game Menu Modal -->
      <div class="pvz-modal-backdrop hidden" id="modal-pause">
        <div class="pvz-wood-modal compact wood-surface">
          <div class="pvz-modal-header">
            <h2>游戏菜单</h2>
            <button class="pvz-close-btn" data-close="modal-pause" type="button">关闭</button>
          </div>
          <div class="pvz-menu-stack">
            <button class="pvz-wood-btn primary" id="btn-resume-lawn" type="button">返回庭院</button>
            <button class="pvz-wood-btn parchment parchment-surface small" id="btn-reset-lawn" type="button">重新开始</button>
            <button class="pvz-wood-btn parchment parchment-surface small" id="btn-pause-almanac" type="button">查看 OC 图鉴</button>
            <button class="pvz-wood-btn parchment parchment-surface small" id="btn-pause-settings" type="button">选项设置</button>
            <button class="pvz-wood-btn parchment parchment-surface small" id="btn-back-title" type="button">返回主界面</button>
          </div>
        </div>
      </div>

      <!-- Settings Modal -->
      <div class="pvz-modal-backdrop hidden" id="modal-settings">
        <div class="pvz-wood-modal compact wood-surface">
          <div class="pvz-modal-header">
            <h2>选项设置</h2>
            <button class="pvz-close-btn" data-close="modal-settings" type="button">关闭</button>
          </div>
          <p id="settings-note" class="pvz-result-note hidden" role="status"></p>
          <div class="pvz-menu-stack">
            <div class="pvz-setting-row parchment-surface">
              <span>默认战斗倍速</span>
              <button class="pvz-wood-btn parchment parchment-surface small" id="btn-setting-speed" type="button">1x</button>
            </div>
            <div class="pvz-setting-row parchment-surface">
              <span>音效静音</span>
              <button class="pvz-wood-btn parchment parchment-surface small" id="btn-setting-mute" type="button">关闭</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Battle Result Modal (Victory / Defeat) -->
      <div class="pvz-modal-backdrop hidden" id="modal-result">
        <div class="pvz-wood-modal compact wood-surface">
          <div class="result-crest">
            <img src="${escapeHtml(content.defenderCardById.get(defaultLevel.cards?.[0] ?? '')?.oc.artwork ?? '')}" alt="" />
            <div>
              <h2 id="result-title">防线大捷</h2>
              <div id="result-verdict"></div>
            </div>
          </div>
          <div class="pvz-result-summary">
            <div class="pvz-result-stat parchment-surface">
              <span class="pvz-result-stat-label">游戏耗时</span>
              <span class="pvz-result-stat-val" id="result-time">0 秒</span>
            </div>
            <div class="pvz-result-stat parchment-surface">
              <span class="pvz-result-stat-label">已击退</span>
              <span class="pvz-result-stat-val" id="result-spawns">0/0</span>
            </div>
            <div class="pvz-result-stat parchment-surface">
              <span class="pvz-result-stat-label">剩余金币</span>
              <span class="pvz-result-stat-val" id="result-resource">0</span>
            </div>
            <div class="pvz-result-stat parchment-surface">
              <span class="pvz-result-stat-label">剩余守卫</span>
              <span class="pvz-result-stat-val" id="result-guards">0/5</span>
            </div>
          </div>
          <p class="pvz-result-note hidden" id="result-note"></p>
          <div class="pvz-menu-stack">
            <button class="pvz-wood-btn primary" id="btn-result-restart" type="button">再来一局</button>
            <button class="pvz-wood-btn parchment parchment-surface small" id="btn-result-title" type="button">返回主界面</button>
          </div>
        </div>
      </div>

      <!-- Hidden Developer Debug Drawer (F3) -->
      <aside class="debug-drawer hidden" id="debug-drawer">
        <div id="env-badge">运行环境检测中...</div>
        <div id="save-status">存档状态: 读取中...</div>
        <div id="debug-coord">逻辑坐标: (--) | 网格: [--]</div>
        <div class="debug-drawer-actions">
          <button id="btn-toggle-scene" type="button">切换模式: 实战 / 同屏预览</button>
          <button id="btn-regression" type="button">五路回归测试</button>
          <button id="btn-toggle-grid" type="button">网格叠线: 关</button>
          <button id="btn-save-test" type="button">写入测试存档</button>
          <button id="btn-load-test" type="button">读取存档验证</button>
          <button id="btn-close-debug" type="button">隐藏 (F3)</button>
        </div>
      </aside>
    </div>
  `;

  root.querySelectorAll<HTMLElement>('.wood-surface').forEach((el) => {
    el.style.backgroundImage = "url('./assets/ui/wood_panel_tile.png')";
    el.style.backgroundRepeat = 'repeat';
  });
  root.querySelectorAll<HTMLElement>('.parchment-surface').forEach((el) => {
    el.style.backgroundImage = "url('./assets/ui/parchment_tile.png')";
    el.style.backgroundRepeat = 'repeat';
  });

  const stageWrap = root.querySelector<HTMLElement>('#stage-wrap');
  const canvas = root.querySelector<HTMLCanvasElement>('#game-canvas');
  const pauseBanner = root.querySelector<HTMLElement>('#pause-banner');
  const pauseBannerText = root.querySelector<HTMLElement>('#pause-banner-text');
  const menuOverlay = root.querySelector<HTMLElement>('#menu-overlay');
  const modalAlmanac = root.querySelector<HTMLElement>('#modal-almanac');
  const modalPause = root.querySelector<HTMLElement>('#modal-pause');
  const modalSettings = root.querySelector<HTMLElement>('#modal-settings');
  const settingsNote = root.querySelector<HTMLElement>('#settings-note');
  const modalResult = root.querySelector<HTMLElement>('#modal-result');
  const resultTitle = root.querySelector<HTMLElement>('#result-title');
  const resultTime = root.querySelector<HTMLElement>('#result-time');
  const resultSpawns = root.querySelector<HTMLElement>('#result-spawns');
  const resultResource = root.querySelector<HTMLElement>('#result-resource');
  const resultGuards = root.querySelector<HTMLElement>('#result-guards');
  const resultNote = root.querySelector<HTMLElement>('#result-note');
  const debugDrawer = root.querySelector<HTMLElement>('#debug-drawer');

  const envBadge = root.querySelector<HTMLElement>('#env-badge');
  const saveStatusEl = root.querySelector<HTMLElement>('#save-status');
  const debugCoordEl = root.querySelector<HTMLElement>('#debug-coord');
  const btnSave = root.querySelector<HTMLButtonElement>('#btn-save-test');
  const btnLoad = root.querySelector<HTMLButtonElement>('#btn-load-test');
  const btnToggleScene = root.querySelector<HTMLButtonElement>('#btn-toggle-scene');
  const btnToggleGrid = root.querySelector<HTMLButtonElement>('#btn-toggle-grid');
  const btnSettingSpeed = root.querySelector<HTMLButtonElement>('#btn-setting-speed');
  const btnSettingMute = root.querySelector<HTMLButtonElement>('#btn-setting-mute');

  if (
    !stageWrap ||
    !canvas ||
    !pauseBanner ||
    !pauseBannerText ||
    !menuOverlay ||
    !modalAlmanac ||
    !modalPause ||
    !modalSettings ||
    !settingsNote ||
    !modalResult ||
    !resultTitle ||
    !resultTime ||
    !resultSpawns ||
    !resultResource ||
    !resultGuards ||
    !resultNote ||
    !debugDrawer ||
    !envBadge ||
    !saveStatusEl ||
    !debugCoordEl ||
    !btnSave ||
    !btnLoad ||
    !btnToggleScene ||
    !btnToggleGrid ||
    !btnSettingSpeed ||
    !btnSettingMute
  ) {
    throw new Error('初始化页面节点失败');
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法获取 Canvas 2D 上下文');
  }

  let currentSave: SaveData = createDefaultSaveData();
  let saveLoadStatus: SaveLoadStatus = 'fresh';
  let showDebugGrid = false;
  let reopenPauseAfterSubModal = false;

  const sound = new BattleSound();
  const music = new CourtyardMusic(() => sound.getOutput());
  const waveSchedules = new Map<string, CompiledWaveSchedule>();
  for (const lvl of content.levels) {
    waveSchedules.set(lvl.id, compileWaveSchedule(lvl));
  }
  const getWaveState = (snap: BattleSession['currentSnapshot']): WaveProgressState | undefined => {
    if (!snap) return undefined;
    const schedule = waveSchedules.get(snap.levelId);
    return schedule ? evaluateWaveProgress(schedule, snap.tick, snap.status) : undefined;
  };
  const enableSound = () => {
    if (!currentSave.settings.muted) sound.enable();
  };
  root.addEventListener('pointerdown', enableSound);
  root.addEventListener('keydown', enableSound);
  const session = new BattleSession(content, defaultLevelId);
  if (startInShowcase) {
    session.enterPreviewShowcase();
  }

  const isAnyBlockingModalOpen = () =>
    !menuOverlay.classList.contains('hidden') ||
    !modalAlmanac.classList.contains('hidden') ||
    !modalPause.classList.contains('hidden') ||
    !modalSettings.classList.contains('hidden') ||
    !modalResult.classList.contains('hidden');

  const syncPauseBanner = () => {
    const showBanner =
      session.isBattlePaused && !isAnyBlockingModalOpen();
    pauseBanner.classList.toggle('hidden', !showBanner);
    if (!showBanner) return;

    const isBlur = session.pauseReason === 'blur';
    pauseBanner.classList.toggle('blur-alert', isBlur);
    pauseBannerText.textContent = isBlur
      ? '窗口已失焦，已自动暂停（可布阵 / 撤回）'
      : '战术暂停中（可布阵 / 撤回）';
  };

  let dpr = resizeCanvasToLogicalViewport(canvas, stageWrap);
  let hoverWorld: WorldPoint | null = null;
  let hoverGrid: GridCoord | null = null;

  const clearHover = () => {
    hoverWorld = null;
    hoverGrid = null;
  };

  const refreshDebugLine = () => {
    const worldStr = hoverWorld
      ? `(${Math.round(hoverWorld.x)}, ${Math.round(hoverWorld.y)})`
      : '(--)';
    const gridStr = hoverGrid ? `[${hoverGrid.row}, ${hoverGrid.col}]` : '[--]';
    const previewStr = session.getCardPreviewMode(hoverWorld, hoverGrid);
    const snap = session.currentSnapshot;

    debugCoordEl.dataset.drops = JSON.stringify(snap?.drops.map(d => [d.x, d.y]) ?? []);
    if (session.mode === 'preview') {
      debugCoordEl.textContent = `DPR: ${dpr.toFixed(2)} | 逻辑坐标: ${worldStr} | 网格: ${gridStr} | 模式: preview | 预览: ${previewStr} | 选中: ${session.selectedCardId ?? '无'} | 铲子: ${session.shovelActive ? '开' : '关'} | 资源: ${session.previewState.resource} | 守方: ${session.previewState.placedUnits.length} | 攻方: ${session.previewClones.length}`;
      return;
    }

    if (!snap) {
      debugCoordEl.textContent = `DPR: ${dpr.toFixed(2)} | 逻辑坐标: ${worldStr} | 网格: ${gridStr} | 模式: title`;
      return;
    }

    debugCoordEl.textContent = `DPR: ${dpr.toFixed(2)} | 逻辑坐标: ${worldStr} | 网格: ${gridStr} | 模式: battle | 状态: ${snap.status}(${session.pauseReason}) | Tick: ${snap.tick} | 种子: ${session.seed} | 预览: ${previewStr} | 选中: ${session.selectedCardId ?? '无'} | 铲子: ${session.shovelActive ? '开' : '关'} | 资源: ${snap.resource} | 守方: ${snap.defenders.length} | 攻方: ${snap.clones.length} | 弹道: ${snap.projectiles.length} | 掉落: ${snap.drops.length} | 出场: ${snap.spawned}/${snap.totalSpawns} | 指令: ${session.lastCommandResult}`;
  };

  const syncSettingsUi = () => {
    root.querySelector('#btn-start-lawn')!.textContent = currentSave.clearedLevels.includes(defaultLevelId)
      ? '再战 · ' + defaultLevel.name : defaultLevel.name;
    btnSettingSpeed.textContent = `${currentSave.settings.defaultSpeed}x`;
    btnSettingMute.textContent = currentSave.settings.muted ? '开启' : '关闭';
    if (!session.isBattleActive) {
      session.setSpeed(currentSave.settings.defaultSpeed);
    }
  };

  const refreshSaveInfo = async () => {
    const bridge = window.desktopBridge;
    if (!bridge) {
      envBadge.textContent = '浏览器调试模式（无 Electron 存档桥接）';
      saveStatusEl.textContent = '存档状态: 仅桌面客户端支持 userData 持久化';
      btnSave.disabled = true;
      btnLoad.disabled = true;
      syncSettingsUi();
      return;
    }

    const info = await bridge.getRuntimeInfo();
    envBadge.textContent = info.isPackaged
      ? `Electron 打包态 v${info.appVersion}`
      : `Electron 开发态 v${info.appVersion}`;

    const loaded = await bridge.loadSave();
    currentSave = loaded.data;
    saveLoadStatus = loaded.status;
    const protectedSave = loaded.status === 'corrupted_fallback';
    btnSave.disabled = protectedSave;
    settingsNote.textContent = protectedSave
      ? '存档无法读取，已保留原文件。设置仅在本次运行中生效。'
      : '';
    settingsNote.classList.toggle('hidden', !protectedSave);
    saveStatusEl.textContent = `存档[${loaded.status}] 已通关: ${loaded.data.clearedLevels.length} | 目录: ${loaded.saveDir}`;
    syncSettingsUi();
  };

  const persistSave = async (next: SaveData) => {
    const previous = currentSave;
    currentSave = next;
    syncSettingsUi();
    const bridge = window.desktopBridge;
    if (!bridge || saveLoadStatus === 'corrupted_fallback') return false;
    const res = await bridge.writeSave(next).catch(() => ({
      ok: false, error: '无法连接存档服务'
    }));
    if (res.ok) {
      if (currentSave === next) await refreshSaveInfo();
      return true;
    }
    if (currentSave === next) {
      currentSave = previous;
      syncSettingsUi();
      settingsNote.textContent = '写入失败，已恢复上次设置。';
      settingsNote.classList.remove('hidden');
    }
    saveStatusEl.textContent = `存档写入失败: ${res.error ?? '未知错误'}`;
    return false;
  };

  const recordVictoryIfAllowed = async (levelId: string) => {
    if (saveLoadStatus === 'corrupted_fallback') {
      resultNote.textContent = '检测到异常存档文件，已按保护规则跳过自动覆盖。';
      resultNote.classList.remove('hidden');
      return;
    }
    const bridge = window.desktopBridge;
    if (!bridge) {
      resultNote.classList.add('hidden');
      return;
    }
    if (currentSave.clearedLevels.includes(levelId)) {
      resultNote.textContent = '该关卡已在通关记录中。';
      resultNote.classList.remove('hidden');
      return;
    }
    const ok = await persistSave({
      ...currentSave,
      clearedLevels: [...currentSave.clearedLevels, levelId]
    });
    if (ok) {
      resultNote.textContent = '已保存本关通关记录。';
    } else {
      resultNote.textContent = '通关记录写入失败，原进度未被覆盖。';
    }
    resultNote.classList.remove('hidden');
  };

  const showResultModal = (outcome: 'won' | 'lost') => {
    const snap = session.currentSnapshot;
    if (!snap) return;
    session.cancelSelection();
    clearHover();
    resultTitle.textContent = outcome === 'won' ? '防线大捷' : '防线失守';
    resultTime.textContent = `${(snap.tick / FIXED_TICK_RATE).toFixed(1)} 秒`;
    resultSpawns.textContent = `${snap.spawned - snap.clones.length}/${snap.totalSpawns}`;
    resultResource.textContent = `${snap.resource} GP`;
    const guardsLeft = snap.guardAvailable.filter(Boolean).length;
    modalResult.classList.toggle('lost', outcome === 'lost');
    const intact = guardsLeft === (session.activeLanes?.length ?? snap.guardAvailable.length);
    root.querySelector('#result-verdict')!.textContent = outcome === 'lost'
      ? '最后一道防线被突破了'
      : intact ? '全数击退，守卫未出动！' : '守卫救场，庭院守住了！';
    resultGuards.textContent = `${guardsLeft}/${session.activeLanes?.length ?? snap.guardAvailable.length}`;
    resultNote.classList.toggle('hidden', outcome !== 'lost');
    if (outcome === 'lost') {
      resultNote.textContent = snap.defenders.length
        ? '守卫只能出动一次。试试在同一行补一名射手，一起攻击。'
        : '开局就能放一名射手。把她放在草皮左端，再捡金币补上第二名。';
    }
    modalResult.classList.remove('hidden');
    syncPauseBanner();
    refreshDebugLine();

    if (outcome === 'won' && session.mode === 'battle' && snap.levelId !== 'regression_0b') {
      void recordVictoryIfAllowed(snap.levelId);
    }
  };

  const startFreshBattle = (levelId = session.levelId) => {
    music.stop();
    clearHover();
    reopenPauseAfterSubModal = false;
    modalPause.classList.add('hidden');
    modalAlmanac.classList.add('hidden');
    modalSettings.classList.add('hidden');
    modalResult.classList.add('hidden');
    menuOverlay.classList.add('hidden');
    session.startBattle(
      levelId,
      DEFAULT_BATTLE_SEED,
      currentSave.settings.defaultSpeed
    );
    syncPauseBanner();
    refreshDebugLine();
  };

  const backToTitle = () => {
    music.stop();
    reopenPauseAfterSubModal = false;
    modalPause.classList.add('hidden');
    modalAlmanac.classList.add('hidden');
    modalSettings.classList.add('hidden');
    modalResult.classList.add('hidden');
    session.cancelSelection();
    session.setPaused(true, 'menu');
    clearHover();
    menuOverlay.classList.remove('hidden');
    syncPauseBanner();
    refreshDebugLine();
  };

  const openPauseMenu = () => {
    if (session.mode === 'battle' && session.isBattleRunning) {
      session.setPaused(true, 'menu');
    }
    session.cancelSelection();
    clearHover();
    modalPause.classList.remove('hidden');
    syncPauseBanner();
    refreshDebugLine();
  };

  const resumeFromPauseMenu = () => {
    modalPause.classList.add('hidden');
    if (session.pauseReason === 'menu') {
      session.setPaused(false, 'none');
    }
    syncPauseBanner();
    refreshDebugLine();
  };

  const closeSubModal = (id: 'modal-almanac' | 'modal-settings') => {
    root.querySelector(`#${id}`)?.classList.add('hidden');
    if (reopenPauseAfterSubModal) {
      reopenPauseAfterSubModal = false;
      modalPause.classList.remove('hidden');
    }
    syncPauseBanner();
    refreshDebugLine();
  };

  await refreshSaveInfo();

  root.querySelector('#btn-regression')?.addEventListener('click', () => {
    startFreshBattle('regression_0b');
  });

  root.querySelector('#btn-start-lawn')?.addEventListener('click', () => {
    startFreshBattle(defaultLevelId);
  });
  root.querySelector('#btn-open-almanac')?.addEventListener('click', () => {
    reopenPauseAfterSubModal = false;
    modalAlmanac.classList.remove('hidden');
  });
  root.querySelector('#btn-open-settings')?.addEventListener('click', () => {
    reopenPauseAfterSubModal = false;
    modalSettings.classList.remove('hidden');
  });
  root.querySelector('#btn-close-debug')?.addEventListener('click', () => {
    debugDrawer.classList.add('hidden');
  });

  btnToggleScene.addEventListener('click', () => {
    if (session.mode === 'preview') {
      startFreshBattle();
    } else {
      music.stop();
      modalResult.classList.add('hidden');
      menuOverlay.classList.add('hidden');
      session.enterPreviewShowcase();
      syncPauseBanner();
      refreshDebugLine();
    }
  });

  btnToggleGrid.addEventListener('click', () => {
    showDebugGrid = !showDebugGrid;
    btnToggleGrid.textContent = `网格叠线: ${showDebugGrid ? '开' : '关'}`;
  });

  root.querySelector('#btn-banner-resume')?.addEventListener('click', () => {
    if (session.isBattlePaused) {
      session.setPaused(false, 'none');
      syncPauseBanner();
      refreshDebugLine();
    }
  });

  root.querySelector('#btn-resume-lawn')?.addEventListener('click', () => {
    resumeFromPauseMenu();
  });
  root.querySelector('#btn-reset-lawn')?.addEventListener('click', () => {
    startFreshBattle();
  });
  root.querySelector('#btn-pause-almanac')?.addEventListener('click', () => {
    reopenPauseAfterSubModal = true;
    modalPause.classList.add('hidden');
    modalAlmanac.classList.remove('hidden');
  });
  root.querySelector('#btn-pause-settings')?.addEventListener('click', () => {
    reopenPauseAfterSubModal = true;
    modalPause.classList.add('hidden');
    modalSettings.classList.remove('hidden');
  });
  root.querySelector('#btn-back-title')?.addEventListener('click', () => {
    backToTitle();
  });

  root.querySelector('#btn-result-restart')?.addEventListener('click', () => {
    startFreshBattle();
  });
  root.querySelector('#btn-result-title')?.addEventListener('click', () => {
    backToTitle();
  });

  root.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset['close'];
      if (targetId === 'modal-pause') {
        resumeFromPauseMenu();
      } else if (targetId === 'modal-almanac' || targetId === 'modal-settings') {
        closeSubModal(targetId);
      }
    });
  });

  btnSettingSpeed.addEventListener('click', () => {
    const nextSpeed: 1 | 2 = currentSave.settings.defaultSpeed === 1 ? 2 : 1;
    void persistSave({
      ...currentSave,
      settings: { ...currentSave.settings, defaultSpeed: nextSpeed }
    });
  });

  btnSettingMute.addEventListener('click', () => {
    const nextMuted = !currentSave.settings.muted;
    if (!nextMuted) sound.enable();
    void persistSave({
      ...currentSave,
      settings: { ...currentSave.settings, muted: nextMuted }
    });
  });

  btnSave.addEventListener('click', () => {
    const nextCleared = currentSave.clearedLevels.includes(defaultLevelId)
      ? currentSave.clearedLevels
      : [...currentSave.clearedLevels, defaultLevelId];
    void persistSave({
      ...currentSave,
      clearedLevels: nextCleared
    });
  });

  btnLoad.addEventListener('click', () => {
    void refreshSaveInfo();
  });

  const syncBattleMusic = (waveState?: WaveProgressState) => {
    const snap = session.currentSnapshot;
    music.sync({
      active:
        session.mode === 'battle' &&
        snap?.levelId === 'level_01_test' &&
        (snap.status === 'running' || snap.status === 'paused') &&
        menuOverlay.classList.contains('hidden'),
      paused: snap?.status === 'paused',
      muted: currentSave.settings.muted,
      finalWave: Boolean(waveState?.finalWaveStarted)
    });
  };

  window.addEventListener('blur', () => {
    if (session.handleWindowBlur()) {
      syncBattleMusic(getWaveState(session.currentSnapshot));
      syncPauseBanner();
      refreshDebugLine();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session.handleWindowBlur()) {
      syncBattleMusic(getWaveState(session.currentSnapshot));
      syncPauseBanner();
      refreshDebugLine();
    }
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.repeat && [' ', 'p', 'escape', 'f3'].includes(ev.key.toLowerCase())) {
      ev.preventDefault();
      return;
    }
    if (ev.key === 'F3') {
      ev.preventDefault();
      debugDrawer.classList.toggle('hidden');
      return;
    }
    if (ev.key === 'Escape') {
      if (!modalAlmanac.classList.contains('hidden')) {
        closeSubModal('modal-almanac');
      } else if (!modalSettings.classList.contains('hidden')) {
        closeSubModal('modal-settings');
      } else if (!modalPause.classList.contains('hidden')) {
        resumeFromPauseMenu();
      } else if (!isAnyBlockingModalOpen()) {
        session.cancelSelection();
        refreshDebugLine();
      }
      return;
    }
    if (
      (ev.key === ' ' || ev.key.toLowerCase() === 'p') &&
      session.mode === 'battle' &&
      !session.isBattleFinished &&
      !isAnyBlockingModalOpen()
    ) {
      ev.preventDefault();
      const willPause = !session.isBattlePaused;
      session.setPaused(willPause, willPause ? 'manual' : 'none');
      syncPauseBanner();
      refreshDebugLine();
    }
  });

  const updatePointer = (clientX: number, clientY: number) => {
    hoverWorld = clientToWorld(canvas, clientX, clientY);
    const cell = hoverWorld ? worldToGrid(hoverWorld) : null;
    hoverGrid = cell && session.activeLanes && !session.activeLanes.includes(cell.row) ? null : cell;
  };

  // Keep click-then-click intact. A press leaving the card starts a drag and
  // the ordinary canvas click on release uses the same deployment checks.
  let pressedSlot: number | null = null;
  canvas.addEventListener('mousedown', (ev) => {
    pressedSlot = null;
    if (ev.button !== 0 || isAnyBlockingModalOpen() || session.isBattleFinished) return;
    const point = clientToWorld(canvas, ev.clientX, ev.clientY);
    if (!point) return;
    const slot = session.cards.findIndex((_, i) => pointInRect(point, getCardSlotRect(i)));
    if (slot >= 0) pressedSlot = slot;
  });
  window.addEventListener('mouseup', () => { pressedSlot = null; });
  window.addEventListener('blur', () => { pressedSlot = null; });

  canvas.addEventListener('mousemove', (ev) => {
    if (isAnyBlockingModalOpen()) return;
    updatePointer(ev.clientX, ev.clientY);
    if (pressedSlot !== null && hoverWorld && ev.buttons === 1 &&
        !pointInRect(hoverWorld, getCardSlotRect(pressedSlot))) {
      const card = session.cards[pressedSlot];
      if (card && session.selectedCardId !== card.cardId) session.selectCard(card.cardId, performance.now());
      pressedSlot = null;
    }
    const pointer = hoverWorld;
    const cards = session.cards;
    const button = pointer && ([HUD_LAYOUT.menuButton, HUD_LAYOUT.speedButton, HUD_LAYOUT.pauseButton,
      getShovelSlot(cards.length)].some(rect => pointInRect(pointer, rect)) ||
      cards.some((_, i) => pointInRect(pointer, getCardSlotRect(i))));
    canvas.style.cursor = button ? 'pointer' : hoverGrid && (session.selectedCardId || session.shovelActive) ? 'crosshair' : 'default';
    if (hoverWorld && session.isBattleRunning) {
      session.collectAt(hoverWorld.x, hoverWorld.y);
    }
    refreshDebugLine();
  });

  canvas.addEventListener('mouseleave', () => {
    clearHover();
    refreshDebugLine();
  });

  canvas.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    if (isAnyBlockingModalOpen()) return;
    session.cancelSelection();
    refreshDebugLine();
  });

  canvas.addEventListener('click', (ev) => {
    if (isAnyBlockingModalOpen()) return;
    updatePointer(ev.clientX, ev.clientY);
    if (!hoverWorld) return;
    const nowMs = performance.now();

    if (pointInRect(hoverWorld, HUD_LAYOUT.menuButton)) {
      openPauseMenu();
      return;
    }
    if (pointInRect(hoverWorld, HUD_LAYOUT.pauseButton)) {
      if (session.mode === 'battle' && !session.isBattleFinished) {
        const willPause = !session.isBattlePaused;
        session.setPaused(willPause, willPause ? 'manual' : 'none');
        syncPauseBanner();
        refreshDebugLine();
      }
      return;
    }
    if (pointInRect(hoverWorld, HUD_LAYOUT.speedButton)) {
      session.toggleSpeed();
      refreshDebugLine();
      return;
    }

    if (pointInRect(hoverWorld, getShovelSlot(session.cards.length))) {
      session.toggleShovel();
      refreshDebugLine();
      return;
    }

    const cards = session.cards;
    for (let i = 0; i < HUD_LAYOUT.cardSlotCount; i++) {
      const card = cards[i];
      if (!card) continue;
      if (pointInRect(hoverWorld, getCardSlotRect(i))) {
        session.selectCard(card.cardId, nowMs);
        refreshDebugLine();
        return;
      }
    }

    if (session.isBattleRunning && session.collectAt(hoverWorld.x, hoverWorld.y) === 'ok') {
      refreshDebugLine();
      return;
    }

    if (hoverGrid && (session.shovelActive || session.selectedCardId)) {
      session.clickCell(hoverGrid.row, hoverGrid.col, nowMs);
      refreshDebugLine();
      return;
    }
  });

  const resizeObserver = new ResizeObserver(() => {
    dpr = resizeCanvasToLogicalViewport(canvas, stageWrap);
    refreshDebugLine();
  });
  resizeObserver.observe(stageWrap);

  const renderer = new PvzRenderer();
  const previewStartTime = performance.now();
  refreshDebugLine();

  const frame = (now: number) => {
    const { snapshot, justFinished, events } = session.advanceFrame(now);
    const activeLevel = snapshot ? content.levelById.get(snapshot.levelId) : undefined;
    const waveState = getWaveState(snapshot);
    sound.play(events, currentSave.settings.muted);
    syncBattleMusic(waveState);
    if (justFinished) {
      showResultModal(justFinished);
    }

    const feedback = session.getFeedbackPulse(now);
    const activeHoverWorld = isAnyBlockingModalOpen() ? null : hoverWorld;
    const activeHoverGrid = isAnyBlockingModalOpen() ? null : hoverGrid;

    if (session.mode === 'preview' || !snapshot) {
      const timeSec =
        ((now - previewStartTime) / 1000) * session.speedMultiplier;
      renderer.render(ctx, dpr, {
        timeSec,
        content,
        resource: session.previewState.resource,
        speedMultiplier: session.speedMultiplier,
        selectedCardId: session.selectedCardId,
        shovelActive: session.shovelActive,
        placedUnits: session.previewState.placedUnits,
        previewClones: session.previewClones,
        hoverWorld: activeHoverWorld,
        hoverGrid: activeHoverGrid,
        waveProgress: 0.34,
        levelName: defaultLevel.name,
        showDebugGrid,
        feedbackCardId: feedback.cardId,
        feedbackKind: feedback.kind,
        feedbackPulse: feedback.pulse
      });
    } else {
      const placedUnits: PlacedPreviewUnit[] = [];
      for (const def of snapshot.defenders) {
        const card = content.defenderCardById.get(def.cardId);
        if (!card) continue;
        placedUnits.push({
          unitId: def.id,
          nextActionTick: def.nextActionTick,
          row: def.row,
          col: def.col,
          card,
          hp: def.hp,
          maxHp: card.form.maxHp
        });
      }

      const liveClones: ClonePreviewUnit[] = [];
      for (const clone of snapshot.clones) {
        const protoEntry = content.clonePrototypeById.get(clone.prototypeId);
        if (!protoEntry) continue;
        const eq = clone.equipmentId
          ? content.equipmentById.get(clone.equipmentId)
          : undefined;
        liveClones.push({
          unitId: clone.id,
          row: clone.row,
          worldX: clone.x,
          prototypeEntry: protoEntry,
          ...(eq ? { equipment: eq } : {}),
          hp: clone.hp,
          maxHp: protoEntry.prototype.baseHp,
          ...(eq ? { armorHp: clone.armorHp, maxArmorHp: eq.armorHp } : {})
        });
      }

      const waveProgress = waveState?.ratio ?? 1;

      renderer.render(ctx, dpr, {
        firstCourtyard: snapshot.levelId === 'level_01_test',
        cleared: currentSave.clearedLevels.includes(snapshot.levelId),
        timeSec: snapshot.tick / FIXED_TICK_RATE,
        content,
        resource: snapshot.resource,
        speedMultiplier: session.speedMultiplier,
        selectedCardId: session.selectedCardId,
        shovelActive: session.shovelActive,
        placedUnits,
        previewClones: liveClones,
        hoverWorld: activeHoverWorld,
        hoverGrid: activeHoverGrid,
        waveProgress,
        ...(waveState ? { waveState } : {}),
        levelName: activeLevel!.name,
        cards: session.cards,
        activeLanes: session.activeLanes,
        nextSpawn: snapshot.nextSpawn,
        showDebugGrid,
        status: snapshot.status,
        cooldownTicks: snapshot.cooldownTicks,
        feedbackCardId: feedback.cardId,
        feedbackKind: feedback.kind,
        feedbackPulse: feedback.pulse,
        projectiles: snapshot.projectiles,
        drops: snapshot.drops,
        guardAvailable: snapshot.guardAvailable,
        spawnedCount: snapshot.spawned,
        totalSpawns: snapshot.totalSpawns,
        showWaveCount: true,
        battleTick: snapshot.tick,
        effects: session.effects
      });
    }

    refreshDebugLine();
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}
