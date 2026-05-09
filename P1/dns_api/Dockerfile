FROM golang:1.25-alpine AS builder

WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY . .

RUN CGO_ENABLED=0 go build -o /app/dns_api .

FROM alpine:3.21

WORKDIR /app

COPY --from=builder /app/dns_api .

EXPOSE 8080

CMD ["./dns_api"]
