import { albumDates, albumKey, DEFAULT_SORT, multiTrackAlbumKeys, normalizeDate, trackIndexInAlbum, type AlbumTracklists } from './albums'
import { compareKeys, musicKey, trackKeyWith, type SortKey } from './keys'
import type { Item, Role, SortOptions } from './types'

export interface Sortable {
  videoId?: string
  title: string
  artists: readonly string[]
  album: string
  released?: string
}

interface Context {
  options: SortOptions
  dates: Map<string, string>
  tracklists: AlbumTracklists
  multi: Set<string>
}

function keyForIn(role: Role, x: Sortable, ctx: Context, currentIndex?: number): SortKey {
  if (role !== 'tracks') return musicKey(x.title)
  const key = albumKey(x.artists[0] ?? '', x.album)
  const albumDate = key ? (ctx.dates.get(key) ?? normalizeDate(x.released)) : ''
  const cached = key ? ctx.tracklists[key] : undefined
  const trackPos = ctx.options.trackOrder === 'album' && cached ? trackIndexInAlbum(cached, x.videoId ?? '', x.title) : -1
  const preserveOrder = ctx.options.trackOrder === 'album' && key && !cached && ctx.multi.has(key) ? currentIndex : undefined
  return trackKeyWith(x.artists, x.album, x.title, {
    albumOrder: ctx.options.albumOrder,
    trackOrder: ctx.options.trackOrder,
    albumDate,
    trackPos: trackPos >= 0 ? trackPos : undefined,
    preserveOrder
  })
}

export function keyFor(role: Role, x: Sortable, options: SortOptions = DEFAULT_SORT, tracklists: AlbumTracklists = {}): SortKey {
  return keyForIn(role, x, { options, dates: new Map(), tracklists, multi: new Set() })
}

export function targetOrder(role: Role, items: readonly Item[], options: SortOptions = DEFAULT_SORT, tracklists: AlbumTracklists = {}): Item[] {
  const available = items.filter(i => i.available)
  const unavailable = items.filter(i => !i.available)
  const ctx: Context = {
    options,
    dates: role === 'tracks' && options.albumOrder !== 'alpha' ? albumDates(available) : new Map(),
    tracklists,
    multi: role === 'tracks' && options.trackOrder === 'album' ? multiTrackAlbumKeys(available) : new Set()
  }
  const keyed = available.map((item, idx) => ({ item, key: keyForIn(role, item, ctx, idx) }))
  keyed.sort((a, b) => compareKeys(a.key, b.key))
  return [...keyed.map(k => k.item), ...unavailable]
}

export function insertionIndex(role: Role, items: readonly Item[], candidate: Sortable, options: SortOptions = DEFAULT_SORT, tracklists: AlbumTracklists = {}): number {
  const available = items.filter(i => i.available)
  const dates = role === 'tracks' && options.albumOrder !== 'alpha' ? albumDates(available) : new Map()
  if (role === 'tracks' && options.albumOrder !== 'alpha' && candidate.album) {
    const ck = albumKey(candidate.artists[0] ?? '', candidate.album)
    const cd = normalizeDate(candidate.released)
    const prev = dates.get(ck)
    if (cd && (!prev || cd < prev)) dates.set(ck, cd)
  }
  const ctx: Context = { options, dates, tracklists, multi: new Set() }
  const key = keyForIn(role, candidate, ctx)
  let lo = 0
  let hi = available.length
  const keys = available.map(i => keyForIn(role, i, ctx))
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (compareKeys(keys[mid]!, key) <= 0) lo = mid + 1
    else hi = mid
  }
  return lo
}
