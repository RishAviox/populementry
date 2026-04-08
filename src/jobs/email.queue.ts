import { Queue } from 'bullmq';
import { getRedisClient } from '../lib/redis';
import logger from '../common/logger';

export class EmailQueue {
    private static instance: EmailQueue | null = null;
    private priorityQueue: Queue;
    private standardQueue: Queue;

    private constructor() {
        this.priorityQueue = new Queue('emails-high-priority', {
            connection: getRedisClient(),
            defaultJobOptions: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 5000 },
                removeOnComplete: true,
                removeOnFail: false,
            },
        });

        this.standardQueue = new Queue('emails', {
            connection: getRedisClient(),
            defaultJobOptions: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 5000 },
                removeOnComplete: true,
                removeOnFail: false,

            },
        });
    }

    /**
     * Returns the singleton instance of the EmailQueue.
     * If the instance does not exist, it creates a new one.
     *
     * @returns The singleton instance of the EmailQueue.
     */
    static getInstance(): EmailQueue {
        if (!this.instance) this.instance = new EmailQueue();

        return this.instance;
    }

    /**
     * Adds a priority job to the queue with the specified name and data.
     *
     * @param name - The name of the job to add.
     * @param data - The data associated with the job.
     * 
     * @returns A promise that resolves when the job has been added to the queue.
     */
    async addPriorityJob(name: string, data: Record<string, any>): Promise<void> {
        try {
            await this.priorityQueue.add(name, data as any, { priority: 1 });
        } catch (error) {
            logger.error(`Failed to enqueue priority job (${name}): ${error}`);
        }
    }

    /**
     * Adds a standard job to the queue with a specified name and data.
     *
     * @param name - The name of the job to be added to the queue.
     * @param data - The data associated with the job, represented as a record of key-value pairs.
     * 
     * @returns A promise that resolves when the job has been added to the queue.
     */
    async addStandardJob(name: string, data: Record<string, any>): Promise<void> {
        try {
            await this.standardQueue.add(name, data as any, { priority: 2 });
        } catch (error) {
            logger.error(`Failed to enqueue standard job (${name}): ${error}`);
        }
    }
}
