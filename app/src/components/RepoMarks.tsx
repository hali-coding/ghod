import { useState } from 'react';
import { isLeftOut, LEAVE_OUT } from '../github/api';
import type { Repo } from '../github/types';
import { clock } from '../lib/format';
import type { Running } from '../lib/running';
import { Icon } from './icons';

/** What stands right after a repository's name: * for the topic, and a running workflow. */
export function RepoMarks({ repo, running }: { repo: Repo; running: Running }) {
  const seenAt = running[repo.fullName];
  return (
    <>
      {isLeftOut(repo) && (
        <span className="left-out" title={`Has the ${LEAVE_OUT} topic`}>
          *
        </span>
      )}
      {seenAt && <RunningLink key={seenAt} repo={repo} seenAt={seenAt} />}
    </>
  );
}

function RunningLink({ repo, seenAt }: { repo: Repo; seenAt: number }) {
  // Starts the turning where it would have been, so changing view does not start it over.
  const [animationDelay] = useState(() => `${seenAt - Date.now()}ms`);
  // It is asked once per load, so say when rather than claim it still runs.
  const label = `Workflow running at ${clock(seenAt)}. Open Actions`;
  return (
    <a
      className="running"
      href={`${repo.url}/actions`}
      target="_blank"
      rel="noreferrer"
      title={label}
      aria-label={`${repo.name}: ${label}`}
    >
      <Icon name="running" style={{ animationDelay }} />
    </a>
  );
}
