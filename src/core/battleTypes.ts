export type BattleStatus = 'running' | 'paused' | 'won' | 'lost';

export type BattleCommand =
  | { type: 'deploy'; cardId: string; row: number; col: number }
  | { type: 'withdraw'; row: number; col: number }
  | { type: 'setPaused'; paused: boolean }
  | { type: 'collect'; x: number; y: number };

export type CommandResult =
  | 'ok' | 'finished' | 'paused' | 'out-of-bounds' | 'unknown-card'
  | 'occupied' | 'empty' | 'cooldown' | 'insufficient' | 'no-drop';

export interface Defender {
  id: number;
  cardId: string;
  row: number;
  col: number;
  hp: number;
  paid: number;
  nextActionTick: number;
}

export interface Clone {
  id: number;
  prototypeId: string;
  row: number;
  x: number;
  hp: number;
  equipmentId: string | null;
  armorHp: number;
  targetId: number | null;
  nextAttackTick: number;
}

export interface Projectile {
  id: number;
  sourceId: number;
  row: number;
  x: number;
  damage: number;
  speed: number;
}

export interface Drop {
  id: number;
  x: number;
  y: number;
  amount: number;
  source: 'producer' | 'armor' | 'sky';
  startY: number;
  landingY: number;
  bornTick: number;
  landTick: number;
  expiresTick: number;
}

export interface BattleSnapshot {
  levelId: string;
  tick: number;
  status: BattleStatus;
  resource: number;
  cooldownTicks: Record<string, number>;
  defenders: Defender[];
  clones: Clone[];
  projectiles: Projectile[];
  drops: Drop[];
  guardAvailable: boolean[];
  nextSpawn: { row: number; ticksLeft: number; armored: boolean } | null;
  spawned: number;
  totalSpawns: number;
  rngState: number;
}

// Event positions survive removal of their source and target before the next frame.
type UnitLocation = { id: number; row: number; x: number };
export type BattleEffect =
  | ({ type: 'deploy'; cardId: string } & UnitLocation)
  | ({ type: 'withdraw'; refund: number } & UnitLocation)
  | ({ type: 'spawn'; prototypeId: string } & UnitLocation)
  | ({ type: 'shoot'; projectileId: number; cardId: string } & UnitLocation)
  | ({ type: 'hit'; side: 'defender' | 'clone'; sourceId: number;
       damage: number; armorAbsorbed: number } & UnitLocation)
  | ({ type: 'armorBreak'; equipmentId: string; reward: number } & UnitLocation)
  | ({ type: 'death'; side: 'defender'; cardId: string } & UnitLocation)
  | ({ type: 'death'; side: 'clone'; prototypeId: string } & UnitLocation)
  | ({ type: 'drop' | 'collect' } & Drop)
  | { type: 'guard'; row: number }
  | { type: 'end'; result: 'won' | 'lost' };

export type BattleEvent = BattleEffect & { tick: number };
