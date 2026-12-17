import { loadBundledContent, type ContentBundle } from '@/content/registry';
import {
  clickCellInPreview,
  selectCardInPreview,
  type PreviewSessionState
} from '@/app/previewState';
import {
  PvzRenderer,
  type ClonePreviewUnit,
  type PlacedPreviewUnit
} from '@/render/pvzRenderer';
import {
  HUD_LAYOUT,
  clientToWorld,
  getCardSlotRect,
  pointInRect,
  resizeCanvasToLogicalViewport,
  resolveCardPreviewMode,
  worldToGrid,
  type GridCoord,
  type WorldPoint
} from '@/render/viewport';
import { createDefaultSaveData, type SaveData } from '@/shared/saveSchema';

export type PreviewSceneMode = 'showcase' | 'empty';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildAlmanacCardsHtml(content: ContentBundle): string {
  return content.ocs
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
           <span class="pvz-stat-pill">费用 ${firstForm.cost}</span>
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
          <div class="pvz-almanac-head">
            <div class="pvz-almanac-avatar" style="background:${safeColor}">
              <img src="${safeArt}" alt="${escapeHtml(oc.name)}" onload="if(this.nextElementSibling)this.nextElementSibling.style.display='none'" onerror="this.remove()" />
              <span>${initial}</span>
            </div>
            <div>
              <div class="pvz-almanac-name">${escapeHtml(oc.name)}</div>
              <div class="pvz-almanac-author">作者：${escapeHtml(oc.author ?? '群友')}</div>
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

function createShowcaseDefenders(content: ContentBundle): PlacedPreviewUnit[] {
  const units: PlacedPreviewUnit[] = [];
  const producer = content.defenderCardById.get('amber_sprout:base');
  const shooter = content.defenderCardById.get('demo_with_art:base');
  const missing = content.defenderCardById.get('demo_missing_art:base');

  if (producer) units.push({ row: 1, col: 1, card: producer });
  if (shooter) units.push({ row: 2, col: 3, card: shooter });
  if (missing) units.push({ row: 3, col: 0, card: missing });
  return units;
}

function createShowcaseClones(content: ContentBundle): ClonePreviewUnit[] {
  const clones: ClonePreviewUnit[] = [];
  const scoutProto = content.clonePrototypeById.get('clone_scout_raider');
  const northProto = content.clonePrototypeById.get('clone_northfield_base');
  const helmEq = content.equipmentById.get('demo_helm');

  if (scoutProto) {
    clones.push({
      row: 1,
      worldX: 1180,
      prototypeEntry: scoutProto
    });
    clones.push({
      row: 3,
      worldX: 1410,
      prototypeEntry: scoutProto,
      ...(helmEq ? { equipment: helmEq } : {})
    });
  } else if (northProto) {
    clones.push({
      row: 2,
      worldX: 1380,
      prototypeEntry: northProto,
      ...(helmEq ? { equipment: helmEq } : {})
    });
  }
  return clones;
}

export async function mountGameApp(root: HTMLElement): Promise<void> {
  const content = loadBundledContent();
  const defaultLevel = content.levels[0];
  const initialResource = defaultLevel?.startingResource ?? 150;

  const urlParams = new URLSearchParams(window.location.search);
  let sceneMode: PreviewSceneMode =
    urlParams.get('scene') === 'empty' ? 'empty' : 'showcase';

  root.innerHTML = `
    <div class="game-root">
      <div class="viewport-frame" id="stage-wrap">
        <canvas id="game-canvas"></canvas>
      </div>

      <!-- Hand-painted Scene Main Menu -->
      <section class="pvz-menu-overlay" id="menu-overlay">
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
              <button class="pvz-wood-btn primary" id="btn-start-lawn" type="button">开始防线</button>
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
            <button class="pvz-close-btn" data-close="modal-pause" type="button">继续</button>
          </div>
          <div class="pvz-menu-stack">
            <button class="pvz-wood-btn primary" id="btn-resume-lawn" type="button">返回庭院</button>
            <button class="pvz-wood-btn parchment parchment-surface small" id="btn-reset-lawn" type="button">重置当前庭院</button>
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

      <!-- Hidden Developer Debug Drawer (F3) -->
      <aside class="debug-drawer hidden" id="debug-drawer">
        <div id="env-badge">运行环境检测中...</div>
        <div id="save-status">存档状态: 读取中...</div>
        <div id="debug-coord">逻辑坐标: (--) | 网格: [--] | 预览模式: ${sceneMode}</div>
        <div class="debug-drawer-actions">
          <button id="btn-toggle-scene" type="button">切换预览: 空场 / 同屏</button>
          <button id="btn-toggle-grid" type="button">网格叠线: 关</button>
          <button id="btn-save-test" type="button">写入测试存档</button>
          <button id="btn-load-test" type="button">读取存档验证</button>
          <button id="btn-close-debug" type="button">隐藏 (F3)</button>
        </div>
      </aside>
    </div>
  `;

  // Apply wood & parchment textures via relative DOM URL so packaged file:// resolves cleanly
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
  const menuOverlay = root.querySelector<HTMLElement>('#menu-overlay');
  const modalAlmanac = root.querySelector<HTMLElement>('#modal-almanac');
  const modalPause = root.querySelector<HTMLElement>('#modal-pause');
  const modalSettings = root.querySelector<HTMLElement>('#modal-settings');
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
    !menuOverlay ||
    !modalAlmanac ||
    !modalPause ||
    !modalSettings ||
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
  let speedMultiplier: 1 | 2 = 1;
  let showDebugGrid = false;
  let insufficientFlashUntilMs = 0;
  let session: PreviewSessionState = {
    resource: initialResource,
    selectedCardId: null,
    shovelActive: false,
    placedUnits: sceneMode === 'empty' ? [] : createShowcaseDefenders(content),
    insufficientCardId: null
  };
  let previewClones: ClonePreviewUnit[] =
    sceneMode === 'empty' ? [] : createShowcaseClones(content);

  const getCurrentPreviewMode = () => {
    const isOccupied = hoverGrid
      ? session.placedUnits.some(
          (u) => u.row === hoverGrid?.row && u.col === hoverGrid?.col
        )
      : false;
    return resolveCardPreviewMode({
      selectedCardId: session.selectedCardId,
      shovelActive: session.shovelActive,
      hoverWorld,
      hoverGrid,
      isOccupied
    });
  };

  const refreshDebugLine = () => {
    const worldStr = hoverWorld
      ? `(${Math.round(hoverWorld.x)}, ${Math.round(hoverWorld.y)})`
      : '(--)';
    const gridStr = hoverGrid ? `[${hoverGrid.row}, ${hoverGrid.col}]` : '[--]';
    const previewStr = getCurrentPreviewMode();
    debugCoordEl.textContent = `DPR: ${dpr.toFixed(2)} | 逻辑坐标: ${worldStr} | 网格: ${gridStr} | 模式: ${sceneMode} | 预览: ${previewStr} | 选中: ${session.selectedCardId ?? '无'} | 铲子: ${session.shovelActive ? '开' : '关'} | 资源: ${session.resource} | 守方: ${session.placedUnits.length} | 攻方: ${previewClones.length}`;
  };

  const applyScenePreset = (mode: PreviewSceneMode) => {
    sceneMode = mode;
    insufficientFlashUntilMs = 0;
    session = {
      resource: initialResource,
      selectedCardId: null,
      shovelActive: false,
      placedUnits: mode === 'empty' ? [] : createShowcaseDefenders(content),
      insufficientCardId: null
    };
    previewClones = mode === 'empty' ? [] : createShowcaseClones(content);
    refreshDebugLine();
  };

  const syncSettingsUi = () => {
    btnSettingSpeed.textContent = `${currentSave.settings.defaultSpeed}x`;
    btnSettingMute.textContent = currentSave.settings.muted ? '开启' : '关闭';
    speedMultiplier = currentSave.settings.defaultSpeed;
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
    saveStatusEl.textContent = `存档[${loaded.status}] 已通关: ${loaded.data.clearedLevels.length} | 目录: ${loaded.saveDir}`;
    syncSettingsUi();
  };

  const persistSave = async (next: SaveData) => {
    currentSave = next;
    syncSettingsUi();
    const bridge = window.desktopBridge;
    if (!bridge) return;
    const res = await bridge.writeSave(next);
    if (res.ok) {
      await refreshSaveInfo();
    } else {
      saveStatusEl.textContent = `存档写入失败: ${res.error ?? '未知错误'}`;
    }
  };

  await refreshSaveInfo();

  root.querySelector('#btn-start-lawn')?.addEventListener('click', () => {
    menuOverlay.classList.add('hidden');
  });
  root.querySelector('#btn-open-almanac')?.addEventListener('click', () => {
    modalAlmanac.classList.remove('hidden');
  });
  root.querySelector('#btn-open-settings')?.addEventListener('click', () => {
    modalSettings.classList.remove('hidden');
  });
  root.querySelector('#btn-close-debug')?.addEventListener('click', () => {
    debugDrawer.classList.add('hidden');
  });

  btnToggleScene.addEventListener('click', () => {
    applyScenePreset(sceneMode === 'empty' ? 'showcase' : 'empty');
  });

  btnToggleGrid.addEventListener('click', () => {
    showDebugGrid = !showDebugGrid;
    btnToggleGrid.textContent = `网格叠线: ${showDebugGrid ? '开' : '关'}`;
  });

  root.querySelector('#btn-resume-lawn')?.addEventListener('click', () => {
    modalPause.classList.add('hidden');
  });
  root.querySelector('#btn-reset-lawn')?.addEventListener('click', () => {
    applyScenePreset(sceneMode);
    modalPause.classList.add('hidden');
  });
  root.querySelector('#btn-pause-almanac')?.addEventListener('click', () => {
    modalPause.classList.add('hidden');
    modalAlmanac.classList.remove('hidden');
  });
  root.querySelector('#btn-pause-settings')?.addEventListener('click', () => {
    modalPause.classList.add('hidden');
    modalSettings.classList.remove('hidden');
  });
  root.querySelector('#btn-back-title')?.addEventListener('click', () => {
    modalPause.classList.add('hidden');
    menuOverlay.classList.remove('hidden');
    session = { ...session, selectedCardId: null, shovelActive: false };
    refreshDebugLine();
  });

  root.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset['close'];
      if (targetId) {
        root.querySelector(`#${targetId}`)?.classList.add('hidden');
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
    void persistSave({
      ...currentSave,
      settings: { ...currentSave.settings, muted: !currentSave.settings.muted }
    });
  });

  btnSave.addEventListener('click', () => {
    const nextCleared = currentSave.clearedLevels.includes('level_01_test')
      ? currentSave.clearedLevels
      : [...currentSave.clearedLevels, 'level_01_test'];
    void persistSave({
      ...currentSave,
      clearedLevels: nextCleared
    });
  });

  btnLoad.addEventListener('click', () => {
    void refreshSaveInfo();
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'F3') {
      ev.preventDefault();
      debugDrawer.classList.toggle('hidden');
    } else if (ev.key === 'Escape') {
      session = { ...session, selectedCardId: null, shovelActive: false };
      refreshDebugLine();
    }
  });

  let dpr = resizeCanvasToLogicalViewport(canvas, stageWrap);
  let hoverWorld: WorldPoint | null = null;
  let hoverGrid: GridCoord | null = null;
  refreshDebugLine();

  const updatePointer = (clientX: number, clientY: number) => {
    hoverWorld = clientToWorld(canvas, clientX, clientY);
    hoverGrid = hoverWorld ? worldToGrid(hoverWorld) : null;
    refreshDebugLine();
  };

  canvas.addEventListener('mousemove', (ev) => {
    updatePointer(ev.clientX, ev.clientY);
  });

  canvas.addEventListener('mouseleave', () => {
    hoverWorld = null;
    hoverGrid = null;
    refreshDebugLine();
  });

  canvas.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    session = { ...session, selectedCardId: null, shovelActive: false };
    refreshDebugLine();
  });

  canvas.addEventListener('click', (ev) => {
    updatePointer(ev.clientX, ev.clientY);
    if (!hoverWorld) return;

    if (pointInRect(hoverWorld, HUD_LAYOUT.menuButton)) {
      modalPause.classList.remove('hidden');
      return;
    }
    if (pointInRect(hoverWorld, HUD_LAYOUT.speedButton)) {
      speedMultiplier = speedMultiplier === 1 ? 2 : 1;
      return;
    }

    if (pointInRect(hoverWorld, HUD_LAYOUT.shovelSlot)) {
      session = {
        ...session,
        shovelActive: !session.shovelActive,
        selectedCardId: null
      };
      refreshDebugLine();
      return;
    }

    for (let i = 0; i < HUD_LAYOUT.cardSlotCount; i++) {
      const card = content.defenderCards[i];
      if (!card) continue;
      if (pointInRect(hoverWorld, getCardSlotRect(i))) {
        const nextSession = selectCardInPreview(session, card);
        if (
          nextSession.insufficientCardId &&
          nextSession.insufficientCardId === card.cardId
        ) {
          insufficientFlashUntilMs = performance.now() + 450;
        }
        session = nextSession;
        refreshDebugLine();
        return;
      }
    }

    if (hoverGrid) {
      session = clickCellInPreview(session, hoverGrid, (cardId) =>
        content.defenderCardById.get(cardId)
      );
      refreshDebugLine();
    }
  });

  const resizeObserver = new ResizeObserver(() => {
    dpr = resizeCanvasToLogicalViewport(canvas, stageWrap);
    refreshDebugLine();
  });
  resizeObserver.observe(stageWrap);

  const renderer = new PvzRenderer();
  const startTime = performance.now();

  const frame = (now: number) => {
    const timeSec = ((now - startTime) / 1000) * speedMultiplier;
    const flashRemaining = Math.max(0, insufficientFlashUntilMs - now);
    const insufficientPulse = flashRemaining > 0 ? flashRemaining / 450 : 0;

    renderer.render(ctx, dpr, {
      timeSec,
      content,
      resource: session.resource,
      speedMultiplier,
      selectedCardId: session.selectedCardId,
      shovelActive: session.shovelActive,
      placedUnits: session.placedUnits,
      previewClones,
      hoverWorld,
      hoverGrid,
      waveProgress: sceneMode === 'empty' ? 0.05 : 0.34,
      levelName: defaultLevel?.name ?? '测试防线 01',
      showDebugGrid,
      insufficientCardId:
        insufficientPulse > 0 ? session.insufficientCardId : null,
      insufficientPulse
    });
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}
