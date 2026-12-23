# Install and operate Wish 1.0.0-rc.1

[Docker Compose](#docker-compose) · [Docker CLI](#docker-without-compose) · [Node.js](#run-from-source) · [Health checks](#health-checks) · [Backups and upgrades](#storage-and-upgrades) · [Troubleshooting](#troubleshooting)

## Configure Wish

Run commands from the project directory in a POSIX shell. For a fresh install, copy the example and edit the resulting file. The copy preserves an existing `.env`.

```sh
cp -n .env.example .env
```

| Variable                     | What to set                                                                                                                                                    |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TMDB_API_READ_ACCESS_TOKEN` | Read access token from [TMDB API settings](https://www.themoviedb.org/settings/api). Required for catalog data unless you supply a v3 key.                     |
| `TMDB_API_KEY`               | Alternative v3 API key. If both credentials are present, this key takes precedence. Existing v3 keys in the token field also work.                             |
| `JELLYFIN_URL`               | Jellyfin base URL, including any path prefix, e.g. `https://media.example.com/jellyfin`. Leave blank for browsing only.                                        |
| `ORIGIN`                     | Behind a reverse proxy, set the public origin of Wish, e.g. `https://wish.example.com`. Include a nonstandard port if needed. Omit paths and trailing slashes. |
| `WISH_WEBHOOK_URL`           | Optional HTTP or HTTPS endpoint for new wishes.                                                                                                                |
| `WISH_HOOK_COMMAND`          | Optional absolute path to a trusted executable on the server or inside the container.                                                                          |
| `WISH_DB_PATH`               | SQLite file path. Source installs default to `wishes.sqlite` in the working directory. Docker Compose overrides it with `/data/wishes.sqlite`.                 |

Use a Jellyfin URL reachable from **both** the Wish server and users’ browsers. Wish contacts Jellyfin for sign-in and library checks. Browsers use the same address for playback links. In a container, `127.0.0.1` refers to that container. A Compose service name may be unreachable from a browser.

Wish uses existing Jellyfin accounts. No Jellyfin API key is needed. Verify the base path with your actual server address.

```sh
curl -fsS https://media.example.com/jellyfin/health
```

Expect `Healthy`.

## New wish integrations

Set either or both variables in `.env`. Leave them empty to disable delivery. Restart the server after changing them. For Compose, run `docker compose up -d --build --force-recreate`.

```dotenv
WISH_WEBHOOK_URL=https://automation.example.com/wishes
WISH_HOOK_COMMAND=/hooks/on-wish.sh
```

Each new wish triggers one HTTP POST with content type `application/json` and one invocation of the executable when both are configured. Both receive the same JSON object with `item`, `owner`, `requesterName`, `priority` and `seasons`. This includes private account information for every requester. Use a trusted endpoint and HTTPS across networks. Redirects are rejected. Return a 2xx status to acknowledge delivery.

The executable receives JSON on stdin followed by a newline. Specify only a file path. Wish passes no arguments, launches without a shell, forwards only PATH from its environment and discards stdout and stderr. Use a trusted executable with a valid interpreter and execute permissions. A nonzero exit indicates failure.

For Compose, add this entry under `services.wish.volumes` alongside `wish-data:/data` after creating the script on the host:

```yaml
- ./hooks/on-wish.sh:/hooks/on-wish.sh:ro
```

For example, save this as `hooks/on-wish.sh` and run `chmod 755 hooks/on-wish.sh`. The script appends private wish data to the persistent volume. Protect the file and remove it separately if you no longer need it.

```sh
#!/bin/sh
umask 077
cat >> /data/wishes.jsonl
```

For source installs, use an absolute host path and a writable output location. Delivery runs after saving, with a 10-second timeout per integration and no retries. Failures are logged independently. Updating an existing wish does not trigger delivery.

### Example wish payload

The webhook body and CLI input contain the same JSON. This example shows a high-priority movie request.

```json
{
	"owner": "[\"server-id\",\"user-id\"]",
	"requesterName": "Erik",
	"item": {
		"id": "movie-550",
		"title": "Fight Club",
		"type": "Movie",
		"year": 1999,
		"rating": "8.4",
		"genre": "Drama",
		"description": "An office worker starts an underground fight club.",
		"runtime": "2h 19m"
	},
	"seasons": null,
	"priority": "High"
}
```

- `priority` is `"Low"`, `"Normal"` (default), or `"High"`.
- `seasons` is `null` for movies or all seasons. For selected seasons, it contains the requested numbers, such as `[1, 3]`. The optional `item.seasons` field describes the available seasons.
- `owner` is a string containing a JSON-encoded pair of server and user identifiers. `requesterName` can be `null`.

## Docker Compose

Install Docker with Compose v2. You need network access to the Node image and npm registry during the build. No host Node installation is required. The supplied files build a local image named `wish:1.0.0-rc.1`.

**Moving from a source install?** [Import your existing database](#import-an-existing-database) before the first start.

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose logs --tail=80 wish
```

Open [Wish](http://localhost:3000) and run the [health checks](#health-checks). The build uses npm, runs type checks and tests, then starts the built server against a temporary database to check readiness. The runtime runs as the non-root `node` user. The image excludes your local settings, database and Jellyfin data.

| Setting                     | Default                                       |
| --------------------------- | --------------------------------------------- |
| Compose project and service | `wish-production` and `wish`                  |
| Published port              | Host 3000 → container 3000                    |
| Persistent storage          | Compose volume `wish-data` mounted at `/data` |
| Restart policy              | `unless-stopped`                              |
| Docker health check         | `/health/live` every 30 seconds               |

After editing `.env`, recreate the container to load the new variables.

```sh
docker compose up -d --force-recreate
```

Stop the service with `docker compose down`. **Omit `-v` to preserve the database volume.** Keep the same Compose project name when upgrading.

## Docker without Compose

Choose this option instead of the Compose commands above. The standalone volume `wish-data` and the default Compose volume `wish-production_wish-data` are separate. Switching methods without migrating storage starts a different database.

```sh
docker build -t wish:1.0.0-rc.1 .
docker run -d --name wish --restart unless-stopped -p 3000:3000 \\
  --env-file .env -e WISH_DB_PATH=/data/wishes.sqlite \\
  -v wish-data:/data wish:1.0.0-rc.1
docker logs --tail=80 wish
```

To change settings, stop and remove the container with `docker stop wish` followed by `docker rm wish`. Repeat the run command with the same named volume.

## Run from source

Use Node.js 24 and npm. Configure `.env` as described above. Wish uses the built-in `node:sqlite` module.

```sh
node --version
npm install
npm run dev
```

Open the URL Vite prints, usually [localhost:5173](http://localhost:5173). Stop development with Ctrl+C before using the same database in production.

For a production Node server, build the app and load the settings at startup.

```sh
npm run check
npm test
npm run lint
npm run build
node --env-file=.env build/index.js
```

With variables already exported, `npm start` launches the same server. It defaults to port 3000. Restart after changing configuration.

## Health checks

Use the published port for your installation. Both routes accept unauthenticated GET requests and disable caching.

```sh
curl -i http://localhost:3000/health/live
curl -i http://localhost:3000/health/ready
```

| Route           | Success                                                                      | Failure                                                    |
| --------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `/health/live`  | HTTP 200 and `{"status":"ok"}` when Wish can serve requests                  | Check the process, logs and port mapping                   |
| `/health/ready` | HTTP 200 after a SQLite read and a successful Jellyfin check when configured | HTTP 503 with the affected dependency marked `unavailable` |

Jellyfin has three seconds to return `Healthy` from its `/health` endpoint. Redirects fail this check. When Jellyfin is unconfigured, readiness can return 200 with `"jellyfin":"unconfigured"`. Require `"jellyfin":"ok"` if users must be able to sign in. Readiness does not verify TMDB credentials, write access or user sessions.

### Verify with two accounts

1. Open a movie and confirm TMDB metadata loads. Sign in as a regular member and save a wish.
2. In a separate browser profile, sign in as an admin. Check the bell and open **Requests → All requests**.
3. Reply under **Discussion**. Open the alert as the member and verify it goes to the correct thread.
4. Recreate the Wish container and confirm the request and conversation remain.

## Storage and upgrades

Wish stores requests, messages, notifications and Jellyfin access tokens in SQLite. Protect the database and backups like credentials. SQLite uses WAL mode. Always stop every process using the database before copying files. Preserve any matching `-wal` and `-shm` files with the database.

### Back up Compose

Run this while the Wish container exists. The backup goes into a new private directory outside the project. Verify the files before updating. If copying fails, restart the existing service and resolve the backup error before upgrading.

```sh
backup=$(mktemp -d "$HOME/wish-backup.XXXXXXXX")
docker compose stop wish
docker compose cp wish:/data/. "$backup/"
docker compose start wish
ls -lh "$backup"
```

For standalone Docker, use `docker stop wish`, `docker cp wish:/data/. "$backup/"` and `docker start wish` with a fresh backup directory. For source installs, stop the process and copy the configured database and its sidecars together.

### Import an existing database

These commands assume a stopped source installation and a fresh Compose volume. Point `source_dir` at a directory containing a matched set named `wishes.sqlite`, `wishes.sqlite-wal` and `wishes.sqlite-shm`. The latter two files are optional. If using a custom filename, rename copies in a staging directory first.

```sh
source_dir="$PWD"
docker compose build wish
docker compose run --rm --no-deps \\
  -v "$source_dir:/source:ro" wish sh -ec '
    test -s /source/wishes.sqlite
    test ! -e /data/wishes.sqlite
    test ! -e /data/wishes.sqlite-wal
    test ! -e /data/wishes.sqlite-shm
    for file in /source/wishes.sqlite /source/wishes.sqlite-wal /source/wishes.sqlite-shm; do
      if test -f "$file"; then cp "$file" /data/; fi
    done'
```

The image user (UID 1000) needs read access to the source files. The checks prevent overwriting an existing database. After a successful copy, start Compose and confirm your wishes are present. Keep the original until verification is complete.

### Upgrade or restore

Back up first. Update the project files, compare `.env.example` with your local settings, and run `docker compose up -d --build`. Wish applies migrations on startup. Check readiness and sign in to confirm your data.

To restore without overwriting the current volume, stop the original service. Set `COMPOSE_PROJECT_NAME=wish-restore` in your shell with `export COMPOSE_PROJECT_NAME=wish-restore`. Use a new project name if that one already exists. Follow the import steps with `source_dir` set to the backup directory. Start Compose with the same exported project name. If keeping the restored deployment, keep using that project name. For rollback, use the matching application version and pre-upgrade backup.

## Network and session settings

- Use HTTPS for Wish and Jellyfin. The Compose file publishes port 3000 on host interfaces. If a reverse proxy runs on the same host, restrict the mapping to `127.0.0.1:3000:3000` and set `ORIGIN` to the external Wish origin. See [SvelteKit’s Node adapter guide](https://svelte.dev/docs/kit/adapter-node) for proxy settings and trusted client addresses.
- Wish limits login attempts to ten per IP address per fifteen minutes. Quick Connect codes remain in memory for up to ten minutes. Keep a login on one Wish process and request a new code after a restart.
- Wish forwards passwords to Jellyfin without storing them. Sessions last seven days. The browser receives an opaque HttpOnly, SameSite=Lax cookie with Secure enabled over HTTPS. Wish verifies sessions with Jellyfin and attempts remote revocation on logout. Local logout works during a Jellyfin outage.
- Keep `.env` private. Browsers load catalog artwork from TMDB. Wish serves the app icon and favicon locally. If `src/lib/assets/8hrasg.png` is missing, `npm run dev` and `npm run build` try to download it from Imgflip. Offline builds use the bundled SVG. Place the PNG at that path before building to skip the download.

## Troubleshooting

| Symptom                                    | Check                                                                                                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database appears empty                     | Check the Compose project, named volume and database path before creating more requests.                                                                                                    |
| Login returns 503                          | Inspect readiness and Jellyfin’s health URL. Check DNS, base path, HTTPS and container reachability. If you mounted a custom Jellyfin web config, verify the source is a regular JSON file. |
| Login fails behind a proxy                 | Match `ORIGIN` to the browser’s public origin and recreate the container.                                                                                                                   |
| Quick Connect unavailable                  | Enable it in Jellyfin or use a password. Request a fresh code if the previous one expired.                                                                                                  |
| Catalog fails while readiness passes       | Verify the TMDB credential and outbound network access. Recreate the container after editing `.env`.                                                                                        |
| Build cannot find `@sveltejs/adapter-node` | Verify npm registry access and install development dependencies during the build. For source installs run `npm install --include=dev`.                                                      |
