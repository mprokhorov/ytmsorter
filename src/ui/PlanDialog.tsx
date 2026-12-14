import { useMemo } from 'preact/hooks'
import { COST_ALBUM_LOOKUP, COST_WRITE } from '../config'
import { collectMultiTrackAlbums, missingAlbums, type AlbumTarget } from '../domain/albums'
import { targetOrder } from '../domain/order'
import { planMoves } from '../domain/plan'
import type { Role } from '../domain/types'
import { albumCache } from '../state/albums'
import { runFetchAlbums, runSort } from '../state/job'
import { busy, playlists, playlistTitle } from '../state/playlists'
import { msUntilPacificMidnight, quotaRemaining } from '../state/quota'
import { isWritable, sortOptions } from '../state/settings'
import { Dialog } from './Dialog'
import { ALBUMS, count, duration, MOVES, num, plural, UNITS } from './format'
import { Icon } from './icons'
import { PlanColumns, type PlanRow } from './PlanView'
import { Popup } from './Popup'
import { dialog, ROLE_LABEL } from './ui'

export function QuotaSummary({ cost, steps, perStep, label }: { cost: number; steps: number; perStep: number; label: string }) {
  const remaining = quotaRemaining.value
  const affordable = Math.floor(remaining / perStep)
  return (
    <div class="summary">
      <div class="summary__cell">
        <div class="summary__value">{num(steps)}</div>
        <div class="summary__label">{label}</div>
      </div>
      <div class="summary__cell">
        <div class="summary__value">{num(cost)}</div>
        <div class="summary__label">{UNITS[2]} квоты</div>
      </div>
      <div class="summary__cell">
        <div class="summary__value">{num(remaining)}</div>
        <div class="summary__label">осталось сегодня</div>
      </div>
      {cost > remaining && (
        <div class="alert alert--warn summary__alert">
          <Icon name="warning" size={18} />
          <span>
            Квоты на сегодня хватит примерно на {num(affordable)} из {num(steps)}. Когда квота закончится, выполнение остановится — его можно будет продолжить после полуночи по тихоокеанскому времени
          </span>
        </div>
      )}
    </div>
  )
}

export function ApplyGuard({ ids }: { ids: string[] }) {
  const locked = ids.filter(id => !isWritable(id))
  if (locked.length === 0) return null
  return (
    <div class="alert alert--lock">
      <Icon name="lock" size={18} />
      <span>
        Запись в {locked.map(id => `«${playlistTitle(id) || id}»`).join(' и ')} не разрешена — это только просмотр плана. Разрешить запись можно в настройках
      </span>
      <button class="btn btn--text" onClick={() => (dialog.value = { type: 'settings' })}>
        Настройки
      </button>
    </div>
  )
}

function AlbumsPanel({ total, missing, onFetch }: { total: number; missing: readonly AlbumTarget[]; onFetch: (batch: readonly AlbumTarget[]) => void }) {
  const loaded = total - missing.length
  const remaining = quotaRemaining.value
  const missingCost = missing.length * COST_ALBUM_LOOKUP
  const affordable = Math.floor(remaining / COST_ALBUM_LOOKUP)
  const halfBatch = Math.max(1, Math.floor(affordable / 2))
  return (
    <div class="albums-box">
      <div class="albums-box__head">
        <strong>
          {loaded > 0 ? `Загружены треклисты ${num(loaded)} из ${num(total)} альбомов` : `Нужно загрузить треклисты: ${count(missing.length, ALBUMS)}`}
        </strong>
        <span class="muted small">≈ {count(missingCost, UNITS)} квоты</span>
      </div>
      {missingCost > remaining ? (
        <div class="alert alert--warn">
          <Icon name="warning" size={18} />
          <span>
            {affordable > 0
              ? `Квоты на сегодня хватит примерно на ${count(affordable, ALBUMS)} из ${num(missing.length)}. Можно загрузить часть сейчас и отсортировать загруженную часть, а завтра продолжить с оставшихся альбомов`
              : `Квоты на сегодня не хватает для загрузки новых альбомов — она обновится через ${duration(msUntilPacificMidnight())}. Уже загруженную часть можно отсортировать сейчас, а завтра продолжить с оставшихся`}
          </span>
        </div>
      ) : (
        <p class="muted small">Для сортировки треков «как в альбоме» нужно загрузить порядок треков через поиск YouTube</p>
      )}
      {affordable > 0 && (
        <div class="albums-box__actions">
          {affordable >= missing.length ? (
            <button class="btn btn--outline" disabled={busy.value} onClick={() => onFetch(missing)}>
              Загрузить треклисты ({num(missing.length)})
            </button>
          ) : (
            <>
              {affordable >= 4 && (
                <button class="btn btn--outline" disabled={busy.value} onClick={() => onFetch(missing.slice(0, halfBatch))}>
                  Загрузить {count(halfBatch, ALBUMS)} (с запасом на сортировку)
                </button>
              )}
              <button class="btn btn--outline" disabled={busy.value} onClick={() => onFetch(missing.slice(0, affordable))}>
                Загрузить {count(affordable, ALBUMS)}
              </button>
            </>
          )}
        </div>
      )}
      <p class="muted small">Треки внутри незагруженных альбомов пока останутся в текущем порядке, чтобы не тратить квоту впустую</p>
    </div>
  )
}

export function PlanDialog({ role }: { role: Role }) {
  const state = playlists.value[role]
  const items = state?.items ?? []
  const opts = sortOptions()
  const tracklists = albumCache.value
  const needAlbumOrder = role === 'tracks' && opts.trackOrder === 'album'
  const allMulti = useMemo(() => (needAlbumOrder ? collectMultiTrackAlbums(items, opts) : []), [items, needAlbumOrder, opts.albumOrder, opts.trackOrder])
  const missing = useMemo(() => (needAlbumOrder ? missingAlbums(items, tracklists, opts) : []), [items, tracklists, needAlbumOrder, opts.albumOrder, opts.trackOrder])
  const plan = useMemo(() => {
    const target = targetOrder(role, items, opts, tracklists)
    const moves = planMoves(items.map(i => i.id), target.map(i => i.id))
    const final = new Map(target.map((i, n) => [i.id, n]))
    const moved = new Set(moves.map(m => m.id))
    const rows: PlanRow[] = items.map((item, from) => ({ item, from, to: final.get(item.id)!, moved: moved.has(item.id) }))
    return { moves, rows }
  }, [items, role, opts.albumOrder, opts.trackOrder, tracklists])

  if (!state) return null
  const close = () => (dialog.value = null)
  if (plan.moves.length === 0 && missing.length === 0) {
    return (
      <Popup icon="check" title="Уже отсортировано" action="Понятно" onAction={close} onClose={close}>
        Плейлист «{playlistTitle(state.id) || ROLE_LABEL[role]}» уже в нужном порядке. Изменения не нужны
      </Popup>
    )
  }
  const writable = isWritable(state.id)
  const cost = plan.moves.length * COST_WRITE
  const affordable = Math.floor(quotaRemaining.value / COST_ALBUM_LOOKUP)
  const apply = () => {
    dialog.value = null
    runSort(role, plan.moves)
  }
  const fetchAlbums = (batch: readonly AlbumTarget[]) => {
    dialog.value = null
    runFetchAlbums(batch)
  }

  return (
    <Dialog
      wide
      title={`Сортировка: ${ROLE_LABEL[role]}`}
      subtitle={playlistTitle(state.id)}
      onClose={close}
      footer={
        <>
          <button class="btn btn--ghost" onClick={close}>
            Отмена
          </button>
          {plan.moves.length > 0 ? (
            <button class="btn btn--primary" disabled={!writable || busy.value} onClick={apply}>
              Применить{missing.length > 0 ? ' часть' : ''} — {count(plan.moves.length, MOVES)}
            </button>
          ) : affordable > 0 ? (
            <button class="btn btn--primary" disabled={busy.value} onClick={() => fetchAlbums(missing.slice(0, affordable))}>
              Загрузить треклисты ({num(Math.min(missing.length, affordable))})
            </button>
          ) : (
            <button class="btn btn--primary" onClick={close}>
              Понятно
            </button>
          )}
        </>
      }
    >
      {missing.length > 0 && <AlbumsPanel total={allMulti.length} missing={missing} onFetch={fetchAlbums} />}
      {plan.moves.length > 0 && (
        <>
          <QuotaSummary cost={cost} steps={plan.moves.length} perStep={COST_WRITE} label={plural(plan.moves.length, MOVES)} />
          <ApplyGuard ids={[state.id]} />
          <PlanColumns rows={plan.rows} role={role} />
        </>
      )}
    </Dialog>
  )
}
