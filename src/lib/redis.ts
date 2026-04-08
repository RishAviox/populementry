import { Redis } from 'ioredis';
import config from '../config/config';

let redisClient: Redis | null = null;

export const getRedisClient = () => {
    if (!redisClient) {
        redisClient = new Redis({
            host: config.REDIS.HOST,
            port: config.REDIS.PORT,
            // username: config.REDIS.USERNAME || undefined,
            // password: config.REDIS.PASSWORD || undefined,
            maxRetriesPerRequest: null,
        });
    }

    return redisClient;
};

export const closeRedis = async () => {
    if (redisClient) {
        redisClient.removeAllListeners();
        await redisClient.quit();
        redisClient = null;
    }
};
