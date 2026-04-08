const Docker = require('dockerode');
const docker = new Docker();
const util = require('util');
const exec = util.promisify(require('child_process').exec);

const HEALTH_CHECK_RETRIES = 15;
const HEALTH_CHECK_INTERVAL_MS = 2000;

// Docker images to use
const POSTGRES_IMAGE = 'postgres:16-alpine';
const REDIS_IMAGE = 'redis:7-alpine';

async function pullDockerImage(imageName) {
    console.log(`\nChecking if Docker image ${imageName} exists locally...`);
    
    try {
        await docker.getImage(imageName).inspect();
        console.log(`\nImage ${imageName} found locally`);
    } catch (error) {
        console.log(`\nPulling Docker image ${imageName}...`);
        
        try {
            await new Promise((resolve, reject) => {
                docker.pull(imageName, (err, stream) => {
                    if (err) return reject(err);
                    
                    let output = '';
                    stream.on('data', (chunk) => {
                        output += chunk.toString();
                    });
                    
                    stream.on('end', () => {
                        console.log(`\nSuccessfully pulled ${imageName}`);
                        resolve(output);
                    });
                    
                    stream.on('error', reject);
                });
            });
        } catch (pullError) {
            console.error(`\nFailed to pull image ${imageName}:`, pullError.message);
            throw pullError;
        }
    }
}

async function cleanupExistingContainer(containerName) {
    console.log(`\nCleaning up existing container: ${containerName}`);
    
    try {
        const containers = await docker.listContainers({ all: true });
        const existingContainer = containers.find(container => 
            container.Names.includes(`/${containerName}`)
        );
        
        if (existingContainer) {
            const container = docker.getContainer(existingContainer.Id);
            
            // Stop container if running
            if (existingContainer.State === 'running') {
                console.log(`\nStopping running container: ${containerName}`);
                await container.stop();
            }
            
            // Remove container
            console.log(`\nRemoving container: ${containerName}`);
            await container.remove();
            console.log(`\nContainer ${containerName} cleaned up`);
        } else {
            console.log(`\nNo existing container found: ${containerName}`);
        }
    } catch (error) {
        console.warn(`\nWarning: Could not cleanup container ${containerName}:`, error.message);
        // Don't throw - continue with setup even if cleanup fails
    }
}

async function checkPostgresHealth() {
    console.log('\nWaiting for PostgreSQL to be ready...');
    for (let i = 0; i < HEALTH_CHECK_RETRIES; i++) {
        try {
            const { stdout } = await exec('docker exec test_postgres pg_isready -U test_user');

            if (stdout.includes('accepting connections')) {
                console.log('\nPostgres is ready');

                return true;
            }
        } catch (error) {
            console.log(`\nPostgres health check attempt ${i + 1} failed.`);
        }

        await new Promise(resolve => setTimeout(resolve, HEALTH_CHECK_INTERVAL_MS));
    }

    throw new Error('\nPostgres container health check failed after maximum retries');
}

async function checkRedisHealth() {
    console.log('\nWaiting for Redis to be ready...');
    for (let i = 0; i < HEALTH_CHECK_RETRIES; i++) {
        try {
            const { stdout } = await exec('docker exec test_redis redis-cli ping');

            if (stdout.trim() === 'PONG') {
                console.log('\nRedis is ready');

                return true;
            }
        } catch (error) {
            console.log(`\nRedis health check attempt ${i + 1} failed.`);
        }

        await new Promise(resolve => setTimeout(resolve, HEALTH_CHECK_INTERVAL_MS));
    }

    throw new Error('\nRedis container health check failed after maximum retries');
}

module.exports = async () => {
    try {
        // Pull required Docker images if missing
        await pullDockerImage(POSTGRES_IMAGE);
        await pullDockerImage(REDIS_IMAGE);
        
        // Clean up any existing test containers
        await cleanupExistingContainer('test_postgres');
        await cleanupExistingContainer('test_redis');

        console.log('\nCreating and starting PostgreSQL container...');
        const postgres = await docker.createContainer({
            Image: POSTGRES_IMAGE,
            name: 'test_postgres',
            Labels: { test: 'true' },
            Env: [
                'POSTGRES_USER=test_user',
                'POSTGRES_PASSWORD=test_password',
                'POSTGRES_DB=test_database',
            ],
            HostConfig: { PortBindings: { '5432/tcp': [{ HostPort: '5432' }] } },
        });

        await postgres.start();
        await checkPostgresHealth();

        console.log('\nCreating and starting Redis container...');
        const redis = await docker.createContainer({
            Image: REDIS_IMAGE,
            name: 'test_redis',
            Labels: { test: 'true' },
            HostConfig: { PortBindings: { '6379/tcp': [{ HostPort: '6379' }] } },
        });

        await redis.start();
        await checkRedisHealth();

        // Export to tests (your config will read these)
        process.env.DB_HOST = '127.0.0.1';
        process.env.DB_PORT = '5432';
        process.env.DB_USERNAME = 'test_user';
        process.env.DB_PASSWORD = 'test_password';
        process.env.DB_NAME = 'test_database';
        process.env.POSTGRESQL_CONNECTION_URL = 'postgres://test_user:test_password@127.0.0.1:5432/test_database';
        process.env.DATABASE_URL = process.env.POSTGRESQL_CONNECTION_URL;

        process.env.REDIS_HOST = '127.0.0.1';
        process.env.REDIS_PORT = '6379';
        process.env.REDIS_CONNECTION_URL = 'redis://127.0.0.1:6379';
        process.env.REDIS_URL = process.env.REDIS_CONNECTION_URL;

        console.log('\nPostgreSQL and Redis are healthy. Proceeding with the tests...');
    } catch (error) {
        console.error('\nError during container setup:', error);
        throw error;
    }
};
