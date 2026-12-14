import { authError, authStatus, dismissRenewal, gisReady, renewalPrompt, requestToken } from '../auth/token'
import { storageProblem } from '../state/storage'
import { Icon, Logo } from './icons'
import { Popup } from './Popup'

export function Welcome() {
  const loading = authStatus.value === 'loading'
  return (
    <main class="welcome">
      <Logo size={72} />
      <h1>YTM Sorter</h1>
      <p>Ваши плейлисты YouTube Music — всегда актуальные и аккуратно отсортированные</p>
      <button class="btn btn--primary btn--large" disabled={loading} onClick={() => requestToken()}>
        {loading ? 'Загрузка…' : 'Войти через Google'}
      </button>
      {authError.value && <p class="welcome__error">{authError.value}</p>}
      <p class="muted small">Работает напрямую с YouTube Data API из вашего браузера. Никаких серверов и сторонних хранилищ</p>
    </main>
  )
}

export function Unconfigured() {
  return (
    <main class="welcome">
      <Logo size={72} />
      <h1>Нужен OAuth Client ID</h1>
      <p>
        Приложение собрано без <code>VITE_GOOGLE_CLIENT_ID</code>. Создайте Web OAuth client в Google Cloud Console и укажите его в <code>.env.local</code> для локального запуска или в переменной репозитория для GitHub Pages. Подробности — в README
      </p>
    </main>
  )
}

export function SessionExpired() {
  if (!renewalPrompt.value) return null
  const ready = gisReady.value
  return (
    <Popup
      top
      icon="lock"
      title="Сессия истекла"
      error={authError.value}
      action={ready ? 'Продлить сессию' : 'Загрузка…'}
      onAction={() => ready && requestToken(true)}
      onClose={dismissRenewal}
    >
      Google даёт доступ на час. Продлите сессию, чтобы продолжить. Все данные на месте
    </Popup>
  )
}

export function StorageBanner() {
  if (!storageProblem.value) return null
  return (
    <div class="banner">
      <Icon name="warning" size={20} />
      <span>{storageProblem.value}</span>
      <button class="icon-btn" title="Скрыть" aria-label="Скрыть" onClick={() => (storageProblem.value = null)}>
        <Icon name="close" size={20} />
      </button>
    </div>
  )
}
