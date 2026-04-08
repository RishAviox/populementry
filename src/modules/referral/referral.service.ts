import { QueryRunner, LessThan } from 'typeorm';
import normalizeEmail from 'normalize-email';

import { AppDataSource } from '../../lib/db';
import { Referral } from './referral.model';
import { User } from '../user/user.model';
import { ReferralTierService } from './referral-tiers.service';
import { IReferralRewardTier } from './referral-tiers';
import { TokenService } from '../../shared/token/token.service';
import { WaitlistService } from '../waitlist/waitlist.service';
import { EmailQueue } from '../../jobs/email.queue';
import { ReferralQueue } from '../../jobs/referral.queue';
import { generateReferralCode } from '../../common/utils/generate-referral-code';
import { maskEmail } from '../../common/utils/mask-email';
import config from '../../config/config';
import logger from '../../common/logger';
import {
    ReferralAlreadyExistsError,
    UserAlreadyExistsError,
    ReferralCodeInvalidError
} from '../../common/errors';

export class ReferralService {
    /**
     * Retrieves all referral tiers and their details.
     * 
     * @returns An array of referral tiers.
     */
    static async getReferralTiers(): Promise<IReferralRewardTier[]> {
        return ReferralTierService.getAllTiers();
    }

    /**
     * Retrieves a paginated list of referrals for a user.
     *
     * @param userId - The referrer's user ID.
     * @param page - The page number for pagination.
     * @param limit - Number of results per page.
     * 
     * @returns An object containing paginated referral data and metadata.
     */
    static async getReferrals(
        userId: string,
        page: number = 1,
        limit: number = 10
    ): Promise<{
        data: {
            referralId: string;
            email: string;
            confirmed: boolean;
            createdAt: Date;
        }[];
        pagination: {
            page: number;
            limit: number;
            total: number;
            totalPages: number;
            hasMore: boolean;
        };
    }> {
        if (page < 1 || limit < 1) {
            throw new Error('Page and limit must be greater than zero');
        }

        const referralRepository = AppDataSource.getRepository(Referral);
        const skip = (page - 1) * limit;

        try {
            const [referrals, total] = await referralRepository.findAndCount({
                where: { referrer: { id: userId } },
                relations: ['referred'],
                order: { createdAt: 'DESC' },
                take: limit,
                skip,
            });

            const maskedReferrals = referrals.map((referral) => ({
                referralId: referral.id,
                email: maskEmail(referral.referred.email),
                confirmed: referral.referred.confirmed,
                createdAt: referral.createdAt,
            }));

            const totalPages = Math.ceil(total / limit);

            return {
                data: maskedReferrals,
                pagination: {
                    page,
                    limit,
                    total,
                    totalPages,
                    hasMore: skip + maskedReferrals.length < total,
                },
            };
        } catch (error) {
            logger.error(`Error fetching referrals for user ${userId}: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to fetch referrals');
        }
    }

    /**
     * Retrieves a cursor-paginated list of referral activity for a specific user.
     *
     * @param limit - Number of results per page (default: 10, max: 50).
     * @param before - Optional ISO date string to paginate before a specific createdAt timestamp.
     * @param userId - Optional user ID to filter referrals by referrer. If provided, returns only referrals made by this user.
     * 
     * @returns An object containing referral activity and cursor metadata.
     */
    static async getAllReferralActivity(
        limit: number = 10,
        before?: string,
        userId?: string
    ): Promise<{
        data: {
            referrerEmail: string;
            referredEmail: string;
            createdAt: Date;
        }[];
        pageInfo: {
            nextCursor?: string;
            hasMore: boolean;
        };
    }> {
        const MAX_LIMIT = 50;

        if (limit < 1) {
            throw new Error('Limit must be greater than zero');
        }

        limit = Math.min(limit, MAX_LIMIT);
        const referralRepository = AppDataSource.getRepository(Referral);

        try {
            const queryBuilder = referralRepository.createQueryBuilder('referral')
                .leftJoinAndSelect('referral.referrer', 'referrer')
                .leftJoinAndSelect('referral.referred', 'referred')
                .orderBy('referral.createdAt', 'DESC')
                .take(limit + 1);

            // Filter by user if provided (show referrals made BY this user)
            if (userId) {
                queryBuilder.where('referrer.id = :userId', { userId });
            }

            // Add cursor pagination if before date provided
            if (before) {
                queryBuilder.andWhere('referral.createdAt < :before', { before: new Date(before) });
            }

            const referrals = await queryBuilder.getMany();

            const hasMore = referrals.length > limit;
            const results = hasMore ? referrals.slice(0, limit) : referrals;

            const data = results.map(referral => ({
                referrerEmail: maskEmail(referral.referrer?.email ?? 'unknown'),
                referredEmail: maskEmail(referral.referred?.email ?? 'unknown'),
                createdAt: referral.createdAt,
            }));

            const nextCursor = hasMore ? results[results.length - 1].createdAt.toISOString() : undefined;

            return {
                data,
                pageInfo: {
                    nextCursor,
                    hasMore,
                },
            };
        } catch (error) {
            logger.error(`Error retrieving referral activity with cursor ${before}: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to retrieve referral activity');
        }
    }

    /**
     * Requests an invite for a new user (invitee).
     * 
     * @param inviteeEmail - The email of the user receiving the invite.
     * @param referralCode - The referral code of the inviter.
     * 
     * @returns A success message if the invite link is sent successfully.
     * 
     * @throws UserAlreadyExistsError if the invitee already exists.
     * @throws ReferralCodeInvalidError if the referral code is invalid.
     * @throws Error if there is a problem sending the invite email.
     */
    static async requestInvite(inviteeEmail: string, referralCode: string): Promise<{ message: string }> {
        const userRepository = AppDataSource.getRepository(User);

        try {
            const existingUser = await userRepository.findOneBy({ email: inviteeEmail });

            if (existingUser) {
                throw new UserAlreadyExistsError('User already exists');
            }

            const referrer = await userRepository.findOneBy({ referralCode });

            if (!referrer) {
                throw new ReferralCodeInvalidError('Invalid referral code');
            }

            const token = await TokenService.generateTokenWithEmail(inviteeEmail, 'INVITE');
            const magicLink = `${config.FRONTEND_URL}/invite/confirm?token=${token}&ref=${referralCode}`;

            await EmailQueue.getInstance().addPriorityJob('send-email', {
                email: inviteeEmail,
                templateId: config.SENDGRID.INVITATION_EMAIL_TEMPLATE_ID,
                data: { magic_link: magicLink }
            });

            return { message: 'Invite link email sent successfully' };
        } catch (error) {
            logger.error(`Error requesting invite: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to request invite link');
        }
    }

    /**
     * Confirms an invite using a token and registers the invitee.
     * 
     * @param token - The invite token containing the invitee's email.
     * @param referralCode - The inviter's referral code.
     * 
     * @returns A success message if the invite is confirmed and the invitee is registered successfully.
     * 
     * @throws UserAlreadyExistsError if the invitee already exists.
     * @throws ReferralCodeInvalidError if the referral code is invalid.
     * @throws Error if there is an issue registering the invitee or creating the referral relationship.
     */
    static async confirmInvite(token: string, referralCode: string): Promise<{ message: string }> {
        const userRepository = AppDataSource.getRepository(User);
        const queryRunner = AppDataSource.createQueryRunner();

        await queryRunner.connect();
        await queryRunner.startTransaction();

        let invitee: User | null = null;

        try {
            const { email } = await TokenService.validateTokenWithEmail(token, 'INVITE');
            const normalizedEmail = normalizeEmail(email);

            invitee = await userRepository.findOneBy({ email: normalizedEmail });

            if (invitee) {
                throw new UserAlreadyExistsError('User already exists');
            }

            const inviter = await userRepository.findOneBy({ referralCode });

            if (!inviter) {
                throw new ReferralCodeInvalidError('Invalid referral code');
            }

            const newUserReferralCode = generateReferralCode();
            const priority = new Date().getTime();

            invitee = userRepository.create({ email, referralCode: newUserReferralCode, priority, confirmed: true });
            await queryRunner.manager.save(invitee);

            const referral = await ReferralService.createReferral(inviter, invitee, queryRunner);

            await queryRunner.commitTransaction();
            await ReferralQueue.getInstance().addJob(referral.id);
        } catch (error) {
            await queryRunner.rollbackTransaction();
            logger.error(`Error confirming invite: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to confirm invite');
        } finally {
            await queryRunner.release();
        }

        if (invitee) {
            const referralLink = `${config.FRONTEND_URL}/register?ref=${invitee.referralCode}`;

            await EmailQueue.getInstance().addStandardJob('send-email', {
                email: invitee.email,
                templateId: config.SENDGRID.REFERRAL_EMAIL_TEMPLATE_ID,
                data: { referral_link: referralLink }
            });
        }

        return { message: 'Invite confirmed successfully and invitee registered' };
    }

    /**
     * Creates a referral relationship between two users.
     * 
     * @param referrer - The referrer user.
     * @param referred - The referred user.
     * @param queryRunner - The QueryRunner instance for managing transactions.
     * 
     * @returns The new referral entry.
     * 
     * @throws ReferralAlreadyExistsError if the referral already exists.
     * @throws Error if there is a problem creating the referral or updating the referrer's referral count.
     */
    static async createReferral(referrer: User, referred: User, queryRunner: QueryRunner): Promise<Referral> {
        const referralRepository = AppDataSource.getRepository(Referral);

        try {
            const existingReferral = await referralRepository.findOneBy({ referred: { id: referred.id } });

            if (existingReferral) {
                throw new ReferralAlreadyExistsError('Referral already exists');
            }

            const referral = referralRepository.create({ referrer, referred });

            await queryRunner.manager.save(referral);
            referrer.referrals += 1;
            await queryRunner.manager.save(referrer);

            return referral;
        } catch (error) {
            logger.error(`Error creating referral: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to create referral. Changes have been rolled back.');
        }
    }

    /**
     * Updates the status of a referral and sends an email notification if certain conditions are met.
     *
     * This method adjusts the priority of the referrer, saves the updated referrer information,
     * and sends an email to the referrer with their current waitlist position and referral link.
     *
     * @param referral - The referral object containing the referrer information.
     * @param queryRunner - The QueryRunner instance used to manage the database transaction.
     * 
     * @returns A promise that resolves when the referrer's progress has been updated and the email has been sent.
     * 
     * @throws Error if there is an issue updating the referrer's progress or sending the email.
     */
    static async updateReferralStatus(referral: Referral, queryRunner: QueryRunner): Promise<void> {
        try {
            const referrer = referral.referrer;
            const basePriority = referrer.joinedAt.getTime();
            const referralWeight = 86400000 * 30;

            referrer.priority = basePriority - (referrer.referrals * referralWeight);
            await queryRunner.manager.save(referrer);

            const referrerReferralLink = `${config.FRONTEND_URL}/register?ref=${referrer.referralCode}`;
            const referrerProgress = await WaitlistService.getWaitlistPositionAndReferralsByEmail(referrer.email);

            const milestones = [5, 10, 20, 50, 100, 500, 1000, 5000, 10000];
            const now = Date.now();
            const oneDay = 86400000;
            const nextMilestone = milestones.find((m) => referrer.referrals >= m && (!referrer.lastMilestone || referrer.lastMilestone < m));

            if (nextMilestone || !referrer.lastProgressEmailSent || now - referrer.lastProgressEmailSent >= oneDay) {
                await EmailQueue.getInstance().addStandardJob('send-email', {
                    email: referrer.email,
                    templateId: config.SENDGRID.REFERRAL_PROGRESS_EMAIL_TEMPLATE_ID,
                    data: { ...referrerProgress, referral_link: referrerReferralLink }
                });

                if (nextMilestone) referrer.lastMilestone = nextMilestone;

                referrer.lastProgressEmailSent = now;
                await queryRunner.manager.save(referrer);
            }
        } catch (error) {
            logger.error(`Error updating referral status: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to update referral status.');
        }
    }
}
