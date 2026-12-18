/** Public API response fields as received over the wire. Dates are not converted to Date objects. */
export interface OnlinePlayer {
  /** Temporary session ID. Use uid when requesting a profile. */
  id: number;
  /** Guests have no account ID and an empty name. */
  uid: number | null;
  name: string;
}

export interface PlayerSummary {
  id: number;
  login: string;
  exp: number;
}

export interface Achievement {
  id: number;
  title: string;
  description: string;
  pg: number;
  date: string | null;
  origin: string;
  kind?: string;
  summary?: string;
}

export interface Membership {
  org: number;
  name: string;
  tag: string;
  logo: string | null;
  rankName?: string;
}

export interface FactionMembership {
  faction: string;
  rankName?: string;
}

export interface Player extends PlayerSummary {
  /** Total play time in minutes. */
  playedTime: number;
  lastOnline: string | null;
  gender: string;
  pg: number;
  premium: string | null;
  gold: string | null;
  registered: string | null;
  admin: number;
  achievements: Achievement[];
  organization: Membership[];
  vehicles: VehicleSummary[];
  factions: FactionMembership[];
  friends: PlayerSummary[];
}

export interface Avatar {
  error: false;
  url: string;
}

export interface Rank {
  id: number;
  name: string;
}

interface Member {
  uid: number;
  login: string;
  exp: number;
  rank: number | null;
  joinDate: string | null;
  lastOnline: string | null;
}

/** Organization records contain expiry dates. Faction records contain active flags. */
export interface OrganizationMember extends Member {
  premium: string | null;
  gold: string | null;
}

interface OrganizationInfo {
  id: number;
  name: string;
  tag: string;
  logo: string | null;
  hex: string | null;
  reputation: number;
}

export interface OrganizationSummary extends OrganizationInfo {
  membersCount: number;
}

export interface Organization extends OrganizationInfo {
  /** Account UID of the leader. */
  leader: number | null;
  registerDate: string | null;
  ranks: Rank[];
  members: OrganizationMember[];
}

export interface FactionSummary {
  id: string;
  tag: string;
  name: string;
  membersCount: number;
}

export interface FactionMember extends Member {
  premium: boolean;
  gold: boolean;
}

export interface Faction extends FactionSummary {
  ranks: Rank[];
  members: FactionMember[];
}

export interface VehicleSummary {
  id: number;
  model: number;
  customModel: number | null;
  city: string | null;
  customPlate: string | null;
  /** Tenths of a kilometre. */
  mileage: number;
}

export interface VehicleOffer {
  /** Whole EUR. */
  price: number;
  offline: boolean;
  negotiable: boolean;
}

type Variant = 0 | 1 | 2 | 3 | 4 | 5 | 255;
type Upgrade = number | string | boolean | null;

interface VehicleDetails extends VehicleSummary {
  owner: number | null;
  ownerLogin: string | null;
  offer?: VehicleOffer;
  color: string | null;
  lights: string | null;
  tint: number | null;
  tuning: string | null;
  components: string | null;
  tyres: number | null;
  customRims: string | null;
  kf_vt: string | null;
  neon: string | null;
  paintjob: number | null;
  customPaintjob: number | string | null;
  variant?: [Variant] | [Variant, Variant];
  hasStickers: boolean;
}

export interface VehiclePreview extends VehicleDetails {
  stickerVersion?: string;
}

export interface MarketListing extends VehiclePreview {
  owner: number;
  ownerLogin: string;
  offer: VehicleOffer;
}

export interface Vehicle extends VehicleDetails {
  firstOwner: number | null;
  firstOwnerLogin: string;
  modelOrdinal?: number;
  dateCreated: string | null;
  speedo: number | null;
  mk1: Upgrade;
  mk2: Upgrade;
  mk3: Upgrade;
  rh: Upgrade;
  trs: Upgrade;
  abs: Upgrade;
  pops: Upgrade;
  taxometr: Upgrade;
  delivery: Upgrade;
  maxfuel: number | null;
}

export interface House {
  id: number;
  title: string;
  pos: string;
  /** Spelling preserved from the API. */
  buisness: number | null;
  owner: number | null;
  organization: number | null;
  expires: string | null;
  price: number;
}

export interface HouseListItem extends House {
  ownerLogin: string | null;
  organizationName: string | null;
}

export interface GangZone {
  id: number;
  offsetX: number;
  offsetY: number;
  owner: number | null;
  tagPos: string | null;
  lastUpdate: string | null;
  organizationId: number | null;
  organizationName: string | null;
  organizationTag: string | null;
  organizationHex: string | null;
}

export interface VehicleLeader {
  id: number;
  login: string;
  vehicle_count: number;
}

export interface CasinoLeader {
  id: number;
  login: string;
  wins: number;
  total_tokens: number | string;
}

type PositionsOneToNine = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';

/** EXP positions start at "0" and share the object with the two category arrays. */
export type GeneralLeaderboard = Partial<Record<'0' | PositionsOneToNine, PlayerSummary>> & {
  vehicles: VehicleLeader[];
  casinoWins: CasinoLeader[];
};

export interface JobLeader {
  uid: number;
  login: string;
  /** Cents earned since Monday. The API may encode the sum as a decimal string. */
  total_money: number | string;
  points: number;
}

/** Job positions start at "1". Each job can have up to ten entries. */
export type JobPositions = Partial<Record<PositionsOneToNine | '10', JobLeader>>;
export type JobLeaderboard = Record<string, JobPositions>;

/** A missing resource is reported inside an HTTP 200 response. */
export interface MissingResource {
  error: true;
}

export interface RequestError {
  error: string;
}
