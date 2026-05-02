FROM alpine:3.19 AS builder
RUN apk add --no-cache gcc cmake make curl-dev musl-dev git

WORKDIR /app
COPY CMakeLists.txt .
COPY src/ src/
COPY tests/ tests/

RUN cmake -B build -DCMAKE_BUILD_TYPE=Release && \
    cmake --build build --target health_checker -j$(nproc)

FROM alpine:3.19
RUN apk add --no-cache libcurl
WORKDIR /app
COPY --from=builder /app/build/health_checker .
CMD ["./health_checker"]
