import type { Theme } from '../lib/storage';
import { Icon } from './icons';

const NEXT = {
  system: { theme: 'light', icon: 'auto', label: 'Theme: follows your system' },
  light: { theme: 'dark', icon: 'sun', label: 'Theme: light' },
  dark: { theme: 'system', icon: 'moon', label: 'Theme: dark' },
} as const;

export function ThemeButton({ theme, onTheme }: { theme: Theme; onTheme: (t: Theme) => void }) {
  const { theme: next, icon, label } = NEXT[theme];
  return (
    <button
      type="button"
      className="button icon-only"
      title={`${label}. Click to change.`}
      aria-label={`${label}. Change theme`}
      onClick={() => onTheme(next)}
    >
      <Icon name={icon} />
    </button>
  );
}
