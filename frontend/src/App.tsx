const OpeningIntelligencePage = lazy(() => import('./components/OpeningIntelligencePage'));
import { lazy, Suspense, useEffect, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  Activity, ArrowUpRight, BookOpen,
  BrainCircuit, CalendarDays, ChartNoAxesCombined,
  Crosshair, Flame, Gamepad2, Gauge, History,
  LayoutDashboard, Menu, MoreHorizontal, MoreVertical, Settings,
  RefreshCw, Search, Shield, Sparkles, Target, Trophy, X, Zap,
} from 'lucide-react'
import './App.css'
const GameReportPanel = lazy(() => import('./components/GameReportPanel'));
const GameHistoryPage = lazy(() => import('./components/GameHistoryPage'));
import { getPlayerStatistics, getPlayerPhaseAnalytics, getPlayerDna, getOpeningAnalytics, getRecentGames } from './services/api'
import type { PlayerStatistics, PlayerPhaseAnalytics, PlayerDna, OpeningAnalytics } from './types/chess'
import type { RecentGame } from './services/api'
import { getConfiguredUsername, setActiveWorkspacePlayer } from './services/appSettings'

const AICoachPage = lazy(() => import('./components/AICoachPage'));

const PlayerDnaPage = lazy(() => import('./components/PlayerDnaPage'));

const OpponentIntelligencePage = lazy(() => import('./components/OpponentIntelligencePage'));

const TrainingArenaPage = lazy(() => import('./components/TrainingArenaPage'));
const SettingsPage = lazy(() => import('./components/SettingsPage'));
const MonthlyPerformanceChart = lazy(() => import('./components/DashboardCharts').then((module) => ({ default: module.MonthlyPerformanceChart })));
const PlayerDnaRadarChart = lazy(() => import('./components/DashboardCharts').then((module) => ({ default: module.PlayerDnaRadarChart })));
const OpeningDonutChart = lazy(() => import('./components/DashboardCharts').then((module) => ({ default: module.OpeningDonutChart })));

type NavItem = {
  label: string
  icon: LucideIcon
}

type PrimaryPlayerProfile = {
  username: string
  display_name?: string | null
  country?: string | null
  avatar?: string | null
  title?: string | null
  joined?: number | null
  followers?: number | null
  url?: string | null
}

const navigation: NavItem[] = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Game Analysis', icon: Activity },
  { label: 'Opening Intelligence', icon: BookOpen },
  { label: 'AI Coach', icon: BrainCircuit },
  { label: 'Player DNA', icon: Crosshair },
  { label: 'Training Arena', icon: Target },
  { label: 'Game History', icon: History },
  { label: 'Opponent Intelligence', icon: Target },
]



const DEFAULT_USERNAME = 'the_morningstar07'
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api').replace(/\/$/, '')
const ARCHIVE_PROGRESS_KEY = 'chess-archive-sync-progress'

type ArchiveSyncProgress = {
  username: string
  total: number
  synced: number
  remaining: number
  percent: number
  status: 'syncing' | 'complete' | 'idle' | 'failed'
  updatedAt: string
}

function readArchiveProgress(): ArchiveSyncProgress | null {
  try {
    const saved = localStorage.getItem(ARCHIVE_PROGRESS_KEY)
    return saved ? JSON.parse(saved) as ArchiveSyncProgress : null
  } catch {
    return null
  }
}

function App() {
  const [hasEnteredWorkspace, setHasEnteredWorkspace] = useState(false)
  const [playerUsername, setPlayerUsername] = useState(DEFAULT_USERNAME)
  const [primaryPlayerUsername, setPrimaryPlayerUsername] = useState('')
  const [playerSearchText, setPlayerSearchText] = useState(DEFAULT_USERNAME)
  const [searchingPlayer, setSearchingPlayer] = useState(false)
  const [loginSyncMode, setLoginSyncMode] = useState<'recent' | 'full'>('recent')
  const [refreshingWorkspace, setRefreshingWorkspace] = useState(false)
  const [dashboardDataVersion, setDashboardDataVersion] = useState(0)
  const [archiveSyncProgress, setArchiveSyncProgress] = useState<ArchiveSyncProgress | null>(readArchiveProgress)
  const [playerSearchMessage, setPlayerSearchMessage] = useState('')
  const [playerSearchError, setPlayerSearchError] = useState('')
  const [activePage, setActivePage] = useState('Dashboard')
  const [selectedGameId, setSelectedGameId] = useState<number | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [primaryProfileOpen, setPrimaryProfileOpen] = useState(false)
  const [primaryProfile, setPrimaryProfile] = useState<PrimaryPlayerProfile | null>(null)
  const [primaryProfileLoading, setPrimaryProfileLoading] = useState(false)
  const [primaryProfileError, setPrimaryProfileError] = useState('')
  const [period, setPeriod] = useState('Last 9 months')
  const [statistics, setStatistics] = useState<PlayerStatistics | null>(null)
  const [statisticsLoading, setStatisticsLoading] = useState(true)
  const [statisticsError, setStatisticsError] = useState('')
  const [phaseAnalytics, setPhaseAnalytics] = useState<PlayerPhaseAnalytics | null>(null)
  const [phaseAnalyticsError, setPhaseAnalyticsError] = useState('')
  const [playerDna, setPlayerDna] = useState<PlayerDna | null>(null)
  const [playerDnaError, setPlayerDnaError] = useState('')
  const [openingAnalytics, setOpeningAnalytics] = useState<OpeningAnalytics | null>(null)
  const [openingAnalyticsError, setOpeningAnalyticsError] = useState('')
  const [recentGames, setRecentGames] = useState<RecentGame[]>([])
  const [recentGamesError, setRecentGamesError] = useState('')
  const [recentGamesLoading, setRecentGamesLoading] = useState(true)
  const primaryPlayerInitials = primaryPlayerUsername
    ? primaryPlayerUsername.slice(0, 2).toUpperCase()
    : 'CH'
  const displayedPrimaryProfile = primaryProfile?.username === primaryPlayerUsername ? primaryProfile : null

  function updateArchiveProgress(username: string, total: number, synced: number, status: ArchiveSyncProgress['status']) {
    const safeTotal = Math.max(0, total)
    const safeSynced = Math.min(safeTotal, Math.max(0, synced))
    const progress: ArchiveSyncProgress = {
      username,
      total: safeTotal,
      synced: safeSynced,
      remaining: Math.max(0, safeTotal - safeSynced),
      percent: safeTotal ? Math.round(safeSynced / safeTotal * 100) : 100,
      status,
      updatedAt: new Date().toISOString(),
    }
    setArchiveSyncProgress(progress)
    localStorage.setItem(ARCHIVE_PROGRESS_KEY, JSON.stringify(progress))
    window.dispatchEvent(new Event('chess-archive-sync-progress-updated'))
  }

  useEffect(() => {
    const refreshConfiguredPlayer = () => {
      void getConfiguredUsername().then(username => { setPlayerUsername(username); setPlayerSearchText(username) })
    }
    refreshConfiguredPlayer()
    window.addEventListener('chess-settings-updated', refreshConfiguredPlayer)
    return () => {
      window.removeEventListener('chess-settings-updated', refreshConfiguredPlayer)
    }
  }, [])

  useEffect(() => {
    if (!primaryPlayerUsername) {
      return
    }
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (controller.signal.aborted) return undefined
      setPrimaryProfileLoading(true)
      return fetch(`${API_BASE_URL}/players/${encodeURIComponent(primaryPlayerUsername)}`, { signal: controller.signal })
    }).then(response => response && response.json().then(data => ({ response, data })))
      .then(result => {
        if (!result) return
        if (!result.response.ok) throw new Error(result.data.detail || `Profile request failed (${result.response.status}).`)
        setPrimaryProfile(result.data.player as PrimaryPlayerProfile)
        setPrimaryProfileError('')
      })
      .catch(error => {
        if (error.name !== 'AbortError') {
          setPrimaryProfile(null)
          setPrimaryProfileError(error instanceof Error ? error.message : 'Unable to load the Chess.com profile.')
        }
      })
      .finally(() => { if (!controller.signal.aborted) setPrimaryProfileLoading(false) })
    return () => controller.abort()
  }, [primaryPlayerUsername])

  async function runArchiveSync(username: string, mode: 'recent' | 'full', displayName?: string | null, skipRecent = false) {
    const planResponse = await fetch(`${API_BASE_URL}/players/${encodeURIComponent(username)}/sync-plan?mode=${mode}&skip_recent=${skipRecent}`)
    const planData = await planResponse.json()
    if (!planResponse.ok) throw new Error(planData.detail || `Unable to prepare game sync (${planResponse.status}).`)

    const months = planData.months as Array<{ year: number; month: number }>
    const totalMonths = Number(planData.total_archive_months || 0)
    const syncedMonthKeys = new Set<string>((planData.cached_months || []).map((month: { year: number; month: number }) => `${month.year}-${month.month}`))
    const syncProgress = () => updateArchiveProgress(username, totalMonths, syncedMonthKeys.size, 'syncing')
    syncProgress()
    if (!months.length) {
      if (mode === 'recent') {
        setPlayerSearchMessage(`${displayName || username}: latest 3 months are ready. Checking older history in the background…`)
        await runArchiveSync(username, 'full', displayName, true)
      } else {
        updateArchiveProgress(username, totalMonths, totalMonths, 'complete')
        setPlayerSearchMessage(`${displayName || username}: full game history is up to date.`)
      }
      return
    }

    let imported = 0
    let skipped = 0
    let failed = 0
    for (const [index, archive] of months.entries()) {
      const label = `${archive.year}-${String(archive.month).padStart(2, '0')}`
      const stage = mode === 'recent' ? 'Recent archives' : 'Full history'
      setPlayerSearchMessage(`${displayName || username}: ${stage} · ${index + 1} of ${months.length} months (${label})…`)
      const response = await fetch(`${API_BASE_URL}/players/${encodeURIComponent(username)}/sync/${archive.year}/${archive.month}`, { method: 'POST' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || `Sync failed for ${label} (${response.status}).`)
      imported += Number(result.imported || 0)
      skipped += Number(result.skipped || 0)
      failed += Number(result.failed || 0)
      syncedMonthKeys.add(`${archive.year}-${archive.month}`)
      syncProgress()
      if ((index + 1) % 3 === 0 || index === months.length - 1) {
        setDashboardDataVersion(version => version + 1)
      }
    }

    const cachedNote = Number(planData.cached_months_skipped || 0)
      ? ` ${planData.cached_months_skipped} older months were already cached.`
      : ''
    setDashboardDataVersion(version => version + 1)
    if (mode === 'recent') {
      setPlayerSearchMessage(`${displayName || username}: latest 3 months are ready (${imported} new games). Continuing with older history in the background…`)
      await runArchiveSync(username, 'full', displayName, true)
      return
    }
    updateArchiveProgress(username, totalMonths, totalMonths, 'complete')
    setPlayerSearchMessage(`${displayName || username}: full history checked ${months.length} additional months; imported ${imported} games; ${skipped} already existed; ${failed} failed.${cachedNote} Full history is up to date.`)
  }

  async function syncWorkspacePlayer(inputUsername: string, refreshCurrent = false, establishLoginPlayer = false, mode: 'recent' | 'full' = 'recent') {
    const username = inputUsername.trim().toLowerCase()
    if (!username || username.length > 100 || /\s/.test(username)) {
      setPlayerSearchError('Enter a valid Chess.com username.')
      setPlayerSearchMessage('')
      return
    }
    if (refreshCurrent) setRefreshingWorkspace(true)
    else setSearchingPlayer(true)
    setPlayerSearchError('')
    setPlayerSearchMessage(refreshCurrent
      ? `Refreshing ${username} from Chess.com…`
      : 'Checking the Chess.com profile…')

    const prepareDashboard = () => {
      setPlayerUsername(username)
      setPlayerSearchText(refreshCurrent ? '' : username)
      setHasEnteredWorkspace(true)
      setActivePage('Dashboard')
      setSelectedGameId(null)
      setStatistics(null)
      setStatisticsLoading(true)
      setStatisticsError('')
      setPhaseAnalytics(null)
      setPhaseAnalyticsError('')
      setPlayerDna(null)
      setPlayerDnaError('')
      setOpeningAnalytics(null)
      setOpeningAnalyticsError('')
      setRecentGames([])
      setRecentGamesError('')
      setRecentGamesLoading(true)
      setDashboardDataVersion(version => version + 1)
    }

    if (establishLoginPlayer) {
      prepareDashboard()
      setPlayerSearchMessage('Opening your dashboard while checking the Chess.com profile…')
    }
    try {
      const response = await fetch(`${API_BASE_URL}/players/${encodeURIComponent(username)}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || `Player search failed (${response.status}).`)
      const player = data.player as PrimaryPlayerProfile
      setPrimaryProfile(player)
      setActiveWorkspacePlayer(username)
      setPlayerUsername(username)
      if (establishLoginPlayer) setPrimaryPlayerUsername(username)
      if (!establishLoginPlayer) prepareDashboard()
      setPlayerSearchMessage(mode === 'full'
        ? `Profile loaded. Full game history is syncing in the background; previously synced months will be reused.`
        : `Profile loaded. The latest 3 months are syncing first; full history will continue in the background.`)

      void runArchiveSync(username, mode, player.display_name).catch(error => {
        const lastProgress = readArchiveProgress()
        if (lastProgress?.username === username) {
          updateArchiveProgress(username, lastProgress.total, lastProgress.synced, 'failed')
        }
        setPlayerSearchMessage(error instanceof Error
          ? `Profile loaded, but game sync stopped: ${error.message}`
          : 'Profile loaded, but game sync stopped. Retry full history to continue.')
      })
    } catch (error) {
      if (establishLoginPlayer) setHasEnteredWorkspace(false)
      setPlayerSearchMessage('')
      setPlayerSearchError(error instanceof Error ? error.message : 'Unable to load this Chess.com player.')
    } finally {
      setSearchingPlayer(false)
      setRefreshingWorkspace(false)
    }
  }

  async function refreshPrimaryPlayer() {
    setRefreshingWorkspace(true)
    setPlayerSearchError('')
    setPlayerSearchMessage('Refreshing your logged-in Chess.com profile…')
    try {
      const username = primaryPlayerUsername
      if (!username) throw new Error('Log in with a Chess.com username before refreshing.')
      await syncWorkspacePlayer(username, true)
    } catch (error) {
      setPlayerSearchMessage('')
      setPlayerSearchError(error instanceof Error ? error.message : 'Unable to refresh the primary player.')
      setRefreshingWorkspace(false)
    }
  }

  function leaveWorkspace() {
    setHasEnteredWorkspace(false)
    setProfileMenuOpen(false)
    setPlayerSearchText('')
    setPlayerSearchError('')
    setPlayerSearchMessage('')
  }

  function openPrimaryProfile() {
    setPrimaryProfileOpen(true)
    if (!primaryPlayerUsername) {
      setPrimaryProfileError('Set a primary Chess.com username in Settings first.')
    }
  }

  useEffect(() => {
    let isMounted = true

    getOpeningAnalytics(playerUsername)
      .then((data) => {
        if (isMounted) {
          setOpeningAnalytics(data)
          setOpeningAnalyticsError('')
        }
      })
      .catch((error) => {
        console.error('Unable to load opening analytics:', error)
        if (isMounted) {
          setOpeningAnalyticsError('Opening analytics unavailable')
        }
      })

    return () => {
      isMounted = false
    }
  }, [playerUsername, dashboardDataVersion])

  useEffect(() => {
    let isMounted = true
    const refreshLiveDashboard = () => {
      getOpeningAnalytics(playerUsername).then(data => { if (isMounted) setOpeningAnalytics(data) }).catch(() => undefined)
      getRecentGames(playerUsername).then(data => { if (isMounted) setRecentGames(data) }).catch(() => undefined)
      getPlayerDna(playerUsername).then(data => { if (isMounted) setPlayerDna(data) }).catch(() => undefined)
      getPlayerPhaseAnalytics(playerUsername).then(data => { if (isMounted) setPhaseAnalytics(data) }).catch(() => undefined)
      getPlayerStatistics(playerUsername).then(data => { if (isMounted) setStatistics(data) }).catch(() => undefined)
    }
    const timer = window.setInterval(refreshLiveDashboard, 60_000)
    return () => { isMounted = false; window.clearInterval(timer) }
  }, [playerUsername, dashboardDataVersion])

  useEffect(() => {
    let isMounted = true
    getRecentGames(playerUsername)
      .then((items) => { if (isMounted) setRecentGames(items) })
      .catch(() => { if (isMounted) setRecentGamesError('Recent games unavailable') })
      .finally(() => { if (isMounted) setRecentGamesLoading(false) })
    return () => { isMounted = false }
  }, [playerUsername, dashboardDataVersion])

  const coachingRecommendations = Object.entries(phaseAnalytics?.phases ?? {})
    .filter(([, phase]) => phase.available && phase.accuracy !== null)
    .sort(([, a], [, b]) => (a.accuracy ?? 100) - (b.accuracy ?? 100))
    .slice(0, 4)
    .map(([key, phase]) => ({
      title: `Review ${key}`,
      detail: `${phase.accuracy?.toFixed(1)}% accuracy across ${phase.moves_analyzed} analyzed moves.`,
      priority: (phase.accuracy ?? 100) < 60 ? 'HIGH' : (phase.accuracy ?? 100) < 75 ? 'MEDIUM' : 'LOW',
    }))


  const openingColors = ['#16c8f5', '#438dff', '#e8c76a', '#9b7bdb', '#34485e']

  const rankedOpenings = (openingAnalytics?.openings ?? [])
    .filter((opening) => opening.name !== 'Unclassified')
    .sort((a, b) => b.games - a.games)

  const topOpenings = rankedOpenings.slice(0, 4)
  const otherOpenings = (openingAnalytics?.openings ?? [])
    .filter((opening) => !topOpenings.some((top) => top.name === opening.name))

  const openingChartData = [
    ...topOpenings.map((opening, index) => ({
      name: opening.name,
      value: opening.games,
      games: opening.games,
      winRate: opening.win_rate,
      color: openingColors[index],
    })),
    ...(otherOpenings.length ? [{
      name: 'Other / unclassified',
      value: otherOpenings.reduce((sum, opening) => sum + opening.games, 0),
      games: otherOpenings.reduce((sum, opening) => sum + opening.games, 0),
      winRate: otherOpenings.reduce((sum, opening) => sum + opening.wins, 0) /
        Math.max(1, otherOpenings.reduce((sum, opening) => sum + opening.games, 0)) * 100,
      color: openingColors[4],
    }] : []),
  ]



  const dnaData = playerDna?.metrics
    .filter((metric) => metric.value !== null)
    .map((metric) => ({
      skill: metric.label,
      score: metric.value as number,
    })) ?? []


  useEffect(() => {
    let isMounted = true

    getPlayerDna(playerUsername)
      .then((data) => {
        if (isMounted) {
          setPlayerDna(data)
          setPlayerDnaError('')
        }
      })
      .catch((error) => {
        console.error('Unable to load Player DNA:', error)
        if (isMounted) {
          setPlayerDnaError('Player DNA unavailable')
        }
      })

    return () => {
      isMounted = false
    }
  }, [playerUsername, dashboardDataVersion])



  useEffect(() => {
    let isMounted = true

    getPlayerPhaseAnalytics(playerUsername)
      .then((data) => {
        if (isMounted) {
          setPhaseAnalytics(data)
          setPhaseAnalyticsError('')
        }
      })
      .catch((error) => {
        console.error('Unable to load phase analytics:', error)
        if (isMounted) {
          setPhaseAnalyticsError('Phase analytics unavailable')
        }
      })

    return () => {
      isMounted = false
    }
  }, [playerUsername, dashboardDataVersion])



  useEffect(() => {
    let isMounted = true

    getPlayerStatistics(playerUsername)
      .then((data) => {
        if (isMounted) {
          setStatistics(data)
          setStatisticsError('')
        }
      })
      .catch((error) => {
        console.error('Unable to load player statistics:', error)
        if (isMounted) {
          setStatisticsError('Unable to load live statistics')
        }
      })
      .finally(() => {
        if (isMounted) {
          setStatisticsLoading(false)
        }
      })

    return () => {
      isMounted = false
    }
  }, [playerUsername, dashboardDataVersion])

  const isDashboard = activePage === 'Dashboard'

  if (!hasEnteredWorkspace) {
    return (
      <main className="workspace-login-screen">
        <section className="workspace-login-card">
          <div className="workspace-login-brand"><span>♞</span><div>CHESS<span>INTELLIGENCE</span></div></div>
          <div className="workspace-login-eyebrow">PUBLIC CHESS.COM PLAYER DATA</div>
          <h1>Open your chess workspace</h1>
          <p>Enter a Chess.com username to open the analytics dashboard. Game archives sync in the background.</p>
          <form onSubmit={event => { event.preventDefault(); void syncWorkspacePlayer(playerSearchText, false, true, loginSyncMode); }}>
            <label htmlFor="workspace-login-username">Chess.com username</label>
            <input
              id="workspace-login-username"
              value={playerSearchText}
              onChange={event => setPlayerSearchText(event.target.value)}
              placeholder="Enter a username"
              autoComplete="username"
              maxLength={100}
              required
            />
            <label htmlFor="workspace-login-sync-mode">Game history</label>
            <select id="workspace-login-sync-mode" value={loginSyncMode} onChange={event => setLoginSyncMode(event.target.value as 'recent' | 'full')} disabled={searchingPlayer}>
              <option value="recent">Latest 3 months, then full history in background (default)</option>
              <option value="full">Full history in background</option>
            </select>
            <button type="submit" disabled={searchingPlayer}>
              {searchingPlayer ? <RefreshCw size={16} className="workspace-search-spin" /> : <Search size={16} />}
              {searchingPlayer ? 'Loading profile…' : 'Continue to dashboard'}
            </button>
          </form>
          {(playerSearchMessage || playerSearchError) && (
            <p className={`workspace-login-feedback ${playerSearchError ? 'is-error' : ''}`} role={playerSearchError ? 'alert' : 'status'}>
              {playerSearchError || playerSearchMessage}
            </p>
          )}
          <div className="workspace-login-credit">Created by <strong>The_Morningstar07</strong></div>
        </section>
      </main>
    )
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><span>♞</span></div>
          <div>
            <div className="brand-name">CHESS<span>INTELLIGENCE</span></div>
            <div className="brand-caption">AI-POWERED CHESS ANALYTICS</div>
          </div>
          <button className="mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu">
            <X size={19} />
          </button>
        </div>

        <div className="sidebar-label">WORKSPACE</div>
        <nav className="nav-list">
          {navigation.map(({ label, icon: Icon }) => (
            <button
              key={label}
              className={`nav-item ${activePage === label ? 'active' : ''}`}
              onClick={() => { setActivePage(label); setSidebarOpen(false) }}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {label === 'AI Coach' && <span className="nav-dot" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="engine-status">
            <span className="status-pulse" />
            <div><strong>STOCKFISH</strong><small>Status checked when analysis starts</small></div>
            <span className="status-label">LOCAL</span>
          </div>
          <button className="nav-item settings-item" onClick={() => setActivePage('Settings')}>
            <Settings size={18} /><span>Settings</span>
          </button>
          <div className="profile-mini">
            <div className="avatar">{displayedPrimaryProfile?.avatar ? <img src={displayedPrimaryProfile.avatar} alt="" /> : primaryPlayerInitials}</div>
            <div className="profile-copy">
              <button className="profile-name-button" onClick={() => void openPrimaryProfile()}>{primaryPlayerUsername || 'Primary player not set'}</button>
              <small>Primary Chess.com player</small>
            </div>
            <button
              className="profile-menu-trigger"
              onClick={() => setProfileMenuOpen(open => !open)}
              aria-label="Open profile menu"
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
            ><MoreVertical size={19} /></button>
            {profileMenuOpen && <div className="profile-menu" role="menu">
              <button role="menuitem" onClick={leaveWorkspace}>Switch player</button>
              <button role="menuitem" onClick={leaveWorkspace}>Log out</button>
            </div>}
          </div>
          <div className="sidebar-copyright">© 2026 The_Morningstar07</div>
        </div>
      </aside>

      {sidebarOpen && <button className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar" />}

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open menu"><Menu size={21} /></button>
            <div className="breadcrumb">Workspace <span>/</span> <strong>{activePage}</strong></div>
          </div>
          <form className="workspace-player-search" onSubmit={event => { event.preventDefault(); void syncWorkspacePlayer(playerSearchText); }}>
            <input
              value={playerSearchText}
              onChange={event => setPlayerSearchText(event.target.value)}
              placeholder="Search Chess.com username"
              aria-label="Search Chess.com player profile"
              maxLength={100}
            />
            <button type="submit" disabled={searchingPlayer || refreshingWorkspace} aria-label="Load player dashboard">
              {searchingPlayer ? <RefreshCw size={15} className="workspace-search-spin" /> : <Search size={15} />}
              <span>{searchingPlayer ? 'Loading' : 'Load player'}</span>
            </button>
            <button
              type="button"
              className="workspace-refresh-button"
              onClick={() => void refreshPrimaryPlayer()}
              disabled={searchingPlayer || refreshingWorkspace}
              aria-label="Refresh and sync the primary player from Settings"
              title="Refresh and sync the primary player configured in Settings"
            >
              <RefreshCw size={15} className={refreshingWorkspace ? 'workspace-search-spin' : ''} />
              <span>{refreshingWorkspace ? 'Syncing' : 'Refresh primary'}</span>
            </button>
          </form>
          <div className="topbar-actions">
            <button className="connection primary-profile-trigger" onClick={() => void openPrimaryProfile()}>
              <span className="status-pulse" /> {primaryPlayerUsername ? `Player: ${primaryPlayerUsername}` : 'Primary player not set'}
            </button>
            <div className="top-avatar">{displayedPrimaryProfile?.avatar ? <img src={displayedPrimaryProfile.avatar} alt="" /> : primaryPlayerInitials}</div>
          </div>
        </header>
        {(playerSearchError || playerSearchMessage) && <div className={`workspace-search-feedback ${playerSearchError ? 'is-error' : ''}`} role={playerSearchError ? 'alert' : 'status'}>{playerSearchError || playerSearchMessage}</div>}

        {isDashboard ? (
          <div className="dashboard-content">
            <section className="welcome-row">
              <div>
                <div className="eyebrow"><span className="eyebrow-line" /> YOUR PERSONAL CHESS COMMAND CENTER</div>
                <h1>Player dashboard: <span>{playerUsername}</span></h1>
                <p className="welcome-subtitle">Chess.com profile, game history, patterns, and performance.</p>
              </div>
              <div className="welcome-actions">
                <span className="date-button"><CalendarDays size={15} /> All imported games</span>
                <button className="primary-button" onClick={() => setActivePage('Game Analysis')}><Zap size={16} /> Analyze a game</button>
              </div>
            </section>

            <section className="metric-grid">
              <MetricCard
                icon={Gamepad2}
                label="TOTAL GAMES"
                value={statistics ? statistics.total_games.toLocaleString() : statisticsLoading ? '...' : '--'}
                change="DATABASE RECORDS"
                note="All imported games"
                tone="cyan"
              />
              <MetricCard
                icon={Target}
                label="WIN RATE"
                value={statistics ? `${statistics.win_rate}%` : statisticsLoading ? '...' : '--'}
                change="OVERALL PERFORMANCE"
                note="Wins / completed games"
                tone="blue"
              />
              <MetricCard
                icon={Trophy}
                label="TOTAL WINS"
                value={statistics ? statistics.wins.toLocaleString() : statisticsLoading ? '...' : '--'}
                change="GAMES WON"
                note="Across all time controls"
                tone="gold"
              />
              <MetricCard
                icon={Flame}
                label="TOTAL LOSSES"
                value={statistics ? statistics.losses.toLocaleString() : statisticsLoading ? '...' : '--'}
                change="GAMES LOST"
                note="Across all time controls"
                tone="gold"
              />
            </section>
            {statisticsError && (
              <p role="alert" className="welcome-subtitle">{statisticsError}</p>
            )}

            <section className="main-grid">
              <div className="panel rating-panel">
                <PanelHeading icon={ChartNoAxesCombined} title="Monthly game performance" subtitle="Actual wins, losses and draws">
                  <select value={period} onChange={(e) => setPeriod(e.target.value)} className="period-select">
                    <option>All time</option>
                    <option>Last 9 months</option>
                    <option>Last 6 months</option>
                    <option>Last 3 months</option>
                  </select>
                </PanelHeading>
                <div className="chart-summary">
                  <strong>{statistics ? statistics.total_games.toLocaleString() : statisticsLoading ? '...' : '--'}</strong>
                  <span className="positive">GAMES IMPORTED</span>
                </div>
                <div className="rating-chart">
                  <Suspense fallback={<div className="chart-loading">Loading chart…</div>}>
                    <MonthlyPerformanceChart data={(statistics?.monthly_performance ?? []).slice(period === 'Last 3 months' ? -3 : period === 'Last 6 months' ? -6 : period === 'Last 9 months' ? -9 : 0)} />
                  </Suspense>
                </div>
              </div>

              <div className="panel phase-panel">
                <PanelHeading
                  icon={Gauge}
                  title="Performance by phase"
                  subtitle="Stockfish-evaluated move accuracy"
                />
                <div className="phase-list">
                  {([
                    { key: 'opening', label: 'Opening', icon: BookOpen },
                    { key: 'middlegame', label: 'Middlegame', icon: Zap },
                    { key: 'endgame', label: 'Endgame', icon: Shield },
                  ] as const).map(({ key, label, icon: PhaseIcon }) => {
                    const phase = phaseAnalytics?.phases[key]
                    const accuracy = phase?.accuracy

                    return (
                      <div className="phase-item" key={key}>
                        <div className="phase-item-heading">
                          <span className="phase-item-label">
                            <PhaseIcon size={15} />
                            {label}
                          </span>
                          <strong>
                            {phaseAnalytics
                              ? phase?.available && accuracy !== null && accuracy !== undefined
                                ? `${accuracy.toFixed(1)}%`
                                : 'N/A'
                              : phaseAnalyticsError
                                ? 'N/A'
                                : '...'}
                          </strong>
                        </div>
                        <div className="phase-progress-track">
                          <div
                            className="phase-progress-fill"
                            style={{
                              width: `${Math.min(100, Math.max(0, accuracy ?? 0))}%`,
                            }}
                          />
                        </div>
                        <div className="phase-item-meta">
                          {phase?.available
                            ? `${phase.moves_analyzed.toLocaleString()} moves · ${phase.games_analyzed.toLocaleString()} games analyzed`
                            : 'No analyzed moves available'}
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div className="phase-foot">
                  <span className="tiny-blue-dot" />
                  {phaseAnalytics
                    ? `${phaseAnalytics.total_moves_analyzed.toLocaleString()} moves analyzed across ${phaseAnalytics.total_games_analyzed.toLocaleString()} games`
                    : phaseAnalyticsError || 'Loading Stockfish analytics...'}
                </div>
              </div>

              <div className="panel games-panel">
                <PanelHeading icon={Gamepad2} title="Recent games" subtitle="Your latest encounters">
                  <button className="text-action" onClick={() => setActivePage('Game History')}>View all <ArrowUpRight size={14} /></button>
                </PanelHeading>
                <div className="game-list">
                  {recentGamesError ? <p role="alert">{recentGamesError}</p> : recentGames.length ? recentGames.map((game, index) => {
                    const isWhite = (game.white ?? '').toLowerCase() === playerUsername
                    const opponent = isWhite ? game.black : game.white
                    const outcome = game.result === '1/2-1/2' ? 'D' : game.result === '*' ? '—' : (game.result === '1-0') === isWhite ? 'W' : 'L'
                    const playedAt = game.played_at ? new Date(game.played_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : 'Date unavailable'
                    return (
                      <div className="game-row" key={game.id}>
                        <div className={`game-piece piece-${index % 4}`}><span>♟</span></div>
                        <div className="game-info"><strong>vs {opponent || 'Unknown opponent'}</strong><small>{playedAt} · {game.time_control || 'Time control unavailable'} · #{game.id}</small></div>
                        <span className={`result-badge ${outcome === 'W' ? 'win' : outcome === 'L' ? 'loss' : ''}`}>{outcome}</span>
                      </div>
                    )
                  }) : <p>{recentGamesLoading ? 'Loading recent games…' : 'No imported games available.'}</p>}
                </div>
              </div>

              <div className="panel openings-panel">
                <PanelHeading icon={BookOpen} title="Opening intelligence" subtitle="Your most played openings">
                  <button
                    className="subtle-icon"
                    aria-label="View opening intelligence"
                    onClick={() => setActivePage('Opening Intelligence')}
                  >
                    <MoreHorizontal size={18} />
                  </button>
                </PanelHeading>
                {openingAnalytics ? (
                  <div className="opening-content">
                    <div className="donut-wrap">
                      <Suspense fallback={<div className="chart-loading">Loading chart…</div>}>
                        <OpeningDonutChart data={openingChartData} />
                      </Suspense>
                      <div className="donut-center">
                        <strong>{openingAnalytics.parsed_games.toLocaleString()}</strong>
                        <span>GAMES</span>
                      </div>
                    </div>
                    <div className="opening-legend">
                      {openingChartData.map((opening) => (
                        <div className="legend-row" key={opening.name}>
                          <span className="legend-dot" style={{ background: opening.color }} />
                          <span title={opening.name}>{opening.name}</span>
                          <strong>
                            {opening.games.toLocaleString()}
                            <small> · {opening.winRate.toFixed(1)}%</small>
                          </strong>
                        </div>
                      ))}
                      <div className="opening-data-note">
                        {openingAnalytics.classified_games.toLocaleString()} classified ·
                        {' '}{openingAnalytics.unclassified_games.toLocaleString()} unclassified
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="opening-data-empty">
                    {openingAnalyticsError || 'Loading opening statistics...'}
                  </div>
                )}
              </div>

              <div className="panel dna-panel">
                <PanelHeading icon={Crosshair} title="Player DNA" subtitle="Your playing profile" />
                <div className="radar-wrap">
                  {dnaData.length >= 3 ? (
                    <Suspense fallback={<div className="chart-loading">Loading chart…</div>}>
                      <PlayerDnaRadarChart data={dnaData} />
                    </Suspense>
                  ) : (
                    <div className="dna-empty">
                      {playerDnaError || (playerDna ? 'More analyzed data is needed to build this profile.' : 'Loading Player DNA...')}
                    </div>
                  )}
                </div>
                <div className="dna-foot">
                  <span>DATA-BASED PROFILE</span>
                  <span className="dna-score">
                    {playerDna
                      ? `${playerDna.analyzed_moves.toLocaleString()}`
                      : '--'}
                    <span> analyzed moves</span>
                  </span>
                </div>
              </div>

              <div className="panel coach-panel">
                <div className="coach-heading">
                  <div className="coach-icon"><BrainCircuit size={21} /></div>
                  <div><div className="panel-title">AI Coach <span className="beta-tag">BETA</span></div><div className="panel-subtitle">Your next moves start here</div></div>
                  <span className="coach-online"><i /> LOCAL</span>
                </div>
                <div className="coach-message">
                  <Sparkles size={15} />
                  <p>Recommendations use saved Stockfish phase evaluations. Review the sample sizes before drawing conclusions.</p>
                </div>
                <div className="improvement-list">
                  {coachingRecommendations.map((item, index) => (
                    <div className="improvement-row" key={item.title}>
                      <div className={`improvement-number n-${index}`}>{String(index + 1).padStart(2, '0')}</div>
                      <div className="improvement-copy"><strong>{item.title}</strong><small>{item.detail}</small></div>
                      <span className={`priority priority-${item.priority.toLowerCase()}`}>{item.priority}</span>
                    </div>
                  ))}
                  {coachingRecommendations.length === 0 && <p>{phaseAnalyticsError || 'Analyze games with Stockfish to create evidence-based coaching signals.'}</p>}
                </div>
                <button className="coach-button" onClick={() => setActivePage('AI Coach')}>Explore coaching insights <ArrowUpRight size={15} /></button>
              </div>
            </section>

            <footer className="dashboard-footer">
              <span><span className="tiny-blue-dot" /> PUBLIC PLAYER DATA</span>
              <span>CHESS INTELLIGENCE <b>·</b> PLAYER WORKSPACE</span>
              <span>© 2026 The_Morningstar07</span>
            </footer>
          </div>
        ) : activePage === 'Opening Intelligence' ? (
          <Suspense fallback={<div className="dashboard-content">Loading Opening Intelligence...</div>}>
            <OpeningIntelligencePage
              analytics={openingAnalytics}
              error={openingAnalyticsError}
            />
          </Suspense>
        ) : activePage === 'Game Analysis' ? (
          <div className="dashboard-content">
            <Suspense fallback={<div>Loading Game Analysis...</div>}>
              <GameReportPanel initialGameId={selectedGameId} />
            </Suspense>
          </div>
        ) : activePage === 'Game History' ? (
          <Suspense fallback={<div className="dashboard-content">Loading Game History...</div>}>
            <GameHistoryPage
              onAnalyzeGame={(gameId) => {
                setSelectedGameId(gameId);
                setActivePage('Game Analysis');
              }}
            />
          </Suspense>
        ) : activePage === 'AI Coach' ? (
          <Suspense fallback={<div className="dashboard-content">Loading AI Coach...</div>}>
            <AICoachPage />
          </Suspense>
        ) : activePage === 'Player DNA' ? (
          <Suspense fallback={<div className="dashboard-content">Loading Player DNA...</div>}>
            <PlayerDnaPage />
          </Suspense>
        ) : activePage === 'Opponent Intelligence' ? (
          <Suspense fallback={<div className="dashboard-content">Loading Opponent Intelligence...</div>}>
            <OpponentIntelligencePage />
          </Suspense>
        ) : activePage === 'Training Arena' ? (
          <Suspense fallback={<div className="dashboard-content">Loading Training Arena...</div>}>
            <TrainingArenaPage />
          </Suspense>
        ) : activePage === 'Settings' ? (
          <Suspense fallback={<div className="dashboard-content">Loading Settings...</div>}>
            <SettingsPage onLogout={leaveWorkspace} username={playerUsername} archiveProgress={archiveSyncProgress} />
          </Suspense>
        ) : (
          <section className="module-placeholder">
            <div className="placeholder-icon"><Sparkles size={28} /></div>
            <div className="eyebrow"><span className="eyebrow-line" /> CHESS INTELLIGENCE MODULE</div>
            <h1>{activePage}</h1>
            <p>This module is part of the dashboard roadmap. We'll build it next and connect it to your local chess analysis system.</p>
            <button className="primary-button" onClick={() => setActivePage('Dashboard')}><LayoutDashboard size={16} /> Return to dashboard</button>
          </section>
        )}
      </main>
      {primaryProfileOpen && <div className="primary-profile-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPrimaryProfileOpen(false) }}>
        <section className="primary-profile-dialog" role="dialog" aria-modal="true" aria-labelledby="primary-profile-heading">
          <button className="primary-profile-close" onClick={() => setPrimaryProfileOpen(false)} aria-label="Close profile"> <X size={18}/></button>
          <div className="primary-profile-heading">
            {displayedPrimaryProfile?.avatar ? <img src={displayedPrimaryProfile.avatar} alt="" /> : <div className="primary-profile-avatar">{primaryPlayerInitials}</div>}
            <div><span>PRIMARY CHESS.COM PROFILE</span><h2 id="primary-profile-heading">{displayedPrimaryProfile?.display_name || primaryPlayerUsername || 'Player profile'}</h2><p>@{displayedPrimaryProfile?.username || primaryPlayerUsername}</p></div>
          </div>
          {primaryProfileLoading ? <p className="primary-profile-state">Loading public profile…</p> : primaryProfileError ? <p className="primary-profile-state is-error" role="alert">{primaryProfileError}</p> : <>
            <div className="primary-profile-grid">
              <div><span>Title</span><strong>{displayedPrimaryProfile?.title || 'Untitled'}</strong></div>
              <div><span>Country</span><strong>{displayedPrimaryProfile?.country?.toUpperCase() || 'Unavailable'}</strong></div>
              <div><span>Followers</span><strong>{displayedPrimaryProfile?.followers?.toLocaleString() ?? 'Unavailable'}</strong></div>
              <div><span>Joined</span><strong>{displayedPrimaryProfile?.joined ? new Date(displayedPrimaryProfile.joined * 1000).getFullYear() : 'Unavailable'}</strong></div>
            </div>
            {displayedPrimaryProfile?.url && <a className="primary-profile-link" href={displayedPrimaryProfile.url} target="_blank" rel="noreferrer">Open Chess.com profile ↗</a>}
          </>}
        </section>
      </div>}
    </div>
  )
}

function MetricCard({ icon: Icon, label, value, change, note, tone }: {
  icon: LucideIcon; label: string; value: string; change: string; note: string; tone: string
}) {
  return (
    <div className="metric-card">
      <div className={`metric-icon ${tone}`}><Icon size={19} /></div>
      <div className="metric-body">
        <span className="metric-label">{label}</span>
        <strong className="metric-value">{value}</strong>
        <div className="metric-change"><span>{change}</span><small>{note}</small></div>
      </div>
      <div className="metric-spark"><Activity size={28} /></div>
    </div>
  )
}

function PanelHeading({ icon: Icon, title, subtitle, children }: {
  icon: LucideIcon; title: string; subtitle: string; children?: React.ReactNode
}) {
  return (
    <div className="panel-heading">
      <div className="panel-heading-main">
        <div className="panel-heading-icon"><Icon size={17} /></div>
        <div><h2>{title}</h2><p>{subtitle}</p></div>
      </div>
      {children}
    </div>
  )
}



export default App
