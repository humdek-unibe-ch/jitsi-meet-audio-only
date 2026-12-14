# Jitsi web with audio-only local recording, built from this repository.
# Build from the repository root: docker build -f deploy/Dockerfile -t jitsi-web-audio-only:11509 .
# The base image must match the upstream tag this branch sits on (see README.md).
FROM node:24-bookworm AS build
WORKDIR /src
COPY . .
RUN npm ci --no-audit --no-fund
RUN make compile deploy-init deploy-appbundle

FROM ghcr.io/jitsi/web:stable-11509-1
COPY --from=build /src/libs/ /usr/share/jitsi-meet/libs/
COPY --from=build /src/lang/main.json /src/lang/main-de.json /usr/share/jitsi-meet/lang/
# Browsers keep "?v=<release>" files for a year. Add a per-build tag, so a rebuilt
# image is never served from a browser's cache of an older one.
USER root
RUN H=$(sha256sum /usr/share/jitsi-meet/libs/app.bundle.min.js | cut -c1-8) \
    && sed -i -E "s/\?v=([0-9]+)/?v=\1-ao$H/g" /usr/share/jitsi-meet/index.html \
    && grep -q "app.bundle.min.js?v=[0-9]*-ao$H" /usr/share/jitsi-meet/index.html
USER s6
