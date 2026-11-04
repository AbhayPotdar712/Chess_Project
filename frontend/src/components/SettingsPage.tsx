import { useCallback, useEffect, useState } from "react";
import { Activity, CheckCircle2, Clock3, LogOut, RefreshCw, Save, Settings2 } from "lucide-react";
import "./SettingsPage.css";

const API = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api").replace(/\/$/, "");

type Settings = {
  chesscom_username: string;
  auto_sync_enabled: boolean;
  sync_interval_minutes: number;
  last_sync_at: string | null;
  last_sync_status: string;
  last_sync_message: string | null;
  games_imported_last_sync: number;
};

const defaults: Settings = {
  chesscom_username: "the_morningstar07",
  auto_sync_enabled: false,
  sync_interval_minutes: 60,
  last_sync_at: null,
  last_sync_status: "never",
  last_sync_message: null,
  games_imported_last_sync: 0,
};

export default function SettingsPage({ onLogout }: { onLogout: () => void }) {
  const [settings, setSettings] = useState(defaults);
  const [health, setHealth] = useState("Checking local services…");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsResponse, healthResponse] = await Promise.all([
        fetch(`${API}/settings`),
        fetch(`${API}/health`),
      ]);
      if (!settingsResponse.ok) throw new Error(`Settings API returned ${settingsResponse.status}`);
      setSettings({ ...defaults, ...await settingsResponse.json() as Partial<Settings> });
      if (healthResponse.ok) {
        const data = await healthResponse.json();
        setHealth(`Database ${data.components?.database ?? "unknown"} · Stockfish ${data.components?.stockfish ?? "unknown"}`);
      } else setHealth("Local service status unavailable");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(() => loadSettings()); }, [loadSettings]);

  useEffect(() => {
    const poll = window.setInterval(() => {
      fetch(`${API}/settings`).then(response => response.ok ? response.json() : null)
        .then(data => { if (data) setSettings({ ...defaults, ...data }); })
        .catch(() => undefined);
    }, 30_000);
    return () => window.clearInterval(poll);
  }, []);

  async function saveSettings() {
    setWorking(true); setError(""); setMessage("");
    try {
      const response = await fetch(`${API}/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chesscom_username: settings.chesscom_username,
          auto_sync_enabled: settings.auto_sync_enabled,
          sync_interval_minutes: Number(settings.sync_interval_minutes),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || `Save failed (${response.status}).`);
      setSettings({ ...defaults, ...data });
      window.dispatchEvent(new Event("chess-settings-updated"));
      setMessage("Settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save settings.");
    } finally { setWorking(false); }
  }

  async function syncNow() {
    setWorking(true); setError(""); setMessage("");
    try {
      const response = await fetch(`${API}/settings/sync`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || `Sync failed (${response.status}).`);
      setMessage(data.message || "Sync complete.");
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sync games.");
      await loadSettings();
    } finally { setWorking(false); }
  }

  return <main className="settings-page">
    <header className="settings-header"><div><span className="settings-eyebrow"><Settings2 size={14}/> WORKSPACE PREFERENCES</span><h1>Settings</h1><p>Configure your Chess.com data sync and local services.</p></div></header>
    {loading ? <p className="settings-feedback">Loading settings…</p> : <>
      <section className="settings-card">
        <div className="settings-card-title"><div><h2>Chess.com data sync</h2><p>New archive games are checked on a schedule and imported into your local database.</p></div><Activity size={20}/></div>
        <label className="settings-field">Chess.com username<input value={settings.chesscom_username} onChange={event => setSettings({...settings, chesscom_username: event.target.value})} placeholder="your_username" /></label>
        <label className="settings-toggle"><input type="checkbox" checked={settings.auto_sync_enabled} onChange={event => setSettings({...settings, auto_sync_enabled: event.target.checked})}/><span><strong>Enable automatic sync</strong><small>Checks the latest two monthly archives for new games.</small></span></label>
        <label className="settings-field settings-interval"><span>Sync interval</span><select value={settings.sync_interval_minutes} onChange={event => setSettings({...settings, sync_interval_minutes: Number(event.target.value)})}><option value={1}>Every 1 minute</option><option value={5}>Every 5 minutes</option><option value={15}>Every 15 minutes</option><option value={30}>Every 30 minutes</option><option value={60}>Every hour</option><option value={180}>Every 3 hours</option><option value={360}>Every 6 hours</option><option value={1440}>Every 24 hours</option></select></label>
        <div className="settings-actions"><button onClick={() => void saveSettings()} disabled={working}><Save size={15}/> Save settings</button><button className="settings-secondary" onClick={() => void syncNow()} disabled={working}><RefreshCw size={15} className={working ? "settings-spinning" : ""}/> Sync now</button></div>
      </section>
      <section className="settings-card settings-status-card"><div><h2>Sync status</h2><p><Clock3 size={14}/> Last checked: {settings.last_sync_at ? new Date(settings.last_sync_at).toLocaleString() : "Not synced yet"}</p><p><CheckCircle2 size={14}/> {settings.last_sync_message || "No sync has run yet."}</p><small>Most recent sync imported {settings.games_imported_last_sync} new game(s). Status: {settings.last_sync_status}.</small></div><div className="settings-health"><span className="settings-status-dot"/>{health}</div></section>
      <section className="settings-card settings-logout-card"><div><h2>Workspace session</h2><p>Leave this workspace and return to the Chess.com username screen.</p></div><button onClick={onLogout}><LogOut size={15}/> Log out</button></section>
      {message && <p className="settings-feedback settings-success">{message}</p>}{error && <p className="settings-feedback settings-error">{error}</p>}
    </>}
  </main>;
}
