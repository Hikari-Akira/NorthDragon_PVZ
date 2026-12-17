import { describe, expect, it } from 'vitest';
import { loadBundledContent } from '@/content/registry';
import {
  clickCellInPreview,
  selectCardInPreview,
  type PreviewSessionState
} from '@/app/previewState';
import {
  DEFAULT_GRID_LAYOUT,
  resolveCardPreviewMode,
  worldToGrid
} from '@/render/viewport';

describe('5x9 courtyard grid seam & table coordinates', () => {
  it('maps Codex reference points into the expected 0-based grid indices', () => {
    expect(worldToGrid({ x: 781, y: 438 })).toEqual({ row: 2, col: 4 });
    expect(worldToGrid({ x: 781, y: 572 })).toEqual({ row: 3, col: 4 });
    expect(worldToGrid({ x: 731, y: 490 })).toEqual({ row: 2, col: 4 });
    expect(worldToGrid({ x: 781, y: 490 })).toEqual({ row: 2, col: 4 });
  });

  it('partitions both sides of every horizontal and vertical inner seam cleanly', () => {
    const vSeams = [368, 486, 604, 722, 840, 958, 1076, 1194];
    for (let i = 0; i < vSeams.length; i++) {
      const seam = vSeams[i]!;
      expect(worldToGrid({ x: seam - 1, y: 490 })).toEqual({ row: 2, col: i });
      expect(worldToGrid({ x: seam + 1, y: 490 })).toEqual({
        row: 2,
        col: i + 1
      });
    }

    const hSeams = [292, 424, 556, 688];
    for (let i = 0; i < hSeams.length; i++) {
      const seam = hSeams[i]!;
      expect(worldToGrid({ x: 781, y: seam - 1 })).toEqual({ row: i, col: 4 });
      expect(worldToGrid({ x: 781, y: seam + 1 })).toEqual({
        row: i + 1,
        col: 4
      });
    }

    expect(worldToGrid({ x: 249, y: 160 })).toBeNull();
    expect(worldToGrid({ x: 250, y: 160 })).toEqual({ row: 0, col: 0 });
    expect(
      worldToGrid({
        x: DEFAULT_GRID_LAYOUT.originX + 9 * DEFAULT_GRID_LAYOUT.cellWidth - 1,
        y: DEFAULT_GRID_LAYOUT.originY + 5 * DEFAULT_GRID_LAYOUT.cellHeight - 1
      })
    ).toEqual({ row: 4, col: 8 });
    expect(worldToGrid({ x: 1312, y: 820 })).toBeNull();
  });
});

describe('preview exclusivity & insufficient resource handling', () => {
  it('ensures grid ghost and cursor icon never show simultaneously', () => {
    expect(
      resolveCardPreviewMode({
        selectedCardId: 'amber_sprout:base',
        shovelActive: false,
        hoverWorld: { x: 731, y: 490 },
        hoverGrid: { row: 2, col: 4 },
        isOccupied: false
      })
    ).toBe('grid-ghost');

    expect(
      resolveCardPreviewMode({
        selectedCardId: 'amber_sprout:base',
        shovelActive: false,
        hoverWorld: { x: 731, y: 490 },
        hoverGrid: { row: 2, col: 4 },
        isOccupied: true
      })
    ).toBe('grid-blocked');

    expect(
      resolveCardPreviewMode({
        selectedCardId: 'amber_sprout:base',
        shovelActive: false,
        hoverWorld: { x: 1450, y: 490 },
        hoverGrid: null,
        isOccupied: false
      })
    ).toBe('cursor-held');

    expect(
      resolveCardPreviewMode({
        selectedCardId: 'amber_sprout:base',
        shovelActive: false,
        hoverWorld: null,
        hoverGrid: null,
        isOccupied: false
      })
    ).toBe('none');

    expect(
      resolveCardPreviewMode({
        selectedCardId: 'amber_sprout:base',
        shovelActive: true,
        hoverWorld: { x: 1450, y: 490 },
        hoverGrid: null,
        isOccupied: false
      })
    ).toBe('none');
  });

  it('clears previous card when clicking an unaffordable card and prevents mis-deploy', () => {
    const bundle = loadBundledContent();
    const cheap = bundle.defenderCardById.get('amber_sprout:base')!;
    const expensive = bundle.defenderCardById.get('demo_missing_art:base')!;

    let state: PreviewSessionState = {
      resource: 150,
      selectedCardId: null,
      shovelActive: false,
      placedUnits: [],
      insufficientCardId: null
    };

    // Select 50-cost card, then click 200-cost card -> clears selection
    state = selectCardInPreview(state, cheap);
    expect(state.selectedCardId).toBe(cheap.cardId);

    state = selectCardInPreview(state, expensive);
    expect(state.selectedCardId).toBeNull();
    expect(state.insufficientCardId).toBe(expensive.cardId);

    // Clicking empty cell must NOT deploy old 50-cost card
    state = clickCellInPreview(state, { row: 2, col: 4 }, (id) =>
      bundle.defenderCardById.get(id)
    );
    expect(state.resource).toBe(150);
    expect(state.placedUnits).toHaveLength(0);

    // Re-select 50-cost card, deploy, attempt overwrite on occupied cell, then shovel
    state = selectCardInPreview(state, cheap);
    state = clickCellInPreview(state, { row: 2, col: 4 }, (id) =>
      bundle.defenderCardById.get(id)
    );
    expect(state.resource).toBe(100);
    expect(state.placedUnits).toHaveLength(1);

    state = selectCardInPreview(state, cheap);
    state = clickCellInPreview(state, { row: 2, col: 4 }, (id) =>
      bundle.defenderCardById.get(id)
    );
    expect(state.resource).toBe(100);
    expect(state.placedUnits).toHaveLength(1);

    state = { ...state, shovelActive: true, selectedCardId: null };
    state = clickCellInPreview(state, { row: 2, col: 4 }, (id) =>
      bundle.defenderCardById.get(id)
    );
    expect(state.resource).toBe(125);
    expect(state.placedUnits).toHaveLength(0);
  });
});
