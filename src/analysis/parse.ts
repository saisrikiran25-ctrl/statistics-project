import Papa from 'papaparse';

export interface District {
  key: string;
  state: string;
  district: string;
  x: number; // women 15–49 with 10+ years of schooling, %
  y: number; // women 20–24 married before 18, %
  source: string;
}

export const X_INDICATOR = '15. Women with 10 or more years of schooling (%)';
export const Y_INDICATOR = '16. Women age 20-24 years married before age 18 years (%)';
const HEADERS = ['State', 'State-Code', 'District', 'Indicator', 'NFHS-5', 'NFHS-5-note', 'Source file'];

export class DataError extends Error {}

export const districtKey = (state: string, district: string) => `${state}|${district}`;

/** Parse the long-format extract and pair the two indicators by state + district. */
export function parseExtract(text: string): District[] {
  const result = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ''), {
    header: true,
    skipEmptyLines: true,
  });
  const fields = result.meta.fields ?? [];
  const missing = HEADERS.filter((h) => !fields.includes(h));
  if (missing.length) throw new DataError(`CSV is missing column(s): ${missing.join(', ')}`);
  if (result.errors.length) {
    const e = result.errors[0];
    throw new DataError(`CSV could not be parsed at record ${(e.row ?? 0) + 2}: ${e.message}`);
  }

  const pairs = new Map<string, { state: string; district: string; source: string; x?: number; y?: number }>();
  result.data.forEach((row, i) => {
    const state = row['State'].trim();
    const district = row['District'].trim();
    const where = `record ${i + 2} (${state || 'no state'}, ${district || 'no district'})`;
    if (!state || !district) throw new DataError(`Blank state or district in ${where}.`);
    const indicator = row['Indicator'].trim();
    if (indicator !== X_INDICATOR && indicator !== Y_INDICATOR)
      throw new DataError(`Unrecognised indicator "${indicator}" in ${where}.`);
    const raw = row['NFHS-5'].trim();
    if (raw === '') throw new DataError(`Blank NFHS-5 value in ${where}, indicator "${indicator}".`);
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 100)
      throw new DataError(`Value "${raw}" is not a percentage between 0 and 100 in ${where}.`);
    const key = districtKey(state, district);
    const entry = pairs.get(key) ?? { state, district, source: row['Source file'].trim() };
    const slot = indicator === X_INDICATOR ? 'x' : 'y';
    if (entry[slot] !== undefined) throw new DataError(`Duplicate indicator row in ${where}: "${indicator}".`);
    entry[slot] = value;
    pairs.set(key, entry);
  });

  if (!pairs.size) throw new DataError('CSV contains no district records.');
  return [...pairs.entries()].map(([key, e]) => {
    if (e.x === undefined || e.y === undefined)
      throw new DataError(
        `Missing ${e.x === undefined ? 'schooling' : 'early-marriage'} row for ${e.district}, ${e.state}.`,
      );
    return { key, state: e.state, district: e.district, source: e.source, x: e.x, y: e.y };
  });
}

/** Coverage guard for the supplied study file (catches truncated or swapped files). */
export function checkCoverage(rows: District[]): District[] {
  const states = new Set(rows.map((r) => r.state)).size;
  if (rows.length !== 341 || states !== 21)
    throw new DataError(
      `NFHS5_Source_Extract.csv should hold 341 districts in 21 states/UTs; found ${rows.length} in ${states}.`,
    );
  return rows;
}
