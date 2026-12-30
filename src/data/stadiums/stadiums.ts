import type { StadiumDef } from "../../types";

/** Original PES Ultimate venues (not replicas of real stadiums). */
export const STADIUMS: StadiumDef[] = [
  { id: "aurora", name: "Aurora Arena", style: "arena", seat: "#1746a2", seatAlt: "#0d2b66", roof: "#c9d4e3", capacity: "68,000", blurb: "Two-tier enclosed arena with a cantilever roof." },
  { id: "ember", name: "Ember Bowl", style: "bowl", seat: "#a3162b", seatAlt: "#5e0c19", roof: "#3a3f4b", capacity: "82,000", blurb: "Vast open bowl with corner floodlight masts." },
  { id: "harbor", name: "Harbour Ground", style: "classic", seat: "#12704a", seatAlt: "#0a4630", roof: "#7c3b2a", capacity: "34,000", blurb: "Tight, old-school ground with four pitched-roof stands." },
];
export const stadiumById = (id: string) => STADIUMS.find((s) => s.id === id) ?? STADIUMS[0];
