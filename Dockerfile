# Production container for Render or other hosts
# Uses Debian-based image for better native compatibility
FROM node:20-bullseye-slim

WORKDIR /app

# Install production deps
COPY package*.json ./
RUN npm ci --omit=dev

# Copy application
COPY ./*.js ./
COPY lib ./lib
COPY routes ./routes
COPY workers ./workers
COPY scripts ./scripts
COPY .env.example ./

# Expose app port (Render sets PORT env var)
EXPOSE 3000

ENV NODE_ENV=production

CMD ["node", "index.js"]


