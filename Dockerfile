FROM node:20-alpine

WORKDIR /app

# Install only production deps (uses package-lock.json for reproducible builds)
COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

EXPOSE 3000

# Stateless service — no volumes needed
CMD ["node", "server/index.js"]
