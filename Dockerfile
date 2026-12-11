FROM node:24-alpine
WORKDIR /app
COPY config/public.json config/public.json
COPY scripts/admin-gateway.mjs scripts/admin-gateway.mjs
COPY src/backend/config.mjs src/backend/config.mjs
USER node
EXPOSE 8080
CMD ["node", "scripts/admin-gateway.mjs"]
