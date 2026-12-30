import { useEffect, useState } from 'react';
import { isAccountName } from '../github/api';

export const VIEWS = ['pulls', 'repos', 'issues', 'findings', 'todos'] as const;
export type View = (typeof VIEWS)[number];
/** Not a valid GitHub name, so it can't hide a real account. */
export const SAMPLE = '~sample';

export type Route =
  | { page: 'start' }
  | { page: 'view'; account: string; view: View }
  | { page: 'repo'; account: string; repo: string };

export function parseRoute(hash: string): Route {
  const [account, section, repo] = hash
    .replace(/^#\/?/, '')
    .split('/')
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return '';
      }
    });
  if (!account) return { page: 'start' };
  if (section === 'repo' && repo) return { page: 'repo', account, repo };
  const view = VIEWS.find((name) => name === section) ?? 'pulls';
  return { page: 'view', account, view };
}

export const viewHref = (account: string, view: View) => `#/${account}/${view}`;
export const repoHref = (account: string, repo: string) =>
  `#/${account}/repo/${encodeURIComponent(repo)}`;

/** Where to carry on from last time, or null when there is nothing to resume. */
export function resumeHref(lastAccount: string, lastPage: string): string | null {
  if (!isAccountName(lastAccount)) return null;
  const last = parseRoute(lastPage);
  return last.page !== 'start' && last.account.toLowerCase() === lastAccount.toLowerCase()
    ? lastPage
    : viewHref(lastAccount, 'pulls');
}

export function useRoute(): Route {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return parseRoute(hash);
}
