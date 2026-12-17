import type { DefenderCardEntry } from '@/content/registry';
import type { GridCoord } from '@/render/viewport';
export {
  resolveCardPreviewMode,
  type CardHoverPreviewMode
} from '@/render/viewport';

export interface PlacedUnitLike {
  row: number;
  col: number;
  card: DefenderCardEntry;
}

export interface PreviewSessionState {
  resource: number;
  selectedCardId: string | null;
  shovelActive: boolean;
  placedUnits: PlacedUnitLike[];
  insufficientCardId: string | null;
}

export function selectCardInPreview(
  state: PreviewSessionState,
  card: DefenderCardEntry
): PreviewSessionState {
  if (state.resource >= card.form.cost) {
    return {
      ...state,
      shovelActive: false,
      insufficientCardId: null,
      selectedCardId:
        state.selectedCardId === card.cardId ? null : card.cardId
    };
  }
  // Unaffordable card always clears previous selection and flags brief slot feedback
  return {
    ...state,
    shovelActive: false,
    selectedCardId: null,
    insufficientCardId: card.cardId
  };
}

export function clickCellInPreview(
  state: PreviewSessionState,
  coord: GridCoord,
  getCardById: (cardId: string) => DefenderCardEntry | undefined
): PreviewSessionState {
  const existingIdx = state.placedUnits.findIndex(
    (u) => u.row === coord.row && u.col === coord.col
  );

  if (state.shovelActive) {
    if (existingIdx === -1) {
      return state;
    }
    const removed = state.placedUnits[existingIdx];
    const refund = removed ? Math.floor(removed.card.form.cost * 0.5) : 0;
    const nextUnits = state.placedUnits.filter((_, idx) => idx !== existingIdx);
    return {
      ...state,
      resource: state.resource + refund,
      placedUnits: nextUnits,
      shovelActive: false
    };
  }

  if (!state.selectedCardId || existingIdx !== -1) {
    return state;
  }

  const card = getCardById(state.selectedCardId);
  if (!card || state.resource < card.form.cost) {
    return state;
  }

  return {
    ...state,
    resource: state.resource - card.form.cost,
    placedUnits: [...state.placedUnits, { row: coord.row, col: coord.col, card }],
    selectedCardId: null
  };
}
