# Multi-stage build del Zonal Cache.
# Stage 1 (builder): toolchain completa de Rust. Compila release y cachea
# el dep tree separadamente del codigo via un main.rs dummy.
# Stage 2 (runtime): debian-slim con ca-certificates + binario + certs TLS
# self-signed generados al build. Self-contained, sin Secrets externos
# (mismo patron P1 que mete todo inline en values.yaml).
#
# NOTA sobre los certs: certs/ esta git-ignored (son secretos locales),
# por eso no se hace COPY. En su lugar openssl genera un par self-signed
# durante el build de runtime y luego se purga del image final para
# mantenerla slim.

FROM rust:1.88-bookworm AS builder

WORKDIR /build

# Capa de cache de dependencias. Si Cargo.toml/lock no cambian, este layer
# queda cacheado entre builds (no se recompila reqwest/axum/tokio etc).
COPY Cargo.toml Cargo.lock ./
RUN mkdir -p src && echo "fn main() {}" > src/main.rs
RUN cargo build --release
RUN rm -rf src target/release/deps/zonal_cache*

# Codigo real + rebuild incremental.
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim

# ca-certificates: reqwest valida cert chain de Vercel + origenes HTTPS
# externos como wikipedia.org.
# openssl: genera el par self-signed de SSL termination. NO se purga: el
# binario enlaza libssl.so.3 en runtime, y purgar openssl con autoremove se
# llevaba libssl3, dejando el binario sin su shared library (crash al boot).
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && mkdir -p /etc/zonal \
    && openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
         -keyout /etc/zonal/tls.key \
         -out /etc/zonal/tls.crt \
         -subj "/CN=zonal-cache" \
    && chmod 600 /etc/zonal/tls.key \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=builder /build/target/release/zonal_cache /app/zonal_cache

# Cache root. emptyDir lo va a montar encima en runtime; lo pre-creamos
# por si la imagen se ejecuta sin volumen (testing local con docker run).
RUN mkdir -p /var/cache/zonal

EXPOSE 8080 8443

ENTRYPOINT ["/app/zonal_cache"]
