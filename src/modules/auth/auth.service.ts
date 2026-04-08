import normalizeEmail from 'normalize-email';
import { AppDataSource } from '../../lib/db';
import { User } from '../user/user.model';
import { TokenService } from '../../shared/token/token.service';
import { EmailQueue } from '../../jobs/email.queue';
import config from '../../config/config';
import logger from '../../common/logger';
import { UserNotFoundError } from '../../common/errors';

export class AuthService {
    /**
     * Sends a magic login link to the specified email if the user exists and is confirmed.
     * 
     * @param email - The user's email address.
     * 
     * @returns A success message if the link is sent successfully.
     * 
     * @throws UserNotFoundError if the user does not exist or is not confirmed.
     */
    static async sendMagicLink(email: string): Promise<{ message: string }> {
        const userRepository = AppDataSource.getRepository(User);

        try {
            const normalizedEmail = normalizeEmail(email);
            const user = await userRepository.findOneBy({ email: normalizedEmail });

            if (!user || !user.confirmed) {
                throw new UserNotFoundError('User not found or not confirmed');
            }

            const token = await TokenService.generateToken(user.id, 'ACCESS');
            const magicLink = `${config.FRONTEND_URL}/auth/verify?token=${token}`;

            await EmailQueue.getInstance().addStandardJob('send-email', {
                email: user.email,
                templateId: config.SENDGRID.MAGIC_LINK_EMAIL_TEMPLATE_ID,
                data: { magic_link: magicLink },
            });

            return { message: 'Magic login link sent successfully' };
        } catch (error) {
            logger.error(`Error sending magic login link to ${email}: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to send magic login link');
        }
    }

    /**
     * Validates a magic link token and issues a new access token.
     *
     * @param token - The magic link token.
     *
     * @returns A newly issued access token tied to the user.
     *
     * @throws Error if the token is invalid or the user is not found.
     */
    static async verifyAndIssueSessionToken(token: string): Promise<string> {
        try {
            const user = await AuthService.validateSessionToken(token);

            return await AuthService.generateSessionToken(user);
        } catch (error) {
            logger.error(`Error verifying and issuing session token: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to verify and issue session token.');
        }
    }

    /**
     * Issues a new access token for the given user.
     *
     * @param user - The user object for whom to generate the token.
     *
     * @returns A newly created access token string.
     */
    static async generateSessionToken(user: User): Promise<string> {
        return await TokenService.generateToken(user.id, 'ACCESS');
    }

    /**
     * Validates an access token and retrieves the associated user.
     *
     * @param token - The access token to validate.
     *
     * @returns The user associated with the token.
     *
     * @throws UserNotFoundError if the user does not exist in the database.
     */
    static async validateSessionToken(token: string): Promise<User> {
        return await TokenService.validateToken(token, 'ACCESS');
    }
}
