import { Queue } from 'bullmq';
import { getRedisClient } from '../lib/redis';
import logger from '../common/logger';

export class ReferralTierQueue {
    private static instance: ReferralTierQueue | null = null;
    private queue: Queue;

    private constructor() {
        this.queue = new Queue('referral-tier-reconciliation', {
            connection: getRedisClient(),
            defaultJobOptions: {
                attempts: 1,
                removeOnComplete: true,
                removeOnFail: false,
            },
        });
    }

    /**
     * Returns the singleton instance of the ReferralTierQueue.
     * If the instance does not exist, it creates a new one.
     *
     * @returns The singleton instance of the ReferralTierQueue.
     */
    static getInstance(): ReferralTierQueue {
        if (!this.instance) this.instance = new ReferralTierQueue();

        return this.instance;
    }

    /**
     * Adds a job to the queue to reconcile referral tiers.
     *
     * @returns A promise that resolves when the job has been added to the queue.
     */
    async addJob(): Promise<void> {
        try {
            await this.queue.add('reconcile-tiers', {});
        } catch (error) {
            logger.error(`Failed to enqueue referral tier reconciliation job: ${error}`);
        }
    }
}
