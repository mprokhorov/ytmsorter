import { COST_LIST, COST_SEARCH, COST_WRITE } from '../config'
import type { PlaylistItemResource } from '../domain/item'
import type { Thumbnails } from '../domain/types'
import { isWritable } from '../state/settings'
import { ApiError, request } from './client'

export interface PlaylistResource {
  id: string
  snippet: { title: string; description?: string; thumbnails?: Thumbnails; channelTitle?: string }
  contentDetails?: { itemCount: number }
  status?: { privacyStatus: string }
}

export interface SearchPlaylistResource {
  id: { playlistId?: string }
  snippet: { title: string; channelTitle?: string }
}

interface Page<T> {
  items: T[]
  nextPageToken?: string
  pageInfo?: { totalResults: number }
}

async function listAll<T>(path: string, params: Record<string, string | number | boolean>, onPage?: (loaded: number, total: number) => void, maxPages = Infinity): Promise<T[]> {
  const all: T[] = []
  let pageToken: string | undefined
  let pages = 0
  do {
    const page = await request<Page<T>>(path, { params: { ...params, maxResults: 50, pageToken }, cost: COST_LIST })
    all.push(...page.items)
    onPage?.(all.length, page.pageInfo?.totalResults ?? all.length)
    pageToken = page.nextPageToken
    pages++
  } while (pageToken && pages < maxPages)
  return all
}

export function listMyPlaylists(): Promise<PlaylistResource[]> {
  return listAll<PlaylistResource>('/playlists', { part: 'snippet,contentDetails,status', mine: true })
}

export function listPlaylistItems(playlistId: string, onPage?: (loaded: number, total: number) => void): Promise<PlaylistItemResource[]> {
  return listAll<PlaylistItemResource>('/playlistItems', { part: 'snippet,contentDetails', playlistId }, onPage)
}

export async function searchAlbumPlaylists(query: string): Promise<SearchPlaylistResource[]> {
  const page = await request<Page<SearchPlaylistResource>>('/search', {
    params: { part: 'snippet', type: 'playlist', q: query, maxResults: 10 },
    cost: COST_SEARCH
  })
  return page.items
}

export function listAlbumItems(playlistId: string): Promise<PlaylistItemResource[]> {
  return listAll<PlaylistItemResource>('/playlistItems', { part: 'snippet,contentDetails', playlistId }, undefined, 2)
}

function guard(playlistId: string) {
  if (!isWritable(playlistId)) throw new ApiError(0, 'readOnly', 'Запись в этот плейлист не разрешена. Включите её в настройках')
}

export async function moveItem(playlistId: string, itemId: string, videoId: string, position: number): Promise<void> {
  guard(playlistId)
  await request('/playlistItems', {
    method: 'PUT',
    params: { part: 'snippet' },
    body: { id: itemId, snippet: { playlistId, position, resourceId: { kind: 'youtube#video', videoId } } },
    cost: COST_WRITE
  })
}

export async function insertItem(playlistId: string, videoId: string, position: number): Promise<PlaylistItemResource> {
  guard(playlistId)
  return request<PlaylistItemResource>('/playlistItems', {
    method: 'POST',
    params: { part: 'snippet,contentDetails' },
    body: { snippet: { playlistId, position, resourceId: { kind: 'youtube#video', videoId } } },
    cost: COST_WRITE
  })
}

export async function deleteItem(playlistId: string, itemId: string): Promise<void> {
  guard(playlistId)
  await request('/playlistItems', { method: 'DELETE', params: { id: itemId }, cost: COST_WRITE })
}
