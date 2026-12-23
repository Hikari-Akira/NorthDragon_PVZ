import { BattleClock } from '@/app/battleClock';
import {
  clickCellInPreview,
  selectCardInPreview,
  type PreviewSessionState
} from '@/app/previewState';
import type { ContentBundle } from '@/content/registry';
import { Battle } from '@/core/battle';
import type { BattleEvent, BattleSnapshot, CommandResult } from '@/core/battleTypes';
import { BattleEffects } from '@/render/battleEffects';
import type { ClonePreviewUnit, PlacedPreviewUnit } from '@/render/pvzRenderer';
import {
  resolveCardPreviewMode,
  type CardHoverPreviewMode,
  type GridCoord,
  type WorldPoint
} from '@/render/viewport';

export type SessionMode = 'battle' | 'preview';
export type PauseReason = 'none' | 'manual' | 'blur' | 'menu';
export type CardFeedbackKind = 'none' | 'insufficient' | 'cooldown';

export const DEFAULT_BATTLE_SEED = 2026;
const CARD_FEEDBACK_DURATION_MS = 450;

export function createShowcaseDefenders(
  content: ContentBundle
): PlacedPreviewUnit[] {
  const units: PlacedPreviewUnit[] = [];
  const producer = content.defenderCardById.get('amber_sprout:base');
  const shooter = content.defenderCardById.get('demo_with_art:base');
  const missing = content.defenderCardById.get('demo_missing_art:base');

  if (producer) units.push({ row: 1, col: 1, card: producer });
  if (shooter) units.push({ row: 2, col: 3, card: shooter });
  if (missing) units.push({ row: 3, col: 0, card: missing });
  return units;
}

export function createShowcaseClones(
  content: ContentBundle
): ClonePreviewUnit[] {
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

export interface FrameAdvanceResult {
  events: readonly BattleEvent[];
  snapshot: BattleSnapshot | null;
  justFinished: 'won' | 'lost' | null;
}

/**
 * Coordinates one live Battle + BattleClock (or an isolated F3 preview scene).
 * Keeps pause/resume, selection, rejection feedback and single-per-frame event
 * draining outside DOM handlers so behavior can be tested directly in Vitest.
 */
export class BattleSession {
  mode: SessionMode = 'battle';
  levelId: string;
  seed = DEFAULT_BATTLE_SEED;
  speedMultiplier: 1 | 2 = 1;
  pauseReason: PauseReason = 'none';
  selectedCardId: string | null = null;
  shovelActive = false;
  feedbackCardId: string | null = null;
  feedbackKind: CardFeedbackKind = 'none';
  feedbackUntilMs = 0;
  lastCommandResult: CommandResult | 'none' = 'none';
  resultShown = false;

  readonly effects = new BattleEffects();
  previewState: PreviewSessionState;
  previewClones: ClonePreviewUnit[] = [];

  private battle: Battle | null = null;
  private clock: BattleClock | null = null;
  private latestSnapshot: BattleSnapshot | null = null;
  private lastRawNowMs: number | null = null;

  constructor(
    private readonly content: ContentBundle,
    defaultLevelId: string
  ) {
    this.levelId = defaultLevelId;
    const initialResource =
      content.levelById.get(defaultLevelId)?.startingResource ?? 100;
    this.previewState = {
      resource: initialResource,
      selectedCardId: null,
      shovelActive: false,
      placedUnits: [],
      insufficientCardId: null
    };
  }

  get activeLanes() {
    return this.mode === 'battle' ? this.content.levelById.get(this.levelId)?.activeLanes : undefined;
  }

  get cards() {
    const ids = this.mode === 'battle' ? this.content.levelById.get(this.levelId)?.cards : undefined;
    return ids ? ids.map(id => this.content.defenderCardById.get(id)!) : this.content.defenderCards;
  }

  get currentSnapshot(): BattleSnapshot | null {
    return this.latestSnapshot;
  }

  get isBattleActive(): boolean {
    return this.mode === 'battle' && this.battle !== null;
  }

  get isBattleRunning(): boolean {
    return this.mode === 'battle' && this.battle?.status === 'running';
  }

  get isBattlePaused(): boolean {
    return this.mode === 'battle' && this.battle?.status === 'paused';
  }

  get isBattleFinished(): boolean {
    return (
      this.mode === 'battle' &&
      (this.battle?.status === 'won' || this.battle?.status === 'lost')
    );
  }

  startBattle(
    levelId = this.levelId,
    seed = DEFAULT_BATTLE_SEED,
    speed: 1 | 2 = this.speedMultiplier
  ): BattleSnapshot {
    this.mode = 'battle';
    this.levelId = levelId;
    this.seed = seed;
    this.speedMultiplier = speed;
    this.pauseReason = 'none';
    this.selectedCardId = null;
    this.shovelActive = false;
    this.clearFeedback();
    this.lastCommandResult = 'none';
    this.resultShown = false;
    this.lastRawNowMs = null;
    this.effects.clear();

    const battle = new Battle(this.content, levelId, seed);
    this.battle = battle;
    this.clock = new BattleClock(battle);
    this.latestSnapshot = battle.snapshot();
    return this.latestSnapshot;
  }

  enterPreviewShowcase(): void {
    this.mode = 'preview';
    this.battle = null;
    this.clock = null;
    this.latestSnapshot = null;
    this.pauseReason = 'none';
    this.selectedCardId = null;
    this.shovelActive = false;
    this.clearFeedback();
    this.lastCommandResult = 'none';
    this.resultShown = false;
    this.lastRawNowMs = null;
    this.effects.clear();

    const initialResource =
      this.content.levelById.get(this.levelId)?.startingResource ?? 100;
    this.previewState = {
      resource: initialResource,
      selectedCardId: null,
      shovelActive: false,
      placedUnits: createShowcaseDefenders(this.content),
      insufficientCardId: null
    };
    this.previewClones = createShowcaseClones(this.content);
  }

  clearFeedback(): void {
    this.feedbackCardId = null;
    this.feedbackKind = 'none';
    this.feedbackUntilMs = 0;
  }

  private triggerFeedback(
    cardId: string,
    kind: Exclude<CardFeedbackKind, 'none'>,
    nowMs: number
  ): void {
    this.feedbackCardId = cardId;
    this.feedbackKind = kind;
    this.feedbackUntilMs = nowMs + CARD_FEEDBACK_DURATION_MS;
  }

  getFeedbackPulse(nowMs: number): {
    cardId: string | null;
    kind: CardFeedbackKind;
    pulse: number;
  } {
    const remaining = Math.max(0, this.feedbackUntilMs - nowMs);
    if (remaining <= 0 || !this.feedbackCardId || this.feedbackKind === 'none') {
      return { cardId: null, kind: 'none', pulse: 0 };
    }
    return {
      cardId: this.feedbackCardId,
      kind: this.feedbackKind,
      pulse: remaining / CARD_FEEDBACK_DURATION_MS
    };
  }

  setPaused(paused: boolean, reason: PauseReason = paused ? 'manual' : 'none'): void {
    if (this.mode !== 'battle' || !this.battle || !this.clock) return;
    if (this.battle.status === 'won' || this.battle.status === 'lost') return;

    const res = this.battle.command({ type: 'setPaused', paused });
    this.lastCommandResult = res;
    if (res === 'ok') {
      this.clock.resetTime();
      this.lastRawNowMs = null;
      this.pauseReason = paused ? reason : 'none';
      this.latestSnapshot = this.battle.snapshot();
    }
  }

  handleWindowBlur(): boolean {
    if (!this.isBattleRunning) return false;
    this.setPaused(true, 'blur');
    return true;
  }

  setSpeed(speed: 1 | 2): void {
    this.speedMultiplier = speed;
  }

  toggleSpeed(): 1 | 2 {
    this.speedMultiplier = this.speedMultiplier === 1 ? 2 : 1;
    return this.speedMultiplier;
  }

  toggleShovel(): void {
    if (this.mode === 'preview') {
      this.previewState = {
        ...this.previewState,
        shovelActive: !this.previewState.shovelActive,
        selectedCardId: null
      };
      this.selectedCardId = this.previewState.selectedCardId;
      this.shovelActive = this.previewState.shovelActive;
      return;
    }
    if (!this.battle || this.isBattleFinished) return;
    this.shovelActive = !this.shovelActive;
    this.selectedCardId = null;
  }

  cancelSelection(): void {
    this.selectedCardId = null;
    this.shovelActive = false;
    if (this.mode === 'preview') {
      this.previewState = {
        ...this.previewState,
        selectedCardId: null,
        shovelActive: false
      };
    }
  }

  selectCard(cardId: string, nowMs: number): void {
    const card = this.content.defenderCardById.get(cardId);
    if (!card || !this.cards.includes(card)) return;

    if (this.mode === 'preview') {
      const next = selectCardInPreview(this.previewState, card);
      this.previewState = next;
      this.selectedCardId = next.selectedCardId;
      this.shovelActive = next.shovelActive;
      if (next.insufficientCardId === card.cardId) {
        this.triggerFeedback(card.cardId, 'insufficient', nowMs);
        this.lastCommandResult = 'insufficient';
      } else {
        this.clearFeedback();
        this.lastCommandResult = 'ok';
      }
      return;
    }

    if (!this.battle || this.isBattleFinished) return;
    const snap = this.battle.snapshot();
    this.latestSnapshot = snap;

    const cooldownLeft = snap.cooldownTicks[cardId] ?? 0;
    if (cooldownLeft > 0) {
      this.selectedCardId = null;
      this.shovelActive = false;
      this.triggerFeedback(cardId, 'cooldown', nowMs);
      this.lastCommandResult = 'cooldown';
      return;
    }

    if (snap.resource < card.form.cost) {
      this.selectedCardId = null;
      this.shovelActive = false;
      this.triggerFeedback(cardId, 'insufficient', nowMs);
      this.lastCommandResult = 'insufficient';
      return;
    }

    this.clearFeedback();
    this.shovelActive = false;
    this.selectedCardId = this.selectedCardId === cardId ? null : cardId;
    this.lastCommandResult = 'ok';
  }

  clickCell(row: number, col: number, nowMs: number): CommandResult | 'none' {
    if (this.mode === 'preview') {
      const prevLen = this.previewState.placedUnits.length;
      const next = clickCellInPreview(
        this.previewState,
        { row, col },
        (id) => this.content.defenderCardById.get(id)
      );
      this.previewState = next;
      this.selectedCardId = next.selectedCardId;
      this.shovelActive = next.shovelActive;
      this.lastCommandResult =
        next.placedUnits.length !== prevLen ? 'ok' : 'none';
      return this.lastCommandResult;
    }

    if (!this.battle) return 'none';
    if (this.shovelActive) {
      const res = this.battle.command({ type: 'withdraw', row, col });
      this.lastCommandResult = res;
      if (res === 'ok') {
        this.shovelActive = false;
      }
      this.latestSnapshot = this.battle.snapshot();
      return res;
    }

    if (!this.selectedCardId) return 'none';
    const attemptedCardId = this.selectedCardId;
    const res = this.battle.command({
      type: 'deploy',
      cardId: attemptedCardId,
      row,
      col
    });
    this.lastCommandResult = res;
    if (res === 'ok') {
      this.selectedCardId = null;
      this.clearFeedback();
    } else if (res === 'insufficient') {
      this.selectedCardId = null;
      this.triggerFeedback(attemptedCardId, 'insufficient', nowMs);
    } else if (res === 'cooldown') {
      this.selectedCardId = null;
      this.triggerFeedback(attemptedCardId, 'cooldown', nowMs);
    }
    this.latestSnapshot = this.battle.snapshot();
    return res;
  }

  collectAt(x: number, y: number): CommandResult | 'none' {
    if (this.mode !== 'battle' || !this.battle) return 'none';
    if (this.battle.status !== 'running') return this.battle.status === 'paused' ? 'paused' : 'finished';
    const res = this.battle.command({ type: 'collect', x, y });
    if (res === 'ok') {
      this.lastCommandResult = res;
      this.latestSnapshot = this.battle.snapshot();
    }
    return res;
  }

  getCardPreviewMode(
    hoverWorld: WorldPoint | null,
    hoverGrid: GridCoord | null
  ): CardHoverPreviewMode {
    const isOccupied = hoverGrid
      ? this.mode === 'preview'
        ? this.previewState.placedUnits.some(
            (u) => u.row === hoverGrid.row && u.col === hoverGrid.col
          )
        : (this.latestSnapshot?.defenders.some(
            (u) => u.row === hoverGrid.row && u.col === hoverGrid.col
          ) ?? false)
      : false;
    return resolveCardPreviewMode({
      selectedCardId: this.selectedCardId,
      shovelActive: this.shovelActive,
      hoverWorld,
      hoverGrid,
      isOccupied
    });
  }

  /**
   * Advances simulation clock (when running), takes one snapshot, and drains
   * BattleEvent queue EXACTLY ONCE per frame.
   */
  advanceFrame(nowMs: number): FrameAdvanceResult {
    const wallDtMs =
      this.lastRawNowMs === null ? 0 : Math.max(0, nowMs - this.lastRawNowMs);
    this.lastRawNowMs = nowMs;
    this.effects.update(wallDtMs / 1000);

    if (this.mode !== 'battle' || !this.battle || !this.clock) {
      return { snapshot: null, justFinished: null, events: [] };
    }

    this.clock.frame(nowMs, this.speedMultiplier);

    const snapshot = this.battle.snapshot();
    this.latestSnapshot = snapshot;
    const events = this.battle.drainEvents();
    if (events.length > 0) {
      this.effects.consumeEvents(events, this.content, snapshot);
    }

    let justFinished: 'won' | 'lost' | null = null;
    if (
      (snapshot.status === 'won' || snapshot.status === 'lost') &&
      !this.resultShown
    ) {
      this.resultShown = true;
      justFinished = snapshot.status;
    }

    return { snapshot, justFinished, events };
  }
}
