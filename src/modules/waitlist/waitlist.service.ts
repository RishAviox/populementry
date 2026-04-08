import { AppDataSource } from '../../lib/db';
import { User } from '../user/user.model';
import { ReferralTierService } from '../referral/referral-tiers.service';
import { maskEmail } from '../../common/utils/mask-email';
import config from '../../config/config';
import logger from '../../common/logger';
import { UserNotFoundError } from '../../common/errors';

export class WaitlistService {
    /**
     * Retrieves a comprehensive summary of a user's waitlist status.
     * 
     * @param email - The user's email address.
     * 
     * @returns An object containing email, referralCode, referralLink, waitlist position, referral progress, and tier info.
     * 
     * @throws UserNotFoundError if the user is not found.
     * @throws Error if data retrieval or processing fails.
     */
    static async getSummary(email: string): Promise<{
        email: string;
        referralCode: string;
        referralLink: string;
        position: number;
        progress: number;
        tier: Awaited<ReturnType<typeof ReferralTierService.getTierByPosition>>;
        FNAME?: string;
        LNAME?: string;
        confirmed: boolean;
    }> {
        const userRepository = AppDataSource.getRepository(User);
        const user = await userRepository.findOneBy({ email });

        if (!user) {
            throw new UserNotFoundError('User not found');
        }

        const { position, progress } = await this.getWaitlistPositionAndReferralsByEmail(email);
        const referralLink = `${config.FRONTEND_URL}/register?ref=${user.referralCode}`;
        const tier = ReferralTierService.getTierByPosition(position);

        return {
            email,
            referralCode: user.referralCode,
            referralLink,
            position,
            progress,
            tier,
            FNAME: user.FNAME,
            LNAME: user.LNAME,
            confirmed: user.confirmed,
        };
    }

    /**
     * Retrieves the top referrers from the user repository, ordered by the number of referrals in descending order.
     * 
     * @param page - The page number for pagination.
     * @param limit - The number of users to retrieve per page.
     * 
     * @returns A promise that resolves to an array of objects representing the top referrers, each containing the rank, display name, and referral count.
     * 
     * @throws Error if there is an issue fetching the leaderboard.
     */
    static async getLeaderboard(page: number = 1, limit: number = 10): Promise<{
        leaderboard: {
            rank: number,
            displayName: string,
            referralCount: number,
            joinedAt: string,
        }[],
        total: number
    }> {
        const userRepository = AppDataSource.getRepository(User);

        try {
            const offset = (page - 1) * limit;
            const [users, total] = await userRepository.findAndCount({ 
                order: { 
                    referrals: 'DESC',
                    priority: 'ASC'  // Secondary sort for deterministic ordering when referrals are equal
                }, 
                skip: offset, 
                take: limit 
            });

            const leaderboard = users.map((user, index) => ({
                rank: offset + index + 1,
                displayName: maskEmail(user.email),
                referralCount: user.referrals,
                joinedAt: user.joinedAt.toISOString(),
            }));

            return { leaderboard, total };
        } catch (error) {
            logger.error(`Error fetching leaderboard: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to fetch leaderboard');
        }
    }

    /**
     * Retrieves the waitlist position and referral progress for a user using their email.
     * 
     * @param email - The email of the user.
     * 
     * @returns An object containing the user's email, waitlist position, and referral progress.
     * 
     * @throws UserNotFoundError if the user is not found.
     */
    static async getWaitlistPositionAndReferralsByEmail(email: string): Promise<{
        email: string,
        position: number,
        progress: number
    }> {
        const queryRunner = AppDataSource.createQueryRunner();
        await queryRunner.connect();

        try {
            const query = `SELECT email, referrals, position FROM (SELECT email, referrals, RANK() OVER(ORDER BY priority ASC) AS position FROM users) ranked_users WHERE email = $1`;
            const results = await queryRunner.manager.query(query, [email]);

            if (results.length === 0) {
                throw new UserNotFoundError('User not found');
            }

            // Raw SQL results may return numeric fields as strings, so we cast them explicitly
            return {
                email: results[0].email,
                position: Number(results[0].position),
                progress: Number(results[0].referrals),
            };
        } catch (error) {
            logger.error(`Error retrieving waitlist position and referral progress: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to retrieve waitlist position and referral progress.');
        } finally {
            await queryRunner.release();
        }
    }

    /**
     * Retrieves the waitlist position and referral count for a user by referral code.
     *
     * @param referralCode - The user's referral code
     * 
     * @returns An object containing the referral code, position, and number of referrals
     * 
     * @throws UserNotFoundError if no matching user is found
     */
    static async getWaitlistPositionAndReferralsByReferralCode(referralCode: string): Promise<{
        referralCode: string,
        position: number,
        progress: number
    }> {
        const queryRunner = AppDataSource.createQueryRunner();
        await queryRunner.connect();

        try {
            const query = `SELECT referral_code, referrals, position FROM (SELECT referral_code, referrals, RANK() OVER(ORDER BY priority ASC) AS position FROM users) ranked_users WHERE referral_code = $1`;

            const results = await queryRunner.manager.query(query, [referralCode]);

            if (results.length === 0) {
                throw new UserNotFoundError('User not found');
            }

            // Raw SQL results may return numeric fields as strings, so we cast them explicitly
            return {
                referralCode: results[0].referral_code,
                position: Number(results[0].position),
                progress: Number(results[0].referrals),
            };
        } catch (error) {
            logger.error(`Error retrieving waitlist position and referral progress by referral code: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to retrieve waitlist position and referral progress.');
        } finally {
            await queryRunner.release();
        }
    }
}