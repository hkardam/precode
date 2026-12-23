# The image GitLab jobs run in. Build it from the repository root:
#   docker build -f infra/cli.Dockerfile -t cadence-cli .
FROM oven/bun:1.3.14-alpine AS build
WORKDIR /src
COPY . .
RUN bun install --frozen-lockfile --filter '@cadence/cli' && bun run build:cli

FROM node:24-alpine
RUN apk add --no-cache git
COPY --from=build /src/apps/cli/dist/cadence.js /usr/local/bin/cadence
RUN chmod +x /usr/local/bin/cadence
