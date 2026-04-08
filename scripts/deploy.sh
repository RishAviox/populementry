#!/bin/bash
# deploy.sh

set -e

# Configuration
ENVIRONMENT=${1:-production}
HEALTH_CHECK_URL="http://localhost:10000/health"
MAX_WAIT_TIME=120

echo "Starting deployment for environment: $ENVIRONMENT"

# Pre-deployment checks
echo "Pre-deployment checks..."
if [ ! -f .env ]; then
    echo ".env file not found!"
    exit 1
fi

if [ ! -f docker-compose.yml ]; then
    echo "docker-compose.yml not found!"
    exit 1
fi

# Clean up and build
echo "Cleaning up..."
docker-compose down -v  # Remove volumes for fresh start

echo "Building images..."
docker-compose build --no-cache

# Start Redis (PostgreSQL is managed via RDS - configured in .env)
echo "Starting Redis..."
docker-compose up -d redis

# Wait for Redis with timeout
echo "Waiting for Redis..."
wait_count=0
while ! docker-compose exec redis redis-cli ping > /dev/null 2>&1; do
    if [ $wait_count -gt 15 ]; then
        echo "Redis failed to start within timeout"
        docker-compose logs redis
        exit 1
    fi
    echo "Waiting for Redis... ($wait_count/15)"
    sleep 2
    ((wait_count++))
done

# Run migrations
echo "Running migrations..."
if ! docker-compose run --rm migration; then
    echo "Migration failed!"
    docker-compose logs migration
    exit 1
fi

# Start application services
echo "Starting application services..."
docker-compose up -d server worker-email worker-referral worker-referral-tier

# Health check with retry
echo "Performing health checks..."
wait_count=0
while ! curl -f $HEALTH_CHECK_URL > /dev/null 2>&1; do
    if [ $wait_count -gt $MAX_WAIT_TIME ]; then
        echo "Health check failed after $MAX_WAIT_TIME seconds"
        echo "Server logs:"
        docker-compose logs --tail=50 server
        exit 1
    fi
    echo "Waiting for health check... ($wait_count/$MAX_WAIT_TIME)"
    sleep 2
    ((wait_count++))
done

echo "Deployment successful!"
echo "API: http://localhost:10000"
echo "Health: $HEALTH_CHECK_URL"

# Final status
docker-compose ps
