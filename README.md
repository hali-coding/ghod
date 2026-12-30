# GitHub OpenDash

GitHub OpenDash, ghod for short, is a dashboard for everything open across a GitHub user or organization:
pull requests, issues, security findings and generated todos. It runs entirely in the browser. There is no server.

## Try it

Open `dist/index.html` after a build in a browser and enter a GitHub name. Public
data needs no key. "Look around with sample data" shows every view with invented data.

## Develop

Needs Node 26.

```sh
cd app
npm install
npm run dev      # development server
npm test         # Vitest
npm run lint     # Biome
npm run build    # one self-contained file: ../dist/index.html
```

With [mise](https://mise.jdx.dev), `mise install` fetches the pinned Node version, and the same
tasks run as `mise run dev`, `mise run test` and so on.

The built file can be put on any static host.

## Run with Docker

Needs only Docker, not Node.

```sh
docker compose up -d    # build and start: http://localhost:8080
docker compose down     # stop
```

After a code change, run `docker compose up -d` again and reload the page.

| File                | What it does                                            |
| ------------------- | ------------------------------------------------------- |
| `compose.yaml`      | Starts the container, reachable from this computer only |
| `docker/Dockerfile` | Builds the page with Node and puts it in an nginx image |
| `docker/nginx.conf` | nginx settings: the port and the security headers       |

The container never sees keys or GitHub data: the browser talks to GitHub directly. Anything saved
in the browser belongs to one address, so choices made in the opened file do not carry over to
`localhost`.

## Deploy

A push to `main` deploys to the test site. For production, run the **Deploy** workflow by hand and pick
`prod`. To roll back, give it an older commit on `main`.

The server details are secrets in the GitHub environments `test` and `prod`. Each has the settings that
[static-deploy.yml](https://github.com/hali-coding/github-workflows#static-deployyml) asks for. The host
must send `Content-Security-Policy: frame-ancestors 'none'`, which the page cannot set itself, and
`Cache-Control: no-transform` if a proxy such as Cloudflare would add scripts.

## Connect private repositories and security findings

1. Open an account and choose **Add a key**.
2. **Create API key on GitHub** opens GitHub's token page with the name, account, expiry and
   read-only permissions filled in. Choose the repositories, generate the token and copy it.
3. Paste it into ghod, which tests each kind of data and says what works.

The key stays in the current tab unless "Remember on this device" is ticked, and is only sent to
`api.github.com`. One key covers one account or organization.

| Data              | Token permission (read) | Also needed                                                         |
| ----------------- | ----------------------- | ------------------------------------------------------------------- |
| Pull requests     | Pull requests           |                                                                     |
| Issues            | Issues                  |                                                                     |
| Running workflows | Actions                 |                                                                     |
| Branch health     | Contents (optional)     | Only for private repositories; also lets the key read their code    |
| Dependabot alerts | Dependabot alerts       | Write access to the repository                                      |
| Code scanning     | Code scanning alerts    | Write access; GitHub Code Security for private repositories         |
| Secret scanning   | Secret scanning alerts  | Repository admin; GitHub Secret Protection for private repositories |

An organization may have to approve the token first. Until then it reads public data only.

## Opening ghod again

ghod opens on the account and page last used in this browser. The button beside the account name opens
another account. A key that was not remembered on the device has to be added again.

## Limits

- Without a key GitHub allows 60 requests an hour and 10 searches a minute, shared by everyone on
  the same network. Opening an account takes 2 requests, up to 5 more to look
  for running workflows, and 6 to 11 searches. Hiding forks can add searches, see [Forks](#forks).
- The newest 300 pull requests and 100 issues are read. Above 300, a repository shows issues and
  pull requests as one number, because GitHub only reports them together.
- A count that could not be read says why (needs a key, no access, off) and is never shown as 0.
- Secret values are never requested or shown. GitHub leaves generic secret patterns out by default.

## Repository order

Repositories are sorted by open pull requests, then by code scanning findings, then by latest push.
The list holds the 50 most recently pushed to, plus up to 30 others with open pull requests, until
more are loaded.

## Choose which pull requests to show

**Show** on the Pull requests tab has a switch for each type:

| Type        | What it matches                                                              |
| ----------- | ---------------------------------------------------------------------------- |
| Dependabot  | Pull requests opened by Dependabot                                           |
| Release PRs | Any label containing "release", such as release-please's `autorelease: pending` |
| Forks       | Pull requests in forks, see below. This switch is in every view              |

Hidden types are also left out of counts and todos. The browser remembers the choices. To add a type,
add an entry to `PULL_TYPES` in `app/src/lib/pullTypes.ts`.

## Forks

Forks are left out of every view, with their pull requests, issues, findings and todos, until the
**Forks** switch is turned on. If the account has repositories that are not loaded yet, hiding forks uses one more search
to find the rest. Above 100 stale pull requests, the stale total still includes forks.

GitHub only marks repositories made with its Fork button. ghod also treats a public repository as a
fork when it looks like a pushed copy: another owner has an older repository with the same name and
description, more stars and at least 10. Descriptions under four words don't count. Hiding forks uses
one search for up to six repositories to find these, and the browser remembers the answers. Private
repositories are never searched for.

To correct a guess, open the repository in ghod and choose **Treat as fork** or **Not a fork**. The
choice is saved in the browser and wins over what ghod found.

## Leave out a repository

On GitHub, open the repository, click the gear next to **About** and add the topic `noghod`. ghod then
leaves it out of every view and count, whatever the **Forks** switch says. Refresh to see a change at once. If
the account has repositories that are not loaded yet, one more search finds the ones to leave out.
Totals above what ghod reads, such as more than 300 pull requests, can still include them.

To see these repositories anyway, open **Settings** (the sliders at the top) and turn on **Show noghod
repositories**. They are marked with `*`. With a key, this reads their security findings too.

## Running workflows

An icon next to a repository's name says that a workflow was running when the page was read. It turns
for 30 seconds, then stays. Click it to open the repository's Actions page. Refresh to check again.

GitHub has no way to ask this for a whole account, so it costs one request per repository. ghod asks
about the 20 most recently pushed to with a key, and 5 without. A scheduled workflow in a quieter
repository is not noticed, and nor is one that is still queued.

## Healthcheck

Each repository gets the worst level that any of these reaches. Critical is twice the first limit and SOS
twice that again:

| More than                     | Needs attention | Critical | SOS |
| ----------------------------- | --------------- | -------- | --- |
| Days since the oldest PR      | 30              | 60       | 120 |
| Open pull requests            | 25              | 50       | 100 |
| Days since the oldest branch  | 30              | 60       | 120 |
| Active branches               | 10              | 20       | 40  |
| Open issues                   | 50              | 100      | 200 |
| Days since the oldest issue   | 90              | 180      | 360 |

Pull requests and issues age from when they were opened, branches from their last commit. A branch is
active for 30 days after its last commit. The default branch is not counted, archived repositories are
not checked, and pull request types hidden under **Show** still count. The limits are in
`app/src/lib/health.ts`.

Without a key, only pull requests and issues are checked, from what ghod reads anyway. GitHub has no cheap
way to read branch dates without one. With a key, one GraphQL request covers 25 repositories, plus one
for each further 100 branches in a repository, up to 500. These count against a separate limit of 5,000
points an hour. Branches in private repositories also need the Contents permission.

Whatever could not be checked is said to be so, and never shown as healthy.

## Todos

A todo is created when a pull request needs review, has failing checks, has changes requested, or is
ready to merge, and for each critical or high finding. Pull requests quiet for 30 days are one todo.
Without a username set, review and failing-check todos cover the last 14 days.

For todos, the browser stores only priority and ignore. An ignored todo returns for a new reason, when a
finding gets worse, or, with a key, when new commits are pushed.

## Defaults that were guesses

Dependabot and release pull requests are shown at first. "Most active" means most recently pushed to. Leaked
secrets count as high severity, since GitHub gives them none. The day limits above are in
`src/github/api.ts`.

## License

[MIT](LICENSE)
