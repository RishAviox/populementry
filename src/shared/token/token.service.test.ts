import crypto from 'crypto';
import { LessThan } from 'typeorm';

import { AppDataSource } from '../../lib/db';
import { TokenService } from './token.service';
import { Token } from './token.model';
import { User } from '../../modules/user/user.model';
import {
    UserNotFoundError,
    InvalidTokenError,
    TokenExpiredError,
    TokenAlreadyUsedError
} from '../../common/errors';

jest.mock('../../lib/db');
jest.mock('crypto');

describe('TokenService', () => {
    const mockUserRepository = {
        findOneBy: jest.fn(),
    };
    const mockTokenRepository = {
        create: jest.fn(),
        save: jest.fn(),
        findOne: jest.fn(),
        delete: jest.fn(),
    };

    beforeEach(() => {
        jest.clearAllMocks();

        (AppDataSource.getRepository as jest.Mock).mockImplementation((model) => {
            if (model === User) return mockUserRepository;
            if (model === Token) return mockTokenRepository;
        });
    });

    afterAll(() => {
        jest.restoreAllMocks();
    });

    describe('generateToken', () => {
        it('should successfully generate a confirmation token', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referrals: 0,
                referralCode: 'valid-referral-code',
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
            };

            const type = 'CONFIRMATION';
            const token = '67656e6572617465642d746f6b656e2d76616c7565';

            const now = new Date();
            const expiresAt = new Date(now.getTime() + 15 * 60 * 1000); // 15 minutes expiration

            mockUserRepository.findOneBy.mockResolvedValueOnce(user);
            (crypto.randomBytes as jest.Mock).mockReturnValueOnce(Buffer.from(token, 'hex'));

            const mockToken = { user, token, type, expiresAt };

            mockTokenRepository.create.mockReturnValueOnce(mockToken);
            mockTokenRepository.save.mockResolvedValueOnce(mockToken);

            const result = await TokenService.generateToken(user.id, type);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ id: user.id });
            expect(crypto.randomBytes).toHaveBeenCalledWith(32);
            expect(mockTokenRepository.create).toHaveBeenCalledWith({ user, token, type, expiresAt: expect.any(Date) });
            expect(mockTokenRepository.save).toHaveBeenCalled();
            expect(result).toBe(token);
        });

        it('should successfully generate an access token', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referrals: 0,
                referralCode: 'valid-referral-code',
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
            };

            const type = 'ACCESS';
            const token = '67656e6572617465642d746f6b656e2d76616c7565';

            const now = new Date();
            const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // 30 days expiration

            mockUserRepository.findOneBy.mockResolvedValueOnce(user);
            (crypto.randomBytes as jest.Mock).mockReturnValueOnce(Buffer.from(token, 'hex'));

            const mockToken = { user, token, type, expiresAt };

            mockTokenRepository.create.mockReturnValueOnce(mockToken);
            mockTokenRepository.save.mockResolvedValueOnce(mockToken);

            const result = await TokenService.generateToken(user.id, type);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ id: user.id });
            expect(crypto.randomBytes).toHaveBeenCalledWith(32);
            expect(mockTokenRepository.create).toHaveBeenCalledWith({ user, token, type, expiresAt: expect.any(Date) });
            expect(mockTokenRepository.save).toHaveBeenCalled();
            expect(result).toBe(token);
        });

        it('should successfully generate an invite token', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referrals: 0,
                referralCode: 'valid-referral-code',
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
            };

            const type = 'INVITE';
            const token = '67656e6572617465642d746f6b656e2d76616c7565';

            const now = new Date();
            const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days expiration

            mockUserRepository.findOneBy.mockResolvedValueOnce(user);
            (crypto.randomBytes as jest.Mock).mockReturnValueOnce(Buffer.from(token, 'hex'));

            const mockToken = { user, token, type, expiresAt };

            mockTokenRepository.create.mockReturnValueOnce(mockToken);
            mockTokenRepository.save.mockResolvedValueOnce(mockToken);

            const result = await TokenService.generateToken(user.id, type);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ id: user.id });
            expect(crypto.randomBytes).toHaveBeenCalledWith(32);
            expect(mockTokenRepository.create).toHaveBeenCalledWith({ user, token, type, expiresAt: expect.any(Date) });
            expect(mockTokenRepository.save).toHaveBeenCalled();
            expect(result).toBe(token);
        });

        it('should throw an error when the user is not found', async () => {
            const userId = 'non-existent-user-id';
            const type = 'CONFIRMATION';

            mockUserRepository.findOneBy.mockResolvedValueOnce(null);

            await expect(TokenService.generateToken(userId, type)).rejects.toThrow(UserNotFoundError);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ id: userId });
            expect(crypto.randomBytes).not.toHaveBeenCalled();
            expect(mockTokenRepository.create).not.toHaveBeenCalled();
            expect(mockTokenRepository.save).not.toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const userId = 'valid-user-id';
            const type = 'CONFIRMATION';

            mockUserRepository.findOneBy.mockRejectedValueOnce('Unknown error');

            await expect(TokenService.generateToken(userId, type)).rejects.toThrow(Error);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ id: userId });
            expect(crypto.randomBytes).not.toHaveBeenCalled();
            expect(mockTokenRepository.create).not.toHaveBeenCalled();
            expect(mockTokenRepository.save).not.toHaveBeenCalled();
        });

        it('should throw an error when an invalid token type is provided', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referrals: 0,
                referralCode: 'valid-referral-code',
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
            };

            const invalidType = 'invalid-type' as any;
            const token = '67656e6572617465642d746f6b656e2d76616c7565';

            const now = new Date();
            const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days expiration

            mockUserRepository.findOneBy.mockResolvedValueOnce(user);
            (crypto.randomBytes as jest.Mock).mockReturnValueOnce(Buffer.from(token, 'hex'));

            const mockToken = { user, token, invalidType, expiresAt };

            mockTokenRepository.create.mockReturnValueOnce(mockToken);
            mockTokenRepository.save.mockResolvedValueOnce(mockToken);

            await expect(TokenService.generateToken(user.id, invalidType)).rejects.toThrow('Invalid token type');
        });
    });

    describe('generateTokenWithEmail', () => {
        it('should successfully generate a confirmation token for a valid email', async () => {
            const email = 'user@example.com';
            const type = 'CONFIRMATION';
            const tokenValue = '67656e6572617465642d746f6b656e2d76616c7565';

            (crypto.randomBytes as jest.Mock).mockReturnValueOnce(Buffer.from(tokenValue, 'hex'));

            const now = new Date();
            const expiresAt = new Date(now.getTime() + 15 * 60 * 1000); // 15 minutes expiration

            const mockToken = { email, token: tokenValue, type, expiresAt };

            mockTokenRepository.create.mockReturnValueOnce(mockToken);
            mockTokenRepository.save.mockResolvedValueOnce(mockToken);

            const result = await TokenService.generateTokenWithEmail(email, type);

            expect(crypto.randomBytes).toHaveBeenCalledWith(32);
            expect(mockTokenRepository.create).toHaveBeenCalledWith({ email, token: tokenValue, type, expiresAt: expect.any(Date) });
            expect(mockTokenRepository.save).toHaveBeenCalled();
            expect(result).toBe(tokenValue);
        });

        it('should successfully generate an access token for a valid email', async () => {
            const email = 'user@example.com';
            const type = 'ACCESS';
            const tokenValue = '67656e6572617465642d746f6b656e2d76616c7565';

            (crypto.randomBytes as jest.Mock).mockReturnValueOnce(Buffer.from(tokenValue, 'hex'));

            const now = new Date();
            const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // 30 days expiration

            const mockToken = { email, token: tokenValue, type, expiresAt };

            mockTokenRepository.create.mockReturnValueOnce(mockToken);
            mockTokenRepository.save.mockResolvedValueOnce(mockToken);

            const result = await TokenService.generateTokenWithEmail(email, type);

            expect(crypto.randomBytes).toHaveBeenCalledWith(32);
            expect(mockTokenRepository.create).toHaveBeenCalledWith({ email, token: tokenValue, type, expiresAt: expect.any(Date) });
            expect(mockTokenRepository.save).toHaveBeenCalled();
            expect(result).toBe(tokenValue);
        });

        it('should successfully generate an invite token for a valid email', async () => {
            const email = 'invitee@example.com';
            const type = 'INVITE';
            const tokenValue = '67656e6572617465642d746f6b656e2d76616c7565';

            (crypto.randomBytes as jest.Mock).mockReturnValueOnce(Buffer.from(tokenValue, 'hex'));

            const now = new Date();
            const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days expiration

            const mockToken = { email, token: tokenValue, type, expiresAt };

            mockTokenRepository.create.mockReturnValueOnce(mockToken);
            mockTokenRepository.save.mockResolvedValueOnce(mockToken);

            const result = await TokenService.generateTokenWithEmail(email, type);

            expect(crypto.randomBytes).toHaveBeenCalledWith(32);
            expect(mockTokenRepository.create).toHaveBeenCalledWith({ email, token: tokenValue, type, expiresAt: expect.any(Date) });
            expect(mockTokenRepository.save).toHaveBeenCalled();
            expect(result).toBe(tokenValue);
        });

        it('should throw an error when an unknown error occurs', async () => {
            const email = 'user@example.com';
            const type = 'CONFIRMATION';

            mockTokenRepository.create.mockRejectedValueOnce('Unknown error');

            await expect(TokenService.generateTokenWithEmail(email, type)).rejects.toThrow(Error);

            expect(crypto.randomBytes).toHaveBeenCalledWith(32);
            expect(mockTokenRepository.create).not.toHaveBeenCalled();
            expect(mockTokenRepository.save).not.toHaveBeenCalled();
        });

        it('should throw an error when an invalid token type is provided', async () => {
            const email = 'invitee@example.com';
            const invalidType = 'invalid-type' as any;
            const tokenValue = '67656e6572617465642d746f6b656e2d76616c7565';

            (crypto.randomBytes as jest.Mock).mockReturnValueOnce(Buffer.from(tokenValue, 'hex'));

            const now = new Date();
            const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days expiration

            const mockToken = { email, token: tokenValue, invalidType, expiresAt };

            mockTokenRepository.create.mockReturnValueOnce(mockToken);
            mockTokenRepository.save.mockResolvedValueOnce(mockToken);

            await expect(TokenService.generateTokenWithEmail(email, invalidType)).rejects.toThrow('Invalid token type');
        });
    });

    describe('validateToken', () => {
        it('should successfully validate a valid token and return the associated user', async () => {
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
            };

            const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours in the future
            const token = {
                token: 'valid-token-value',
                type: 'CONFIRMATION',
                user,
                expiresAt,
                used: false,
            };

            mockTokenRepository.findOne.mockResolvedValueOnce(token);

            const result = await TokenService.validateToken(token.token, 'CONFIRMATION');

            expect(mockTokenRepository.findOne).toHaveBeenCalledWith({ where: { token: token.token, type: 'CONFIRMATION' }, relations: ['user'] });
            expect(mockTokenRepository.save).toHaveBeenCalledWith({ ...token, used: true });
            expect(result).toEqual(user);
        });

        it('should successfully validate a valid access token without marking it as used', async () => {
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
            };

            const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours in the future
            const token = {
                token: 'valid-token-value',
                type: 'ACCESS',
                user,
                expiresAt,
                used: false,
            };

            mockTokenRepository.findOne.mockResolvedValueOnce(token);

            const result = await TokenService.validateToken(token.token, 'ACCESS');

            expect(mockTokenRepository.findOne).toHaveBeenCalledWith({ where: { token: token.token, type: 'ACCESS' }, relations: ['user'] });
            expect(mockTokenRepository.save).not.toHaveBeenCalled(); // Access tokens are not marked as used
            expect(result).toEqual(user);
        });

        it('should throw an error when the token is invalid (not found)', async () => {
            const token = 'invalid-token-value';

            mockTokenRepository.findOne.mockResolvedValueOnce(null);

            await expect(TokenService.validateToken(token, 'CONFIRMATION')).rejects.toThrow(InvalidTokenError);

            expect(mockTokenRepository.findOne).toHaveBeenCalledWith({ where: { token, type: 'CONFIRMATION' }, relations: ['user'] });
            expect(mockTokenRepository.save).not.toHaveBeenCalled();
        });

        it('should throw an error when the token is expired', async () => {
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
            };

            const expiresAt = new Date(Date.now() - 60 * 60 * 1000); // 1 hour in the past

            const token = {
                token: 'expired-token-value',
                type: 'INVITE',
                user,
                expiresAt,
                used: false,
            };

            mockTokenRepository.findOne.mockResolvedValueOnce(token);

            await expect(TokenService.validateToken(token.token, 'INVITE')).rejects.toThrow(TokenExpiredError);

            expect(mockTokenRepository.findOne).toHaveBeenCalledWith({ where: { token: token.token, type: 'INVITE' }, relations: ['user'] });
            expect(mockTokenRepository.save).not.toHaveBeenCalled();
        });

        it('should throw an error when the token has already been used', async () => {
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
            };

            const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour in the future

            const token = {
                token: 'used-token-value',
                type: 'CONFIRMATION',
                user,
                expiresAt,
                used: true,
            };

            mockTokenRepository.findOne.mockResolvedValueOnce(token);

            await expect(TokenService.validateToken(token.token, 'CONFIRMATION')).rejects.toThrow(TokenAlreadyUsedError);

            expect(mockTokenRepository.findOne).toHaveBeenCalledWith({ where: { token: token.token, type: 'CONFIRMATION' }, relations: ['user'] });
            expect(mockTokenRepository.save).not.toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const token = 'valid-token-value';

            mockTokenRepository.findOne.mockRejectedValueOnce('Unknown error');

            await expect(TokenService.validateToken(token, 'ACCESS')).rejects.toThrow('Failed to validate ACCESS token');

            expect(mockTokenRepository.findOne).toHaveBeenCalledWith({ where: { token, type: 'ACCESS' }, relations: ['user'] });
            expect(mockTokenRepository.save).not.toHaveBeenCalled();
        });
    });

    describe('validateTokenWithEmail', () => {
        it('should successfully validate a valid token and return the associated email', async () => {
            const email = 'user@example.com';
            const type = 'INVITE';
            const tokenValue = 'valid-token-value';

            const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours in the future

            const token = { token: tokenValue, type, email, expiresAt, used: false };

            mockTokenRepository.findOne.mockResolvedValueOnce(token);

            const result = await TokenService.validateTokenWithEmail(token.token, type);

            expect(mockTokenRepository.findOne).toHaveBeenCalledWith({ where: { token: token.token, type: type } });
            expect(mockTokenRepository.save).toHaveBeenCalledWith({ ...token, used: true });
            expect(result).toEqual({ email });
        });

        it('should successfully validate an access token without marking it as used', async () => {
            const email = 'user@example.com';
            const type = 'ACCESS';
            const tokenValue = 'valid-access-token';

            const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours in the future

            const token = { token: tokenValue, type, email, expiresAt, used: false };

            mockTokenRepository.findOne.mockResolvedValueOnce(token);

            const result = await TokenService.validateTokenWithEmail(token.token, type);

            expect(mockTokenRepository.findOne).toHaveBeenCalledWith({ where: { token: token.token, type: type } });
            expect(mockTokenRepository.save).not.toHaveBeenCalled(); // Access tokens are not marked as used
            expect(result).toEqual({ email });
        });

        it('should throw an error when the token is invalid (not found)', async () => {
            const token = 'invalid-token-value';

            mockTokenRepository.findOne.mockResolvedValueOnce(null);

            await expect(TokenService.validateTokenWithEmail(token, 'INVITE')).rejects.toThrow(InvalidTokenError);

            expect(mockTokenRepository.findOne).toHaveBeenCalledWith({ where: { token, type: 'INVITE' } });
            expect(mockTokenRepository.save).not.toHaveBeenCalled();
        });

        it('should throw an error when the token is expired', async () => {
            const email = 'user@example.com';
            const type = 'CONFIRMATION';
            const tokenValue = 'expired-token-value';

            const expiresAt = new Date(Date.now() - 60 * 60 * 1000); // 1 hour in the past

            const token = { token: tokenValue, type, email, expiresAt, used: false };

            mockTokenRepository.findOne.mockResolvedValueOnce(token);

            await expect(TokenService.validateTokenWithEmail(token.token, type)).rejects.toThrow(TokenExpiredError);

            expect(mockTokenRepository.findOne).toHaveBeenCalledWith({ where: { token: token.token, type: type } });
            expect(mockTokenRepository.save).not.toHaveBeenCalled();
        });

        it('should throw an error when the token has already been used', async () => {
            const email = 'user@example.com';
            const type = 'INVITE';
            const tokenValue = 'used-token-value';

            const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour in the future

            const token = { token: tokenValue, type, email, expiresAt, used: true };

            mockTokenRepository.findOne.mockResolvedValueOnce(token);

            await expect(TokenService.validateTokenWithEmail(token.token, type)).rejects.toThrow(TokenAlreadyUsedError);

            expect(mockTokenRepository.findOne).toHaveBeenCalledWith({ where: { token: token.token, type: type } });
            expect(mockTokenRepository.save).not.toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const token = 'valid-token-value';

            mockTokenRepository.findOne.mockRejectedValueOnce('Unknown error');

            await expect(TokenService.validateTokenWithEmail(token, 'ACCESS')).rejects.toThrow('Failed to validate token');

            expect(mockTokenRepository.findOne).toHaveBeenCalledWith({ where: { token, type: 'ACCESS' } });
            expect(mockTokenRepository.save).not.toHaveBeenCalled();
        });
    });

    describe('cleanupExpiredTokens', () => {
        it('should successfully delete expired tokens and log the count', async () => {
            const deletedCount = 5;
            const deleteResult = { affected: deletedCount };

            mockTokenRepository.delete.mockResolvedValueOnce(deleteResult);

            await TokenService.cleanupExpiredTokens();

            expect(mockTokenRepository.delete).toHaveBeenCalledWith({ expiresAt: LessThan(expect.any(Date)) });
        });

        it('should throw an error when a database error occurs', async () => {
            const errorMessage = 'Database error';

            mockTokenRepository.delete.mockRejectedValueOnce(new Error(errorMessage));

            await expect(TokenService.cleanupExpiredTokens()).rejects.toThrow('Failed to clean up expired tokens.');

            expect(mockTokenRepository.delete).toHaveBeenCalledWith({ expiresAt: LessThan(expect.any(Date)) });
        });
    });
});
