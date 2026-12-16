# AviaGMS — production obrazi (Next.js standalone). Qurish: docker compose build
FROM node:22-bookworm-slim AS deps
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# builder: ilova yig'iladi. "tools" xizmati ham shu bosqichdan (prisma CLI, bootstrap skripti)
FROM deps AS builder
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate && npm run build

FROM node:22-bookworm-slim AS runner
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tzdata && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3100 HOSTNAME=0.0.0.0 TZ=Asia/Tashkent
RUN useradd --system --uid 1001 aviagms
COPY --from=builder --chown=aviagms /app/.next/standalone ./
COPY --from=builder --chown=aviagms /app/.next/static ./.next/static
USER aviagms
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:3100/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
