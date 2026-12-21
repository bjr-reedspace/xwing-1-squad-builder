export type PrimaryFaction =
  | 'Rebel Alliance'
  | 'Galactic Empire'
  | 'Scum and Villainy';

export type SubFaction =
  | 'Rebel Alliance'
  | 'Resistance'
  | 'Galactic Empire'
  | 'First Order'
  | 'Scum and Villainy';

export type ShipSize = 'small' | 'large' | 'huge';

export type UpgradeSlot =
  | 'Elite'
  | 'System'
  | 'Cannon'
  | 'Turret'
  | 'Torpedo'
  | 'Missile'
  | 'Bomb'
  | 'Astromech'
  | 'Salvaged Astromech'
  | 'Crew'
  | 'Illicit'
  | 'Tech'
  | 'Cargo'
  | 'Hardpoint'
  | 'Team'
  | 'Title'
  | 'Modification';

export type GameMode = 'standard' | 'epic' | 'team-epic' | 'custom';

export interface Grant {
  type: 'slot' | 'stats' | 'action' | 'firing_arc';
  name: string;
  value?: number;
  slot?: string;
}

export interface ShipOverride {
  attack?: number;
  agility?: number;
  hull?: number;
  shields?: number;
}

export interface Ship {
  id: number;
  name: string;
  xws: string;
  faction: SubFaction[];
  size: ShipSize;
  attack?: number;
  agility: number;
  hull: number;
  shields: number;
  energy?: number;
  epic_points?: number;
  actions: string[];
  firing_arcs?: string[];
  maneuvers: number[][];
  maneuvers_energy?: number[][];
  dial?: string[];
}

export interface Pilot {
  id: number;
  name: string;
  xws: string;
  ship: string;
  faction: SubFaction;
  skill: number | '?';
  points: number | '?';
  slots: UpgradeSlot[];
  unique?: boolean;
  text?: string;
  image?: string;
  range?: string;
  conditions?: string[];
  grants?: Grant[];
  ship_override?: ShipOverride;
}

export interface Upgrade {
  id: number;
  name: string;
  xws: string;
  slot: UpgradeSlot;
  points: number;
  unique?: boolean;
  limited?: boolean;
  squadLimited?: number;
  text: string;
  effect?: string;
  image?: string;
  attack?: number;
  range?: string;
  energy?: number;
  faction?: PrimaryFaction;
  ship?: string[];
  size?: ShipSize[];
  grants?: Grant[];
  conditions?: string[];
  dualCard?: number;
}

export interface Condition {
  id: number;
  name: string;
  xws: string;
  text: string;
  unique?: boolean;
  image?: string;
}

export interface ReferenceCard {
  id: number;
  title: string;
  subtitle: string;
  image: string;
}

export interface DamageCard {
  name: string;
  amount: number;
  type: 'Pilot' | 'Ship';
  text: string;
  image: string;
}

export interface SourcePack {
  id: number;
  name: string;
  sku?: string;
  wave: number | string;
  released: boolean;
  release_date?: string;
  announcement_date?: string;
  image?: string;
  thumb?: string;
  contents: {
    ships?: Record<string, number>;
    pilots?: Record<string, number>;
    upgrades?: Record<string, number>;
    conditions?: Record<string, number>;
    'reference-cards'?: number[];
  };
}

export interface ObstacleDef {
  id: string;
  name: string;
  kind: 'asteroid' | 'debris';
  source: string;
  image: string;
}

export interface SquadShip {
  uid: string;
  shipName: string;
  pilotId: number | null;
  /** Map of slot instance index (matching computed slots array) -> upgrade ID */
  upgrades: Record<number, number>;
}

export interface Squad {
  id: string;
  name: string;
  faction: PrimaryFaction;
  mode: GameMode;
  maxPoints: number;
  ships: SquadShip[];
  obstacles: string[];
  notes: string;
  updatedAt: string;
}

export interface EffectiveShipStats {
  skill: number | '?';
  attack: number;
  agility: number;
  hull: number;
  shields: number;
  energy?: number;
  actions: string[];
  firingArcs: string[];
  base: {
    skill: number | '?';
    attack: number;
    agility: number;
    hull: number;
    shields: number;
  };
}

export type ManeuverBearing =
  | 'T' // Turn Left
  | 'B' // Bank Left
  | 'F' // Straight
  | 'N' // Bank Right
  | 'Y' // Turn Right
  | 'K' // Koiogran Turn
  | 'L' // Segnor's Loop Left
  | 'P' // Segnor's Loop Right
  | 'E' // Tallon Roll Left
  | 'R' // Tallon Roll Right
  | 'A' // Reverse Bank Left
  | 'S' // Reverse Straight
  | 'D' // Reverse Bank Right
  | 'O'; // Stationary

export type ManeuverDifficulty = 'W' | 'G' | 'R';

export interface ParsedManeuver {
  speed: number;
  bearing: ManeuverBearing;
  difficulty: ManeuverDifficulty;
  modified?: boolean;
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export type CollectionCounts = Record<number, number>;

export interface XWSSquad {
  name?: string;
  description?: string;
  faction: 'rebel' | 'imperial' | 'scum';
  points?: number;
  version: string;
  pilots: Array<{
    name: string;
    ship: string;
    points?: number;
    upgrades?: Record<string, string[]>;
  }>;
  obstacles?: string[];
  vendor?: {
    xwingBuilder?: {
      builder: string;
      builder_url?: string;
    };
  };
}
