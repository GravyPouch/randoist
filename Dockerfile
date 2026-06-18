# syntax=docker/dockerfile:1

FROM busybox:1.37.0-musl

WORKDIR /www

COPY --chown=65532:65532 index.html styles.css app.js manifest.webmanifest sw.js ./
COPY --chown=65532:65532 icons/ ./icons/

USER 65532:65532

EXPOSE 8080

CMD ["/bin/busybox", "httpd", "-f", "-p", "8080", "-h", "/www"]
