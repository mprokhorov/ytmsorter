import { comparePy, notUpperFlag, pyLower } from './pystr'
import type { AlbumSort, TrackSort } from './types'

export type SortKey = readonly (string | SortKey)[]

export interface TrackKeyOptions {
  albumOrder: AlbumSort
  trackOrder: TrackSort
  albumDate?: string
  trackPos?: number
  preserveOrder?: number
}

function nameKey(name: string): SortKey {
  return [pyLower(name), notUpperFlag(name)]
}

function invertDigits(s: string): string {
  return s.replace(/\d/g, d => String(9 - Number(d)))
}

function albumDatePart(date: string, order: AlbumSort): SortKey {
  if (order === 'alpha') return []
  if (!date) return ['1']
  return ['0', order === 'date-asc' ? date : invertDigits(date)]
}

export function musicKey(name: string): SortKey {
  return nameKey(name)
}

export function trackKey(artists: readonly string[], album: string, name: string): SortKey {
  return [...nameKey(artists[0] ?? ''), ...nameKey(album), ...nameKey(name)]
}

export function trackKeyWith(artists: readonly string[], album: string, name: string, opts: TrackKeyOptions): SortKey {
  const artistPart = nameKey(artists[0] ?? '')
  const albumPart = opts.albumOrder === 'alpha' ? nameKey(album) : [...albumDatePart(album ? (opts.albumDate ?? '') : '', opts.albumOrder), ...nameKey(album)]
  if (opts.trackOrder !== 'album') return [...artistPart, ...albumPart, ...nameKey(name)]
  if (opts.trackPos !== undefined && opts.trackPos >= 0) return [...artistPart, ...albumPart, '0', String(opts.trackPos).padStart(5, '0'), ...nameKey(name)]
  if (opts.preserveOrder !== undefined) return [...artistPart, ...albumPart, '1', String(opts.preserveOrder).padStart(6, '0'), ...nameKey(name)]
  return [...artistPart, ...albumPart, '2', ...nameKey(name)]
}

export function compareKeys(a: SortKey, b: SortKey): number {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) {
    const x = a[i]!
    const y = b[i]!
    const c = typeof x === 'string' && typeof y === 'string' ? comparePy(x, y) : compareKeys(x as SortKey, y as SortKey)
    if (c !== 0) return c
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1
}
