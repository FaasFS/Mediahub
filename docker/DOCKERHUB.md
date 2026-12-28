# MediaHub

**Pre-release 0.0.1, by FaasFS.** Expect rough edges, and back up before updating.

One search for movies, series and anime, in front of two Radarr and two Sonarr instances. MediaHub works out whether a title is anime, recommends a quality and sends the request to the right instance. It never downloads anything itself.

## Start

You need Docker with Compose v2 on a 64-bit Intel or AMD machine, and a free [TMDB API key](https://www.themoviedb.org/settings/api). MediaHub also needs PostgreSQL and Redis, so start it with the Compose file, not with `docker run`.

1. Put `docker-compose.yml` and `.env.example` from the source code in an empty folder.
2. Rename `.env.example` to `.env`. Set `APP_URL` to your server's address, such as `http://192.168.1.10:3000`, and fill in the two secrets:

   ```sh
   openssl rand -hex 24   # POSTGRES_PASSWORD
   openssl rand -hex 32   # ENCRYPTION_KEY
   ```

3. Start it:

   ```sh
   docker compose up -d
   ```

4. Open the address and create the administrator account straight away. Until you do, anyone who can reach the page can create it.
5. Add your TMDB key under **Administration > API keys**, and Radarr and Sonarr under **Administration > Instances**. Use the server's LAN IP for those, not `localhost`.

Keep a copy of `.env`. Without its `ENCRYPTION_KEY`, saved API keys cannot be read.

## Tags

| Tag | Meaning |
|---|---|
| `0.0.1` | This exact version |
| `latest` | The newest version, including pre-releases |

This product uses the TMDB API but is not endorsed or certified by TMDB.
