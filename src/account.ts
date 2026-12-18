import type { HouseListItem } from './models';

/** Private JSON responses use the same field names as the API. */
export interface AccountIdentity {
  id: number;
  login: string;
}

export interface AccountProperty {
  id: number;
  title: string;
  /** Rent in EUR per day. */
  price: number;
  expires: string;
  business: boolean;
}

export interface AccountOverview {
  cashCents: number;
  bankCents: number;
  premiumPoints: number;
  casinoTokens: number;
  vehicleSlots: number;
  vehicleCount: number;
  propertyCount: number;
  properties: AccountProperty[];
  premiumUntil: string | null;
  goldUntil: string | null;
  licenses: string[];
}

export interface AccountHouse extends HouseListItem {
  mine: boolean;
  shared: boolean;
  base: boolean;
}

export interface AchievementProgress {
  kind: string;
  title: string;
  description: string;
  pg: number | null;
  current: number;
  target: number;
  earned: boolean;
  earnedAt: string | null;
  players: number | null;
}

export interface AccountAchievements {
  totalPlayers: number | null;
  items: AchievementProgress[];
}

export interface EarningsReport {
  uid: number;
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  /** Both the selected period and the preceding comparison period. */
  rows: { day: string; job: string; cents: number }[];
}

export interface Notifications {
  unread: number;
  hasMore: boolean;
  items: {
    title: string;
    description: string;
    color: string | null;
    date: string | null;
    unread: boolean;
  }[];
}

export interface HistoryPage<T> {
  items: T[];
  /** Pass this value as before for older records. Stop at null. */
  nextCursor: number | null;
}

interface Penalty {
  id: number;
  kind: 'penalty';
  type: number;
  expiresAt: string | null;
  issuer: string | null;
  reason: string | null;
}

type Party = { id: number; login: string | null } | null;
type Direction = 'incoming' | 'outgoing' | 'self';
type Event = { id: number; date: string | null };
type Payment = Event & { amount: number | null };

/** Each section maps to the type of one history entry. */
export interface AccountHistory {
  active: Penalty;
  penalties: Penalty & { recordedAt: string | null };
  transfers: Payment & { kind: 'transfer'; direction: Direction; sender: Party; recipient: Party };
  jobs: Payment & { kind: 'job'; job: string | null };
  vehicles: Payment & {
    kind: 'vehicle';
    direction: Direction;
    vehicleId: number | null;
    model: number | null;
    customModel: number | null;
  };
  premium: Payment & {
    kind: 'premium';
    status: 'SUCCESS' | 'PENDING' | 'FAILED' | 'CANCELED' | 'CANCELLED' | 'EXPIRED' | 'REFUNDED' | 'UNKNOWN';
  };
}

export interface VehicleHistory {
  drivers: Event & { driver: Party };
  tuning: Payment & {
    customer: Party;
    mechanic: Party | { id: null; login: string };
    fee?: number;
    parts: { id: number | null; name?: string; removed: boolean }[];
  };
  owners: Event & { seller: Party; buyer: Party };
}
