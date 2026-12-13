import { loadBundledContent } from '@/content/registry';
import { SmokeRenderer } from '@/render/smokeRenderer';
import {
  clientToWorld,
  resizeCanvasToLogicalViewport,
  worldToGrid,
  type GridCoord,
  type WorldPoint
} from '@/render/viewport';
import {
  createDefaultSaveData,
  type SaveData
} from '@/shared/saveSchema';

export async function mountSmokeApp(root: HTMLElement): Promise<void> {
  const content = loadBundledContent();

  root.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="topbar-info">
          <span class="badge" id="env-badge">运行环境检测中...</span>
          <span class="save-info" id="save-status">存档状态: 读取中...</span>
        </div>
        <div class="topbar-actions">
          <button id="btn-save-test" type="button">写入测试存档</button>
          <button id="btn-load-test" type="button">读取存档验证</button>
        </div>
      </header>
      <main class="stage-wrap" id="stage-wrap">
        <canvas id="game-canvas"></canvas>
      </main>
    </div>
  `;

  const envBadge = root.querySelector<HTMLElement>('#env-badge');
  const saveStatusEl = root.querySelector<HTMLElement>('#save-status');
  const btnSave = root.querySelector<HTMLButtonElement>('#btn-save-test');
  const btnLoad = root.querySelector<HTMLButtonElement>('#btn-load-test');
  const stageWrap = root.querySelector<HTMLElement>('#stage-wrap');
  const canvas = root.querySelector<HTMLCanvasElement>('#game-canvas');

  if (!envBadge || !saveStatusEl || !btnSave || !btnLoad || !stageWrap || !canvas) {
    throw new Error('初始化页面节点失败');
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法获取 Canvas 2D 上下文');
  }

  let currentSave: SaveData = createDefaultSaveData();

  const refreshSaveInfo = async () => {
    const bridge = window.desktopBridge;
    if (!bridge) {
      envBadge.textContent = '浏览器调试模式（无 Electron 存档桥接）';
      saveStatusEl.textContent = '存档状态: 仅桌面客户端支持 userData 持久化';
      btnSave.disabled = true;
      btnLoad.disabled = true;
      return;
    }

    const info = await bridge.getRuntimeInfo();
    envBadge.textContent = info.isPackaged
      ? `Electron 打包态 v${info.appVersion}`
      : `Electron 开发态 v${info.appVersion}`;

    const loaded = await bridge.loadSave();
    currentSave = loaded.data;
    saveStatusEl.textContent = `存档[${loaded.status}] 已通关: ${loaded.data.clearedLevels.length} | 目录: ${loaded.saveDir}`;
  };

  btnSave.addEventListener('click', async () => {
    const bridge = window.desktopBridge;
    if (!bridge) return;
    const nextCleared = currentSave.clearedLevels.includes('level_01_test')
      ? currentSave.clearedLevels
      : [...currentSave.clearedLevels, 'level_01_test'];
    const result = await bridge.writeSave({
      ...currentSave,
      clearedLevels: nextCleared
    });
    if (result.ok) {
      await refreshSaveInfo();
    } else {
      saveStatusEl.textContent = `存档写入失败: ${result.error ?? '未知错误'}`;
    }
  });

  btnLoad.addEventListener('click', async () => {
    await refreshSaveInfo();
  });

  await refreshSaveInfo();

  let dpr = resizeCanvasToLogicalViewport(canvas, stageWrap);
  let hoverWorld: WorldPoint | null = null;
  let hoverGrid: GridCoord | null = null;
  let lastClickedGrid: GridCoord | null = null;

  const updatePointer = (clientX: number, clientY: number) => {
    hoverWorld = clientToWorld(canvas, clientX, clientY);
    hoverGrid = hoverWorld ? worldToGrid(hoverWorld) : null;
  };

  canvas.addEventListener('mousemove', (ev) => {
    updatePointer(ev.clientX, ev.clientY);
  });

  canvas.addEventListener('mouseleave', () => {
    hoverWorld = null;
    hoverGrid = null;
  });

  canvas.addEventListener('click', (ev) => {
    updatePointer(ev.clientX, ev.clientY);
    if (hoverGrid) {
      lastClickedGrid = hoverGrid;
    }
  });

  const resizeObserver = new ResizeObserver(() => {
    dpr = resizeCanvasToLogicalViewport(canvas, stageWrap);
  });
  resizeObserver.observe(stageWrap);

  const renderer = new SmokeRenderer();
  const startTime = performance.now();

  const frame = (now: number) => {
    const timeSec = (now - startTime) / 1000;
    renderer.render(ctx, dpr, {
      timeSec,
      content,
      hoverWorld,
      hoverGrid,
      lastClickedGrid
    });
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}
