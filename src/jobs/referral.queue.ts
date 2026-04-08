import { Queue } from 'bullmq';
import { getRedisClient } from '../lib/redis';
import logger from '../common/logger';

export class ReferralQueue {
    private static instance: ReferralQueue | null = null;
    private queue: Queue;

    private constructor() {
        this.queue = new Queue('referral-status', {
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
     * Returns the singleton instance of the ReferralQueue.
     * If the instance does not exist, it creates a new one.
     *
     * @returns The singleton instance of the ReferralQueue.
     */
    static getInstance(): ReferralQueue {
        if (!this.instance) this.instance = new ReferralQueue();

        return this.instance;
    }

    /**
     * Adds a job to the queue to update a referral.
     *
     * @param referralId - The ID of the referral to be updated.
     * 
     * @returns A promise that resolves when the job has been added to the queue.
     */
    async addJob(referralId: string): Promise<void> {
        try {
            await this.queue.add('update-referral', { referralId });
        } catch (error) {
            logger.error(`Failed to enqueue job to update referral (${referralId}): ${error}`);
        }
    }
}
