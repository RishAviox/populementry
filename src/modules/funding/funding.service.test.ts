import { Repository, LessThan } from 'typeorm';
import { Request } from 'express';

import { AppDataSource } from '../../lib/db';
import { FundingService } from './funding.service';
import { FundingTierService } from './funding-tiers.service';
import { FundingLedgerService } from './funding-ledger.service';
import { FundingTransaction } from '../../shared/transactions/funding-transaction.model';
import { User } from '../user/user.model';
import { FundingLedgerEntry } from './funding-ledger-entry.model';
import { FundingTier } from '../../enums/funding/funding-tier.enum';
import { TransactionStatus } from '../../enums/funding/transaction-status.enum';
import { FUNDING_TIERS } from './funding-tiers';
import { EmailQueue } from '../../jobs/email.queue';
import { maskEmail } from '../../common/utils/mask-email';
import { InvalidFundingAmountError, PayPaylOrderIdError, UserNotFoundError } from '../../common/errors';
import { StripePaymentProvider } from '../../integrations/stripe-payment-provider';
import { PayPalPaymentProvider } from '../../integrations/paypal-payment-provider';

jest.mock('../../lib/db');
jest.mock('../../jobs/email.queue');
jest.mock('./funding-tiers.service');
jest.mock('./funding-ledger.service', () => ({
    FundingLedgerService: {
        calculateTotalFunded: jest.fn(),
        getLedgerForUser: jest.fn(),
        recordEntry: jest.fn(),
    }
}));
jest.mock('../../integrations/stripe-payment-provider', () => ({
    StripePaymentProvider: {
        startFunding: jest.fn(),
        handleWebhook: jest.fn(),
        refundTransaction: jest.fn(),
    },
}));
jest.mock('../../integrations/paypal-payment-provider', () => ({
    PayPalPaymentProvider: {
        startFunding: jest.fn(),
        handleWebhook: jest.fn(),
        captureOrder: jest.fn(),
        refundTransaction: jest.fn(),
    },
}));

describe('FundingService', () => {
    const mockFundingTransactionRepository = {
        create: jest.fn(),
        save: jest.fn(),
        find: jest.fn(),
        findOneBy: jest.fn(),
        findAndCount: jest.fn(),
    } as unknown as jest.Mocked<Repository<FundingTransaction>>;

    const mockQueryBuilder: any = {
        leftJoinAndSelect: jest.fn(),
        orderBy: jest.fn(),
        take: jest.fn(),
        skip: jest.fn(),
        andWhere: jest.fn(),
        getMany: jest.fn().mockResolvedValue([]),
    };

    const mockFundingLedgerRepository = {
        create: jest.fn(),
        save: jest.fn(),
        find: jest.fn(),
        findOneBy: jest.fn(),
        findAndCount: jest.fn(),
        createQueryBuilder: jest.fn(() => mockQueryBuilder),
    } as unknown as jest.Mocked<Repository<any>>;

    const mockUserRepository = {
        findOneBy: jest.fn(),
        findOneByOrFail: jest.fn(),
        update: jest.fn(),
        save: jest.fn(),
    } as unknown as jest.Mocked<Repository<User>>;

    const mockEmailQueue = {
        addStandardJob: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<EmailQueue>;


    beforeEach(() => {
        jest.clearAllMocks();
        jest.resetAllMocks();

        (AppDataSource.getRepository as jest.Mock).mockImplementation((model) => {
            if (model === FundingTransaction) return mockFundingTransactionRepository;
            if (model === User) return mockUserRepository;
            if (model === FundingLedgerEntry) return mockFundingLedgerRepository;
        });

        (EmailQueue.getInstance as jest.Mock).mockReturnValue(mockEmailQueue);

        mockQueryBuilder.leftJoinAndSelect.mockReturnValue(mockQueryBuilder);
        mockQueryBuilder.orderBy.mockReturnValue(mockQueryBuilder);
        mockQueryBuilder.take.mockReturnValue(mockQueryBuilder);
        mockQueryBuilder.skip.mockReturnValue(mockQueryBuilder);
        mockQueryBuilder.andWhere.mockReturnValue(mockQueryBuilder);

        mockFundingLedgerRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);
    });

    afterAll(() => {
        jest.restoreAllMocks();
    });

    describe('startFunding', () => {
        it('should throw InvalidFundingAmountError if amount is less than 1000', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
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

            const identity = {
                id: 'user-id',
                email: 'newuser@example.com',
                fundingTier: null,
            };

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);

            await expect(FundingService.startFunding(identity.id, -1, 'stripe')).rejects.toThrow('Amount must be positive');

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(User);
            expect(mockUserRepository.findOneByOrFail).toHaveBeenCalledWith({ id: identity.id });
            expect(StripePaymentProvider.startFunding).not.toHaveBeenCalled();
            expect(PayPalPaymentProvider.startFunding).not.toHaveBeenCalled();
        });

        it('should throw UserNotFoundError if user cannot be found', async () => {
            const identity = {
                id: 'user-id',
                email: 'newuser@example.com',
                fundingTier: null,
            };

            mockUserRepository.findOneByOrFail.mockRejectedValue(new UserNotFoundError('User not found'));

            await expect(FundingService.startFunding(identity.id, 1500, 'stripe')).rejects.toThrow(UserNotFoundError);

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(User);
            expect(mockUserRepository.findOneByOrFail).toHaveBeenCalledWith({ id: identity.id });
            expect(StripePaymentProvider.startFunding).not.toHaveBeenCalled();
            expect(PayPalPaymentProvider.startFunding).not.toHaveBeenCalled();
        });

        it('should delegate to StripePaymentProvider for method = "stripe"', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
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

            const identity = {
                id: 'user-id',
                email: 'newuser@example.com',
                fundingTier: null,
            };

            const providerResponse = { clientSecret: 'cs_test_123' };

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (StripePaymentProvider.startFunding as jest.Mock).mockResolvedValue(providerResponse);

            const result = await FundingService.startFunding(identity.id, 2500, 'stripe');

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(User);
            expect(mockUserRepository.findOneByOrFail).toHaveBeenCalledWith({ id: user.id });
            expect(StripePaymentProvider.startFunding).toHaveBeenCalledWith(user, 2500);
            expect(PayPalPaymentProvider.startFunding).not.toHaveBeenCalled();
            expect(result).toEqual(providerResponse);
        });

        it('should delegate to PayPalPaymentProvider for method = "paypal"', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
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

            const identity = {
                id: 'user-id',
                email: 'newuser@example.com',
                fundingTier: null,
            };

            const providerResponse = { approvalUrl: 'https://paypal.example.com/approve/abc' };

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (PayPalPaymentProvider.startFunding as jest.Mock).mockResolvedValue(providerResponse);

            const result = await FundingService.startFunding(identity.id, 3000, 'paypal');

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(User);
            expect(mockUserRepository.findOneByOrFail).toHaveBeenCalledWith({ id: identity.id });
            expect(PayPalPaymentProvider.startFunding).toHaveBeenCalledWith(user, 3000);
            expect(StripePaymentProvider.startFunding).not.toHaveBeenCalled();
            expect(result).toEqual(providerResponse);
        });

        it('should throw for unsupported payment methods', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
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

            const identity = {
                id: 'user-id',
                email: 'newuser@example.com',
                fundingTier: null,
            };

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);

            await expect(FundingService.startFunding(identity.id, 1500, 'cash' as any)).rejects.toThrow('Unsupported funding method: cash');

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(User);
            expect(mockUserRepository.findOneByOrFail).toHaveBeenCalledWith({ id: identity.id });
            expect(StripePaymentProvider.startFunding).not.toHaveBeenCalled();
            expect(PayPalPaymentProvider.startFunding).not.toHaveBeenCalled();
        });
    });

    describe('handleStripeWebhook', () => {
        it('should pass through to StripePaymentProvider.handleWebhook and return { received: true }', async () => {
            const req = { headers: {}, body: {} } as unknown as Request;
            (StripePaymentProvider.handleWebhook as jest.Mock).mockResolvedValue({ received: true });

            const result = await FundingService.handleStripeWebhook(req);

            expect(StripePaymentProvider.handleWebhook).toHaveBeenCalledWith(req);
            expect(result).toEqual({ received: true });
        });
    });

    describe('handlePayPalWebhook', () => {
        it('should pass through to PayPalPaymentProvider.handleWebhook and return { received: true }', async () => {
            const req = { headers: {}, body: {} } as unknown as Request;
            (PayPalPaymentProvider.handleWebhook as jest.Mock).mockResolvedValue({ received: true });

            const result = await FundingService.handlePayPalWebhook(req);

            expect(PayPalPaymentProvider.handleWebhook).toHaveBeenCalledWith(req);
            expect(result).toEqual({ received: true });
        });
    });

    describe('capturePayPalOrder', () => {
        it('should call PayPalPaymentProvider.captureOrder with the provided orderId', async () => {
            (PayPalPaymentProvider.captureOrder as jest.Mock).mockResolvedValue(undefined);

            await FundingService.capturePayPalOrder('ORDER-123');

            expect(PayPalPaymentProvider.captureOrder).toHaveBeenCalledTimes(1);
            expect(PayPalPaymentProvider.captureOrder).toHaveBeenCalledWith('ORDER-123');
        });

        it('should throw OrderIdRequiredError when orderId is missing or empty (undefined)', async () => {
            await expect(FundingService.capturePayPalOrder(undefined as any)).rejects.toThrow('PayPal Order ID is required');
            expect(PayPalPaymentProvider.captureOrder).not.toHaveBeenCalled();
        });

        it('should throw an error when there is a problem capturing the order', async () => {
            (PayPalPaymentProvider.captureOrder as jest.Mock).mockRejectedValue(new Error('capture failed'));

            await expect(FundingService.capturePayPalOrder('ORDER-ERR')).rejects.toThrow('capture failed');

            expect(PayPalPaymentProvider.captureOrder).toHaveBeenCalledTimes(1);
            expect(PayPalPaymentProvider.captureOrder).toHaveBeenCalledWith('ORDER-ERR');
        });
    });

    describe('getFundingSummary', () => {
        it('should return funding summary for an existing user with tier info', async () => {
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
                funded: true,
                totalFundedCents: 7500,
                fundingTier: FundingTier.BUILDER,
                fundedAt: new Date(),
            };

            const tier = {
                name: FundingTier.BUILDER,
                thresholdCents: 5000,
                matchBonusCents: 5000,
                bonusFreeTrades: 100,
            };

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(tier);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(7500);
            (FundingLedgerService.getLedgerForUser as jest.Mock).mockResolvedValue([]);
            mockUserRepository.save.mockResolvedValue(user);

            const result = await FundingService.getFundingSummary(user.id);

            expect(result).toEqual({
                funded: true,
                totalFundedCents: 7500,
                accountTier: FundingTier.BUILDER,
                matchBonusCents: 5000,
                recentTransactions: [],
                fundedAt: user.fundedAt,
            });

            expect(mockUserRepository.findOneByOrFail).toHaveBeenCalledWith({ id: user.id });
            expect(FundingTierService.getTier).toHaveBeenCalledWith(7500);
            expect(FundingLedgerService.calculateTotalFunded).toHaveBeenCalledWith(user.id);
            expect(FundingLedgerService.getLedgerForUser).toHaveBeenCalledWith(user.id);
        });

        it('should return default tier info when user has no funding tier', async () => {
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
                funded: true,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(null);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(0);
            (FundingLedgerService.getLedgerForUser as jest.Mock).mockResolvedValue([]);
            mockUserRepository.save.mockResolvedValue(user);

            const result = await FundingService.getFundingSummary(user.id);

            expect(result).toEqual({
                funded: false,
                totalFundedCents: 0,
                accountTier: null,
                matchBonusCents: 0,
                recentTransactions: [],
                fundedAt: null,
            });
            
            expect(FundingTierService.getTier).toHaveBeenCalledWith(0);
        });

        it('should throw an error if the user is not found', async () => {

            mockUserRepository.findOneByOrFail.mockRejectedValue(new UserNotFoundError('User not found'));

            await expect(FundingService.getFundingSummary('nonexistent-id'))
                .rejects.toThrow(UserNotFoundError);

            expect(mockUserRepository.findOneByOrFail).toHaveBeenCalledWith({ id: 'nonexistent-id' });
        });

        it('should throw an error when an unknown error occurs', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
            };

            mockUserRepository.findOneByOrFail.mockRejectedValue(new Error('Unknown error'));

            await expect(FundingService.getFundingSummary(user.id)).rejects.toThrow('Unknown error');
        });
    });

    describe('getFundingTransactions', () => {
        it('should throw an error if page or limit is less than 1', async () => {
            await expect(FundingService.getFundingTransactions('user-id', 0, 5)).rejects.toThrow('Page and limit must be greater than zero');
            await expect(FundingService.getFundingTransactions('user-id', 1, 0)).rejects.toThrow('Page and limit must be greater than zero');
        });

        it('should return a paginated list of transactions with metadata', async () => {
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
                funded: true,
                totalFundedCents: 7500,
                fundingTier: FundingTier.BUILDER,
                fundedAt: new Date(),
            };

            const txns = [
                {
                    id: 'txn-2',
                    user: user,
                    amountCents: 2000,
                    currency: 'USD',
                    status: TransactionStatus.COMPLETED,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_456' },
                    createdAt: new Date('2025-01-02'),
                    updatedAt: new Date('2025-01-02'),
                },
                {
                    id: 'txn-1',
                    user: user,
                    amountCents: 1000,
                    currency: 'USD',
                    status: TransactionStatus.PENDING,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_123' },
                    createdAt: new Date('2025-01-01'),
                    updatedAt: new Date('2025-01-01'),
                },
            ];

            mockFundingLedgerRepository.findAndCount.mockResolvedValue([txns, 2]);

            const result = await FundingService.getFundingTransactions(user.id, 1, 2);

            expect(mockFundingLedgerRepository.findAndCount).toHaveBeenCalledWith({
                where: { userId: user.id },
                relations: ['sourceTransaction'],
                order: { createdAt: 'DESC' },
                skip: 0,
                take: 2,
            });

            expect(result).toEqual({
                items: txns,
                total: 2,
                page: 1,
                limit: 2,
                totalPages: 1,
            });
        });

        it('should return an empty array and pagination metadata if no transactions exist', async () => {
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
                funded: true,
                totalFundedCents: 7500,
                fundingTier: FundingTier.BUILDER,
                fundedAt: new Date(),
            };

            mockFundingLedgerRepository.findAndCount.mockResolvedValue([[], 0]);

            const result = await FundingService.getFundingTransactions(user.id, 1, 10);

            expect(result).toEqual({
                items: [],
                total: 0,
                page: 1,
                limit: 10,
                totalPages: 0,
            });
        });

        it('should use default pagination values if none are provided', async () => {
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
                funded: true,
                totalFundedCents: 7500,
                fundingTier: FundingTier.BUILDER,
                fundedAt: new Date(),
            };

            const txns = [
                {
                    id: 'txn-2',
                    user: user,
                    amountCents: 2000,
                    currency: 'USD',
                    status: TransactionStatus.COMPLETED,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_456' },
                    createdAt: new Date('2025-01-02'),
                    updatedAt: new Date('2025-01-02'),
                },
                {
                    id: 'txn-1',
                    user: user,
                    amountCents: 1000,
                    currency: 'USD',
                    status: TransactionStatus.PENDING,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_123' },
                    createdAt: new Date('2025-01-01'),
                    updatedAt: new Date('2025-01-01'),
                },
            ];

            mockFundingLedgerRepository.findAndCount.mockResolvedValue([txns, 1]);

            const result = await FundingService.getFundingTransactions(user.id);

            expect(mockFundingLedgerRepository.findAndCount).toHaveBeenCalledWith({
                where: { userId: user.id },
                relations: ['sourceTransaction'],
                order: { createdAt: 'DESC' },
                skip: 0,
                take: 10,
            });

            expect(result.limit).toBe(10);
        });

        it('should throw an error when an unknown error occurs', async () => {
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
                funded: true,
                totalFundedCents: 7500,
                fundingTier: FundingTier.BUILDER,
                fundedAt: new Date(),
            };

            mockFundingLedgerRepository.findAndCount.mockRejectedValueOnce(new Error('Unknown error'));

            await expect(FundingService.getFundingTransactions(user.id, 1, 10)).rejects.toThrow('Unknown error');
        });
    });

    describe('getAllFundingActivity', () => {
        it('should throw an error if limit is less than 1', async () => {
            await expect(FundingService.getAllFundingActivity(0)).rejects.toThrow('Limit must be greater than zero');
        });

        it('should return a list of funding activities', async () => {
            const mockActivities = [
                {
                    id: 'ledger-1',
                    amountCents: 1500,
                    createdAt: new Date(),
                    user: { firstName: 'John' },
                    fundingTierAtTime: 'builder'
                }
            ];

            mockQueryBuilder.getMany.mockResolvedValue(mockActivities);

            const result = await FundingService.getAllFundingActivity(10);

            expect(mockFundingLedgerRepository.createQueryBuilder).toHaveBeenCalledWith('entry');
            expect(mockQueryBuilder.leftJoinAndSelect).toHaveBeenCalledWith('entry.user', 'user');
            expect(mockQueryBuilder.orderBy).toHaveBeenCalledWith('entry.createdAt', 'DESC');
            expect(mockQueryBuilder.take).toHaveBeenCalledWith(10);
            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('entry.type = :type', { type: 'FUND' });

            // Note: implementation returns { activities: [...] } but maps user object.
            // Let's expect the structure returned by implementation.
            expect(result).toHaveProperty('activities');
            expect(result.activities).toHaveLength(1);
            expect(result.activities[0].amountCents).toBe(1500);
        });

        it('should filter by userId if provided', async () => {
            const userId = 'user-123';
            const mockActivities = [
                {
                    id: 'ledger-1',
                    amountCents: 1500,
                    createdAt: new Date(),
                    user: { firstName: 'John' },
                    fundingTierAtTime: 'builder',
                    userId: userId
                }
            ];
            mockQueryBuilder.getMany.mockResolvedValue(mockActivities);

            await FundingService.getAllFundingActivity(10, undefined, userId);

            expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('entry.userId = :userId', { userId });
        });

        it('should throw generic error if query fails', async () => {
            mockQueryBuilder.getMany.mockRejectedValue(new Error('DB Error'));

            await expect(FundingService.getAllFundingActivity(10)).rejects.toThrow('DB Error');
        });
    });

    describe('getFundingTiers', () => {
        it('should return a list of funding tiers', async () => {
            (FundingTierService.getAllTiers as jest.Mock).mockReturnValue(FUNDING_TIERS);

            const result = await FundingService.getFundingTiers();

            expect(result).toEqual(FUNDING_TIERS);
            expect(FundingTierService.getAllTiers).toHaveBeenCalled();
        });
    });

    describe('refundFullBalance', () => {
        const mockStripePaymentProvider = require('../../integrations/stripe-payment-provider').StripePaymentProvider;
        const mockPayPalPaymentProvider = require('../../integrations/paypal-payment-provider').PayPalPaymentProvider;

        beforeEach(() => {
            jest.clearAllMocks();
        });

        it('should return message if no refundable transactions found', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'code',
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
            };

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            mockFundingTransactionRepository.find.mockResolvedValue([]);

            const result = await FundingService.refundFullBalance(user.id);

            expect(result).toEqual({ message: 'No refundable transactions found' });
            expect(mockFundingTransactionRepository.find).toHaveBeenCalledWith({
                where: { user: { id: user.id }, status: TransactionStatus.COMPLETED }
            });
        });

        it('should refund all transactions, remove bonuses, and recalculate total from ledger', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'code',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: true,
                totalFundedCents: 55000,
                fundingTier: FundingTier.BUILDER,
                fundedAt: new Date(),
                matchBonusTier: FundingTier.BUILDER,
            };

            const transactions = [
                {
                    id: 'tx-1',
                    user,
                    amountCents: 50000,
                    currency: 'USD',
                    status: TransactionStatus.COMPLETED,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_123' },
                    createdAt: new Date(),
                    updatedAt: new Date(),
                },
            ];

            const bonusEntries = [
                {
                    id: 'bonus-1',
                    userId: user.id,
                    type: 'BONUS',
                    amountCents: 5000,
                    fundingTierAtTime: FundingTier.BUILDER,
                    createdAt: new Date(),
                },
            ];

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            mockFundingTransactionRepository.find.mockResolvedValue(transactions);
            mockStripePaymentProvider.refundTransaction.mockResolvedValue(undefined);
            mockFundingLedgerRepository.find.mockResolvedValue(bonusEntries);
            (FundingLedgerService.recordEntry as jest.Mock).mockResolvedValue({});
            (FundingLedgerService.calculateTotalFunded as jest.Mock)
                .mockResolvedValueOnce(0) // After refunds and bonus removal
                .mockResolvedValueOnce(0);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(null);
            mockUserRepository.save.mockResolvedValue(user);

            const result = await FundingService.refundFullBalance(user.id);

            expect(result).toEqual({
                message: 'Refund process completed',
                refundCount: 1,
                refundedAmountCents: 50000,
            });

            // Should call refundTransaction for each transaction
            expect(mockStripePaymentProvider.refundTransaction).toHaveBeenCalledWith(transactions[0]);

            // Should find and remove bonus entries
            expect(mockFundingLedgerRepository.find).toHaveBeenCalledWith({
                where: { userId: user.id, type: 'BONUS' }
            });

            // Should record ADJUSTMENT for each bonus entry
            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith({
                user,
                type: 'ADJUSTMENT',
                amountCents: -5000,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: {
                    reason: 'Removed bonus due to refund',
                    originalBonusEntryId: 'bonus-1'
                }
            });

            // Should recalculate total from ledger
            expect(FundingLedgerService.calculateTotalFunded).toHaveBeenCalledWith(user.id);

            // Should update user with recalculated values
            expect(mockUserRepository.save).toHaveBeenCalledWith(expect.objectContaining({
                totalFundedCents: 0,
                funded: false,
                fundingTier: null,
                fundedAt: null,
                matchBonusTier: null,
            }));
        });

        it('should skip already refunded transactions', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'code',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: true,
                totalFundedCents: 50000,
                fundingTier: FundingTier.BUILDER,
                fundedAt: new Date(),
            };

            const transactions = [
                {
                    id: 'tx-1',
                    user,
                    amountCents: 50000,
                    currency: 'USD',
                    status: TransactionStatus.REFUNDED, // Already refunded
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_123' },
                    createdAt: new Date(),
                    updatedAt: new Date(),
                },
            ];

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            mockFundingTransactionRepository.find.mockResolvedValue(transactions);
            mockFundingLedgerRepository.find.mockResolvedValue([]);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(0);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(null);
            mockUserRepository.save.mockResolvedValue(user);

            const result = await FundingService.refundFullBalance(user.id);

            // Should skip refunding already refunded transaction
            expect(mockStripePaymentProvider.refundTransaction).not.toHaveBeenCalled();
            expect(result.refundCount).toBe(0);
        });

        it('should handle PayPal transactions', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'code',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: true,
                totalFundedCents: 100000,
                fundingTier: FundingTier.INSIDER,
                fundedAt: new Date(),
            };

            const transactions = [
                {
                    id: 'tx-1',
                    user,
                    amountCents: 100000,
                    currency: 'USD',
                    status: TransactionStatus.COMPLETED,
                    method: 'paypal',
                    metadata: { orderId: 'order_123' },
                    createdAt: new Date(),
                    updatedAt: new Date(),
                },
            ];

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            mockFundingTransactionRepository.find.mockResolvedValue(transactions);
            mockPayPalPaymentProvider.refundTransaction.mockResolvedValue(undefined);
            mockFundingLedgerRepository.find.mockResolvedValue([]);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(0);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(null);
            mockUserRepository.save.mockResolvedValue(user);

            const result = await FundingService.refundFullBalance(user.id);

            expect(mockPayPalPaymentProvider.refundTransaction).toHaveBeenCalledWith(transactions[0]);
            expect(result.refundCount).toBe(1);
            expect(result.refundedAmountCents).toBe(100000);
        });

        it('should not manually record REFUND entries (webhooks handle it)', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'code',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: true,
                totalFundedCents: 10000,
                fundingTier: FundingTier.MOVER,
                fundedAt: new Date(),
            };

            const transactions = [
                {
                    id: 'tx-1',
                    user,
                    amountCents: 10000,
                    currency: 'USD',
                    status: TransactionStatus.COMPLETED,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_123' },
                    createdAt: new Date(),
                    updatedAt: new Date(),
                },
            ];

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            mockFundingTransactionRepository.find.mockResolvedValue(transactions);
            mockStripePaymentProvider.refundTransaction.mockResolvedValue(undefined);
            mockFundingLedgerRepository.find.mockResolvedValue([]);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(0);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(null);
            mockUserRepository.save.mockResolvedValue(user);

            await FundingService.refundFullBalance(user.id);

            // Should NOT manually record REFUND entries - webhooks handle it
            const refundCalls = (FundingLedgerService.recordEntry as jest.Mock).mock.calls.filter(
                call => call[0].type === 'REFUND'
            );
            expect(refundCalls.length).toBe(0);
        });

        it('should handle errors gracefully and continue with other transactions', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'code',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: true,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: true,
                totalFundedCents: 15000,
                fundingTier: FundingTier.MOVER,
                fundedAt: new Date(),
            };

            const transactions = [
                {
                    id: 'tx-1',
                    user,
                    amountCents: 10000,
                    currency: 'USD',
                    status: TransactionStatus.COMPLETED,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_123' },
                    createdAt: new Date(),
                    updatedAt: new Date(),
                },
                {
                    id: 'tx-2',
                    user,
                    amountCents: 5000,
                    currency: 'USD',
                    status: TransactionStatus.COMPLETED,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_456' },
                    createdAt: new Date(),
                    updatedAt: new Date(),
                },
            ];

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            mockFundingTransactionRepository.find.mockResolvedValue(transactions);
            mockStripePaymentProvider.refundTransaction
                .mockRejectedValueOnce(new Error('Refund failed'))
                .mockResolvedValueOnce(undefined);
            mockFundingLedgerRepository.find.mockResolvedValue([]);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(0);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(null);
            mockUserRepository.save.mockResolvedValue(user);

            const result = await FundingService.refundFullBalance(user.id);

            // Should continue processing even if one fails
            expect(mockStripePaymentProvider.refundTransaction).toHaveBeenCalledTimes(2);
            expect(result.refundCount).toBe(1); // Only successful refunds counted
            expect(result.refundedAmountCents).toBe(5000);
        });
    });
});
