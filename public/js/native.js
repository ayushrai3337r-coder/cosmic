/* Helpers for the Android app only (update button, app block). On the website they do nothing. */
import { isApp, toast, esc } from '/js/app.js';
export const plug = n => (isApp() && window.Capacitor && window.Capacitor.registerPlugin ? window.Capacitor.registerPlugin(n) : null);

export async function checkUpdate() {
  const U = plug('Updater');
  if (!U) return null;
  try {
    const [v, l] = await Promise.all([U.version(), fetch('/api/app-version').then(r => r.json())]);
    return l && l.code > v.code && l.url ? l : null;
  } catch (e) { return null; }
}

export async function runUpdate(l, onPct) {
  const U = plug('Updater');
  let h = null;
  try { h = await U.addListener('progress', e => onPct && onPct(e.pct)); } catch (e) {}
  try { await U.install({ url: l.url }); return true; }
  catch (e) {
    const m = String((e && e.message) || e);
    toast(m.includes('PERMISSION') ? 'Allow "Install unknown apps" for AR Academy, come back and tap Update again.' : m);
    return false;
  } finally { if (h && h.remove) h.remove(); }
}

/* small bar at the bottom of every page when a newer app is out */
export async function updateBar() {
  if (!plug('Updater')) return;
  let last = 0; try { last = Number(localStorage.getItem('upd_chk') || 0); } catch (e) {}
  if (Date.now() - last < 3 * 3600e3) return;
  try { localStorage.setItem('upd_chk', Date.now()); } catch (e) {}
  const l = await checkUpdate();
  if (!l) return;
  const d = document.createElement('div');
  d.className = 'liquid-glass-strong';
  d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:60;display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:20px';
  d.innerHTML = '<div style="flex:1;font-size:.85rem"><b>New version available</b><div class="muted" style="font-size:.72rem" id="upd-s">Update without deleting the app</div></div><button class="btn white hoverable sm" id="upd-go">Update</button>';
  document.body.appendChild(d);
  d.querySelector('#upd-go').onclick = async e => {
    e.target.disabled = true;
    const ok = await runUpdate(l, p => { d.querySelector('#upd-s').textContent = 'Downloading ' + p + '%'; });
    e.target.disabled = false;
    if (ok) d.querySelector('#upd-s').textContent = 'Tap Install on the next screen';
  };
}
