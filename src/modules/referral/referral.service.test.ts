import { Repository, QueryRunner, LessThan } from 'typeorm';

import { AppDataSource } from '../../lib/db';
import { Referral } from './referral.model';
import { User } from '../user/user.model';
import { ReferralService } from './referral.service';
import { WaitlistService } from '../waitlist/waitlist.service';
import { TokenService } from '../../shared/token/token.service';
import { ReferralTierService } from './referral-tiers.service';
import { REFERRAL_REWARD_TIERS } from './referral-tiers';
import { EmailQueue } from '../../jobs/email.queue';
import { ReferralQueue } from '../../jobs/referral.queue';
import { maskEmail } from '../../common/utils/mask-email';
import config from '../../config/config';
import { generateReferralCode } from '../../common/utils/generate-referral-code';
import {
    ReferralAlreadyExistsError,
    UserAlreadyExistsError,
    ReferralCodeInvalidError
} from '../../common/errors';

jest.mock('../../lib/db');
jest.mock('../waitlist/waitlist.service');
jest.mock('../../shared/token/token.service');
jest.mock('./referral-tiers.service');
jest.mock('../../jobs/email.queue');
jest.mock('../../jobs/referral.queue');
jest.mock('../../common/utils/generate-referral-code');

describe('ReferralService', () => {
    const mockUserRepository = {
        findOneBy: jest.fn(),
        create: jest.fn(),
        save: jest.fn(),
    } as unknown as jest.Mocked<Repository<User>>;

    const mockReferralRepository = {
        findOneBy: jest.fn(),
        findAndCount: jest.fn(),
        create: jest.fn(),
        save: jest.fn(),
        find: jest.fn(),
    } as unknown as jest.Mocked<Repository<Referral>>;

    const mockQueryRunner: any = {
        connect: jest.fn(),
        startTransaction: jest.fn(),
        commitTransaction: jest.fn(),
        rollbackTransaction: jest.fn(),
        release: jest.fn(),
        manager: {
            save: jest.fn(),
            query: jest.fn(),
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
            if (model === Referral) return mockReferralRepository;
        });

        (AppDataSource.createQueryRunner as jest.Mock).mockReturnValue(mockQueryRunner);
        (EmailQueue.getInstance as jest.Mock).mockReturnValue(mockEmailQueue);
        (ReferralQueue.getInstance as jest.Mock).mockReturnValue(mockRefferalQueue);
    });

    afterAll(() => {
        jest.restoreAllMocks();
    });

    describe('getReferralTiers', () => {
        it('should return a list of referral tiers', async () => {
            (ReferralTierService.getAllTiers as jest.Mock).mockReturnValue(REFERRAL_REWARD_TIERS);

            const result = await ReferralService.getReferralTiers();

            expect(result).toEqual(REFERRAL_REWARD_TIERS);
            expect(ReferralTierService.getAllTiers).toHaveBeenCalled();
        });
    });
    
    describe('getReferrals', () => {
        it('should throw an error if page or limit is less than 1', async () => {
            await expect(ReferralService.getReferrals('user-id', 0, 5)).rejects.toThrow('Page and limit must be greater than zero');
            await expect(ReferralService.getReferrals('user-id', 1, 0)).rejects.toThrow('Page and limit must be greater than zero');
        });

        it('should return a paginated list of referrals with masked emails and confirmation status', async () => {
            const referrer = {
                id: 'referrer-id',
                email: 'referrer@example.com',
                referrals: 0,
                referralCode: 'referrer-referral-code',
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

            const referred1 = {
                id: 'referred-id-1',
                email: 'referred1@example.com',
                referrals: 0,
                referralCode: 'referred-referral-code',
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

            const referred2 = {
                id: 'referred-id-2',
                email: 'referred2@example.com',
                referrals: 0,
                referralCode: 'referred-referral-code',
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

            const referrals = [
                {
                    id: 'referral-id-1',
                    referrer,
                    referred: referred1,
                    createdAt: new Date('2023-01-01T00:00:00Z'),
                },
                {
                    id: 'referral-id-2',
                    referrer,
                    referred: referred2,
                    createdAt: new Date('2023-01-02T00:00:00Z'),
                },
            ];

            const total = 2;

            mockReferralRepository.findAndCount.mockResolvedValue([referrals, total]);

            (AppDataSource.getRepository as jest.Mock).mockReturnValue(mockReferralRepository);

            const result = await ReferralService.getReferrals('user-id', 1, 2);

            expect(mockReferralRepository.findAndCount).toHaveBeenCalledWith({
                where: { referrer: { id: 'user-id' } },
                relations: ['referred'],
                order: { createdAt: 'DESC' },
                take: 2,
                skip: 0,
            });

            expect(result).toEqual({
                data: [
                    {
                        referralId: 'referral-id-1',
                        email: maskEmail(referrals[0].referred.email),
                        confirmed: true,
                        createdAt: new Date('2023-01-01T00:00:00Z'),
                    },
                    {
                        referralId: 'referral-id-2',
                        email: maskEmail(referrals[1].referred.email),
                        confirmed: false,
                        createdAt: new Date('2023-01-02T00:00:00Z'),
                    },
                ],
                pagination: {
                    page: 1,
                    limit: 2,
                    total: 2,
                    totalPages: 1,
                    hasMore: false,
                },
            });            
        });

        it('should use default values when page and limit are not provided', async () => {
            const referrer = {
                id: 'referrer-id',
                email: 'referrer@example.com',
                referrals: 0,
                referralCode: 'referrer-referral-code',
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

            const referred1 = {
                id: 'referred-id-1',
                email: 'referred1@example.com',
                referrals: 0,
                referralCode: 'referred-referral-code',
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

            const referred2 = {
                id: 'referred-id-2',
                email: 'referred2@example.com',
                referrals: 0,
                referralCode: 'referred-referral-code',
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

            const referrals = [
                {
                    id: 'referral-id-1',
                    referrer,
                    referred: referred1,
                    createdAt: new Date('2023-01-01T00:00:00Z'),
                },
                {
                    id: 'referral-id-2',
                    referrer,
                    referred: referred2,
                    createdAt: new Date('2023-01-02T00:00:00Z'),
                },
            ];

            const total = 2;

            mockReferralRepository.findAndCount.mockResolvedValue([referrals, total]);
            (AppDataSource.getRepository as jest.Mock).mockReturnValue(mockReferralRepository);

            const result = await ReferralService.getReferrals('user-id');

            expect(mockReferralRepository.findAndCount).toHaveBeenCalledWith({
                where: { referrer: { id: 'user-id' } },
                relations: ['referred'],
                order: { createdAt: 'DESC' },
                take: 10,
                skip: 0,
            });

            expect(result).toEqual({
                data: [
                    {
                        referralId: 'referral-id-1',
                        email: maskEmail(referred1.email),
                        confirmed: true,
                        createdAt: new Date('2023-01-01T00:00:00Z'),
                    },
                    {
                        referralId: 'referral-id-2',
                        email: maskEmail(referred2.email),
                        confirmed: false,
                        createdAt: new Date('2023-01-02T00:00:00Z'),
                    },
                ],
                pagination: {
                    page: 1,
                    limit: 10,
                    total: 2,
                    totalPages: 1,
                    hasMore: false,
                },
            });
        });

        it('should return an empty list if no referrals are found', async () => {
            const mockFindAndCount = jest.fn().mockResolvedValue([[], 0]);
            (AppDataSource.getRepository as jest.Mock).mockReturnValue({ findAndCount: mockFindAndCount });

            const result = await ReferralService.getReferrals('user-id', 1, 10);

            expect(mockFindAndCount).toHaveBeenCalledWith({
                where: { referrer: { id: 'user-id' } },
                relations: ['referred'],
                order: { createdAt: 'DESC' },
                take: 10,
                skip: 0,
            });

            expect(result).toEqual({
                data: [],
                pagination: {
                    page: 1,
                    limit: 10,
                    total: 0,
                    totalPages: 0,
                    hasMore: false,
                },
            });
            
        });

        it('should throw an error if an unknown error occurs', async () => {
            const mockFindAndCount = jest.fn().mockRejectedValue('Unknown error');

            (AppDataSource.getRepository as jest.Mock).mockReturnValue({ findAndCount: mockFindAndCount });

            await expect(ReferralService.getReferrals('user-id', 1, 10)).rejects.toThrow('Failed to fetch referrals');
            expect(mockFindAndCount).toHaveBeenCalled();
        });
    });

    describe('getAllReferralActivity', () => {
        it('should throw an error if limit is less than 1', async () => {
            await expect(ReferralService.getAllReferralActivity(0)).rejects.toThrow('Limit must be greater than zero');
        });

        it('should return a cursor-paginated list of referral activity with masked emails and cursor metadata', async () => {
            const referrer = {
                id: 'referrer-id',
                email: 'referrer@example.com',
                referrals: 0,
                referralCode: 'referrer-referral-code',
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

            const referred = [
                {
                    id: 'referred-id-1',
                    email: 'referred1@example.com',
                    referrals: 0,
                    referralCode: 'referred-referral-code',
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
                },
                {
                    id: 'referred-id-2',
                    email: 'referred2@example.com',
                    referrals: 0,
                    referralCode: 'referred-referral-code',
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
                    id: 'referred-id-3',
                    email: 'referred3@example.com',
                    referrals: 0,
                    referralCode: 'referred-referral-code',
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

            const referrals = [
                {
                    id: 'referral-id-1',
                    referrer,
                    referred: referred[0],
                    createdAt: new Date('2023-01-01T00:00:00Z'),
                },
                {
                    id: 'referral-id-2',
                    referrer,
                    referred: referred[1],
                    createdAt: new Date('2023-01-02T00:00:00Z'),
                },
                {
                    id: 'referral-id-3',
                    referrer,
                    referred: referred[2],
                    createdAt: new Date('2023-01-02T00:00:00Z'),
                },
            ];

            mockReferralRepository.find.mockResolvedValue(referrals);
            (AppDataSource.getRepository as jest.Mock).mockReturnValue(mockReferralRepository);

            const result = await ReferralService.getAllReferralActivity(2);

            expect(mockReferralRepository.find).toHaveBeenCalledWith({
                where: {},
                relations: ['referrer', 'referred'],
                order: { createdAt: 'DESC' },
                take: 3,
            });

            expect(result).toEqual({
                data: [
                    {
                        referrerEmail: maskEmail(referrer.email),
                        referredEmail: maskEmail(referred[0].email),
                        createdAt: referrals[0].createdAt,
                    },
                    {
                        referrerEmail: maskEmail(referrer.email),
                        referredEmail: maskEmail(referred[1].email),
                        createdAt: referrals[1].createdAt,
                    },
                ],
                pageInfo: {
                    nextCursor: referrals[1].createdAt.toISOString(),
                    hasMore: true,
                },
            });
        });
        
        it('should apply the "before" cursor if provided', async () => {
            mockReferralRepository.find.mockResolvedValue([]);
            (AppDataSource.getRepository as jest.Mock).mockReturnValue(mockReferralRepository);

            const before = '2023-01-01T00:00:00.000Z';

            await ReferralService.getAllReferralActivity(10, before);

            expect(mockReferralRepository.find).toHaveBeenCalledWith({
                where: { createdAt: LessThan(new Date(before)) },
                relations: ['referrer', 'referred'],
                order: { createdAt: 'DESC' },
                take: 11,
            });
        });

        it('should use default limit if none is provided', async () => {
            const referrer = {
                id: 'referrer-id',
                email: 'referrer@example.com',
                referrals: 0,
                referralCode: 'referrer-referral-code',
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

            const referred = [
                {
                    id: 'referred-id-1',
                    email: 'referred1@example.com',
                    referrals: 0,
                    referralCode: 'referred-referral-code',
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
                },
                {
                    id: 'referred-id-2',
                    email: 'referred2@example.com',
                    referrals: 0,
                    referralCode: 'referred-referral-code',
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
                    id: 'referred-id-3',
                    email: 'referred3@example.com',
                    referrals: 0,
                    referralCode: 'referred-referral-code',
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

            const referrals = [
                {
                    id: 'referral-id-1',
                    referrer,
                    referred: referred[0],
                    createdAt: new Date('2023-01-01T00:00:00Z'),
                },
                {
                    id: 'referral-id-2',
                    referrer,
                    referred: referred[1],
                    createdAt: new Date('2023-01-02T00:00:00Z'),
                },
                {
                    id: 'referral-id-3',
                    referrer,
                    referred: referred[2],
                    createdAt: new Date('2023-01-02T00:00:00Z'),
                },
            ];

            mockReferralRepository.find.mockResolvedValue(referrals);
            (AppDataSource.getRepository as jest.Mock).mockReturnValue(mockReferralRepository);

            const result = await ReferralService.getAllReferralActivity();

            expect(mockReferralRepository.find).toHaveBeenCalledWith({
                where: {},
                relations: ['referrer', 'referred'],
                order: { createdAt: 'DESC' },
                take: 11,
            });

            expect(result.pageInfo.hasMore).toBe(false);
        });

        it('should return an empty list if no referrals are found', async () => {
            mockReferralRepository.find.mockResolvedValue([]);
            (AppDataSource.getRepository as jest.Mock).mockReturnValue(mockReferralRepository);

            const result = await ReferralService.getAllReferralActivity(10);

            expect(result).toEqual({
                data: [],
                pageInfo: {
                    hasMore: false,
                },
            });
        });

        it('should throw an error if an unknown error occurs', async () => {
            mockReferralRepository.find.mockRejectedValueOnce('Unknown error');
            (AppDataSource.getRepository as jest.Mock).mockReturnValue(mockReferralRepository);

            await expect(ReferralService.getAllReferralActivity(10)).rejects.toThrow('Failed to retrieve referral activity');
        });
    });

    describe('requestInvite', () => {
        it('should successfully request an invite by sending an invite link email', async () => {
            const referrer = {
                id: 'referrer-id',
                email: 'referrer@example.com',
                referralCode: 'valid-referral-code',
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

            const inviteeEmail = 'invitee@example.com';
            const inviteToken = 'invite-token';
            const magicLink = `${config.FRONTEND_URL}/invite/confirm?token=${inviteToken}&ref=${referrer.referralCode}`;

            mockUserRepository.findOneBy.mockResolvedValueOnce(null)
            mockUserRepository.findOneBy.mockResolvedValueOnce(referrer);

            (TokenService.generateTokenWithEmail as jest.Mock).mockResolvedValueOnce(inviteToken);
            (mockEmailQueue.addPriorityJob as jest.Mock).mockResolvedValueOnce(undefined);

            const result = await ReferralService.requestInvite(inviteeEmail, referrer.referralCode);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: inviteeEmail });
            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ referralCode: referrer.referralCode });
            expect(TokenService.generateTokenWithEmail).toHaveBeenCalledWith(inviteeEmail, 'INVITE');
            expect(mockEmailQueue.addPriorityJob).toHaveBeenCalledWith('send-email', {
                email: inviteeEmail,
                templateId: config.SENDGRID.INVITATION_EMAIL_TEMPLATE_ID,
                data: { magic_link: magicLink },
            });
            expect(result).toEqual({ message: 'Invite link email sent successfully' });
        });

        it('should throw an error when the invitee already exists', async () => {
            const existingUser = {
                id: 'existing-user-id',
                email: 'existinguser@example.com',
                referralCode: 'existing-referral-code',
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

            const referrerCode = 'valid-referral-code';

            mockUserRepository.findOneBy.mockResolvedValueOnce(existingUser);

            await expect(ReferralService.requestInvite(existingUser.email, referrerCode)).rejects.toThrow(UserAlreadyExistsError);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: existingUser.email });
            expect(TokenService.generateTokenWithEmail).not.toHaveBeenCalled();
            expect(mockEmailQueue.addPriorityJob).not.toHaveBeenCalled();
        });

        it('should throw an error when referral code is invalid', async () => {
            const inviteeEmail = 'invitee@example.com';
            const invalidReferralCode = 'invalid-referral-code';

            mockUserRepository.findOneBy.mockResolvedValueOnce(null);
            mockUserRepository.findOneBy.mockResolvedValueOnce(null);

            await expect(ReferralService.requestInvite(inviteeEmail, invalidReferralCode)).rejects.toThrow(ReferralCodeInvalidError);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: inviteeEmail });
            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ referralCode: invalidReferralCode });
            expect(TokenService.generateTokenWithEmail).not.toHaveBeenCalled();
            expect(mockEmailQueue.addPriorityJob).not.toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const inviteeEmail = 'invitee@example.com';
            const referrerCode = 'valid-referral-code';

            mockUserRepository.findOneBy.mockRejectedValueOnce('Unknown error');

            await expect(ReferralService.requestInvite(inviteeEmail, referrerCode)).rejects.toThrow(Error);

            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: inviteeEmail });
            expect(TokenService.generateTokenWithEmail).not.toHaveBeenCalled();
            expect(mockEmailQueue.addPriorityJob).not.toHaveBeenCalled();
        });
    });

    describe('confirmInvite', () => {
        beforeEach(() => {
            jest.spyOn(ReferralService, 'createReferral').mockResolvedValue({
                id: 'referral-id',
                referrer: {
                    id: 'inviter-id',
                    email: 'inviter@example.com',
                    referrals: 0,
                    referralCode: 'inviter-referral-code',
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
            },
                referred: {
                    id: 'invitee-id',
                    email: 'invitee@example.com',
                    referrals: 0,
                    referralCode: 'invitee-referral-code',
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
            },
                createdAt: new Date(),
            });
        });

        afterEach(() => {
            (ReferralService.createReferral as jest.Mock).mockRestore();
        });

        it('should successfully confirm an invite and register the invitee', async () => {
            const inviter = {
                id: 'inviter-id',
                email: 'inviter@example.com',
                referrals: 0,
                referralCode: 'inviter-referral-code',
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

            const invitee = {
                id: 'invitee-id',
                email: 'invitee@example.com',
                referrals: 0,
                referralCode: 'new-referral-code',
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

            const token = 'valid-token';
            const referralLink = `${config.FRONTEND_URL}/register?ref=${invitee.referralCode}`;

            (TokenService.validateTokenWithEmail as jest.Mock).mockResolvedValueOnce({ email: invitee.email });
            mockUserRepository.findOneBy.mockResolvedValueOnce(null)
            mockUserRepository.findOneBy.mockResolvedValueOnce(inviter);
            (generateReferralCode as jest.Mock).mockReturnValueOnce(invitee.referralCode);
            mockUserRepository.create.mockReturnValueOnce(invitee);
            mockQueryRunner.manager.save.mockResolvedValueOnce(invitee);
            (ReferralService.createReferral as jest.Mock).mockResolvedValueOnce({ id: 'referral-id' });
            (mockRefferalQueue.addJob as jest.Mock).mockResolvedValueOnce(undefined);
            (mockEmailQueue.addStandardJob as jest.Mock).mockResolvedValueOnce(undefined);

            const result = await ReferralService.confirmInvite(token, inviter.referralCode);

            expect(TokenService.validateTokenWithEmail).toHaveBeenCalledWith(token, 'INVITE');
            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: invitee.email });
            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ referralCode: inviter.referralCode });
            expect(generateReferralCode).toHaveBeenCalled();
            expect(mockUserRepository.create).toHaveBeenCalledWith(expect.objectContaining({email: invitee.email,referralCode: invitee.referralCode,priority: expect.any(Number),confirmed: true }));
            expect(mockQueryRunner.manager.save).toHaveBeenCalledWith(invitee);
            expect(ReferralService.createReferral).toHaveBeenCalledWith(inviter, invitee, mockQueryRunner);
            expect(mockRefferalQueue.addJob).toHaveBeenCalledWith('referral-id');
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: invitee.email,
                templateId: config.SENDGRID.REFERRAL_EMAIL_TEMPLATE_ID,
                data: { referral_link: referralLink },
            });
            expect(result).toEqual({ message: 'Invite confirmed successfully and invitee registered' });
        });

        it('should throw an error when invitee is already registered', async () => {
            const existingInvitee = {
                id: 'existing-user-id',
                email: 'existinguser@example.com',
                referrals: 0,
                referralCode: 'existing-referral-code',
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

            const token = 'valid-token';

            (TokenService.validateTokenWithEmail as jest.Mock).mockResolvedValueOnce({ email: existingInvitee.email });
            mockUserRepository.findOneBy.mockResolvedValueOnce(existingInvitee);

            await expect(ReferralService.confirmInvite(token, 'inviter-referral-code')).rejects.toThrow(UserAlreadyExistsError);

            expect(TokenService.validateTokenWithEmail).toHaveBeenCalledWith(token, 'INVITE');
            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: existingInvitee.email });
            expect(mockUserRepository.findOneBy).not.toHaveBeenCalledWith({ referralCode: expect.any(String) });
            expect(generateReferralCode).not.toHaveBeenCalled();
            expect(mockUserRepository.create).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
            expect(ReferralService.createReferral).not.toHaveBeenCalled();
            expect(mockRefferalQueue.addJob).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should throw an error when the referral code is invalid', async () => {
            const token = 'valid-token';
            const invitee = {
                id: 'invitee-id',
                email: 'invitee@example.com',
                referrals: 0,
                referralCode: 'new-referral-code',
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

            (TokenService.validateTokenWithEmail as jest.Mock).mockResolvedValueOnce({ email: invitee.email });
            mockUserRepository.findOneBy.mockResolvedValueOnce(null);
            mockUserRepository.findOneBy.mockResolvedValueOnce(null);

            await expect(ReferralService.confirmInvite(token, 'invalid-referral-code')).rejects.toThrow(ReferralCodeInvalidError);

            expect(TokenService.validateTokenWithEmail).toHaveBeenCalledWith(token, 'INVITE');
            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: invitee.email });
            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ referralCode: 'invalid-referral-code' });
            expect(generateReferralCode).not.toHaveBeenCalled();
            expect(mockUserRepository.create).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
            expect(ReferralService.createReferral).not.toHaveBeenCalled();
            expect(mockRefferalQueue.addJob).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const token = 'valid-token';
            const invitee = {
                id: 'invitee-id',
                email: 'invitee@example.com',
                referrals: 0,
                referralCode: 'new-referral-code',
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
            (TokenService.validateTokenWithEmail as jest.Mock).mockResolvedValueOnce({ email: invitee.email });
            mockUserRepository.findOneBy.mockRejectedValueOnce('Unknown error');

            await expect(ReferralService.confirmInvite(token, 'inviter-referral-code')).rejects.toThrow('Failed to confirm invite');

            expect(TokenService.validateTokenWithEmail).toHaveBeenCalledWith(token, 'INVITE');
            expect(mockUserRepository.findOneBy).toHaveBeenCalledWith({ email: invitee.email });
            expect(generateReferralCode).not.toHaveBeenCalled();
            expect(mockUserRepository.create).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
            expect(ReferralService.createReferral).not.toHaveBeenCalled();
            expect(mockRefferalQueue.addJob).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });
    });

    describe('createReferral', () => {
        it('should successfully create a referral for a new user', async () => {
            const referrer = { 
                id: 'referrer-id', 
                email: 'referrer@example.com', 
                referrals: 0, 
                referralCode: 'valid-referrer-code', 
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

            const referred = { 
                id: 'new-user-id', 
                email: 'newuser@example.com', 
                referrals: 0, 
                referralCode: 'new-user-referral-code', 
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
 
            const referral = { 
                id: 'referral-id', 
                referrer, 
                referred, 
                createdAt: new Date() 
            };

            mockReferralRepository.findOneBy.mockResolvedValueOnce(null);
            mockReferralRepository.create.mockReturnValueOnce(referral);
            mockQueryRunner.manager.save.mockResolvedValueOnce(referral);

            const result = await ReferralService.createReferral(referrer, referred, mockQueryRunner);

            expect(mockReferralRepository.findOneBy).toHaveBeenCalledWith({ referred: { id: referred.id } });
            expect(mockReferralRepository.create).toHaveBeenCalledWith({ referrer, referred });
            expect(mockQueryRunner.manager.save).toHaveBeenCalledWith(referral);
            expect(referrer.referrals).toBe(1);
            expect(mockQueryRunner.manager.save).toHaveBeenCalledWith(referrer);
            expect(result).toEqual(referral);
        });

        it('should throw an error when referred user already has an existing referral', async () => {
            const referrer = { 
                id: 'referrer-id',
                email: 'referrer@example.com',
                referrals: 0,
                referralCode: 'valid-referrer-code',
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

            const referred = { 
                id: 'existing-user-id',
                email: 'existinguser@example.com',
                referrals: 0,
                referralCode: 'existing-user-referral-code',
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

            const existingReferral = { 
                id: 'referral-id', 
                referrer, 
                referred, 
                createdAt: new Date() 
            };

            mockReferralRepository.findOneBy.mockResolvedValueOnce(existingReferral);

            await expect(ReferralService.createReferral(referrer, referred, mockQueryRunner)).rejects.toThrow(ReferralAlreadyExistsError);

            expect(mockReferralRepository.findOneBy).toHaveBeenCalledWith({ referred: { id: referred.id } });
            expect(mockReferralRepository.create).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const referrer = { 
                id: 'referrer-id',
                email: 'referrer@example.com',
                referrals: 0,
                referralCode: 'valid-referrer-code',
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

            const referred = { 
                id: 'new-user-id',
                email: 'newuser@example.com',
                referrals: 0,
                referralCode: 'new-user-referral-code',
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

            mockReferralRepository.findOneBy.mockRejectedValueOnce('Unknown error');

            await expect(ReferralService.createReferral(referrer, referred, mockQueryRunner)).rejects.toThrow(Error);

            expect(mockReferralRepository.findOneBy).toHaveBeenCalledWith({ referred: { id: referred.id } });
            expect(mockReferralRepository.create).not.toHaveBeenCalled();
            expect(mockQueryRunner.manager.save).not.toHaveBeenCalled();
        });
    });

    describe('updateReferralStatus', () => {
        it('should successfully update priority and send an email for a milestone', async () => {
            const referrer = {
                id: 'referrer-id',
                email: 'referrer@example.com',
                referrals: 5,
                referralCode: 'referrer-referral-code',
                joinedAt: new Date('2023-01-01'),
                priority: 0,
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now() - 86400000, // 24 hours ago
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const referred = { 
                id: 'new-user-id',
                email: 'newuser@example.com',
                referrals: 0,
                referralCode: 'new-user-referral-code',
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

            const referral = {
                id: 'referral-id',
                referrer,
                referred,
                createdAt: new Date(),
            };

            const updatedPriority = referrer.joinedAt.getTime() - (referrer.referrals * 86400000 * 30);

            mockQueryRunner.manager.save.mockResolvedValueOnce(referrer);

            const waitlistPosition = { email: referrer.email, position: 1, progress: 5 };

            (WaitlistService.getWaitlistPositionAndReferralsByEmail as jest.Mock).mockResolvedValueOnce(waitlistPosition);
            await ReferralService.updateReferralStatus(referral, mockQueryRunner);

            expect(mockQueryRunner.manager.save).toHaveBeenCalledWith(expect.objectContaining({
                priority: updatedPriority,
                lastMilestone: 5,
                lastProgressEmailSent: expect.any(Number),
            }));
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: referrer.email,
                templateId: config.SENDGRID.REFERRAL_PROGRESS_EMAIL_TEMPLATE_ID,
                data: expect.objectContaining({ position: 1, referral_link: `${config.FRONTEND_URL}/register?ref=${referrer.referralCode}` }),
            });
        });

        it('should successfully update priority and send an email for the 24-hour interval', async () => {
            const referrer = {
                id: 'referrer-id',
                email: 'referrer@example.com',
                referrals: 3,
                referralCode: 'referrer-referral-code',
                joinedAt: new Date('2023-01-01'),
                priority: 0,
                version: 1,
                confirmed: true,
                lastMilestone: 5, // Last milestone already achieved
                lastProgressEmailSent: Date.now() - 86400000, // 24 hours ago
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const referred = { 
                id: 'new-user-id',
                email: 'newuser@example.com',
                referrals: 0,
                referralCode: 'new-user-referral-code',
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

            const referral = {
                id: 'referral-id',
                referrer,
                referred,
                createdAt: new Date(),
            };

            const updatedPriority = referrer.joinedAt.getTime() - (referrer.referrals * 86400000 * 30);

            mockQueryRunner.manager.save.mockResolvedValueOnce(referrer);

            const waitlistPosition = { email: referrer.email, position: 1, progress: 3 };

            (WaitlistService.getWaitlistPositionAndReferralsByEmail as jest.Mock).mockResolvedValueOnce(waitlistPosition);
            await ReferralService.updateReferralStatus(referral, mockQueryRunner);

            expect(mockQueryRunner.manager.save).toHaveBeenCalledWith(expect.objectContaining({
                priority: updatedPriority,
                lastMilestone: 5, // Milestone remains unchanged
                lastProgressEmailSent: expect.any(Number),
            }));
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: referrer.email,
                templateId: config.SENDGRID.REFERRAL_PROGRESS_EMAIL_TEMPLATE_ID,
                data: expect.objectContaining({ position: 1, referral_link: `${config.FRONTEND_URL}/register?ref=${referrer.referralCode}` }),
            });
        });

        it('should update priority but not send an email when no milestone is hit and less than 24 hours have passed', async () => {
            const referrer = {
                id: 'referrer-id',
                email: 'referrer@example.com',
                referrals: 2,
                referralCode: 'referrer-referral-code',
                joinedAt: new Date('2023-01-01'),
                version: 1,
                priority: 0,
                confirmed: true,
                lastMilestone: 5, // Last milestone already achieved
                lastProgressEmailSent: Date.now() - 10000, // 10 seconds ago
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const referred = { 
                id: 'new-user-id',
                email: 'newuser@example.com',
                referrals: 0,
                referralCode: 'new-user-referral-code',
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

            const referral = {
                id: 'referral-id',
                referrer,
                referred,
                createdAt: new Date(),
            };

            const updatedPriority = referrer.joinedAt.getTime() - (referrer.referrals * 86400000 * 30);

            await ReferralService.updateReferralStatus(referral, mockQueryRunner);

            expect(mockQueryRunner.manager.save).toHaveBeenCalledWith(expect.objectContaining({
                priority: updatedPriority,
                lastMilestone: 5,
                lastProgressEmailSent: referrer.lastProgressEmailSent, // No update to email timestamp
            }));
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
            const referrer = {
                id: 'referrer-id',
                email: 'referrer@example.com',
                referrals: 5,
                referralCode: 'referrer-referral-code',
                joinedAt: new Date('2023-01-01'),
                priority: 0,
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now() - 86400000, // 24 hours ago
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const referred = { 
                id: 'new-user-id',
                email: 'newuser@example.com',
                referrals: 0,
                referralCode: 'new-user-referral-code',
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

            const referral = {
                id: 'referral-id',
                referrer,
                referred,
                createdAt: new Date(),
            };

            mockQueryRunner.manager.save.mockRejectedValueOnce('Uknown error');

            await expect(ReferralService.updateReferralStatus(referral, mockQueryRunner)).rejects.toThrow('Failed to update referral status.');

            expect(mockQueryRunner.manager.save).toHaveBeenCalledWith(referrer);
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled(); // Email is not sent if there's an error
        });
    });
});
