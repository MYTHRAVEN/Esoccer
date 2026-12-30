export const CLUB_PAGES: Record<string, string>;
export function apiUrl(titles: string[]): string;
export function playerId(key: string): string;
export function parseSquad(wikitext: string): unknown[];
export function parseResponse(json: unknown, retrieved: string): unknown;
