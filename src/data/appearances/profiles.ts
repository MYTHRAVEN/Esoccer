import type { Appearance, HairStyle, SkinId } from "../../types";

/**
 * Broad, ORIGINAL placeholder traits (tone, hair, beard, height).
 * They are deliberately not facial likenesses: no licensed scans or photos are used.
 * Format: Name: "skin,hair,hairColour,beard,heightCm"
 */
const P: Record<string, string> = {
  "Kylian Mbappé": "brown,buzz,k,0,178", "Vinícius Júnior": "dark,short04,k,0,176", "Jude Bellingham": "brown,fade,k,1,186",
  "Thibaut Courtois": "light,short02,d,1,200", "Federico Valverde": "light2,short01,d,1,182", "Endrick": "brown,fade,k,0,173",
  "Trent Alexander-Arnold": "tan,buzz,k,1,180", "Antonio Rüdiger": "dark,buzz,k,2,190", "Arda Güler": "light2,short03,d,0,175",
  "Lamine Yamal": "tan,afro,k,0,180", "Pedri": "light2,short02,d,1,174", "Raphinha": "tan,short03,d,1,176", "Gavi": "light,short01,m,0,173",
  "Frenkie de Jong": "light,long,b,0,181", "Pau Cubarsí": "light,short01,m,0,184", "Rodri": "light2,short02,d,1,191", "Jules Koundé": "dark,short04,k,1,180",
  "Erling Haaland": "light,pony,b,0,195", "Phil Foden": "light,short03,m,0,171", "Rúben Dias": "light2,short02,d,2,187", "Gianluigi Donnarumma": "light2,short01,d,1,196",
  "Bruno Fernandes": "light2,short01,d,1,179", "Harry Maguire": "light,short02,m,1,194", "Marcus Rashford": "brown,fade,k,1,185", "Kobbie Mainoo": "dark,afro,k,0,180",
  "Virgil van Dijk": "brown,pony,k,2,193", "Alisson Becker": "light2,short02,d,2,193", "Florian Wirtz": "light,short01,m,0,177", "Alexander Isak": "dark,short04,k,0,192",
  "Ronald Araújo": "brown,fade,k,1,188", "Cody Gakpo": "brown,short04,k,1,193",
  "Bukayo Saka": "dark,buzz,k,1,178", "William Saliba": "dark,fade,k,1,192", "Martin Ødegaard": "light,short01,b,0,178", "Declan Rice": "light,short02,m,1,188",
  "Gabriel Magalhães": "brown,buzz,k,2,190", "David Raya": "light2,short02,d,2,183", "Viktor Gyökeres": "light,short03,m,1,189",
  "Cole Palmer": "light,short03,m,0,189", "Moisés Caicedo": "brown,fade,k,1,178", "Reece James": "brown,buzz,k,1,180", "Emiliano Martínez": "light2,short02,d,1,195",
  "Harry Kane": "light,short01,m,1,188", "Jamal Musiala": "brown,short04,k,0,184", "Manuel Neuer": "light,short03,b,1,193", "Joshua Kimmich": "light,short01,m,0,177",
  "Michael Olise": "brown,afro,k,1,184", "Alphonso Davies": "dark,fade,k,0,183", "Luis Díaz": "tan,short04,k,1,178",
  "Serhou Guirassy": "dark,buzz,k,1,187", "Gregor Kobel": "light,short02,m,1,195",
  "Ousmane Dembélé": "dark,short04,k,1,178", "Vitinha": "light2,short01,d,0,172", "Achraf Hakimi": "tan,fade,k,2,181", "Khvicha Kvaratskhelia": "light2,long,d,2,183",
  "Marquinhos": "tan,buzz,k,1,183", "João Neves": "light2,long,d,0,174", "Nuno Mendes": "brown,fade,k,0,180",
  "Bremer": "brown,buzz,k,1,188", "Kenan Yıldız": "light2,short02,d,0,187",
  "Lautaro Martínez": "tan,short02,k,2,174", "Alessandro Bastoni": "light2,short03,d,1,190", "Nicolò Barella": "light2,short03,d,2,172",
  "Luka Modrić": "light,long,m,0,172", "Mike Maignan": "brown,buzz,k,1,191", "Christian Pulisic": "light,short01,d,1,177",
};
const HAIR: Record<string, string> = { k: "#14100e", d: "#35241a", m: "#6b4a2c", b: "#d8b56a" };

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function seeded(key: string) {
  let s = hash(key) || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export function appearanceFor(id: string, name: string, nationality: string, position: string): Appearance {
  const r = seeded(id);
  const pick = <T,>(list: T[]) => list[Math.floor(r() * list.length)];
  const mixes: [string[], SkinId[]][] = [
    [["SEN", "CIV", "NGA", "GHA", "CMR", "MLI", "GUI", "COD", "BFA", "GAM"], ["dark", "dark", "brown"]],
    [["JPN", "KOR", "CHN", "UZB"], ["asian"]],
    [["BRA", "COL", "ECU", "URU", "PAR", "MAR", "ALG", "EGY", "TUN", "MEX"], ["tan", "brown", "olive", "light2"]],
    [["FRA", "NED", "ENG", "BEL", "USA"], ["light", "light2", "brown", "dark", "tan"]],
    [["ESP", "ITA", "POR", "ARG", "TUR", "GRE", "CRO", "SRB"], ["light2", "olive", "light", "light2"]],
  ];
  const skins: SkinId[] = mixes.find(([n]) => n.includes(nationality))?.[1] ?? ["light", "light", "light2"];
  let skin = pick(skins);
  const darker = skin === "dark" || skin === "brown";
  let hair = pick<HairStyle>(darker ? ["buzz", "fade", "short04", "afro", "fade", "short04", "bald"] : ["short01", "short02", "short03", "short04", "fade", "short01", "short02", "long"]);
  let hairColor = darker || skin === "asian" ? HAIR.k : pick([HAIR.d, HAIR.d, HAIR.m, HAIR.k, HAIR.b]);
  let beard = pick<0 | 1 | 2>([0, 0, 0, 1, 1, 2]);
  let height = (position === "GK" ? 1.92 : position === "DF" ? 1.85 : 1.8) + (r() - 0.5) * 0.09;
  const o = P[name];
  if (o) {
    const [s, h, c, b, cm] = o.split(",");
    skin = s as SkinId; hair = h as HairStyle; hairColor = HAIR[c]; beard = +b as 0 | 1 | 2; height = +cm / 100;
  }
  const shape = pick(["headOval", "headSquare", "headRound", "headRect", "headDiamond"]);
  const signed = (plus: string, minus: string) => { const v = r() * 1.6 - 0.8; return v > 0 ? { [plus]: v } : { [minus]: -v }; };
  return {
    id: "appearance_" + id.replace("player_", ""),
    skin, hair, hairColor, beard, height,
    brow: r() > 0.5 ? 1 : 2,
    eyes: !darker && skin === "light" && r() > 0.6 ? "blue" : "brown",
    muscle: (position === "DF" || position === "GK" ? 0.55 : 0.42) + r() * 0.25,
    morphs: {
      [shape]: 0.35 + r() * 0.5, headLean: 0.15 + r() * 0.35,
      ...signed("noseWide", "noseNarrow"), ...signed("chinWide", "chinNarrow"),
      noseHump: r() * 0.5, noseLong: r() * 0.4, mouthWide: r() * 0.5, lipsFull: r() * (darker ? 0.7 : 0.35), lipsThin: r() * 0.3,
      jaw: r() * 0.6, chinOut: r() * 0.4, cheekL: r() * 0.5, cheekR: r() * 0.5, brow: r() * 0.4, neckThick: 0.2 + r() * 0.4,
    },
    boots: pick(["#d9ff2f", "#ff4d2e", "#f4f4f4", "#14161c", "#19c3ff", "#ff3d9a", "#ffb400"]),
  };
}
