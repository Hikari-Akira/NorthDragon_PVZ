import { loadBundledContent, type ContentBundle } from '@/content/registry';
import { PvzRenderer, type PlacedPreviewUnit } from '@/render/pvzRenderer';
import {
  HUD_LAYOUT,
  clientToWorld,
  getCardSlotRect,
  pointInRect,
  resizeCanvasToLogicalViewport,
  worldToGrid,
  type GridCoord,
  type WorldPoint
} from '@/render/viewport';
import { createDefaultSaveData, type SaveData } from '@/shared/saveSchema';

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
              : '未设定';

      const statsHtml = firstForm
        ? `<div class="pvz-almanac-stats">
            <span class="pvz-stat-pill">定位: ${archetypeLabel}</span>
            <span class="pvz-stat-pill">费用: ${firstForm.cost}</span>
            <span class="pvz-stat-pill">生命: ${firstForm.maxHp}</span>
          </div>`
        : '';

      const cloneTag = oc.clonePrototype
        ? `<span class="pvz-stat-pill">含复制体原型</span>`
        : '';

      const initial = escapeHtml(oc.name.slice(0, 1));
      const safeColor = escapeHtml(oc.themeColor);
      const safeArt = escapeHtml(oc.artwork);

      return `
        <article class="pvz-almanac-card">
          <div class="pvz-almanac-head">
            <div class="pvz-almanac-avatar" style="background:${safeColor}">
              <img src="${safeArt}" alt="${escapeHtml(oc.name)}" onerror="this.remove()" />
              <span>${initial}</span>
            </div>
            <div>
              <div class="pvz-almanac-name">${escapeHtml(oc.name)}</div>
              <div class="pvz-almanac-author">作者: ${escapeHtml(oc.author ?? '群友')}</div>
            </div>
          </div>
          <p class="pvz-almanac-desc">${escapeHtml(oc.description)}</p>
          <div class="pvz-almanac-stats">
            ${statsHtml}
            ${cloneTag}
          </div>
        </article>
      `;
    })
    .join('');
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function createInitialPreviewUnits(content: ContentBundle): PlacedPreviewUnit[] {
  const units: PlacedPreviewUnit[] = [];
  const cardA = content.defenderCards[0];
  const cardB = content.defenderCards[1];
  if (cardB) {
    units.push({ row: 2, col: 0, card: cardB });
  }
  if (cardA) {
    units.push({ row: 2, col: 2, card: cardA });
  }
  return units;
}

export async function mountGameApp(root: HTMLElement): Promise<void> {
  const content = loadBundledContent();
  const defaultLevel = content.levels[0];

  root.innerHTML = `
    <div class="game-root">
      <div class="viewport-frame" id="stage-wrap">
        <canvas id="game-canvas"></canvas>
      </div>

      <!-- PvZ-style Main Menu -->
      <section class="pvz-menu-overlay" id="menu-overlay">
        <div class="pvz-menu-stage">
          <div class="pvz-title-board">
            <span class="pvz-title-tag">《北地之龙》群友二创 · 纯 OC 塔防</span>
            <h1>北地之龙 · OC 防线</h1>
            <p>
              当前为经典 PvZ 布局视觉预览版：你可以点右侧 <strong>开始防线</strong>
              体验昼间草坪、木质选卡栏、悬停放置与铲子撤回，或点开 <strong>群友 OC 图鉴</strong> 查看角色档案。
            </p>
          </div>
          <div class="pvz-tombstone-panel">
            <button class="pvz-stone-btn primary" id="btn-start-lawn" type="button">开始防线</button>
            <button class="pvz-stone-btn" id="btn-open-almanac" type="button">群友 OC 图鉴</button>
            <div class="pvz-stone-row">
              <button class="pvz-stone-btn small" id="btn-open-settings" type="button">选项设置</button>
              <button class="pvz-stone-btn small" id="btn-toggle-debug-menu" type="button">调试信息</button>
            </div>
          </div>
        </div>
      </section>

      <!-- Almanac Modal -->
      <div class="pvz-modal-backdrop hidden" id="modal-almanac">
        <div class="pvz-wood-modal">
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
        <div class="pvz-wood-modal compact">
          <div class="pvz-modal-header">
            <h2>游戏菜单</h2>
            <button class="pvz-close-btn" data-close="modal-pause" type="button">继续</button>
          </div>
          <div class="pvz-menu-stack">
            <button class="pvz-stone-btn primary" id="btn-resume-lawn" type="button">返回草坪</button>
            <button class="pvz-stone-btn small" id="btn-reset-lawn" type="button">重置预览草坪</button>
            <button class="pvz-stone-btn small" id="btn-pause-almanac" type="button">查看 OC 图鉴</button>
            <button class="pvz-stone-btn small" id="btn-pause-debug" type="button">开关调试面板 (F3)</button>
            <button class="pvz-stone-btn small" id="btn-back-title" type="button">返回主界面</button>
          </div>
        </div>
      </div>

      <!-- Settings Modal -->
      <div class="pvz-modal-backdrop hidden" id="modal-settings">
        <div class="pvz-wood-modal compact">
          <div class="pvz-modal-header">
            <h2>选项设置</h2>
            <button class="pvz-close-btn" data-close="modal-settings" type="button">关闭</button>
          </div>
          <div class="pvz-menu-stack">
            <div class="pvz-setting-row">
              <span>默认战斗倍速</span>
              <button class="pvz-stone-btn small" id="btn-setting-speed" type="button">1x</button>
            </div>
            <div class="pvz-setting-row">
              <span>音效静音（后续阶段接入）</span>
              <button class="pvz-stone-btn small" id="btn-setting-mute" type="button">关闭</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Hidden Developer Debug Drawer (F3) -->
      <aside class="debug-drawer hidden" id="debug-drawer">
        <div id="env-badge">运行环境检测中...</div>
        <div id="save-status">存档状态: 读取中...</div>
        <div id="debug-coord">逻辑坐标: (--) | 网格: [--]</div>
        <div class="debug-drawer-actions">
          <button id="btn-save-test" type="button">写入测试存档</button>
          <button id="btn-load-test" type="button">读取存档验证</button>
          <button id="btn-close-debug" type="button">隐藏 (F3)</button>
        </div>
      </aside>
    </div>
  `;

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
  let resource = 250;
  let selectedCardId: string | null = null;
  let shovelActive = false;
  let placedUnits: PlacedPreviewUnit[] = createInitialPreviewUnits(content);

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

  // Wire menu & modals
  root.querySelector('#btn-start-lawn')?.addEventListener('click', () => {
    menuOverlay.classList.add('hidden');
  });
  root.querySelector('#btn-open-almanac')?.addEventListener('click', () => {
    modalAlmanac.classList.remove('hidden');
  });
  root.querySelector('#btn-open-settings')?.addEventListener('click', () => {
    modalSettings.classList.remove('hidden');
  });
  root.querySelector('#btn-toggle-debug-menu')?.addEventListener('click', () => {
    debugDrawer.classList.toggle('hidden');
  });
  root.querySelector('#btn-close-debug')?.addEventListener('click', () => {
    debugDrawer.classList.add('hidden');
  });

  root.querySelector('#btn-resume-lawn')?.addEventListener('click', () => {
    modalPause.classList.add('hidden');
  });
  root.querySelector('#btn-reset-lawn')?.addEventListener('click', () => {
    placedUnits = createInitialPreviewUnits(content);
    resource = 250;
    selectedCardId = null;
    shovelActive = false;
    modalPause.classList.add('hidden');
  });
  root.querySelector('#btn-pause-almanac')?.addEventListener('click', () => {
    modalPause.classList.add('hidden');
    modalAlmanac.classList.remove('hidden');
  });
  root.querySelector('#btn-pause-debug')?.addEventListener('click', () => {
    debugDrawer.classList.toggle('hidden');
  });
  root.querySelector('#btn-back-title')?.addEventListener('click', () => {
    modalPause.classList.add('hidden');
    menuOverlay.classList.remove('hidden');
    selectedCardId = null;
    shovelActive = false;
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
      selectedCardId = null;
      shovelActive = false;
    }
  });

  // Canvas & pointer handling
  let dpr = resizeCanvasToLogicalViewport(canvas, stageWrap);
  let hoverWorld: WorldPoint | null = null;
  let hoverGrid: GridCoord | null = null;

  const updatePointer = (clientX: number, clientY: number) => {
    hoverWorld = clientToWorld(canvas, clientX, clientY);
    hoverGrid = hoverWorld ? worldToGrid(hoverWorld) : null;
    const worldStr = hoverWorld
      ? `(${Math.round(hoverWorld.x)}, ${Math.round(hoverWorld.y)})`
      : '(--)';
    const gridStr = hoverGrid ? `[${hoverGrid.row}, ${hoverGrid.col}]` : '[--]';
    debugCoordEl.textContent = `DPR: ${dpr.toFixed(2)} | 逻辑坐标: ${worldStr} | 网格: ${gridStr}`;
  };

  canvas.addEventListener('mousemove', (ev) => {
    updatePointer(ev.clientX, ev.clientY);
  });

  canvas.addEventListener('mouseleave', () => {
    hoverWorld = null;
    hoverGrid = null;
  });

  canvas.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    selectedCardId = null;
    shovelActive = false;
  });

  canvas.addEventListener('click', (ev) => {
    updatePointer(ev.clientX, ev.clientY);
    if (!hoverWorld) return;

    // 1. Check top-right Menu & Speed buttons
    if (pointInRect(hoverWorld, HUD_LAYOUT.menuButton)) {
      modalPause.classList.remove('hidden');
      return;
    }
    if (pointInRect(hoverWorld, HUD_LAYOUT.speedButton)) {
      speedMultiplier = speedMultiplier === 1 ? 2 : 1;
      return;
    }

    // 2. Check Shovel slot
    if (pointInRect(hoverWorld, HUD_LAYOUT.shovelSlot)) {
      shovelActive = !shovelActive;
      selectedCardId = null;
      return;
    }

    // 3. Check Seed Bank card slots
    for (let i = 0; i < HUD_LAYOUT.cardSlotCount; i++) {
      const card = content.defenderCards[i];
      if (!card) continue;
      if (pointInRect(hoverWorld, getCardSlotRect(i))) {
        shovelActive = false;
        if (selectedCardId === card.cardId) {
          selectedCardId = null;
        } else if (resource >= card.form.cost) {
          selectedCardId = card.cardId;
        }
        return;
      }
    }

    // 4. Check Lawn Grid placement / shovel removal
    if (hoverGrid) {
      const { row, col } = hoverGrid;
      const existingIdx = placedUnits.findIndex(
        (u) => u.row === row && u.col === col
      );

      if (shovelActive) {
        if (existingIdx !== -1) {
          const removed = placedUnits[existingIdx];
          if (removed) {
            resource += Math.floor(removed.card.form.cost * 0.5);
          }
          placedUnits.splice(existingIdx, 1);
          shovelActive = false;
        }
        return;
      }

      if (selectedCardId && existingIdx === -1) {
        const card = content.defenderCardById.get(selectedCardId);
        if (card && resource >= card.form.cost) {
          resource -= card.form.cost;
          placedUnits.push({ row, col, card });
          selectedCardId = null;
        }
      }
    }
  });

  const resizeObserver = new ResizeObserver(() => {
    dpr = resizeCanvasToLogicalViewport(canvas, stageWrap);
  });
  resizeObserver.observe(stageWrap);

  const renderer = new PvzRenderer();
  const startTime = performance.now();

  const frame = (now: number) => {
    const timeSec = ((now - startTime) / 1000) * speedMultiplier;
    renderer.render(ctx, dpr, {
      timeSec,
      content,
      resource,
      speedMultiplier,
      selectedCardId,
      shovelActive,
      placedUnits,
      hoverWorld,
      hoverGrid,
      waveProgress: 0.28,
      levelName: defaultLevel?.name ?? '测试防线 01'
    });
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}
