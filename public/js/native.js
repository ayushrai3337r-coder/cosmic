/* Update check for the Android app. It opens the new APK link in the phone browser, so the app needs no special permission. */
import { isApp, toast } from '/js/app.js';
export const plug = n => (isApp() && window.Capacitor && window.Capacitor.registerPlugin ? window.Capacitor.registerPlugin(n) : null);

export async function checkUpdate() {
  const U = plug('Upi');
  if (!U) return null;
  try {
    const [v, l] = await Promise.all([U.version(), fetch('/api/app-version').then(r => r.json())]);
    return l && l.code > v.code && l.url ? l : null;
  } catch (e) { return null; }
}
export function runUpdate(l) { window.open(l.url, '_blank'); toast('Download the file, open it and tap Install. Your data stays.'); return true; }

export async function updateBar() {
  if (!plug('Upi')) return;
  let last = 0; try { last = Number(localStorage.getItem('upd_chk') || 0); } catch (e) {}
  if (Date.now() - last < 3 * 3600e3) return;
  try { localStorage.setItem('upd_chk', Date.now()); } catch (e) {}
  const l = await checkUpdate();
  if (!l) return;
  const d = document.createElement('div');
  d.className = 'liquid-glass-strong';
  d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:60;display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:20px';
  d.innerHTML = '<div style="flex:1;font-size:.85rem"><b>New version available</b><div class="muted" style="font-size:.72rem">Install over the old app. Nothing is lost.</div></div><button class="btn white hoverable sm" id="upd-go">Update</button>';
  document.body.appendChild(d);
  d.querySelector('#upd-go').onclick = () => runUpdate(l);
}
