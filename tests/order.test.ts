import { describe, expect, it } from 'vitest'
import { albumKey, collectMultiTrackAlbums, missingAlbums, type AlbumTracklists } from '../src/domain/albums'
import { targetOrder } from '../src/domain/order'
import { planMoves } from '../src/domain/plan'
import { planTransfers } from '../src/domain/transfer'
import { item } from './helpers'

describe('целевой порядок', () => {
  it('музыка сортируется по названию, недоступные в конце в исходном порядке', () => {
    const items = [item('b'), item('Deleted video', 'music', { available: false }), item('a'), item('Private video', 'music', { available: false })]
    expect(targetOrder('music', items).map(i => i.title)).toEqual(['a', 'b', 'Deleted video', 'Private video'])
  })

  it('треки по исполнителю, альбому, названию', () => {
    const items = [
      item('Z', 'track', { artists: ['B'], album: 'A' }),
      item('Y', 'track', { artists: ['A'], album: 'B' }),
      item('X', 'track', { artists: ['A'], album: 'A' })
    ]
    expect(targetOrder('tracks', items).map(i => i.title)).toEqual(['X', 'Y', 'Z'])
  })

  it('стабильность при равных ключах', () => {
    const a = item('same')
    const b = item('same')
    expect(targetOrder('music', [b, a])).toEqual([b, a])
  })

  it('альбомы внутри исполнителя по дате выхода (сначала старые и сначала новые)', () => {
    const items = [
      item('T1', 'track', { artists: ['Кино'], album: 'Чёрный альбом', released: '1990-12-01' }),
      item('T2', 'track', { artists: ['Кино'], album: 'Без даты' }),
      item('T3', 'track', { artists: ['Кино'], album: 'Группа крови', released: '1988-01-01' }),
      item('T4', 'track', { artists: ['Кино'], album: 'Группа крови' }),
      item('T5', 'track', { artists: ['Кино'], album: 'Звезда по имени Солнце', released: '1989' })
    ]
    expect(targetOrder('tracks', items, { albumOrder: 'date-asc', trackOrder: 'alpha' }).map(i => i.title)).toEqual(['T3', 'T4', 'T5', 'T1', 'T2'])
    expect(targetOrder('tracks', items, { albumOrder: 'date-desc', trackOrder: 'alpha' }).map(i => i.title)).toEqual(['T1', 'T5', 'T3', 'T4', 'T2'])
  })

  it('треки внутри альбома как в альбоме по videoId и названию', () => {
    const a = item('Закрыть за собой дверь', 'track', { videoId: 'v-3', artists: ['Кино'], album: 'Группа крови' })
    const b = item('Группа крови', 'track', { videoId: 'v-1', artists: ['Кино'], album: 'Группа крови' })
    const c = item('Война', 'track', { videoId: 'v-other', artists: ['Кино'], album: 'Группа крови' })
    const d = item('Неизвестный бонус', 'track', { videoId: 'v-x', artists: ['Кино'], album: 'Группа крови' })
    const tracklists: AlbumTracklists = {
      [albumKey('Кино', 'Группа крови')]: {
        v: ['v-1', 'v-2', 'v-3'],
        t: ['группа крови', 'война', 'закрыть за собой дверь']
      }
    }
    expect(targetOrder('tracks', [a, d, b, c], { albumOrder: 'alpha', trackOrder: 'album' }, tracklists).map(i => i.title)).toEqual([
      'Группа крови',
      'Война',
      'Закрыть за собой дверь',
      'Неизвестный бонус'
    ])
  })

  it('незагруженные альбомы сохраняют текущий порядок треков без лишних ходов', () => {
    const items = [
      item('Z-track', 'track', { artists: ['Artist'], album: 'Loaded', videoId: 'l2' }),
      item('A-track', 'track', { artists: ['Artist'], album: 'Loaded', videoId: 'l1' }),
      item('Second', 'track', { artists: ['Artist'], album: 'Pending', videoId: 'p2' }),
      item('First', 'track', { artists: ['Artist'], album: 'Pending', videoId: 'p1' })
    ]
    const tracklists: AlbumTracklists = {
      [albumKey('Artist', 'Loaded')]: { v: ['l2', 'l1'], t: ['z-track', 'a-track'] }
    }
    const target = targetOrder('tracks', items, { albumOrder: 'alpha', trackOrder: 'album' }, tracklists)
    expect(target.map(i => i.title)).toEqual(['Z-track', 'A-track', 'Second', 'First'])
    expect(planMoves(items.map(i => i.id), target.map(i => i.id))).toHaveLength(0)
  })

  it('в список загрузки попадают только альбомы с 2+ уникальными видео и непустым названием', () => {
    const items = [
      item('S1', 'track', { artists: ['A'], album: 'Single', videoId: 's1' }),
      item('S1 dup', 'track', { artists: ['A'], album: 'Single', videoId: 's1' }),
      item('NoAlb1', 'track', { artists: ['A'], album: '', videoId: 'n1' }),
      item('NoAlb2', 'track', { artists: ['A'], album: '', videoId: 'n2' }),
      item('B1', 'track', { artists: ['B'], album: 'Full', videoId: 'b1' }),
      item('B2', 'track', { artists: ['B'], album: 'Full', videoId: 'b2' }),
      item('A1', 'track', { artists: ['A'], album: 'Cached', videoId: 'c1' }),
      item('A2', 'track', { artists: ['A'], album: 'Cached', videoId: 'c2' })
    ]
    const all = collectMultiTrackAlbums(items)
    expect(all.map(a => a.album)).toEqual(['Cached', 'Full'])
    const miss = missingAlbums(items, { [albumKey('A', 'Cached')]: { v: ['c1', 'c2'], t: ['a1', 'a2'] } })
    expect(miss.map(a => a.album)).toEqual(['Full'])
  })
})

describe('перенос между плейлистами', () => {
  it('вставляет на правильную позицию и удаляет из исходного', () => {
    const tracks = [item('A', 'track', { artists: ['a'] }), item('clip', 'music'), item('C', 'track', { artists: ['c'] })]
    const music = [item('alpha'), item('B', 'track', { artists: ['b'] }), item('delta')]
    const ops = planTransfers({ tracks, music })
    expect(ops.map(o => [o.item.title, o.to, o.insert, o.position])).toEqual([
      ['clip', 'music', true, 2],
      ['B', 'tracks', true, 1]
    ])
  })

  it('если элемент уже есть в целевом плейлисте, только удаляет', () => {
    const t = item('Song', 'track', { artists: ['x'] })
    const copy = { ...t, id: 'other' }
    const ops = planTransfers({ tracks: [copy], music: [item('m'), t] })
    expect(ops).toHaveLength(1)
    expect(ops[0]!.insert).toBe(false)
  })

  it('недоступные не переносятся', () => {
    const ops = planTransfers({ tracks: [item('Deleted video', 'music', { available: false })], music: [] })
    expect(ops).toHaveLength(0)
  })

  it('перенос учитывает порядок треков в альбоме', () => {
    const t1 = item('Intro', 'track', { videoId: 'v1', artists: ['A'], album: 'Alb' })
    const t3 = item('Outro', 'track', { videoId: 'v3', artists: ['A'], album: 'Alb' })
    const t2 = item('Middle', 'track', { videoId: 'v2', artists: ['A'], album: 'Alb' })
    const tracklists: AlbumTracklists = {
      [albumKey('A', 'Alb')]: { v: ['v1', 'v2', 'v3'], t: ['intro', 'middle', 'outro'] }
    }
    const ops = planTransfers({ tracks: [t1, t3], music: [t2] }, { albumOrder: 'alpha', trackOrder: 'album' }, tracklists)
    expect(ops).toHaveLength(1)
    expect(ops[0]!.position).toBe(1)
  })
})
