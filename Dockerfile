# Stage 1: Build Stage
FROM node:22-alpine AS build

WORKDIR /app

# Install build dependencies for native modules (if needed)
RUN apk add --no-cache python3 make g++

# Copy package.json and package-lock.json
COPY package*.json ./

# Install dependencies using `npm ci` for a clean install
RUN npm ci --frozen-lockfile

# Copy TypeScript configuration and source files
COPY tsconfig.json ./
COPY src ./src

# Build TypeScript
RUN npm run build

# Stage 2: Production Image
FROM node:22-alpine AS production

WORKDIR /app

# Install security updates
RUN apk upgrade --no-cache

# Create a non-root user for security
RUN addgroup -g 1001 -S nodejs && \
    adduser -S appuser -u 1001 -G nodejs

# Copy package files directly
COPY package*.json ./

# Install only production dependencies
RUN npm ci --frozen-lockfile --omit=dev && \
    npm cache clean --force

# Copy built application from build stage
COPY --from=build --chown=appuser:nodejs /app/dist ./dist

# Ensure correct file permissions before switching user
RUN chown -R appuser:nodejs /app

# Switch to non-root user
USER appuser

# Set environment variables
ENV NODE_ENV=production
ENV PORT=8000

# Add health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD node -e "require('http').get('http://localhost:8000/health', (res) => { process.exit(res.statusCode === 200 ? 0 : 1) })"

# Expose the correct port for cloud deployment
EXPOSE 8000

# Start the application
CMD ["node", "dist/index.js"]
