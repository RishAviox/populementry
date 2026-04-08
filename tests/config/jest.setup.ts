import { AppDataSource } from '../../src/lib/db';
import { getRedisClient, closeRedis } from '../../src/lib/redis';
import { Queue } from 'bullmq';

let queues: Queue[] = [];

beforeAll(async () => {
    AppDataSource.setOptions({
        host: 'localhost',
        port: 5432,
        username: 'test_user',
        password: 'test_password',
        database: 'test_database',
        synchronize: true,
        dropSchema: true,
    });

    await AppDataSource.initialize();
});

afterEach(async () => {
    const entities = AppDataSource.entityMetadatas;
    for (const entity of entities) {
        const repository = AppDataSource.getRepository(entity.name);
        await repository.query(`TRUNCATE TABLE "${entity.tableName}" RESTART IDENTITY CASCADE;`);
    }

    const queueNames = ['emails', 'emails-high-priority'];
    for (const queueName of queueNames) {
        const queue = new Queue(queueName, { connection: getRedisClient() });
        queues.push(queue);
        await queue.drain();
    }
});

afterAll(async () => {
    await AppDataSource.destroy();

    for (const queue of queues) {
        await queue.close();
    }

    queues = [];

    await closeRedis();
});
