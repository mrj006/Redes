FROM rust:1.88 AS builder

WORKDIR /app

COPY Cargo.toml Cargo.lock* src ./
RUN mkdir -p src && echo "fn main() {}" > src/main.rs
RUN cargo build --release
RUN rm -rf src target/release/deps/server*

COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim

WORKDIR /app

COPY --from=builder /app/target/release/server .

EXPOSE 9666/tcp

ENTRYPOINT ["./server"]