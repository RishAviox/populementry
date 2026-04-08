import { Repository, QueryRunner } from 'typeorm';

import { AppDataSource } from '../../lib/db';
import { User } from './user.model';
import { UserService} from './user.service';
import { TokenService } from '../../shared/token/token.service';
import { ReferralService } from '../referral/referral.service';
import { EmailQueue } from '../../jobs/email.queue';
import { ReferralQueue } from '../../jobs/referral.queue';
import { generateReferralCode } from '../../common/utils/generate-referral-code';
import config from '../../config/config';
import {
    UserAlreadyExistsError,
    ReferralCodeInvalidError,
    UserNotFoundError,
    EmailAlreadyConfirmedError
} from '../../common/errors';

jest.mock('../../lib/db');
jest.mock('../referral/referral.service');
jest.mock('../referral/referral-tiers.service');
jest.mock('../../shared/token/token.service');
jest.mock('../../jobs/email.queue');
jest.mock('../../jobs/referral.queue');
jest.mock('../../common/utils/generate-referral-code');


describe('UserService', () => {
    const mockUserRepository = {
        findOneBy: jest.fn(),
        findAndCount: jest.fn(),
        create: jest.fn(),
        save: jest.fn(),
        count: jest.fn(),
    } as unknown as jest.Mocked<Repository<User>>;

    const mockQueryRunner = {
        connect: jest.fn(),
        startTransaction: jest.fn(),
        commitTransaction: jest.fn(),
        rollbackTransaction: jest.fn(),
        release: jest.fn(),
        manager: {
            save: jest.fn(),
        },
    } as unknown as jest.Mocked<QueryRunner>;

    const mockEmailQueue = {
        addPriorityJob: jest.fn().mockResolvedValue(undefined),
        addStandardJob: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<EmailQueue>;

    const mockRefferalQueue = {
        addJob: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<ReferralQueue>;

    beforeEach(() => {
        jest.clearAllMocks();
        jest.resetAllMocks();

        (AppDataSource.getRepository as jest.Mock).mockImplementation((model) => {
            if (model === User) return mockUserRepository;
        });

        (AppDataSource.createQueryRunner as jest.Mock).mockReturnValue(mockQueryRunner);
        (EmailQueue.getInstance as jest.Mock).mockReturnValue(mockEmailQueue);
        (ReferralQueue.getInstance as jest.Mock).mockReturnValue(mockRefferalQueue);
    });

    afterAll(() => {
        jest.restoreAllMocks();
    });

    describe('registerUser', () => {
        it('should successfully register a new user', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const token = 'mocked-token';
            const confirmationLink = `${config.FRONTEND_URL}/register/confirm?token=${token}`;

            mockUserRepository.findOneBy.mockResolvedValueOnce(null);
            (generateReferralCode as jest.Mock).mockReturnValueOnce(user.referralCode);
            mockUserRepository.create.mockReturnValueOnce(user);
            (mockQueryRunner.manager.save as jest.Mock).mockResolvedValueOnce(user);
            (TokenService.generateToken as jest.Mock).mockResolvedValueOnce(token);
            (mockEmailQueue.addPriorityJob as jest.Mock).mockResolvedValueOnce(undefined);

            const result = await UserService.registerUser(user.email);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: user.email });
            expect(generateReferralCode).toHaveBeenCalled();
            expect(mockUserRepository.create).toHaveBeenCalledWith({
                email: user.email,
                referralCode: user.referralCode,
                priority: expect.any(Number),
            });
            expect(mockQueryRunner.manager.save).toHaveBeenCalledWith(user);
            expect(mockEmailQueue.addPriorityJob).toHaveBeenCalledWith('send-email', {
                email: user.email,
                templateId: config.SENDGRID.CONFIRMATION_EMAIL_TEMPLATE_ID,
                data: { confirmation_link: confirmationLink }
            });
            expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
            expect(result).toEqual(user);
        });

        it('should throw an error when user already exists', async () => {
            const existingUser = {
                id: 'user-id',
                email: 'existinguser@example.com',
                referralCode: 'existing-referral-code',
                referrals: 1,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            mockUserRepository.findOneBy.mockResolvedValueOnce(existingUser);

            await expect(UserService.registerUser(existingUser.email)).rejects.toThrow(UserAlreadyExistsError);

            expect(generateReferralCode).not.toHaveBeenCalled();
            expect(mockUserRepository.create).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
            expect(mockEmailQueue.addPriorityJob).not.toHaveBeenCalled();
            expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
            expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const email = 'newuser@example.com';

            mockUserRepository.findOneBy.mockRejectedValueOnce('Unknown error');

            await expect(UserService.registerUser(email)).rejects.toThrow('Failed to register user. Changes have been rolled back.');

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email });
            expect(generateReferralCode).not.toHaveBeenCalled();
            expect(mockUserRepository.create).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
            expect(mockEmailQueue.addPriorityJob).not.toHaveBeenCalled();
            expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
            expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
        });
    });

    describe('registerUserWithReferral', () => {
        it('should successfully register a new user with a valid referral code', async () => {
            const referrerEmail = 'referrer@example.com';
            const referredEmail = 'referred@example.com';
            const referrerReferralCode = 'referrer-referral-code';
            const referredReferralCode = 'new-user-referral-code';
            const referrer = {
                id: 'referrer-id',
                email: referrerEmail,
                referralCode: referrerReferralCode,
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const referred = {
                id: 'referred-id',
                email: referredEmail,
                referralCode: referredReferralCode,
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const token = 'mock-token';
            const confirmationLink = `${config.FRONTEND_URL}/register/confirm?token=${token}&ref=${referrerReferralCode}`;

            mockUserRepository.findOneBy.mockResolvedValueOnce(null);
            mockUserRepository.findOneBy.mockResolvedValueOnce(referrer);
            (generateReferralCode as jest.Mock).mockReturnValueOnce(referredReferralCode);
            mockUserRepository.create.mockReturnValueOnce(referred);
            (mockQueryRunner.manager.save as jest.Mock).mockResolvedValueOnce(referred);
            (TokenService.generateToken as jest.Mock).mockResolvedValueOnce(token);
            (mockEmailQueue.addPriorityJob as jest.Mock).mockResolvedValueOnce(undefined);

            const result = await UserService.registerUserWithReferral(referredEmail, referrerReferralCode);

            expect(mockUserRepository.findOneBy).toHaveBeenNthCalledWith(1, { email: referredEmail });
            expect(mockUserRepository.findOneBy).toHaveBeenNthCalledWith(2, { referralCode: referrerReferralCode });
            expect(generateReferralCode).toHaveBeenCalled();
            expect(mockUserRepository.create).toHaveBeenCalledWith({
                email: referredEmail,
                referralCode: referredReferralCode,
                priority: expect.any(Number),
            });
            expect(mockQueryRunner.manager.save).toHaveBeenCalledWith(referred);
            expect(mockEmailQueue.addPriorityJob).toHaveBeenCalledWith('send-email', {
                email: referred.email,
                templateId: config.SENDGRID.CONFIRMATION_EMAIL_TEMPLATE_ID,
                data: { confirmation_link: confirmationLink }
            });
            expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
            expect(result).toEqual(referred);
            expect(mockQueryRunner.release).toHaveBeenCalled();
        });

        it('should throw an error when user already exists with referral code', async () => {
            const email = 'existinguser@example.com';
            const referralCode = 'existing-referral-code';
            const existingUser = {
                id: 'user-id',
                email,
                referralCode,
                referrals: 1,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            mockUserRepository.findOneBy.mockResolvedValueOnce(existingUser);

            await expect(UserService.registerUserWithReferral(email, referralCode)).rejects.toThrow(UserAlreadyExistsError);

            expect(generateReferralCode).not.toHaveBeenCalled();
            expect(mockUserRepository.create).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
            expect(ReferralService.createReferral).not.toHaveBeenCalled();
            expect(mockEmailQueue.addPriorityJob).not.toHaveBeenCalled();
            expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
            expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
            expect(mockQueryRunner.release).toHaveBeenCalled();
        });

        it('should throw an error for invalid referral code', async () => {
            const email = 'newuser@example.com';
            const referralCode = 'invalid-referral-code';

            mockUserRepository.findOneBy.mockResolvedValueOnce(null);
            mockUserRepository.findOneBy.mockResolvedValueOnce(null);

            await expect(UserService.registerUserWithReferral(email, referralCode)).rejects.toThrow(ReferralCodeInvalidError);

            expect(generateReferralCode).not.toHaveBeenCalled();
            expect(mockUserRepository.create).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
            expect(ReferralService.createReferral).not.toHaveBeenCalled();
            expect(mockEmailQueue.addPriorityJob).not.toHaveBeenCalled();
            expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
            expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
            expect(mockQueryRunner.release).toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const email = 'newuser@example.com';
            const referralCode = 'valid-referral-code';

            mockUserRepository.findOneBy.mockRejectedValueOnce('Unknown error');

            await expect(UserService.registerUserWithReferral(email, referralCode)).rejects.toThrow('Failed to register user with referral. Changes have been rolled back.');

            expect(mockUserRepository.findOneBy).toHaveBeenCalledTimes(1);
            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email });
            expect(generateReferralCode).not.toHaveBeenCalled();
            expect(mockUserRepository.create).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
            expect(ReferralService.createReferral).not.toHaveBeenCalled();
            expect(mockEmailQueue.addPriorityJob).not.toHaveBeenCalled();
            expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
            expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
            expect(mockQueryRunner.release).toHaveBeenCalled();
        });
    });

    describe('confirmRegistration', () => {
        it('should successfully confirm a user registration with a referral code', async () => {
            const token = 'valid-token';
            const referrerCode = 'valid-referrer-code';
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const referrer = {
                id: 'referred-id',
                email: 'referrer@example.com',
                referralCode: 'valid-referrer-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const referral = {
                id: 'referral-id',
                referrer: referrer,
                referred: user,
            };

            const referralLink = `${config.FRONTEND_URL}/register?ref=${user.referralCode}`;

            (TokenService.validateToken as jest.Mock).mockResolvedValueOnce(user);
            mockUserRepository.findOneBy.mockResolvedValueOnce(referrer);
            (ReferralService.createReferral as jest.Mock).mockResolvedValueOnce(referral);
            (mockRefferalQueue.addJob as jest.Mock).mockResolvedValueOnce(undefined);
            (mockQueryRunner.manager.save as jest.Mock).mockResolvedValueOnce(user);
            (mockEmailQueue.addStandardJob as jest.Mock).mockResolvedValueOnce(undefined);

            const result = await UserService.confirmRegistration(token, referrerCode);

            expect(TokenService.validateToken).toHaveBeenCalledWith(token, 'CONFIRMATION');
            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ referralCode: referrerCode });
            expect(ReferralService.createReferral).toHaveBeenCalledWith(referrer, user, mockQueryRunner);
            expect(mockRefferalQueue.addJob).toHaveBeenCalledWith(referral.id);
            expect(mockQueryRunner.manager.save).toHaveBeenCalledWith(user);
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: user.email,
                templateId: config.SENDGRID.REFERRAL_EMAIL_TEMPLATE_ID,
                data: { referral_link: referralLink }
            });
            expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
            expect(result).toEqual({ message: 'Email confirmed successfully' });
        });

        it('should successfully confirm a user registration without a referral code', async () => {
            const token = 'valid-token';
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const referralLink = `${config.FRONTEND_URL}/register?ref=${user.referralCode}`;

            (TokenService.validateToken as jest.Mock).mockResolvedValueOnce(user);
            (mockQueryRunner.manager.save as jest.Mock).mockResolvedValueOnce(user);
            (mockEmailQueue.addStandardJob as jest.Mock).mockResolvedValueOnce(undefined);

            const result = await UserService.confirmRegistration(token);

            expect(TokenService.validateToken).toHaveBeenCalledWith(token, 'CONFIRMATION');
            expect(mockUserRepository.findOneBy).not.toHaveBeenCalled();
            expect(ReferralService.createReferral).not.toHaveBeenCalled();
            expect(mockRefferalQueue.addJob).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).toHaveBeenCalledWith(user);
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: user.email,
                templateId: config.SENDGRID.REFERRAL_EMAIL_TEMPLATE_ID,
                data: { referral_link: referralLink }
            });
            expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
            expect(result).toEqual({ message: 'Email confirmed successfully' });
        });

        it('should return an error when an invalid referral code is passed', async () => {
            const token = 'valid-token';
            const invalidReferrerCode = 'invalid-referrer-code';
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            (TokenService.validateToken as jest.Mock).mockResolvedValueOnce(user);
            mockUserRepository.findOneBy.mockResolvedValueOnce(null);

            await expect(UserService.confirmRegistration(token, invalidReferrerCode)).rejects.toThrow(ReferralCodeInvalidError);

            expect(TokenService.validateToken).toHaveBeenCalledWith(token, 'CONFIRMATION');
            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ referralCode: invalidReferrerCode });
            expect(ReferralService.createReferral).not.toHaveBeenCalled();
            expect(mockRefferalQueue.addJob).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
            expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
        });

        it('should throw an error when the user has already confirmed their email', async () => {
            const token = 'valid-token';
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            (TokenService.validateToken as jest.Mock).mockResolvedValueOnce(user);

            await expect(UserService.confirmRegistration(token)).rejects.toThrow(EmailAlreadyConfirmedError);

            expect(TokenService.validateToken).toHaveBeenCalledWith(token, 'CONFIRMATION');
            expect(mockUserRepository.findOneBy).not.toHaveBeenCalled();
            expect(ReferralService.createReferral).not.toHaveBeenCalled();
            expect(mockRefferalQueue.addJob).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
            expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
            expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const token = 'valid-token';
            const referrerCode = 'valid-referrer-code';
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            (TokenService.validateToken as jest.Mock).mockResolvedValueOnce(user);
            mockUserRepository.findOneBy.mockRejectedValueOnce('Unknown error');

            await expect(UserService.confirmRegistration(token, referrerCode)).rejects.toThrow('Failed to confirm email address. Changes have been rolled back.');

            expect(TokenService.validateToken).toHaveBeenCalledWith(token, 'CONFIRMATION');
            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ referralCode: referrerCode });
            expect(ReferralService.createReferral).not.toHaveBeenCalled();
            expect(mockRefferalQueue.addJob).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
            expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
            expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
        });
    });

    describe('resendConfirmationEmail', () => {
        it('should successfully resend a confirmation email to an unconfirmed user', async () => {
            const token = 'generated-token';
            const user = {
                id: 'user-id',
                email: 'unconfirmeduser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const confirmationLink = `${config.FRONTEND_URL}/register/confirm?token=${token}`;

            mockUserRepository.findOneBy.mockResolvedValueOnce(user);
            (TokenService.generateToken as jest.Mock).mockResolvedValueOnce(token);
            (mockEmailQueue.addPriorityJob as jest.Mock).mockResolvedValueOnce(undefined);

            const result = await UserService.resendConfirmationEmail(user.email);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: user.email });
            expect(TokenService.generateToken).toHaveBeenCalledWith(user.id, 'CONFIRMATION');
            expect(mockEmailQueue.addPriorityJob).toHaveBeenCalledWith('send-email', {
                email: user.email,
                templateId: config.SENDGRID.CONFIRMATION_EMAIL_TEMPLATE_ID,
                data: { confirmation_link: confirmationLink }
            });
            expect(result).toEqual({ message: 'Confirmation email resent successfully' });
        });

        it('should throw an error when the user does not exist', async () => {
            const email = 'nonexistentuser@example.com';

            mockUserRepository.findOneBy.mockResolvedValueOnce(null);

            await expect(UserService.resendConfirmationEmail(email)).rejects.toThrow(UserNotFoundError);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email });
            expect(TokenService.generateToken).not.toHaveBeenCalled();
            expect(mockEmailQueue.addPriorityJob).not.toHaveBeenCalled();
        });

        it('should throw an error when the user has already confirmed their email', async () => {
            const user = {
                id: 'user-id',
                email: 'confirmeduser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            mockUserRepository.findOneBy.mockResolvedValueOnce(user);

            await expect(UserService.resendConfirmationEmail(user.email)).rejects.toThrow(EmailAlreadyConfirmedError);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: user.email });
            expect(TokenService.generateToken).not.toHaveBeenCalled();
            expect(mockEmailQueue.addPriorityJob).not.toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const email = 'newuser@example.com';

            mockUserRepository.findOneBy.mockRejectedValueOnce('Unknown error');

            await expect(UserService.resendConfirmationEmail(email)).rejects.toThrow('Failed to resend confirmation email');

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email });
            expect(TokenService.generateToken).not.toHaveBeenCalled();
            expect(mockEmailQueue.addPriorityJob).not.toHaveBeenCalled();
        });
    });

    describe('updateNames', () => {
        it('should successfully update the user\'s first and last names', async () => {
            const email = 'user@example.com';
            const FNAME = 'Bruce';
            const LNAME = 'Wayne';
            const user = {
                id: 'user-id',
                email,
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            mockUserRepository.findOneBy.mockResolvedValueOnce(user);
            mockUserRepository.save.mockResolvedValueOnce({ ...user, FNAME, LNAME });

            const result = await UserService.updateNames(email, FNAME, LNAME);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email });
            expect(mockUserRepository.save).toHaveBeenCalledWith({ ...user, FNAME: FNAME, LNAME });
            expect(result).toEqual({ message: 'User names updated successfully' });
        });

        it('should throw an error when the user does not exist', async () => {
            const email = 'nonexistent@example.com';
            const FNAME = 'Bruce';
            const LNAME = 'Wayne';

            mockUserRepository.findOneBy.mockResolvedValueOnce(null);

            await expect(UserService.updateNames(email, FNAME, LNAME)).rejects.toThrow(UserNotFoundError);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email });
            expect(mockUserRepository.save).not.toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const email = 'user@example.com';
            const FNAME = 'Bruce';
            const LNAME = 'Wayne';

            mockUserRepository.findOneBy.mockRejectedValueOnce('Unknown error');

            await expect(UserService.updateNames(email, FNAME, LNAME)).rejects.toThrow('Failed to update user names');

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email });
            expect(mockUserRepository.save).not.toHaveBeenCalled();
        });
    });

    describe('resetReferralCode', () => {
        it('should successfully reset the referral code', async () => {
            const email = 'user@example.com';
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'old-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const newReferralCode = 'new-referral-code';
            const referralLink = `${config.FRONTEND_URL}/register?ref=${newReferralCode}`;

            mockUserRepository.findOneBy.mockResolvedValueOnce(user);
            (generateReferralCode as jest.Mock).mockReturnValueOnce(newReferralCode);
            (mockEmailQueue.addStandardJob as jest.Mock).mockResolvedValueOnce(undefined);

            const result = await UserService.resetReferralCode(email);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email });
            expect(generateReferralCode).toHaveBeenCalled();
            expect(mockUserRepository.save).toHaveBeenCalledWith({ ...user, referralCode: newReferralCode });
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email,
                templateId: config.SENDGRID.REFERRAL_RESET_EMAIL_TEMPLATE_ID,
                data: { referral_code: newReferralCode, referral_link: referralLink }
            });
            expect(result).toBe(newReferralCode);
        });

        it('should throw an error when the user is not found', async () => {
            const email = 'nonexistent@example.com';

            mockUserRepository.findOneBy.mockResolvedValueOnce(null);

            await expect(UserService.resetReferralCode(email)).rejects.toThrow(UserNotFoundError);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email });
            expect(generateReferralCode).not.toHaveBeenCalled();
            expect(mockUserRepository.save).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should throw an error for an unknown error', async () => {
            const email = 'user@example.com';

            mockUserRepository.findOneBy.mockRejectedValueOnce('Unknown error');

            await expect(UserService.resetReferralCode(email)).rejects.toThrow('Failed to reset referral code.');

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email });
            expect(generateReferralCode).not.toHaveBeenCalled();
            expect(mockUserRepository.save).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });
    });

    describe('resendReferralLink', () => {
        it('should successfully resend a referral link', async () => {
            const user = {
                id: 'valid-user-id',
                email: 'user@example.com',
                referrals: 0,
                referralCode: 'valid-referral-code',
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const referralLink = `${config.FRONTEND_URL}/register?ref=${user.referralCode}`;

            mockUserRepository.findOneBy.mockResolvedValueOnce(user);
            (mockEmailQueue.addStandardJob as jest.Mock).mockResolvedValueOnce(undefined);
            const result = await UserService.resendReferralLink(user.email);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: user.email });
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: user.email,
                templateId: config.SENDGRID.REFERRAL_EMAIL_TEMPLATE_ID,
                data: { referral_link: referralLink },
            });
            expect(result).toEqual({ message: 'Referral link email resent successfully' });
            expect(mockQueryRunner.rollbackTransaction).not.toHaveBeenCalled();
        });

        it('should throw an error when user is not found', async () => {
            const email = 'non-existent@example.com';

            mockUserRepository.findOneBy.mockResolvedValueOnce(null);

            await expect(UserService.resendReferralLink(email)).rejects.toThrow(UserNotFoundError);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: email });
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const email = 'user@example.com';

            mockUserRepository.findOneBy.mockRejectedValueOnce('Unknown error');

            await expect(UserService.resendReferralLink(email)).rejects.toThrow(Error);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: email });
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });
    });
});
