import { Worker } from 'bullmq';
import { getRedisClient } from '../lib/redis';
import { connectDB } from '../lib/db';
import { ReferralReconciliationService } from '../modules/referral/referral-reconciliation.service';
import logger from '../common/logger';

async function initializeWorker() {
    try {
        await connectDB();
        logger.info('Database connected for referral tier worker');
        
        const referralTierWorker = new Worker(
            'referral-tier-reconciliation',
            async () => {
                try {
                    await ReferralReconciliationService.reconcileReferralTiers();
                } catch (error) {
                    logger.error(`Referral tier reconciliation job failed: ${error instanceof Error ? error.message : error}`);
                    throw error;
                }
            },
            {
                connection: getRedisClient(),
                concurrency: 1,
                limiter: {
                    max: 1,
                    duration: 1000 * 60, // throttle to 1/minute
                },
            }
        );

        referralTierWorker.on('failed', async (job, err) => logger.error(`Referral tier reconciliation job ${job?.id} failed: ${err?.message}`));

        referralTierWorker.on('completed', async (job) => logger.info(`Referral tier reconciliation job ${job.id} completed successfully`));

        logger.info('Referral tier reconciliation worker started');
    } catch (error) {
        logger.error(`Failed to initialize referral tier worker: ${error}`);
        process.exit(1);
    }
}

initializeWorker();
