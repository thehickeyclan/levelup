'use client';
import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { marketAppearance, MARKET_APPEARANCE_KEY, MARKET_APPEARANCE_EVENT, type MarketAppearance } from '@/lib/market/appearance';

function snapshot() {
  return marketAppearance(document.documentElement.dataset.guildAppearance);
}
function subscribe(onChange: () => void) {
  function sync(event: StorageEvent) {
    if (event.key === MARKET_APPEARANCE_KEY || event.key === null) {
      document.documentElement.dataset.guildAppearance = marketAppearance(event.newValue);
      onChange();
    }
  }
  window.addEventListener(MARKET_APPEARANCE_EVENT, onChange);
  window.addEventListener('storage', sync);
  return () => { window.removeEventListener(MARKET_APPEARANCE_EVENT,onChange); window.removeEventListener('storage',sync); };
}
function change(mode: MarketAppearance) {
  document.documentElement.dataset.guildAppearance = mode;
  try { localStorage.setItem(MARKET_APPEARANCE_KEY, mode); } catch { /* session still works */ }
  window.dispatchEvent(new Event(MARKET_APPEARANCE_EVENT));
}
export function MarketAppearanceControl({ compact = false }: { compact?: boolean }) {
  const mode = useSyncExternalStore(subscribe,snapshot,()=> 'light' as MarketAppearance);
  if (compact) return <button type="button" className="guild-appearance-icon" aria-label={mode === 'light' ? 'Switch Market to dark mode' : 'Switch Market to light mode'} title="Market appearance" onClick={()=>change(mode === 'light'?'dark':'light')}>{mode === 'light' ? <Moon size={20} aria-hidden/>:<Sun size={20} aria-hidden/>}</button>;
  return <div className="guild-appearance-setting" role="group" aria-label="Market appearance">
    <div><p className="font-semibold text-sm">Market appearance</p><p className="text-xs text-muted-foreground">Home and Market on this device</p></div>
    <div className="guild-appearance-options">
      <button type="button" aria-pressed={mode==='light'} onClick={()=>change('light')}><Sun size={16} aria-hidden/>Light</button>
      <button type="button" aria-pressed={mode==='dark'} onClick={()=>change('dark')}><Moon size={16} aria-hidden/>Dark</button>
    </div>
  </div>;
}
