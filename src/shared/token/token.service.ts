import crypto from 'crypto';
import { LessThan } from 'typeorm';

import { AppDataSource } from '../../lib/db';
import { Token } from './token.model';
import { User } from '../../modules/user/user.model';
import config from '../../config/config';
import logger from '../../common/logger';
import {
    UserNotFoundError,
    InvalidTokenError,
    TokenExpiredError,
    TokenAlreadyUsedError
} from '../../common/errors';

export class TokenService {
    /**
     * Generates a token for a user ID.
     * 
     * @param userId - The ID of the user for whom the token is being generated.
     * @param type - The type of token ('confirmation', 'access', 'invite').
     * 
     * @returns The generated token.
     * 
     * @throws UserNotFoundError if the user does not exist.
     * @throws Error if there is a problem generating the token.
     */
    static async generateToken(userId: string, type: 'CONFIRMATION' | 'ACCESS' | 'INVITE'): Promise<string> {
        const userRepository = AppDataSource.getRepository(User);
        const tokenRepository = AppDataSource.getRepository(Token);

        try {
            const user = await userRepository.findOneBy({ id: userId });

            if (!user) {
                throw new UserNotFoundError();
            }

            const token = crypto.randomBytes(config.TOKEN_VALUE_BYTE_SIZE).toString('hex');
            const expiresAt = new Date();

            switch (type) {
                case 'CONFIRMATION':
                    expiresAt.setMinutes(expiresAt.getMinutes() + config.CONFIRMATION_TOKEN_EXPIRATION_TIME);
                    break;
                case 'ACCESS':
                    expiresAt.setMinutes(expiresAt.getMinutes() + config.ACCESS_TOKEN_EXPIRATION_TIME);
                    break;
                case 'INVITE':
                    expiresAt.setMinutes(expiresAt.getMinutes() + config.INVITE_TOKEN_EXPIRATION_TIME);
                    break;
                default:
                    throw new Error(`Invalid token type: ${type}`);
            }

            const t = tokenRepository.create({ user, token, type, expiresAt });

            await tokenRepository.save(t);

            return token;
        } catch (error) {
            logger.error(`Error generating ${type} token: ${error}`);
            throw error instanceof Error ? error : new Error(`Failed to generate ${type} token`);
        }
    }

    /**
     * Generates a token for an email address (used when the user is not yet in the database).
     * 
     * @param email - The email address of the recipient.
     * @param type - The type of token ('confirmation', 'access', 'invite').
     * 
     * @returns The generated token.
     * 
     * @throws Error if there is a problem generating the token.
     */
    static async generateTokenWithEmail(email: string, type: 'CONFIRMATION' | 'ACCESS' | 'INVITE'): Promise<string> {
        const tokenRepository = AppDataSource.getRepository(Token);

        try {
            const token = crypto.randomBytes(config.TOKEN_VALUE_BYTE_SIZE).toString('hex');
            const expiresAt = new Date();

            switch (type) {
                case 'CONFIRMATION':
                    expiresAt.setMinutes(expiresAt.getMinutes() + config.CONFIRMATION_TOKEN_EXPIRATION_TIME);
                    break;
                case 'ACCESS':
                    expiresAt.setMinutes(expiresAt.getMinutes() + config.ACCESS_TOKEN_EXPIRATION_TIME);
                    break;
                case 'INVITE':
                    expiresAt.setMinutes(expiresAt.getMinutes() + config.INVITE_TOKEN_EXPIRATION_TIME);
                    break;
                default:
                    throw new Error(`Invalid token type: ${type}`);
            }

            const t = tokenRepository.create({ email, token, type, expiresAt });

            await tokenRepository.save(t);

            return token;
        } catch (error) {
            logger.error(`Error generating ${type} token for email ${email}: ${error}`);
            throw error instanceof Error ? error : new Error(`Failed to generate ${type} token`);
        }
    }

    /**
     * Validates a token that was generated using a user ID.
     * 
     * @param value - The value of the token to be validated.
     * @param type - The expected type of the token ('confirmation', 'access', 'invite').
     * 
     * @returns The associated user if the token is valid.
     * 
     * @throws InvalidTokenError if the token is not found.
     * @throws TokenExpiredError if the token has expired.
     * @throws TokenAlreadyUsedError if the token has already been used.
     * @throws Error if there is a problem validating the token.
     */
    static async validateToken(value: string, type: 'CONFIRMATION' | 'ACCESS' | 'INVITE'): Promise<User> {
        const tokenRepository = AppDataSource.getRepository(Token);

        try {
            const token = await tokenRepository.findOne({ where: { token: value, type }, relations: ['user'] });

            if (!token) {
                throw new InvalidTokenError();
            }

            if (token.expiresAt < new Date()) {
                throw new TokenExpiredError();
            }

            if (token.used) {
                throw new TokenAlreadyUsedError();
            }

            if (type !== 'ACCESS') {
                token.used = true;
                await tokenRepository.save(token);
            }

            return token.user!;
        } catch (error) {
            logger.error(`Error validating ${type} token: ${error}`);
            throw error instanceof Error ? error : new Error(`Failed to validate ${type} token`);
        }
    }

    /**
     * Validates a token that was generated using an email instead of a user ID.
     * 
     * @param value - The value of the token to be validated.
     * @param type - The expected type of the token ('invite', 'access', 'confirmation').
     * 
     * @returns An object containing the associated email if valid.
     * 
     * @throws InvalidTokenError if the token is not found.
     * @throws TokenExpiredError if the token has expired.
     * @throws TokenAlreadyUsedError if the token has already been used.
     * @throws Error if there is a problem validating the token.
     */
    static async validateTokenWithEmail(value: string, type: 'CONFIRMATION' | 'ACCESS' | 'INVITE'): Promise<{ email: string }> {
        const tokenRepository = AppDataSource.getRepository(Token);

        try {
            const token = await tokenRepository.findOne({ where: { token: value, type } });

            if (!token) {
                throw new InvalidTokenError();
            }

            if (token.expiresAt < new Date()) {
                throw new TokenExpiredError();
            }

            if (token.used) {
                throw new TokenAlreadyUsedError();
            }

            if (!token.email) {
                throw new Error('Token is missing an associated email.');
            }

            if (type !== 'ACCESS') {
                token.used = true;
                await tokenRepository.save(token);
            }

            return { email: token.email };
        } catch (error) {
            logger.error(`Error validating ${type} token: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to validate token');
        }
    }

    /**
     * Deletes expired tokens from the database.
     */
    static async cleanupExpiredTokens(): Promise<void> {
        const tokenRepository = AppDataSource.getRepository(Token);

        try {
            const result = await tokenRepository.delete({ expiresAt: LessThan(new Date()) });

            if (result.affected) {
                logger.info(`Deleted ${result.affected} expired tokens.`);
            } else {
                logger.info('No expired tokens found.');
            }
        } catch (error) {
            logger.error(`Error deleting expired tokens: ${error}`);
            throw new Error('Failed to clean up expired tokens.');
        }
    }
}
