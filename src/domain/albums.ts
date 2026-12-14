import { pyLower } from './pystr'
import type { AlbumSort, Item, SortOptions } from './types'

export interface AlbumTracklist {
  v: string[]
  t: string[]
  none?: boolean
}

export type AlbumTracklists = Readonly<Record<string, AlbumTracklist>>

export interface AlbumTarget {
  key: string
  artist: string
  album: string
  videoIds: string[]
  titles: string[]
  released: string
}

export const DEFAULT_SORT: SortOptions = { albumOrder: 'alpha', trackOrder: 'alpha' }

export function albumKey(artist: string, album: string): string {
  if (!album) return ''
  return `${pyLower(artist)}\0${pyLower(album)}`
}

export function normalizeTitle(title: string): string {
  return pyLower(title.normalize('NFC').trim())
}

export function normalizeDate(released: string | undefined): string {
  if (!released) return ''
  return released.length === 4 ? `${released}-00-00` : released
}

export function albumDates(items: readonly Item[]): Map<string, string> {
  const dates = new Map<string, string>()
  for (const item of items) {
    if (!item.available || !item.album) continue
    const d = normalizeDate(item.released)
    if (!d) continue
    const key = albumKey(item.artists[0] ?? '', item.album)
    const prev = dates.get(key)
    if (!prev || d < prev) dates.set(key, d)
  }
  return dates
}

export function trackIndexInAlbum(tracklist: AlbumTracklist | undefined, videoId: string, title: string): number {
  if (!tracklist || tracklist.none) return -1
  const byId = tracklist.v.indexOf(videoId)
  if (byId >= 0) return byId
  const norm = normalizeTitle(title)
  if (!norm) return -1
  return tracklist.t.indexOf(norm)
}

export function multiTrackAlbumKeys(items: readonly Item[]): Set<string> {
  const vids = new Map<string, Set<string>>()
  for (const item of items) {
    if (!item.available || !item.album) continue
    const key = albumKey(item.artists[0] ?? '', item.album)
    let set = vids.get(key)
    if (!set) {
      set = new Set()
      vids.set(key, set)
    }
    set.add(item.videoId)
  }
  const result = new Set<string>()
  for (const [key, set] of vids) {
    if (set.size >= 2) result.add(key)
  }
  return result
}

function compareDateOrder(a: string, b: string, order: AlbumSort): number {
  if (order === 'alpha') return 0
  if (!a && !b) return 0
  if (!a) return 1
  if (!b) return -1
  if (a === b) return 0
  return order === 'date-asc' ? (a < b ? -1 : 1) : a > b ? -1 : 1
}

export function collectMultiTrackAlbums(items: readonly Item[], options: SortOptions = DEFAULT_SORT): AlbumTarget[] {
  const groups = new Map<string, { artist: string; album: string; videoIds: Set<string>; titles: Set<string>; released: string }>()
  for (const item of items) {
    if (!item.available || !item.album) continue
    const artist = item.artists[0] ?? ''
    const key = albumKey(artist, item.album)
    let g = groups.get(key)
    if (!g) {
      g = { artist, album: item.album, videoIds: new Set(), titles: new Set(), released: '' }
      groups.set(key, g)
    }
    g.videoIds.add(item.videoId)
    g.titles.add(normalizeTitle(item.title))
    const d = normalizeDate(item.released)
    if (d && (!g.released || d < g.released)) g.released = d
  }
  const targets: AlbumTarget[] = []
  for (const [key, g] of groups) {
    if (g.videoIds.size < 2) continue
    targets.push({ key, artist: g.artist, album: g.album, videoIds: [...g.videoIds], titles: [...g.titles], released: g.released })
  }
  targets.sort((a, b) => {
    const artistCmp = pyLower(a.artist) < pyLower(b.artist) ? -1 : pyLower(a.artist) > pyLower(b.artist) ? 1 : 0
    if (artistCmp !== 0) return artistCmp
    const dateCmp = compareDateOrder(a.released, b.released, options.albumOrder)
    if (dateCmp !== 0) return dateCmp
    return pyLower(a.album) < pyLower(b.album) ? -1 : pyLower(a.album) > pyLower(b.album) ? 1 : 0
  })
  return targets
}

export function missingAlbums(items: readonly Item[], tracklists: AlbumTracklists, options: SortOptions = DEFAULT_SORT): AlbumTarget[] {
  return collectMultiTrackAlbums(items, options).filter(t => !(t.key in tracklists))
}
