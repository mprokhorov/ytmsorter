import { signal } from '@preact/signals'
import { ApiError } from '../api/client'
import { listAlbumItems, searchAlbumPlaylists, type SearchPlaylistResource } from '../api/youtube'
import { normalizeTitle, type AlbumTarget, type AlbumTracklist } from '../domain/albums'
import { stripTopic } from '../domain/classify'
import { load, save } from './storage'

const KEY = 'ytms.albums.v1'

export const albumCache = signal<Record<string, AlbumTracklist>>(load<Record<string, AlbumTracklist>>(KEY, {}))

export function saveAlbumTracklist(key: string, entry: AlbumTracklist): void {
  albumCache.value = { ...albumCache.value, [key]: entry }
  save(KEY, albumCache.value)
}

export function clearAlbumCache(): void {
  albumCache.value = {}
  save(KEY, null)
}

function scoreCandidate(c: SearchPlaylistResource, artist: string, album: string): number {
  const id = c.id.playlistId ?? ''
  if (!id) return -1
  let score = id.startsWith('OLAK5uy_') ? 100 : 0
  const title = normalizeTitle(c.snippet.title.replace(/^Album\s*-\s*/i, ''))
  const wantAlbum = normalizeTitle(album)
  if (title === wantAlbum) score += 30
  else if (title.includes(wantAlbum) || wantAlbum.includes(title)) score += 10
  const ch = normalizeTitle(stripTopic(c.snippet.channelTitle ?? ''))
  const wantArtist = normalizeTitle(artist)
  if (ch === wantArtist) score += 20
  else if (ch === 'release') score += 10
  return score
}

function matchCount(videoIds: readonly string[], titles: readonly string[], target: AlbumTarget): number {
  const vset = new Set(videoIds)
  const tset = new Set(titles)
  let hits = 0
  for (let i = 0; i < target.videoIds.length; i++) {
    if (vset.has(target.videoIds[i]!)) hits++
  }
  if (hits === target.videoIds.length) return hits
  let titleHits = 0
  for (const t of target.titles) {
    if (tset.has(t)) titleHits++
  }
  return Math.max(hits, titleHits)
}

export async function fetchAlbumTracklist(target: AlbumTarget): Promise<AlbumTracklist> {
  const query = `${target.artist} ${target.album}`.trim()
  const results = await searchAlbumPlaylists(query)
  const candidates = results
    .filter(r => !!r.id.playlistId)
    .sort((a, b) => scoreCandidate(b, target.artist, target.album) - scoreCandidate(a, target.artist, target.album))
    .slice(0, 3)

  let best: { v: string[]; t: string[]; hits: number } | null = null
  for (const cand of candidates) {
    const pid = cand.id.playlistId!
    try {
      const items = await listAlbumItems(pid)
      const v = items.map(i => i.contentDetails?.videoId ?? i.snippet.resourceId.videoId)
      const t = items.map(i => normalizeTitle(i.snippet.title))
      const hits = matchCount(v, t, target)
      if (hits > 0 && (!best || hits > best.hits)) best = { v, t, hits }
      if (hits >= target.videoIds.length) break
    } catch (e) {
      if (e instanceof ApiError && (e.reason === 'playlistNotFound' || e.reason === 'playlistItemsNotAccessible')) continue
      throw e
    }
  }
  return best ? { v: best.v, t: best.t } : { v: [], t: [], none: true }
}
