FROM alpine:3.19 AS builder
RUN apk add --no-cache g++ cmake make curl-dev

WORKDIR /app
COPY CMakeLists.txt .
COPY src/ src/
COPY tests/ tests/

RUN cmake -B build -DCMAKE_BUILD_TYPE=Release -Wno-dev && \
    cmake --build build --target dns_interceptor -j$(nproc)

FROM alpine:3.19
RUN apk add --no-cache libcurl libstdc++

WORKDIR /app
COPY --from=builder /app/build/dns_interceptor .

EXPOSE 53/udp
CMD ["./dns_interceptor"]
