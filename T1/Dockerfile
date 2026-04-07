# Build the binary
FROM --platform=$BUILDPLATFORM golang:1.25.5-alpine3.23 AS builder
WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download
COPY . .

ARG TARGETOS TARGETARCH
RUN GOOS=$TARGETOS GOARCH=$TARGETARCH go build -o autrum .

# Stage 2: Create a minimal runtime image
FROM alpine:3.23
WORKDIR /root/
COPY --from=builder /app/autrum .
COPY --from=builder /app/web ./web

EXPOSE 8080

# Run the executable
CMD ["./autrum"]
