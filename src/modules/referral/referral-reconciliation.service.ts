import { AppDataSource } from '../../lib/db';
import { User } from '../user/user.model';
import { WaitlistService } from '../waitlist/waitlist.service';
import { ReferralTierService } from './referral-tiers.service';
import { EmailQueue } from '../../jobs/email.queue';
import config from '../../config/config';
import logger from '../../common/logger';


export class ReferralReconciliationService {
    /**
     * Reconciles referral tiers for all users.
     * This method checks each user's referral code, calculates their position, and updates their tier if necessary.
     * It also sends downgrade emails if applicable.
     *
     * @returns {Promise<void>}
     */
    static async reconcileReferralTiers(): Promise<void> {
        const userRepository = AppDataSource.getRepository(User);
        const users = await userRepository.find();
        const now = Date.now();
        const day = 24 * 60 * 60 * 1000;

        for (const user of users) {
            try {
                const { referralCode, email, lastReferralTier, lastReferralTierChange } = user;
                const { position } = await WaitlistService.getWaitlistPositionAndReferralsByReferralCode(referralCode);
                const newTier = ReferralTierService.getTierByPosition(position);

                const hasChangedTier = lastReferralTier !== newTier.name;

                if (hasChangedTier) {
                    user.lastReferralTier = newTier.name;
                    user.lastReferralTierChange = new Date();

                    await userRepository.save(user);

                    const wasDemoted = lastReferralTier && ReferralTierService.compareTiers(lastReferralTier, newTier.name) > 0;
                    const debounceWindowPassed = !lastReferralTierChange || now - lastReferralTierChange.getTime() >= day;

                    if (wasDemoted && debounceWindowPassed) {
                        await EmailQueue.getInstance().addStandardJob('send-email', {
                            email,
                            templateId: config.SENDGRID.REFERRAL_DOWNGRADED_EMAIL_TEMPLATE_ID,
                            data: {
                                new_tier: newTier.name,
                                waitlist_link: `${config.FRONTEND_URL}/waitlist/dashboard`,
                            },
                        });

                        logger.info(`Sent downgrade email to ${email} (new tier: ${newTier.name})`);
                    }
                }
            } catch (error) {
                logger.error(`Failed to reconcile referral tier for user ${user.id}: ${error instanceof Error ? error.message : error}`);
            }
        }
    }
}
