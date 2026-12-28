# MediaHub for Docker

Everything needed to run MediaHub on a Docker host with Compose v2. The first start builds the app, so the server needs an internet connection.

## Start

1. Copy this whole folder to the server, **including the hidden files `.env` and `.dockerignore`**.
2. In `.env`, set `APP_URL` to the address you will open, for example `http://192.168.1.10:3000`. To use another port, change `PORT` too.
3. In this folder, run:

   ```sh
   docker compose up -d --build
   ```

4. Open that address and create the administrator account straight away. Until you do, anyone who can reach the page can create it.
5. Add your TMDB key under **Administration > API keys**, and Radarr and Sonarr under **Administration > Instances**.

`localhost` does not work as a Radarr or Sonarr address, because inside Docker it means the container itself. Use the server's LAN IP, or `http://host.docker.internal:7878` for programs on the Docker host.

**Dockge:** put this folder in your stacks folder (usually `/opt/stacks`) and start it from there.

**Portainer:** pasting only `docker-compose.yml` does not work, because the app is built from this folder. Copy the folder to the server and use the command above, or put it in a private Git repository without `.env` and enter those values in Portainer.

## Look after it

| Task | Command, run in this folder |
|---|---|
| See the logs | `docker compose logs -f web worker migrate` |
| Stop | `docker compose down` (never add `-v`: that deletes your data) |
| Back up to `./backups` | `docker compose exec postgres pg_dump -U umh -Fc -f /backups/umh.dump umh` |
| Update | Back up, replace every file **except `.env`**, then run `docker compose up -d --build` |

Keep a copy of `.env` with your backups. Without its `ENCRYPTION_KEY`, saved API keys cannot be read.

To restore a backup:

```sh
docker compose stop web worker
docker compose exec postgres pg_restore -U umh -d umh --clean --if-exists /backups/umh.dump
docker compose up -d
```

To reach it from the internet, put it behind a reverse proxy with HTTPS, set `APP_URL` to the `https://` address and `TRUST_PROXY=true`.
