import cron from 'node-cron';
import { TokenService } from './shared/token/token.service';
import { ReferralTierQueue } from './jobs/referral-tier.queue';
import logger from './common/logger';

// Runs daily at midnight (UTC) to remove expired tokens
cron.schedule('0 0 * * *', async () => {
    try {
        await TokenService.cleanupExpiredTokens();
        logger.info('Expired tokens cleanup job completed successfully.');
    } catch (error) {
        logger.error(`Error running token cleanup job: ${error}`);
    }
});

// Referral tier reconciliation every 10 minutes
cron.schedule('*/10 * * * *', async () => {
    try {
        await ReferralTierQueue.getInstance().addJob();
        logger.info('Referral tier reconciliation job enqueued.');
    } catch (error) {
        logger.error(`Error enqueuing referral tier reconciliation job: ${error}`);
    }
});
