# MediaHub

**Pre-release 0.0.1, by FaasFS.** Expect rough edges, and back up before updating. See the [changelog](CHANGELOG.md).

One search for movies, series and anime, in front of two Radarr and two Sonarr instances. It works out whether a title is anime, recommends a sensible quality, and sends the request to the right instance. It never downloads anything itself.

There are two ways to run it: [on Windows without Docker](#windows), or [with Docker](#docker).

## Windows

Download `MediaHub-windows-x64.zip` from the Releases page of this repository, extract it and run `MediaHub.exe`. It needs 64-bit Windows 10 or 11 and nothing else. Enter your TMDB key when asked, or later in the web page. The app then runs from the tray, and other devices on your network can open it on port 3000. [windows/README.txt](windows/README.txt), also in the zip, covers settings, backups and updates.

To build that zip yourself, on any such PC with an internet connection:

```powershell
powershell -ExecutionPolicy Bypass -File windows\build.ps1
```

This creates `release\MediaHub-windows-x64.zip`, which contains the app, Node.js, PostgreSQL and Redis.

`build.ps1` pins every bundled program by version and checksum. Raise those by hand to pick up security fixes. Redis has no official Windows version, so the package uses the community build from [redis-windows](https://github.com/redis-windows/redis-windows); it listens only on the PC itself.

<a id="docker"></a>
## Setup with Docker

You need Docker with Compose v2 on a 64-bit Intel or AMD machine, and a free [TMDB API key](https://www.themoviedb.org/settings/api).

1. Download this repository, or only `docker-compose.yml` and `.env.example`. Copy `.env.example` to `.env` and fill in the required values. Generate the secrets with:

   ```sh
   openssl rand -hex 24   # POSTGRES_PASSWORD
   openssl rand -hex 32   # ENCRYPTION_KEY
   ```

   Without OpenSSL: `docker run --rm node:24-bookworm-slim node -p "crypto.randomBytes(32).toString('hex')"`

2. Start it:

   ```sh
   docker compose up -d
   ```

   This downloads the published image, `faasfs/mediahub`. To build it from the source instead, add `--build`.

3. Open `APP_URL` straight away and create the administrator account. Until you do, anyone who can reach the page can create it.
4. Under **Administration > Instances**, fill in each instance, press **Test connection and load options**, choose a root folder, tick **Enabled** and save.

| Slot | Receives |
|---|---|
| Regular Movies (Radarr) | Movies that are not anime |
| Anime Movies (Radarr) | Anime movies |
| Regular TV Series (Sonarr) | Series that are not anime |
| Anime Series (Sonarr) | Anime series, added with series type "anime" |

**Which URL to use.** Inside Docker, `localhost` is the container itself, so it is blocked. Use the server's LAN IP (`http://192.168.1.10:7878`), `http://host.docker.internal:7878` for the Docker host, or a container name on a shared network. Include the URL base if you use one (`/radarr`). The API key is in Radarr/Sonarr under Settings > General.

## API keys

Add and change these under **Administration > API keys**. Changes apply at once, and each key can be tested before saving. You can also put them in `.env` (`config.env` on Windows) under the names below. A key saved in the web page wins over the file, and removing one there switches it off even if the file has it.

| Variable | Needed for | Where |
|---|---|---|
| `TMDB_API_KEY` | **Required.** Search, details and discovery | [TMDB settings](https://www.themoviedb.org/settings/api) |
| `TVDB_API_KEY`, `TVDB_PIN` | Better alias search and anime detection | [TVDB](https://thetvdb.com/api-information) |
| `MAL_CLIENT_ID` | MyAnimeList scores | [MyAnimeList](https://myanimelist.net/apiconfig) |
| `IMDB_DATASETS_ENABLED` | IMDb ratings. IMDb has no free API, so this imports its official dataset daily, for personal non-commercial use | No key |
| `ANTHROPIC_API_KEY` | Optional AI opinion on quality, billed by Anthropic. The default model requires 30-day data retention | [Claude Console](https://platform.claude.com) |

AniList needs no key: anime data is public, and a token does not raise its rate limit. `ANILIST_CLIENT_ID` and `ANILIST_TOKEN` are there if you want requests made as your own account. If the token expires, the app continues without it. After changing `.env`, run `docker compose up -d`.

## How it decides

**Anime.** Evidence from TMDB, TVDB, AniList, studios and your library adds up to a score: definitely (80+), likely (55+), possibly (35+) or not anime. Something that is not animated is never anime, which keeps Japanese live-action out. Western animation loses points. The details page lists every signal, and administrators can correct a title there. "Possibly anime" always waits for an administrator, even when approval is off.

**Quality.** The recommendation is rule-based, and each fact is marked *Verified*, *Estimate* or *Unknown*. No free API says whether a title has a native 4K master, so that stays "Unknown" unless an administrator enters it with a source. The best automatic evidence is a 4K release in TMDB's release notes. The AI opinion is always marked as an estimate and cannot override a verified fact.

The app then picks one of the instance's own quality profiles: your mapping if you set one, otherwise the profile that tops out at the recommended resolution.

**Duplicates.** Both instances of the same type are checked live before anything is added, and the database allows only one active request per title. If the other instance is offline, its last sync is used.

## Request states

| State | Meaning |
|---|---|
| Needs approval | Waiting for an administrator |
| Approved | Queued. Retries for about 30 minutes if the instance is offline |
| Sent, Monitored | Added; Monitored means it is not released yet |
| Searching | Released and monitored, but nothing is downloading |
| Downloading, Available, Failed | As reported by Radarr/Sonarr |

Statuses refresh every minute and libraries every 10 minutes. Cancelling a sent request removes it from Radarr/Sonarr, unless files were already downloaded. This app never deletes files.

## Notifications

Under **Administration > Notifications**, use **Save and send a test**.

- **Telegram:** create a bot with @BotFather, then send it a message so it may reply. Your chat ID appears in `https://api.telegram.org/bot<token>/getUpdates`.
- **Discord:** Channel settings > Integrations > Webhooks.
- **Email:** any SMTP server. Port 465 uses TLS, 587 uses STARTTLS.

## Backup and restore with Docker

Back up **both** the database and `ENCRYPTION_KEY`. Without the key, saved API keys cannot be read and must be entered again.

```sh
# Backup, written to ./backups
docker compose exec postgres pg_dump -U umh -Fc -f /backups/umh.dump umh

# Restore
docker compose stop web worker
docker compose exec postgres pg_restore -U umh -d umh --clean --if-exists /backups/umh.dump
docker compose up -d
```

Redis holds only caches and queued jobs and needs no backup.

**Update:** make a backup, replace `docker-compose.yml` with the new version, then run `docker compose up -d`. Migrations run automatically.

## Security

- Use HTTPS when the app is reachable from outside your network. Put it behind a reverse proxy, set `APP_URL` to the `https://` address and `TRUST_PROXY=true`. Cookies are then marked Secure.
- API keys, Radarr/Sonarr keys and notification secrets saved in the web page are encrypted (AES-256-GCM) and never sent to the browser. A saved key is not reused when the URL changes.
- Instance URLs cannot point to loopback, link-local or cloud metadata addresses, and this is checked again when connecting. Restrict them further with `ARR_ALLOWED_HOSTS`.
- Passwords use scrypt. Sign-in and search are rate limited. Changes are recorded in the audit log, kept for one year.

## Troubleshooting

| Problem | Try |
|---|---|
| Something does not work | `docker compose logs web worker migrate` |
| "Address … is blocked" | Use the LAN IP instead of `localhost` |
| "answered with a redirect" | Add the URL base, or switch between http and https |
| "has no TVDB id" | Sonarr needs one. New series often get it later |
| "Choose a default root folder" | The instance has several folders; pick one under Instances |
| Typos find nothing at first | The title index is still filling. Check the worker log for `[index]` |

## Known limits

- A series already in Sonarr cannot be extended with more seasons from here. Do that in Sonarr.
- Titles that exist on TVDB but not on TMDB do not appear.

## Data sources

This product uses the TMDB API but is not endorsed or certified by TMDB.

## Development

Needs Node 22.12+, PostgreSQL and Redis.

```sh
npm ci
npm run db:generate && npm run db:migrate
npm run dev            # web
npm run dev:worker     # background jobs, in a second terminal
npm test && npm run typecheck
```

`npm run mock` starts a stand-in for TMDB and TVDB. Point `TMDB_BASE_URL` at `http://127.0.0.1:3999/tmdb` and `TVDB_BASE_URL` at `http://127.0.0.1:3999/tvdb`, with any value as key. For Radarr/Sonarr on the same machine, set `ALLOW_LOOPBACK_TARGETS=true`. `npm run test:e2e` runs the whole flow against four disposable instances; see the top of `tests/e2e/flow.ts`.

```
src/server/metadata/       TMDB, TVDB, AniList, MyAnimeList and IMDb providers; search and merging
src/server/anime/          Anime classification
src/server/routing/        Choice of instance
src/server/quality/        Recommendation, profile selection, AI advisor
src/server/arr/            Radarr and Sonarr clients
src/server/requests/       Request lifecycle
src/server/library/        Library and status sync
src/server/notifications/  Telegram, Discord, email and in-app
src/worker/                Background jobs
src/app/, src/components/  Pages, API routes and interface
```

## Releasing

1. Raise the version in `package.json`, `package-lock.json`, `windows/MediaHub.cs`, `docker-compose.yml`, `docker/DOCKERHUB.md` and this file, and add it to `CHANGELOG.md`.
2. Run `windows\build.ps1`, then `scripts\release.ps1`. The second creates the folders to publish under `release`.
3. Publish a GitHub release with a matching tag, such as `v0.0.1`. The workflow in `.github/workflows/build.yml` tests the app and publishes the Docker image. It needs the repository secrets `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN`.

`docker\package.ps1` is separate: it creates a private folder for one server, with the secrets already generated. Never publish that one.
