MEDIAHUB FOR WINDOWS
====================

Needs 64-bit Windows 10 or 11. Nothing else has to be installed.

START
1. Extract the whole zip to a folder you keep, for example C:\MediaHub.
2. Run MediaHub.exe. Windows may warn about an unknown publisher, because the
   program is not signed: choose "More info", then "Run anyway".
3. Enter your TMDB key and choose "Save and start". You can also add it later.
4. If Windows Firewall asks about Node.js, allow private networks. Without this,
   only this PC can open MediaHub.
5. Your browser opens. Create the administrator account straight away: until you
   do, anyone on your network who opens the page can create it.
6. Connect Radarr and Sonarr under Administration. If they run on this PC,
   http://localhost:7878 and http://localhost:8989 work.

CHANGE API KEYS in the web page, under Administration > API keys.

Other devices open http://NAME-OF-THIS-PC:3000 or http://IP-OF-THIS-PC:3000.

THE TRAY ICON (near the clock) has everything else: open, settings, backup,
start when I sign in, restart and exit. MediaHub runs while you are signed in
and the PC is awake.

YOUR DATA is in %LOCALAPPDATA%\MediaHub, separate from the program:
  config.env     settings
  secrets.env    encryption key; back this up
  database       all data
  backups        a daily backup; the last 7 are kept
  logs           look here when something goes wrong

To keep it elsewhere, set the Windows environment variable MEDIAHUB_DATA to a
folder. This is needed if your Windows user name has characters that PostgreSQL
cannot open; MediaHub tells you if so.

BACKUP: copy the backups folder and secrets.env to another drive.

RESTORE: exit MediaHub, open a terminal in this folder and run:
  runtime\node.exe app\launcher.mjs restore "C:\path\to\file.dump"
On a new PC, first put secrets.env in %LOCALAPPDATA%\MediaHub.

UPDATE: exit MediaHub, delete the old program folder and extract the new one in
the same place. Your data stays.

REMOVE: turn off "Start when I sign in", exit, then delete the program folder
and %LOCALAPPDATA%\MediaHub.
