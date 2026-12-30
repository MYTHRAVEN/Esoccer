export type Position = "GK" | "DF" | "MF" | "FW";

export interface Attributes { pace: number; shooting: number; passing: number; dribbling: number; defending: number; physical: number }

export type HairStyle = "short01" | "short02" | "short03" | "short04" | "afro" | "long" | "pony" | "buzz" | "fade" | "bald";
export type SkinId = "light" | "light2" | "olive" | "tan" | "brown" | "dark" | "asian";

export interface Appearance {
  id: string;
  skin: SkinId;
  hair: HairStyle;
  hairColor: string;
  beard: 0 | 1 | 2; // none, stubble, full
  brow: 1 | 2;
  eyes: "brown" | "blue";
  height: number; // metres
  muscle: number; // 0..1
  morphs: Record<string, number>;
  boots: string;
}

export interface Player {
  id: string;
  name: string;
  clubId: string;
  leagueId: string;
  nationality: string;
  position: Position;
  shirtNumber: number | null;
  overall: number;
  appearanceId: string;
  attributes: Attributes;
  rosterVerified: boolean;
}

export type KitPattern = "plain" | "stripes" | "hoops" | "halves" | "sleeves" | "pinstripe" | "sash" | "band";
export interface Kit { pattern: KitPattern; primary: string; secondary: string; shorts: string; socks: string; text: string }
export type KitSlot = "home" | "away" | "third" | "gk";
export interface Club {
  id: string; name: string; short: string; leagueId: string; country: string; stars: number;
  kits: Record<KitSlot, Kit>;
}
export interface League { id: string; name: string; country: string }

export type Preset = "low" | "high" | "ultra";
export interface GraphicsSettings {
  preset: Preset;
  fps: 30 | 60 | 120;
  resolution: number; // multiplier of device pixel ratio, capped
  crowd: 0 | 1 | 2;
  shadows: 0 | 1 | 2;
  textures: 512 | 1024 | 2048;
  antialias: boolean;
  effects: boolean;
  adaptive: boolean;
}

export type TimeOfDay = "day" | "evening" | "night";
export interface StadiumDef {
  id: string; name: string; style: "bowl" | "arena" | "classic";
  seat: string; seatAlt: string; roof: string; capacity: string; blurb: string;
}
