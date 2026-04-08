import normalizeEmail from 'normalize-email';

import { AppDataSource } from '../../lib/db';
import { User } from './user.model';
import { Referral } from '../referral/referral.model';
import { TokenService } from '../../shared/token/token.service';
import { ReferralService } from '../referral/referral.service';
import { EmailQueue } from '../../jobs/email.queue';
import { ReferralQueue } from '../../jobs/referral.queue';
import { generateReferralCode } from '../../common/utils/generate-referral-code';
import config from '../../config/config';
import logger from '../../common/logger';
import {
    UserAlreadyExistsError,
    ReferralCodeInvalidError,
    UserNotFoundError,
    EmailAlreadyConfirmedError
} from '../../common/errors';

export class UserService {
    /**
     * Registers a new user with the given email address.
     * 
     * @param email - The email address of the user to register.
     * 
     * @returns A promise that resolves to the newly registered user.
     * 
     * @throws UserAlreadyExistsError if a user with the given email already exists.
     * @throws Error if any other error occurs during the registration process.
     */
    static async registerUser(email: string): Promise<User> {
        const userRepository = AppDataSource.getRepository(User);
        const queryRunner = AppDataSource.createQueryRunner();

        await queryRunner.connect();
        await queryRunner.startTransaction();

        let user: User | null = null;

        try {
            const normalizedEmail = normalizeEmail(email);

            user = await userRepository.findOneBy({ email: normalizedEmail });

            if (user) {
                throw new UserAlreadyExistsError('User already exists');
            }

            const referralCode = generateReferralCode();
            const priority = Date.now();

            user = userRepository.create({ email, referralCode, priority });
            await queryRunner.manager.save(user);
            await queryRunner.commitTransaction();
        } catch (error) {
            await queryRunner.rollbackTransaction();
            logger.error(`Error during user registration: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to register user. Changes have been rolled back.');
        } finally {
            await queryRunner.release();
        }

        if (user) {
            const token = await TokenService.generateToken(user.id, 'CONFIRMATION');
            const confirmationLink = `${config.FRONTEND_URL}/register/confirm?token=${token}`;

            await EmailQueue.getInstance().addPriorityJob('send-email', {
                email: user.email,
                templateId: config.SENDGRID.CONFIRMATION_EMAIL_TEMPLATE_ID,
                data: { confirmation_link: confirmationLink }
            });
        }

        return user!;
    }

    /**
     * Registers a new user with a referral code.
     * 
     * @param email - The email address of the new user.
     * @param referralCode - The referral code provided by the referrer.
     * 
     * @returns A promise that resolves to the newly created user.
     * 
     * @throws UserAlreadyExistsError if a user with the given email already exists.
     * @throws ReferralCodeInvalidError if the provided referral code is invalid.
     * @throws Error if any other error occurs during the registration process.
     */
    static async registerUserWithReferral(email: string, referralCode: string): Promise<User> {
        const userRepository = AppDataSource.getRepository(User);
        const queryRunner = AppDataSource.createQueryRunner();

        await queryRunner.connect();
        await queryRunner.startTransaction();

        let referred: User | null = null;
        let referrer: User | null = null;

        try {
            const normalizedEmail = normalizeEmail(email);

            referred = await userRepository.findOneBy({ email: normalizedEmail });

            if (referred) {
                throw new UserAlreadyExistsError('User already exists');
            }

            referrer = await userRepository.findOneBy({ referralCode });

            if (!referrer) {
                throw new ReferralCodeInvalidError('Invalid referral code');
            }

            const newUserReferralCode = generateReferralCode();
            const priority = Date.now();

            referred = userRepository.create({ 
                email, 
                referralCode: newUserReferralCode, 
                priority,
                registeredWithReferralCode: referralCode  // Store the referrer's code
            });
            await queryRunner.manager.save(referred);

            await queryRunner.commitTransaction();
        } catch (error) {
            await queryRunner.rollbackTransaction();
            logger.error(`Error during user registration with referral: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to register user with referral. Changes have been rolled back.');
        } finally {
            await queryRunner.release();
        }

        if (referred) {
            const token = await TokenService.generateToken(referred.id, 'CONFIRMATION');
            const confirmationLink = `${config.FRONTEND_URL}/register/confirm?token=${token}&ref=${referrer!.referralCode}`;

            await EmailQueue.getInstance().addPriorityJob('send-email', {
                email: referred.email,
                templateId: config.SENDGRID.CONFIRMATION_EMAIL_TEMPLATE_ID,
                data: { confirmation_link: confirmationLink }
            });
        }

        return referred!;
    }

    /**
     * Confirms the registration of a user by validating the provided token.
     * 
     * @param token - The token to validate the user's registration.
     * @param referrerCode - The optional referral code of the referrer.
     * 
     * @returns A promise that resolves to an object containing a success message.
     * 
     * @throws EmailAlreadyConfirmedError when the email has already been confirmed.
     * @throws Error if the token validation fails or any database operation fails.
     */
    static async confirmRegistration(token: string, referrerCode?: string): Promise<{ message: string }> {
        const queryRunner = AppDataSource.createQueryRunner();

        await queryRunner.connect();
        await queryRunner.startTransaction();

        let user: User | null = null;

        try {
            user = await TokenService.validateToken(token, 'CONFIRMATION');

            if (user.confirmed) {
                throw new EmailAlreadyConfirmedError('Email has already been confirmed');
            }

            user.confirmed = true;

            // Use referrerCode from URL if provided, otherwise check if user was registered with a referral code
            const codeToUse = referrerCode || user.registeredWithReferralCode;

            if (codeToUse) {
                const referrer = await AppDataSource.getRepository(User).findOneBy({ referralCode: codeToUse });

                if (!referrer) {
                    throw new ReferralCodeInvalidError('Invalid referral code');
                }

                // Check if referral already exists to avoid duplicates
                const referralRepository = AppDataSource.getRepository(Referral);
                const existingReferral = await referralRepository.findOne({
                    where: { 
                        referrer: { id: referrer.id }, 
                        referred: { id: user.id } 
                    }
                });

                if (!existingReferral) {
                    const referral = await ReferralService.createReferral(referrer, user, queryRunner);
                    await ReferralQueue.getInstance().addJob(referral.id);
                }

                // Clear the stored referral code after use
                user.registeredWithReferralCode = null;
            }

            await queryRunner.manager.save(user);
            await queryRunner.commitTransaction();
        } catch (error) {
            await queryRunner.rollbackTransaction();
            logger.error(`Error confirming email: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to confirm email address. Changes have been rolled back.');
        } finally {
            await queryRunner.release();
        }

        if (user) {
            const referralLink = `${config.FRONTEND_URL}/register?ref=${user.referralCode}`;

            await EmailQueue.getInstance().addStandardJob('send-email', {
                email: user.email,
                templateId: config.SENDGRID.REFERRAL_EMAIL_TEMPLATE_ID,
                data: { referral_link: referralLink }
            });
        }

        return { message: 'Email confirmed successfully' };
    }

    /**
     * Resends the confirmation email to the user with the given email address.
     * 
     * @param email - The email address of the user to resend the confirmation email to.
     * 
     * @returns A promise that resolves to an object containing a success message.
     * 
     * @throws UserNotFoundError if no user is found with the given email address.
     * @throws EmailAlreadyConfirmedError if the user's email has already been confirmed.
     * @throws Error if there is an error resending the confirmation email.
     */
    static async resendConfirmationEmail(email: string): Promise<{ message: string }> {
        try {
            const userRepository = AppDataSource.getRepository(User);
            const user = await userRepository.findOneBy({ email });

            if (!user) {
                throw new UserNotFoundError('User not found');
            }

            if (user.confirmed) {
                throw new EmailAlreadyConfirmedError('Email has already been confirmed');
            }

            const token = await TokenService.generateToken(user.id, 'CONFIRMATION');
            // Include referral code in resend link if user was registered with one
            const referralCodeParam = user.registeredWithReferralCode 
                ? `&ref=${user.registeredWithReferralCode}` 
                : '';
            const confirmationLink = `${config.FRONTEND_URL}/register/confirm?token=${token}${referralCodeParam}`;

            await EmailQueue.getInstance().addPriorityJob('send-email', {
                email: user.email,
                templateId: config.SENDGRID.CONFIRMATION_EMAIL_TEMPLATE_ID,
                data: { confirmation_link: confirmationLink }
            });

            return { message: 'Confirmation email resent successfully' };
        } catch (error) {
            logger.error(`Error resending confirmation email: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to resend confirmation email');
        }
    }

    /**
     * Updates the first and last name of a user identified by their email address.
     *
     * @param email - The email address of the user whose names are to be updated.
     * @param FNAME - The new first name to assign to the user.
     * @param LNAME - The new last name to assign to the user.
     * 
     * @returns A promise that resolves to an object containing a success message.
     * 
     * @throws UserNotFoundError - If no user is found with the provided email address.
     * @throws Error - If an unexpected error occurs during the update process.
     */
    static async updateNames(email: string, FNAME: string, LNAME: string): Promise<{ message: string }> {
        const userRepository = AppDataSource.getRepository(User);
    
        try {
            const user = await userRepository.findOneBy({ email });
    
            if (!user) {
                throw new UserNotFoundError('User not found');
            }
    
            user.FNAME = FNAME;
            user.LNAME = LNAME;
    
            await userRepository.save(user);
    
            return { message: 'User names updated successfully' };
        } catch (error) {
            logger.error(`Error updating user names: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to update user names');
        }
    }

    /**
     * Resets the referral code for a user with the given email.
     * 
     * @param email - The email address of the user to reset the referral code for.
     * 
     * @return A promise that resolves to the new referral code.
     * 
     * @throws UserNotFoundError if no user is found with the given email address.
     * @throws Error if there is an error resetting the referral code or sending the email.
     */
    static async resetReferralCode(email: string): Promise<string> {
        const userRepository = AppDataSource.getRepository(User);

        try {
            const user = await userRepository.findOneBy({ email });

            if (!user) {
                throw new UserNotFoundError('User not found');
            }

            const newReferralCode = generateReferralCode();
            const referralLink = `${config.FRONTEND_URL}/register?ref=${newReferralCode}`;

            user.referralCode = newReferralCode;
            await userRepository.save(user);
            await EmailQueue.getInstance().addStandardJob('send-email', {
                email: user.email,
                templateId: config.SENDGRID.REFERRAL_RESET_EMAIL_TEMPLATE_ID,
                data: { referral_code: newReferralCode, referral_link: referralLink }
            });

            return newReferralCode;
        } catch (error) {
            logger.error(`Error resetting referral code for user: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to reset referral code.');
        }
    }

    /**
     * Resends a user's referral link email.
     * 
     * @param email - The user's email address.
     * 
     * @returns A success message if the referral link is resent successfully.
     * 
     * @throws UserNotFoundError if the user is not found.
     * @throws Error if there is a problem resending the referral link email.
     */
    static async resendReferralLink(email: string): Promise<{ message: string }> {
        const userRepository = AppDataSource.getRepository(User);

        try {
            const user = await userRepository.findOneBy({ email });

            if (!user) {
                throw new UserNotFoundError('User not found');
            }

            const referralLink = `${config.FRONTEND_URL}/register?ref=${user.referralCode}`;

            await EmailQueue.getInstance().addStandardJob('send-email', {
                email: user.email,
                templateId: config.SENDGRID.REFERRAL_EMAIL_TEMPLATE_ID,
                data: { referral_link: referralLink }
            });

            return { message: 'Referral link email resent successfully' };
        } catch (error) {
            logger.error(`Error resending referral link email: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to resend referral link email');
        }
    }
}
