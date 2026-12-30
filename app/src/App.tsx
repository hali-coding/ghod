import { useCallback, useEffect, useMemo, useState } from 'react';
import { FindingsView } from './components/FindingsView';
import { Header } from './components/Header';
import { IssuesView } from './components/IssuesView';
import { KeyDialog } from './components/KeyDialog';
import { Notice } from './components/Notice';
import { PullsView } from './components/PullsView';
import { ReposView } from './components/ReposView';
import { RepoView } from './components/RepoView';
import { SettingsDialog } from './components/SettingsDialog';
import { Start } from './components/Start';
import { SwitchDialog } from './components/SwitchDialog';
import { TodosView } from './components/TodosView';
import { getHeadCommit, isAccountName, LEAVE_OUT, signalQueries } from './github/api';
import { countFindings } from './lib/counts';
import {
  countForks,
  excludeRepos,
  forkNames,
  includeLeftOut,
  leftOutNames,
  markForks,
} from './lib/forks';
import { checkAll } from './lib/health';
import type { Dashboard } from './lib/load';
import { visiblePulls } from './lib/pullTypes';
import { repoHref, resumeHref, SAMPLE, useRoute, type View, viewHref } from './lib/route';
import {
  forgetKey,
  loadChoices,
  loadForkMarks,
  loadKey,
  loadSettings,
  type Settings,
  saveChoices,
  saveForkMarks,
  saveKey,
  saveSettings,
} from './lib/storage';
import { applyChoices, buildTodos, type Choices, pruneChoices, type Todo } from './lib/todos';
import {
  useCopies,
  useDashboard,
  useIgnoredCommits,
  useOtherForks,
  useRunning,
} from './lib/useDashboard';

const START_TITLE = document.title;

export function App() {
  const route = useRoute();
  const [settings, setSettings] = useState(loadSettings);
  const change = useCallback((next: Partial<Settings>) => {
    setSettings((current) => {
      const merged = { ...current, ...next };
      saveSettings(merged);
      return merged;
    });
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  const requested = route.page === 'start' ? null : route.account;
  const account =
    requested && (requested === SAMPLE || isAccountName(requested)) ? requested : null;

  const resume =
    route.page === 'start' ? resumeHref(settings.lastAccount, settings.lastPage) : null;
  useEffect(() => {
    // Replacing keeps the empty address out of the history, so Back does not land here again.
    if (resume) window.location.replace(resume);
  }, [resume]);

  useEffect(() => {
    if (!account) document.title = START_TITLE;
  }, [account]);

  if (resume) return null;
  if (!account) {
    return (
      <Start
        invalid={requested}
        lastAccount={settings.lastAccount}
        theme={settings.theme}
        onTheme={(theme) => change({ theme })}
      />
    );
  }
  // Remounting per account keeps one account's key, choices and filters away from the next.
  return (
    <Workspace key={account.toLowerCase()} account={account} settings={settings} change={change} />
  );
}

interface WorkspaceProps {
  account: string;
  settings: Settings;
  change: (next: Partial<Settings>) => void;
}

function Workspace({ account, settings, change }: WorkspaceProps) {
  const route = useRoute();
  const isSample = account === SAMPLE;
  const [key, setKey] = useState(() => (isSample ? null : loadKey(account)));
  const [choices, setChoices] = useState<Choices>(() => loadChoices(account));
  const [marks, setMarks] = useState(() => loadForkMarks(account));
  const [keyOpen, setKeyOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { showTypes, showForks, showLeftOut } = settings;
  const board = useDashboard(account, key, settings.username, showLeftOut);
  // Left out by their topic on GitHub, unless the settings here say to show them.
  const tagged = useMemo(() => leftOutNames(board.data), [board.data]);
  const leftOut = useMemo(() => (showLeftOut ? new Set<string>() : tagged), [showLeftOut, tagged]);
  const kept = useMemo(
    () => (showLeftOut ? includeLeftOut(board.data) : excludeRepos(board.data, leftOut)),
    [board.data, leftOut, showLeftOut],
  );
  const { copies, complete: copiesKnown } = useCopies(
    board.client,
    account,
    kept.repos,
    !showForks && kept.done,
  );
  // `all` has every repository that is kept. `data` leaves out forks when they are switched off.
  const all = useMemo(() => markForks(kept, copies, marks), [kept, copies, marks]);
  const otherForks = useOtherForks(
    board.client,
    all.account?.login ?? null,
    !showForks && all.done && all.hasMoreRepos,
  );
  const forks = useMemo(() => {
    const byHand = Object.keys(marks).filter((name) => marks[name]);
    const others = [...(otherForks ?? []), ...byHand].filter((name) => !leftOut.has(name));
    return forkNames(all, others);
  }, [all, otherForks, marks, leftOut]);
  const data = useMemo(() => (showForks ? all : excludeRepos(all, forks)), [all, forks, showForks]);

  const running = useRunning(board.client, account, data.repos, board.readAt);

  const health = useMemo(
    () => checkAll(all, isSample || Boolean(key), board.readAt ?? Date.now()),
    [all, isSample, key, board.readAt],
  );

  const read = board.data;
  const found = data.account?.login;
  const page =
    route.page === 'repo'
      ? repoHref(account, route.repo)
      : viewHref(account, route.page === 'view' ? route.view : 'pulls');
  useEffect(() => {
    if (found && !isSample) change({ lastAccount: found, lastPage: page });
  }, [found, isSample, page, change]);

  const shownName = route.page === 'repo' ? route.repo : (found ?? (isSample ? 'sample' : account));
  useEffect(() => {
    document.title = `ghod (${shownName})`;
  }, [shownName]);

  useEffect(() => saveChoices(account, choices), [account, choices]);
  useEffect(() => saveForkMarks(account, marks), [account, marks]);
  useEffect(() => {
    // Choices in repositories that are left out stay, in case they come back.
    if (read.done) setChoices((current) => pruneChoices(current, read.pulls, read.findings));
  }, [read.done, read.pulls, read.findings]);

  const staleUrl = useMemo(() => {
    const query = signalQueries(found ?? account, settings.username || null, Date.now()).stale;
    return `https://github.com/search?type=pullrequests&q=${encodeURIComponent(query ?? '')}`;
  }, [found, account, settings.username]);
  const todosFrom = useCallback(
    (from: Dashboard) =>
      from.signals
        ? buildTodos(from.signals, from.findings, {
            login: found ?? account,
            showTypes,
            staleUrl,
          })
        : [],
    [found, account, showTypes, staleUrl],
  );
  const todos = useMemo(() => todosFrom(data), [todosFrom, data]);
  const commits = useIgnoredCommits(board.client, choices, data.done);
  const sorted = useMemo(() => applyChoices(todos, choices, commits), [todos, choices, commits]);

  const forkCounts = useMemo(
    () =>
      countForks(all, forks, applyChoices(todosFrom(all), choices, commits).open, {
        showTypes,
        allForksKnown: copiesKnown && (!all.hasMoreRepos || otherForks !== null),
      }),
    [all, forks, todosFrom, choices, commits, showTypes, otherForks, copiesKnown],
  );

  const setPriority = (todo: Todo, priority: boolean) =>
    setChoices((current) => ({ ...current, [todo.id]: { ...current[todo.id], priority } }));
  const restore = (todo: Todo) =>
    setChoices((current) => ({ ...current, [todo.id]: { priority: current[todo.id]?.priority } }));
  const ignore = (todo: Todo) => {
    const put = (commit?: string) =>
      setChoices((current) => ({
        ...current,
        [todo.id]: { ignored: { reasons: todo.reasons, commit } },
      }));
    put(commits[todo.id]);
    // The current commit lets a later push bring the todo back. Reading it needs a key.
    if (todo.pull && board.client?.hasToken) {
      getHeadCommit(board.client, todo.pull.repo, todo.pull.number)
        .then((commit) =>
          setChoices((current) =>
            current[todo.id]?.ignored
              ? { ...current, [todo.id]: { ignored: { reasons: todo.reasons, commit } } }
              : current,
          ),
        )
        .catch(() => undefined);
    }
  };

  const findingTotal = useMemo(() => {
    const all = Object.values(data.findings).map(countFindings);
    return all.some((one) => one.known)
      ? {
          count: all.reduce((sum, one) => sum + one.count, 0),
          more: all.some((one) => one.more),
        }
      : null;
  }, [data.findings]);

  const pullsComplete = data.pulls && data.pulls.items.length >= data.pulls.total;
  const tabs: { view: View; label: string; count: string | null }[] = [
    {
      view: 'pulls',
      label: 'Pull requests',
      count: data.pulls
        ? String(
            pullsComplete
              ? visiblePulls(data.pulls.items, showTypes).length
              : data.pulls.total.toLocaleString('en'),
          )
        : null,
    },
    {
      view: 'repos',
      label: 'Repositories',
      count: data.repos.length ? `${data.repos.length}${data.hasMoreRepos ? '+' : ''}` : null,
    },
    {
      view: 'issues',
      label: 'Issues',
      count: data.issues ? data.issues.total.toLocaleString('en') : null,
    },
    {
      view: 'findings',
      label: 'Findings',
      count: findingTotal ? `${findingTotal.count}${findingTotal.more ? '+' : ''}` : null,
    },
    { view: 'todos', label: 'Todos', count: data.signals ? String(sorted.open.length) : null },
  ];

  const openKey = () => setKeyOpen(true);
  const view = route.page === 'view' ? route.view : null;
  const shared = {
    account,
    data,
    showTypes,
    openKey,
    running,
    forks: {
      show: showForks,
      counts: forkCounts,
      onChange: (value: boolean) => change({ showForks: value }),
    },
  };
  const nothingRead = read.repos.length === 0;
  const nothingPublic = read.done && !read.problem && read.account !== null && nothingRead;
  const blocked = Boolean(read.problem) && nothingRead;
  const allLeftOut = !nothingRead && kept.repos.length === 0 && !read.hasMoreRepos;
  const showViews = !blocked && !nothingPublic && !allLeftOut;
  const isRepoLeftOut =
    route.page === 'repo' &&
    [...leftOut].some((name) => name.split('/')[1]?.toLowerCase() === route.repo.toLowerCase());

  return (
    <>
      <Header
        account={account}
        data={data}
        hasKey={Boolean(key)}
        limits={board.limits}
        readAt={board.readAt}
        theme={settings.theme}
        onTheme={(theme) => change({ theme })}
        onRefresh={board.refresh}
        onKey={openKey}
        onSwitch={() => setSwitchOpen(true)}
        onSettings={() => setSettingsOpen(true)}
      />
      {showViews && (
        <nav className="tabs" aria-label="Views">
          {tabs.map((tab) => (
            <a
              key={tab.view}
              href={viewHref(account, tab.view)}
              aria-current={view === tab.view ? 'page' : undefined}
            >
              {tab.label}
              {tab.count !== null && <span className="tab-count">{tab.count}</span>}
            </a>
          ))}
        </nav>
      )}
      <main>
        {isSample && (
          <Notice tone="sample" title="Sample data">
            Everything here is invented, so you can try each view.{' '}
            <button type="button" className="link" onClick={() => setSwitchOpen(true)}>
              Open a real account
            </button>
          </Notice>
        )}
        {data.problem && (
          <ProblemNotice
            account={account}
            data={data}
            hasKey={Boolean(key)}
            readAt={board.readAt}
            openKey={openKey}
            refresh={board.refresh}
          />
        )}
        {board.waitingUntil && (
          <Notice tone="info" title="Waiting for GitHub">
            GitHub allows only a few searches a minute. ghod carries on by itself shortly.
          </Notice>
        )}
        {nothingPublic && (
          <Notice
            tone="info"
            title={`${data.account?.login} has no ${key ? '' : 'public '}repositories ghod can read`}
            action={
              <button type="button" className="button primary" onClick={openKey}>
                {key ? 'Check the key' : 'Add a key'}
              </button>
            }
          >
            {key
              ? 'The key works, but it gives access to no repositories here. An organization may still have to approve it.'
              : 'There is nothing to show without a key. If it has private repositories you can access, add one.'}
          </Notice>
        )}
        {allLeftOut && (
          <Notice tone="info" title="Every repository is left out">
            All of them have the topic {LEAVE_OUT} on GitHub. Remove it from a repository to see it
            here, or show them all in Settings.
          </Notice>
        )}
        {showViews && isRepoLeftOut && (
          <Notice tone="info" title="This repository is left out">
            It is left out by its {LEAVE_OUT} topic on GitHub. Remove the topic to see it here, or
            show such repositories in Settings.
          </Notice>
        )}
        {showViews && (
          <>
            {view === 'pulls' && (
              <PullsView
                {...shared}
                todos={sorted.open}
                onType={(type, shown) => change({ showTypes: { ...showTypes, [type]: shown } })}
              />
            )}
            {view === 'repos' && (
              <ReposView
                {...shared}
                health={health}
                hasKey={isSample || Boolean(key)}
                leftOut={tagged.size}
                showLeftOut={showLeftOut}
                loadingMore={board.loadingMore}
                onMore={board.loadMore}
              />
            )}
            {view === 'issues' && <IssuesView {...shared} />}
            {view === 'findings' && <FindingsView {...shared} />}
            {view === 'todos' && (
              <TodosView
                {...shared}
                open={sorted.open}
                ignored={sorted.ignored}
                username={settings.username}
                isSample={isSample}
                onUsername={(username) => change({ username })}
                onPriority={setPriority}
                onIgnore={ignore}
                onRestore={restore}
              />
            )}
            {route.page === 'repo' && !isRepoLeftOut && (
              <RepoView
                {...shared}
                data={all}
                health={health}
                name={route.repo}
                todos={sorted.open}
                client={board.client}
                canMark={(id) => kept.repos.some((one) => one.id === id && !one.isFork)}
                copies={copies}
                onMark={(fullName, fork) =>
                  setMarks((current) => ({ ...current, [fullName]: fork }))
                }
              />
            )}
          </>
        )}
      </main>
      {switchOpen && <SwitchDialog isSample={isSample} onClose={() => setSwitchOpen(false)} />}
      {settingsOpen && (
        <SettingsDialog
          showLeftOut={showLeftOut}
          leftOut={tagged.size}
          hasKey={Boolean(key)}
          limits={board.limits}
          onLeftOut={(value) => change({ showLeftOut: value })}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {keyOpen && (
        <KeyDialog
          account={data.account?.login ?? account}
          isSample={isSample}
          currentKey={key}
          onSave={(next, remember) => {
            saveKey(account, next, remember);
            setKey(next);
          }}
          onForget={() => {
            forgetKey(account);
            setKey(null);
          }}
          onClose={() => setKeyOpen(false)}
        />
      )}
    </>
  );
}

function ProblemNotice({
  account,
  data,
  hasKey,
  readAt,
  openKey,
  refresh,
}: {
  account: string;
  data: ReturnType<typeof useDashboard>['data'];
  hasKey: boolean;
  readAt: number | null;
  openKey: () => void;
  refresh: () => void;
}) {
  const { problem } = data;
  if (!problem) return null;
  const time = (value: number) =>
    new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const showing =
    data.repos.length > 0 && readAt ? ` Showing what was read at ${time(readAt)}.` : '';
  const addKey = (
    <button type="button" className="button primary" onClick={openKey}>
      {hasKey ? 'Change the key' : 'Add a key'}
    </button>
  );
  const retry = (
    <button type="button" className="button" onClick={refresh}>
      Try again
    </button>
  );
  switch (problem.kind) {
    case 'not-found':
      return (
        <Notice
          tone="warn"
          title={`GitHub shows no public account called ${account}`}
          action={addKey}
        >
          Check the spelling. If it is a company-managed account, add a key that has access.
        </Notice>
      );
    case 'bad-key':
      return (
        <Notice tone="warn" title="GitHub did not accept the key" action={addKey}>
          It may have expired or been revoked.
        </Notice>
      );
    case 'limit':
      return (
        <Notice
          tone="warn"
          title={`GitHub's request limit is used up until ${time(problem.resetAt)}`}
          action={hasKey ? retry : addKey}
        >
          {hasKey
            ? 'This limit belongs to your GitHub account.'
            : 'Without a key the limit is shared by everyone on this network. Add a key to continue now.'}
          {showing}
        </Notice>
      );
    case 'offline':
      return (
        <Notice tone="warn" title="Could not reach GitHub" action={retry}>
          Check your connection, or whether something blocks api.github.com.{showing}
        </Notice>
      );
    default:
      return (
        <Notice tone="warn" title="GitHub answered with an error" action={retry}>
          {problem.message}
          {showing}
        </Notice>
      );
  }
}
