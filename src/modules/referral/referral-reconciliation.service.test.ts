import { Repository } from 'typeorm';

import { AppDataSource } from '../../lib/db';
import { User } from '../user/user.model';
import { ReferralReconciliationService } from './referral-reconciliation.service';
import { WaitlistService } from '../waitlist/waitlist.service';
import { ReferralTierService } from './referral-tiers.service';
import { EmailQueue } from '../../jobs/email.queue';
import config from '../../config/config';

jest.mock('../../lib/db');
jest.mock('../waitlist/waitlist.service');
jest.mock('./referral-tiers.service');
jest.mock('../../jobs/email.queue');

describe('ReferralReconciliationService', () => {
    const mockUserRepository = {
        find: jest.fn(),
        save: jest.fn(),
    } as unknown as jest.Mocked<Repository<User>>;

    const mockEmailQueue = {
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

    describe('reconcileReferralTiers', () => {
        it('should upgrade user to a higher referral tier and save the changes', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'abc123',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
                matchBonusTier: null,
                lastReferralTier: 'Top 1,000',
                lastReferralTierChange: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
            };

            const newTier = {
                name: 'Top 200',
                maxPosition: 200,
                type: 'Trades',
                amount: Infinity,
                duration: 1,
                description: 'Unlimited free trades for 1 year.',
            };

            const waitlistPosition = {
                position: 150,
                referrals: 10,
            };

            mockUserRepository.find.mockResolvedValue([user]);
            (WaitlistService.getWaitlistPositionAndReferralsByReferralCode as jest.Mock).mockResolvedValue(waitlistPosition);
            (ReferralTierService.getTierByPosition as jest.Mock).mockReturnValue(newTier);
            (ReferralTierService.compareTiers as jest.Mock).mockReturnValue(-1); // upgraded

            await ReferralReconciliationService.reconcileReferralTiers();

            expect(mockUserRepository.save).toHaveBeenCalledTimes(1);
            expect(mockUserRepository.save).toHaveBeenCalledWith(expect.objectContaining({
                id: 'user-id',
                lastReferralTier: 'Top 200',
                lastReferralTierChange: expect.any(Date),
            }));

            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should downgrade user to a lower referral tier, save changes, and send downgrade email if debounce window has passed', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'abc123',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
                matchBonusTier: null,
                lastReferralTier: 'Top 10',
                lastReferralTierChange: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
            };

            const newTier = {
                name: 'Top 100',
                maxPosition: 100,
                type: 'Trades',
                amount: Infinity,
                duration: null,
                description: 'Unlimited free trades forever.',
            };

            const waitlistPosition = {
                position: 50,
                referrals: 2,
            };

            mockUserRepository.find.mockResolvedValue([user]);
            (WaitlistService.getWaitlistPositionAndReferralsByReferralCode as jest.Mock).mockResolvedValue(waitlistPosition);
            (ReferralTierService.getTierByPosition as jest.Mock).mockReturnValue(newTier);
            (ReferralTierService.compareTiers as jest.Mock).mockReturnValue(1); // downgrade

            await ReferralReconciliationService.reconcileReferralTiers();

            expect(mockUserRepository.save).toHaveBeenCalledTimes(1);
            expect(mockUserRepository.save).toHaveBeenCalledWith(expect.objectContaining({
                id: 'user-id',
                lastReferralTier: 'Top 100',
                lastReferralTierChange: expect.any(Date),
            }));

            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledTimes(1);
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: 'user@example.com',
                templateId: config.SENDGRID.REFERRAL_DOWNGRADED_EMAIL_TEMPLATE_ID,
                data: {
                    new_tier: 'Top 100',
                    waitlist_link: `${config.FRONTEND_URL}/waitlist/dashboard`,
                },
            });
        });

        it('should downgrade user to a lower tier but not send downgrade email if debounce window has not passed', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'abc123',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
                matchBonusTier: null,
                lastReferralTier: 'Top 100',
                lastReferralTierChange: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2 hours ago
            };

            const waitlistPosition = {
                position: 500,
                referrals: 4,
            };

            const newTier = {
                name: 'Top 200',
                maxPosition: 200,
                type: 'Trades',
                amount: Infinity,
                duration: 1,
                description: 'Unlimited free trades for 1 year.',
            };

            mockUserRepository.find.mockResolvedValue([user]);
            (WaitlistService.getWaitlistPositionAndReferralsByReferralCode as jest.Mock).mockResolvedValue(waitlistPosition);
            (ReferralTierService.getTierByPosition as jest.Mock).mockReturnValue(newTier);
            (ReferralTierService.compareTiers as jest.Mock).mockReturnValue(1); // downgrade

            await ReferralReconciliationService.reconcileReferralTiers();

            expect(mockUserRepository.save).toHaveBeenCalledTimes(1);
            expect(mockUserRepository.save).toHaveBeenCalledWith(expect.objectContaining({
                id: 'user-id',
                lastReferralTier: 'Top 200',
                lastReferralTierChange: expect.any(Date),
            }));

            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should NOT update tier or send email if user is in the same tier', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'abc123',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
                matchBonusTier: null,
                lastReferralTier: 'Top 100',
                lastReferralTierChange: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
            };

            const waitlistPosition = {
                position: 75,
                referrals: 12,
            };

            const tier = {
                name: 'Top 100',
                maxPosition: 100,
                type: 'Trades',
                amount: Infinity,
                duration: null,
                description: 'Unlimited free trades forever.',
            };

            mockUserRepository.find.mockResolvedValue([user]);
            (WaitlistService.getWaitlistPositionAndReferralsByReferralCode as jest.Mock).mockResolvedValue(waitlistPosition);
            (ReferralTierService.getTierByPosition as jest.Mock).mockReturnValue(tier);

            await ReferralReconciliationService.reconcileReferralTiers();

            expect(mockUserRepository.save).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });
    });

    it('should handle errors gracefully and continue processing other users', async () => {
        const user = {
            id: 'user-id',
            email: 'user@example.com',
            referralCode: 'bad-code',
            referrals: 0,
            joinedAt: new Date(),
            priority: Date.now(),
            version: 1,
            confirmed: true,
            lastMilestone: 0,
            lastProgressEmailSent: Date.now(),
            funded: false,
            totalFundedCents: 0,
            fundingTier: null,
            fundedAt: null,
            matchBonusTier: null,
            lastReferralTier: 'Top 100',
            lastReferralTierChange: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        };
    
        mockUserRepository.find.mockResolvedValue([user]);
        (WaitlistService.getWaitlistPositionAndReferralsByReferralCode as jest.Mock).mockRejectedValue(new Error('Unexpected error'));
    
        await expect(ReferralReconciliationService.reconcileReferralTiers()).resolves.not.toThrow();
    
        expect(mockUserRepository.save).not.toHaveBeenCalled();
        expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
    });

    it('should not throw an error if no users are found', async () => {
        mockUserRepository.find.mockResolvedValue([]);

        await expect(ReferralReconciliationService.reconcileReferralTiers()).resolves.not.toThrow();

        expect(mockUserRepository.save).not.toHaveBeenCalled();
    });
});
