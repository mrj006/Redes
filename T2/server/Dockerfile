FROM rust:1.88 AS builder

WORKDIR /app

COPY Cargo.toml Cargo.lock* ./

RUN mkdir -p src && echo "fn main() {}" > src/main.rs
RUN cargo build --release
RUN rm -rf src target/release/deps/redes_t2*

COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim

WORKDIR /app

COPY --from=builder /app/target/release/redes_t2 .

EXPOSE 9666/tcp

ENTRYPOINT ["./redes_t2"]