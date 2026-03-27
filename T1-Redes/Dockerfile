FROM debian:bookworm-slim AS builder

RUN apt-get update && apt-get install -y \
    build-essential cmake git pkg-config \
    libfftw3-dev libsndfile1-dev \
    libssl-dev zlib1g-dev libasio-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY . .
RUN mkdir build && cd build && cmake .. -DCMAKE_BUILD_TYPE=Release && make -j$(nproc) autrum

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y \
    libfftw3-single3 libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/build/autrum ./autrum
COPY --from=builder /app/frontend ./frontend

EXPOSE 8080
CMD ["./autrum"]
