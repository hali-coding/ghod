import type { Copies } from './copies';
import { DEFAULT_TYPES, type ShownTypes } from './pullTypes';
import type { Choices } from './todos';

/** Browser storage can be blocked or full. ghod then works, it just forgets on reload. */
function read<T>(store: () => Storage, key: string): T | null {
  try {
    const text = store().getItem(key);
    return text === null ? null : (JSON.parse(text) as T);
  } catch {
    return null;
  }
}
function write(store: () => Storage, key: string, value: unknown) {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, JSON.stringify(value));
  } catch {
    // See above.
  }
}
const local = () => window.localStorage;
const session = () => window.sessionStorage;
const id = (account: string) => account.toLowerCase();

export type Theme = 'system' | 'light' | 'dark';
export interface Settings {
  theme: Theme;
  /** Which types of pull request are shown. */
  showTypes: ShownTypes;
  showForks: boolean;
  /** Shows repositories that have the topic for leaving them out. */
  showLeftOut: boolean;
  username: string;
  lastAccount: string;
  /** The address of the page last used in that account. */
  lastPage: string;
  /** Which defaults were in place when this was saved. */
  version: number;
}
const DEFAULTS: Settings = {
  theme: 'system',
  showTypes: DEFAULT_TYPES,
  showForks: false,
  showLeftOut: false,
  username: '',
  lastAccount: '',
  lastPage: '',
  version: 2,
};

export function loadSettings(): Settings {
  const { showDependabot, ...saved } =
    read<Partial<Settings> & { showDependabot?: boolean }>(local, 'ghod:settings') ?? {};
  // Version 1 saved its default, forks shown, even for people who never touched the switch.
  if (!saved.version) delete saved.showForks;
  // A damaged address must not keep the page from opening.
  if (typeof saved.lastPage !== 'string') delete saved.lastPage;
  // Before there were more types, Dependabot had a setting of its own.
  const old = showDependabot === undefined ? {} : { dependabot: showDependabot };
  const showTypes = { ...DEFAULT_TYPES, ...old, ...saved.showTypes };
  return { ...DEFAULTS, ...saved, showTypes, version: DEFAULTS.version };
}
export const saveSettings = (settings: Settings) => write(local, 'ghod:settings', settings);

export const loadChoices = (account: string): Choices =>
  read<Choices>(local, `ghod:choices:${id(account)}`) ?? {};
export const saveChoices = (account: string, choices: Choices) =>
  write(local, `ghod:choices:${id(account)}`, choices);

/** What the person decided by hand: true treats a repository as a fork, false does not. */
export type ForkMarks = Record<string, boolean>;
export function loadForkMarks(account: string): ForkMarks {
  const saved = read<ForkMarks | string[]>(local, `ghod:forks:${id(account)}`) ?? {};
  // An earlier version kept a plain list of names.
  return Array.isArray(saved) ? Object.fromEntries(saved.map((name) => [name, true])) : saved;
}
export const saveForkMarks = (account: string, marks: ForkMarks) =>
  write(local, `ghod:forks:${id(account)}`, Object.keys(marks).length > 0 ? marks : null);

/** Originals found for public repositories, so that each is looked up once. */
export const loadCopies = (account: string): Copies =>
  read<Copies>(local, `ghod:copies:${id(account)}`) ?? {};
export const saveCopies = (account: string, copies: Copies) =>
  write(local, `ghod:copies:${id(account)}`, copies);

/** Keys live in the tab's storage unless the person asked to be remembered on this device. */
export const loadKey = (account: string): string | null =>
  read<string>(session, `ghod:key:${id(account)}`) ??
  read<string>(local, `ghod:key:${id(account)}`);
export function saveKey(account: string, key: string, remember: boolean) {
  forgetKey(account);
  write(remember ? local : session, `ghod:key:${id(account)}`, key);
}
export function forgetKey(account: string) {
  write(session, `ghod:key:${id(account)}`, null);
  write(local, `ghod:key:${id(account)}`, null);
}

/** The number goes up when the saved form changes. Only public results are cached. Anything read with a key stays in memory. */
export const loadCache = <T>(name: string): { at: number; value: T } | null =>
  read(session, `ghod:cache2:${name.toLowerCase()}`);
export const saveCache = (name: string, value: unknown, at: number) =>
  write(session, `ghod:cache2:${name.toLowerCase()}`, { at, value });
