# Backend Dockerfile (Node.js + Express)
FROM node:22-alpine

# Set working directory inside the container
WORKDIR /app

# Copy package files first so Docker caches `npm ci` layer across rebuilds
COPY package*.json ./
RUN npm ci --only=production

# Copy the rest of the backend source code
COPY src ./src

# Document the port Express listens on
EXPOSE 5000

# Initialize schema, seed demo professor/assignments (idempotent), then start server
CMD ["sh", "-c", "node src/db/initDb.js && node src/db/seed.js && node src/server.js"]
