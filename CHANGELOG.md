# Changelog

## 0.0.1 (pre-release)

First public version.

- One search for movies, series and anime, with details and discovery
- Anime detection, with the evidence shown and a manual correction
- Quality recommendations that separate verified facts from estimates
- Requests with approval, sent to the right one of two Radarr and two Sonarr instances
- Duplicate checks and live request status
- Notifications in the app and by Telegram, Discord and email
- API keys managed in the web page
- Runs with Docker, or on Windows without installing anything else

Known limits:

- The Docker image is for 64-bit Intel and AMD machines only.
- The Windows program is not signed, so Windows shows a warning on first start.
- A series already in Sonarr cannot be extended with more seasons from here.
- Titles that exist on TVDB but not on TMDB do not appear.
