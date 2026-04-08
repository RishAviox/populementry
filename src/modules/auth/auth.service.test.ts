import { Repository } from 'typeorm';

import { AppDataSource } from '../../lib/db';
import { User } from '../user/user.model';
import { AuthService } from './auth.service';
import { TokenService } from '../../shared/token/token.service';
import { EmailQueue } from '../../jobs/email.queue';
import config from '../../config/config';
import { UserNotFoundError } from '../../common/errors';

jest.mock('../../lib/db');
jest.mock('../../shared/token/token.service');
jest.mock('../../jobs/email.queue');

describe('AuthService', () => {
    const mockUserRepository = {
        findOneBy: jest.fn(),
    } as unknown as jest.Mocked<Repository<User>>;

    const mockEmailQueue = {
        addPriorityJob: jest.fn().mockResolvedValue(undefined),
        addStandardJob: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<EmailQueue>;

    beforeEach(() => {
        jest.clearAllMocks();
        jest.resetAllMocks();

        (AppDataSource.getRepository as jest.Mock).mockImplementation((model) => {
            if (model === User) return mockUserRepository;
        });

        (EmailQueue.getInstance as jest.Mock).mockReturnValue(mockEmailQueue);
    });

    afterAll(() => {
        jest.restoreAllMocks();
    });

    describe('sendMagicLink', () => {
        it('should send magic link if user exists and is confirmed', async () => {
            const email = 'user@example.com';
            const user = {
                id: 'user-id',
                email: 'user@example.com',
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

            mockUserRepository.findOneBy.mockResolvedValue(user);
            (TokenService.generateToken as jest.Mock).mockResolvedValue('mock-token');

            const result = await AuthService.sendMagicLink(email);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email });
            expect(TokenService.generateToken).toHaveBeenCalledWith(user.id, 'ACCESS');
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: user.email,
                templateId: config.SENDGRID.MAGIC_LINK_EMAIL_TEMPLATE_ID,
                data: {
                    magic_link: `${config.FRONTEND_URL}/auth/verify?token=mock-token`,
                },
            });
            expect(result).toEqual({ message: 'Magic login link sent successfully' });
        });

        it('should throw an error if user does not exist', async () => {
            mockUserRepository.findOneBy.mockResolvedValue(null);

            const email = 'missing@example.com';

            await expect(AuthService.sendMagicLink(email)).rejects.toThrow(UserNotFoundError);
        });

        it('should throw an error if user is not confirmed', async () => {
            const email = 'user@example.com';
            const user = {
                id: 'user-id',
                email: 'user@example.com',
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

            mockUserRepository.findOneBy.mockResolvedValue(user);

            await expect(AuthService.sendMagicLink(email)).rejects.toThrow(UserNotFoundError);
        });

        it('should throw an error when an unknown error occurs', async () => {
            const email = 'user@example.com';

            mockUserRepository.findOneBy.mockRejectedValue('Unknown error');

            await expect(AuthService.sendMagicLink(email)).rejects.toThrow('Failed to send magic login link');
        });
    });

    describe('verifyAndIssueSessionToken', () => {
        it('should validate the token and generate a new session token', async () => {
            const token = 'valid-token';
            const user = {
                id: 'user-id',
                email: 'user@example.com',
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

            const newToken = 'new-session-token';

            (TokenService.validateToken as jest.Mock).mockResolvedValue(user);
            (TokenService.generateToken as jest.Mock).mockResolvedValue(newToken);

            const result = await AuthService.verifyAndIssueSessionToken(token);

            expect(TokenService.validateToken).toHaveBeenCalledWith(token, 'ACCESS');
            expect(TokenService.generateToken).toHaveBeenCalledWith(user.id, 'ACCESS');
            expect(result).toBe(newToken);
        });

        it('should throw an error when an unknown error occurs', async () => {
            const token = 'valid-token';

            (TokenService.validateToken as jest.Mock).mockRejectedValue('Unknown error');

            await expect(AuthService.verifyAndIssueSessionToken(token)).rejects.toThrow('Failed to verify and issue session token.');
        });
    });

    describe('generateSessionToken', () => {
        it('should generate a new token for the user', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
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

            (TokenService.generateToken as jest.Mock).mockResolvedValue('mock-token');

            const result = await AuthService.generateSessionToken(user);

            expect(TokenService.generateToken).toHaveBeenCalledWith(user.id, 'ACCESS');
            expect(result).toBe('mock-token');
        });
    });

    describe('validateSessionToken', () => {
        it('should return the user for a valid token', async () => {
            const token = 'valid-token';
            const user = {
                id: 'user-id',
                email: 'user@example.com',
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

            (TokenService.validateToken as jest.Mock).mockResolvedValue(user);

            const result = await AuthService.validateSessionToken(token);

            expect(TokenService.validateToken).toHaveBeenCalledWith(token, 'ACCESS');
            expect(result).toBe(user);
        });
    });
});
