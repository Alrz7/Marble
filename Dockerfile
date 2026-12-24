# Build frontend
FROM node:22-alpine AS frontend

WORKDIR /app/client/marble-web

COPY client/marble-web/package*.json ./
RUN npm ci

COPY client/marble-web/ ./
RUN npm run build


# Build backend
FROM golang:1.27-alpine AS backend

WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY . .

COPY --from=frontend /app/client/marble-web/dist ./client/marble-web/dist

RUN CGO_ENABLED=0 GOOS=linux go build -o marble .


# Runtime
FROM alpine:3.22

WORKDIR /app

COPY --from=backend /app/marble .

EXPOSE 6280

CMD ["./marble"]
