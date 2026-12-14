# Jitsi Meet: audio-only recording

- **Audience:** developers and IT operators
- **Status:** tested locally, not yet deployed
- **Applies to:** Jitsi Meet stable release `jitsi-meet_11509` (docker-jitsi-meet `stable-11509-1`)
- **Last verified:** 2026-12-14
- **Source of truth:** the commits on `main` after tag `jitsi-meet_11509`, and `deploy/`

A fork of [jitsi/jitsi-meet](https://github.com/jitsi/jitsi-meet) for research interviews where participants consent to their **voice** being recorded, not their picture. Jitsi's local recording normally records the browser tab with video. Here it records only the call's audio, and only the moderator can start it.

Only the Jitsi **web** front end changes. Prosody, Jicofo and JVB stay the official docker-jitsi-meet images.

## What is different from upstream

Each item is one commit on `main`, so `git log jitsi-meet_11509..main` lists them all.

| Change | Effect |
|---|---|
| Audio-only local recording | The recording mixes the audio of everyone in the call into one WebM/Opus file, saved on the recording person's computer. No camera picture, no screen or tab capture, no "share this tab" prompt. A recording started while everyone is muted still works. |
| Moderator-only recording | Only moderators see the Record option. A start from anywhere else (external API, console) is refused. A running recording can always be stopped. |
| "Audio only" texts | The recording badge shows "Audio only" (visible on phones too), and the recording dialog and notifications say that only sound is recorded. English and German. |
| No recording sound | The spoken "recording is on/off" is off; it disturbed speaker detection in transcription. The visible notice stays. (setting) |
| No "record just myself" | The recording always covers the whole call. (setting) |
| No app prompt on phones | Phones open the call in the browser; the store app is neither offered nor opened. (setting) |
| Docker build | `deploy/Dockerfile` builds this source and places it in the official `jitsi/web` image. |

The settings live in `deploy/custom-config.js`, not in the source.

Limits: a participant can still record with other tools (cover it in the consent form). A participant who installs the store app on their own bypasses the texts, but the app cannot record locally. Closing the tab during a recording can lose the file, so always click Stop first. The recording person needs desktop Chrome or Edge.

## See the changes

```bash
git log --oneline jitsi-meet_11509..main          # our commits
git diff jitsi-meet_11509 -- react lang           # every source line we changed
git format-patch jitsi-meet_11509 -o ../patches   # as patch files
```

## Build

From the repository root, about 10 minutes:

```bash
docker build -f deploy/Dockerfile -t jitsi-web-audio-only:11509 .
```

Each build tags the app file names with a hash of the bundle, because browsers keep them for a year.

## Run

Use [docker-jitsi-meet](https://github.com/jitsi/docker-jitsi-meet) at the matching release. Copy `deploy/docker-compose.override.yml` next to its `docker-compose.yml`, set the path to `custom-config.js`, then `docker compose up -d`.

Keep authentication on, so participants never become moderators by joining first, and do not give them moderator rights in the call. Keep Jibri and transcription off.

## Update to a new Jitsi release

Follow docker-jitsi-meet's stable releases, not upstream `master`. Release `stable-NNNNN-1` uses upstream tag `jitsi-meet_NNNNN`.

```bash
git fetch upstream --tags
git tag before-NNNNN main                          # rollback point
git rebase --onto jitsi-meet_NNNNN jitsi-meet_11509 main
```

1. On a conflict, fix the file, `git add` it, `git rebase --continue`. For this README, keep ours.
2. Change the base image in `deploy/Dockerfile` to `ghcr.io/jitsi/web:stable-NNNNN-1`, and replace `11509` in this README and the image tag.
3. Use the same release for prosody, jicofo and jvb.
4. Build under the new tag, keep the old image for rollback, and run the checks below.
5. Push with `git push --force-with-lease origin main`, since the rebase rewrites our commits.

## Checks

1. Phone browser: the link opens the join screen without an app prompt.
2. Moderator records through the menu: only a save prompt appears, no tab picker.
3. The file has an audio track only (`ffprobe`), with both voices.
4. A participant without moderator rights has no Record option.

## License

Apache License 2.0, as upstream. See [LICENSE](LICENSE).
