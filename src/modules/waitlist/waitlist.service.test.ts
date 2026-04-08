import { Repository, QueryRunner } from 'typeorm';

import { AppDataSource } from '../../lib/db';
import { User } from '../user/user.model';
import { WaitlistService } from './waitlist.service';
import { ReferralTierService } from '../referral/referral-tiers.service';
import config from '../../config/config';
import { maskEmail } from '../../common/utils/mask-email';
import { UserNotFoundError } from '../../common/errors';

jest.mock('../../lib/db');
jest.mock('../referral/referral-tiers.service');

describe('WaitlistService', () => {
    const mockUserRepository = {
        findOneBy: jest.fn(),
        findAndCount: jest.fn(),
    } as unknown as jest.Mocked<Repository<User>>;

    const mockQueryRunner = {
        connect: jest.fn(),
        release: jest.fn(),
        manager: {
            query: jest.fn(),
        },
    } as unknown as jest.Mocked<QueryRunner>;

    beforeEach(() => {
        jest.clearAllMocks();
        jest.resetAllMocks();

        (AppDataSource.getRepository as jest.Mock).mockImplementation((model) => {
            if (model === User) return mockUserRepository;
        });

        (AppDataSource.createQueryRunner as jest.Mock).mockReturnValue(mockQueryRunner);
    });

    afterAll(() => {
        jest.restoreAllMocks();
    });

    describe('getSummary', () => {
        it('should return waitlist summary with correct data', async () => {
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

            const waitlistData = {
                email: user.email,
                position: 12,
                progress: 3,
            };

            const mockTier = {
                name: 'Top 100',
                maxPosition: 100,
                type: 'Trades',
                amount: Infinity,
                duration: null,
                description: 'Unlimited free trades forever.',
            };

            const getWaitlistPositionAndReferralsByEmailSpy = jest
                .spyOn(WaitlistService, 'getWaitlistPositionAndReferralsByEmail')
                .mockResolvedValue(waitlistData);

            (ReferralTierService.getTierByPosition as jest.Mock).mockReturnValue(mockTier);

            try {
                const result = await WaitlistService.getSummary(user.email);

                expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: user.email });
                expect(getWaitlistPositionAndReferralsByEmailSpy).toHaveBeenCalledWith(user.email);
                expect(result).toEqual({
                    email: user.email,
                    referralCode: user.referralCode,
                    referralLink: `${config.FRONTEND_URL}/register?ref=${user.referralCode}`,
                    position: 12,
                    progress: 3,
                    tier: mockTier,
                    FNAME: undefined,
                    LNAME: undefined,
                    confirmed: false,
                });
            } finally {
                getWaitlistPositionAndReferralsByEmailSpy.mockRestore();
            }
        });

        it('should return waitlist summary with correct data', async () => {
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

            const waitlistData = {
                email: user.email,
                position: 12,
                progress: 3,
            };

            const tier = {
                name: 'Top 100',
                maxPosition: 100,
                type: 'Trades',
                amount: Infinity,
                duration: null,
                description: 'Unlimited free trades forever.',
            };

            const getWaitlistPositionAndReferralsByEmailSpy = jest
                .spyOn(WaitlistService, 'getWaitlistPositionAndReferralsByEmail')
                .mockResolvedValue(waitlistData);

            (ReferralTierService.getTierByPosition as jest.Mock).mockReturnValue(tier);

            try {
                const result = await WaitlistService.getSummary(user.email);

                expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: user.email });
                expect(getWaitlistPositionAndReferralsByEmailSpy).toHaveBeenCalledWith(user.email);
                expect(result).toEqual({
                    email: user.email,
                    referralCode: user.referralCode,
                    referralLink: `${config.FRONTEND_URL}/register?ref=${user.referralCode}`,
                    position: 12,
                    progress: 3,
                    tier: tier,
                    FNAME: undefined,
                    LNAME: undefined,
                    confirmed: false,
                });
            } finally {
                getWaitlistPositionAndReferralsByEmailSpy.mockRestore();
            }
        });
    });

    describe('getWaitlistPositionAndReferralsByEmail', () => {
        it('should successfully retrieve waitlist position and referral progress', async () => {
            const user = {
                email: 'user@example.com',
                referralCode: 'generated-referral-code',
                referrals: 3,
            };

            const mockQueryResult = [{ email: user.email, position: 5, referrals: user.referrals }];

            (mockQueryRunner.manager.query as jest.Mock).mockResolvedValueOnce(mockQueryResult);

            const result = await WaitlistService.getWaitlistPositionAndReferralsByEmail(user.email);

            expect(mockQueryRunner.manager.query).toHaveBeenCalledWith(expect.stringContaining('SELECT email, referrals, position FROM'), [user.email]);

            expect(result).toEqual({ email: user.email, position: 5, progress: user.referrals });
        });

        it('should throw a UserNotFoundError when the user is not found', async () => {
            const email = 'nonexistentuser@example.com';

            (mockQueryRunner.manager.query as jest.Mock).mockResolvedValueOnce([]);

            await expect(WaitlistService.getWaitlistPositionAndReferralsByEmail(email)).rejects.toThrow(UserNotFoundError);

            expect(mockQueryRunner.manager.query).toHaveBeenCalledWith(expect.any(String), [email]);
        });

        it('should throw an error when an unknown error occurs', async () => {
            const email = 'user@example.com';

            (mockQueryRunner.manager.query as jest.Mock).mockRejectedValueOnce('Unknown error');

            await expect(WaitlistService.getWaitlistPositionAndReferralsByEmail(email)).rejects.toThrow('Failed to retrieve waitlist position and referral progress.');

            expect(mockQueryRunner.manager.query).toHaveBeenCalledWith(expect.any(String), [email]);
        });
    });

    describe('getWaitlistPositionAndReferralsByReferralCode', () => {
        it('should successfully retrieve waitlist position and referral progress', async () => {
            const referralCode = 'generated-referral-code';

            const mockQueryResult = [{ referral_code: referralCode, position: 7, referrals: 5 }];

            (mockQueryRunner.manager.query as jest.Mock).mockResolvedValueOnce(mockQueryResult);

            const result = await WaitlistService.getWaitlistPositionAndReferralsByReferralCode(referralCode);

            expect(mockQueryRunner.manager.query).toHaveBeenCalledWith(expect.stringContaining('SELECT referral_code, referrals, position FROM'), [referralCode]);

            expect(result).toEqual({ referralCode, position: 7, progress: 5 });
        });

        it('should throw a UserNotFoundError when the referral code is not found', async () => {
            const referralCode = 'nonexistent-code';

            (mockQueryRunner.manager.query as jest.Mock).mockResolvedValueOnce([]);

            await expect(WaitlistService.getWaitlistPositionAndReferralsByReferralCode(referralCode)).rejects.toThrow(UserNotFoundError);

            expect(mockQueryRunner.manager.query).toHaveBeenCalledWith(expect.any(String), [referralCode]);
        });

        it('should throw an error when an unknown error occurs', async () => {
            const referralCode = 'generated-referral-code';

            (mockQueryRunner.manager.query as jest.Mock).mockRejectedValueOnce('Unknown error');

            await expect(WaitlistService.getWaitlistPositionAndReferralsByReferralCode(referralCode)).rejects.toThrow('Failed to retrieve waitlist position and referral progress.');

            expect(mockQueryRunner.manager.query).toHaveBeenCalledWith(expect.any(String), [referralCode]);
        });
    });

    describe('getLeaderboard', () => {
        it('should return the top referrers with correct rankings', async () => {
            const page = 1;
            const limit = 10;
            const users = [
                {
                    id: 'user-id-1',
                    email: 'user_1@example.com',
                    referrals: 5,
                    referralCode: 'valid-referral-code-1',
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
                },
                {
                    id: 'user-id-2',
                    email: 'user_2@example.com',
                    referrals: 3,
                    referralCode: 'valid-referral-code-2',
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
                },
                {
                    id: 'user-id-3',
                    email: 'user_3@example.com',
                    referrals: 2,
                    referralCode: 'valid-referral-code-3',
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
                }
            ];

            mockUserRepository.findAndCount.mockResolvedValueOnce([users, 3]);

            const result = await WaitlistService.getLeaderboard(page, limit);

            expect(mockUserRepository.findAndCount).toHaveBeenCalledWith({
                order: {
                    referrals: 'DESC',
                },
                skip: 0,
                take: limit,
            });

            expect(result).toEqual({
                leaderboard: [
                    { rank: 1, displayName: maskEmail(users[0].email), referralCount: 5, joinedAt: users[0].joinedAt.toISOString() },
                    { rank: 2, displayName: maskEmail(users[1].email), referralCount: 3, joinedAt: users[1].joinedAt.toISOString() },
                    { rank: 3, displayName: maskEmail(users[2].email), referralCount: 2, joinedAt: users[2].joinedAt.toISOString() },
                ],
                total: 3
            });
        });

        it('should return an empty array when no users are found', async () => {
            const page = 1;
            const limit = 10;

            mockUserRepository.findAndCount.mockResolvedValueOnce([[], 0]);

            const result = await WaitlistService.getLeaderboard(page, limit);

            expect(mockUserRepository.findAndCount).toHaveBeenCalledWith({
                order: {
                    referrals: 'DESC',
                },
                skip: 0,
                take: limit,
            });

            expect(result).toEqual({ leaderboard: [], total: 0 });
        });

        it('should return the correct rankings for users on different pages', async () => {
            const page = 2;
            const limit = 5;
            const users = [
                {
                    id: 'user-id-6',
                    email: 'user_6@example.com',
                    referrals: 1,
                    referralCode: 'valid-referral-code-6',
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
                },
                {
                    id: 'user-id-7',
                    email: 'user_7@example.com',
                    referrals: 1,
                    referralCode: 'valid-referral-code-72',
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
                }
            ];

            mockUserRepository.findAndCount.mockResolvedValueOnce([users, 7]);

            const result = await WaitlistService.getLeaderboard(page, limit);

            expect(mockUserRepository.findAndCount).toHaveBeenCalledWith({
                order: {
                    referrals: 'DESC',
                },
                skip: 5,
                take: limit,
            });

            expect(result).toEqual({
                leaderboard: [
                    { rank: 6, displayName: maskEmail(users[0].email), referralCount: 1, joinedAt: users[0].joinedAt.toISOString() },
                    { rank: 7, displayName: maskEmail(users[1].email), referralCount: 1, joinedAt: users[1].joinedAt.toISOString() },
                ],
                total: 7
            });
        });

        it('should default to page 1 and limit 10 if parameters are not provided', async () => {
            const users = [
                {
                    id: 'user-id-1',
                    email: 'user_1@example.com',
                    referrals: 5,
                    referralCode: 'valid-referral-code-1',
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
                },
                {
                    id: 'user-id-2',
                    email: 'user_2@example.com',
                    referrals: 3,
                    referralCode: 'valid-referral-code-2',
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
                }
            ];

            mockUserRepository.findAndCount.mockResolvedValueOnce([users, 2]);

            const result = await WaitlistService.getLeaderboard(undefined, undefined);

            expect(mockUserRepository.findAndCount).toHaveBeenCalledWith({
                order: {
                    referrals: 'DESC',
                },
                skip: 0,
                take: 10,
            });

            expect(result).toEqual({
                leaderboard: [
                    { rank: 1, displayName: maskEmail(users[0].email), referralCount: 5, joinedAt: users[0].joinedAt.toISOString() },
                    { rank: 2, displayName: maskEmail(users[1].email), referralCount: 3, joinedAt: users[1].joinedAt.toISOString() },
                ],
                total: 2
            });
        });

        it('should throw an error when an unknown error occurs', async () => {
            const page = 1;
            const limit = 10;

            mockUserRepository.findAndCount.mockRejectedValueOnce('Unknown error');

            await expect(WaitlistService.getLeaderboard(page, limit)).rejects.toThrow('Failed to fetch leaderboard');

            expect(mockUserRepository.findAndCount).toHaveBeenCalledWith({
                order: {
                    referrals: 'DESC',
                },
                skip: 0,
                take: limit,
            });
        });
    });
});
