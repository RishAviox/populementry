import { UpdateResult } from 'typeorm';

import { AppDataSource } from '../lib/db';
import { User } from '../modules/user/user.model';
import { PayPalPaymentProvider } from './paypal-payment-provider';
import { PayPalClient } from './paypal-client';
import { TransactionsService } from '../shared/transactions/transactions.service';
import { TransactionStatus } from '../enums/funding/transaction-status.enum';
import { FundingLedgerService } from '../modules/funding/funding-ledger.service';
import { FundingTierService } from '../modules/funding/funding-tiers.service';
import { FundingTier } from '../enums/funding/funding-tier.enum';
import { EmailQueue } from '../jobs/email.queue';
import config from '../config/config';
import logger from '../common/logger';

jest.mock('../lib/db');
jest.mock('./paypal-client');
jest.mock('../shared/transactions/transactions.service');
jest.mock('../jobs/email.queue');
jest.mock('../modules/funding/funding-ledger.service');
jest.mock('../modules/funding/funding-tiers.service');
jest.mock('../common/logger', () => ({
    __esModule: true,
    default: {
        info: jest.fn(),
        error: jest.fn((msg, err) => console.log('DEBUG: Logger Error:', msg, err)),
        warn: jest.fn(),
    },
}));

describe('PayPalPaymentProvider', () => {

    let mockUserRepository: jest.Mocked<import('typeorm').Repository<User>>;
    let mockEmailQueue: jest.Mocked<EmailQueue>;
    let mockEntityManager: any;

    beforeEach(() => {
        jest.clearAllMocks();
        // jest.resetAllMocks(); // Not needed since we recreate mocks

        mockUserRepository = {
            update: jest.fn(),
            findOneByOrFail: jest.fn().mockResolvedValue({}),
            save: jest.fn((u) => Promise.resolve(u)),
        } as unknown as jest.Mocked<import('typeorm').Repository<User>>;

        mockEmailQueue = {
            addStandardJob: jest.fn(),
        } as unknown as jest.Mocked<EmailQueue>;

        mockEntityManager = {
            getRepository: jest.fn((model) => {
                if (model === User || (model as any).name === 'User') return mockUserRepository;
                return {
                    create: jest.fn(),
                    save: jest.fn(),
                    findOne: jest.fn(),
                };
            }),
            save: jest.fn(),
            update: jest.fn(),
        };

        (AppDataSource.getRepository as jest.Mock).mockImplementation((model) => {
            if (model === User) return mockUserRepository;
        });

        (FundingLedgerService.getLedgerForUser as jest.Mock).mockResolvedValue([]);
        (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(0);

        // Mock Transaction
        (AppDataSource as any).manager = {
            transaction: jest.fn(async (cb) => {
                return await cb(mockEntityManager);
            }),
        };

        (EmailQueue.getInstance as jest.Mock).mockReturnValue(mockEmailQueue);
        jest.useFakeTimers().setSystemTime(new Date('2025-01-01T12:00:00.000Z'));
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    afterAll(() => {
        jest.restoreAllMocks();
    });

    describe('startFunding', () => {
        it('should create a PayPal order, persist a pending transaction, queue email, and return an approval URL', async () => {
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

            (PayPalClient.createOrder as jest.Mock).mockResolvedValue({
                orderId: 'ORDER-123',
                approvalUrl: 'https://paypal.test/checkoutnow?token=ORDER-123',
            });

            (TransactionsService.create as jest.Mock).mockResolvedValue({ id: 'tx_1' });

            (mockEmailQueue.addStandardJob as jest.Mock).mockResolvedValue(undefined);

            const result = await PayPalPaymentProvider.startFunding(user, 2599);

            expect(PayPalClient.createOrder).toHaveBeenCalledWith(2599);
            expect(TransactionsService.create).toHaveBeenCalledWith({
                user,
                amountCents: 2599,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
            });
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: user.email,
                templateId: config.SENDGRID.FUNDING_STARTED_EMAIL_TEMPLATE_ID,
                data: {
                    amount: '$25.99',
                    dashboard_link: `${config.FRONTEND_URL}/waitlist/dashboard`,
                },
            });
            expect(result).toEqual({ approvalUrl: 'https://paypal.test/checkoutnow?token=ORDER-123' });
        });

        it('should throw an error when there is a problem creating the order and not create a transaction or queue email', async () => {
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

            (PayPalClient.createOrder as jest.Mock).mockRejectedValue(new Error('paypal down'));

            await expect(PayPalPaymentProvider.startFunding(user, 1500)).rejects.toThrow('paypal down');

            expect(TransactionsService.create).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should throw an error when persisting the transaction fails', async () => {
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

            (PayPalClient.createOrder as jest.Mock).mockResolvedValue({
                orderId: 'ORDER-ERR2',
                approvalUrl: 'https://paypal/approve/ERR2',
            });

            (TransactionsService.create as jest.Mock).mockRejectedValue(new Error('Database error'));

            await expect(PayPalPaymentProvider.startFunding(user, 3000)).rejects.toThrow('Database error');

            expect(PayPalClient.createOrder).toHaveBeenCalledWith(3000);
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should throw an error when an unknown error occurs', async () => {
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

            jest.spyOn(PayPalClient, 'createOrder').mockRejectedValue('Unknown error');

            await expect(PayPalPaymentProvider.startFunding(user, 1000)).rejects.toThrow('Unexpected error starting PayPal funding');

            expect(TransactionsService.create).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });
    });

    describe('captureFunding', () => {
        it('should capture a pending order, marks transaction completed, updates user, records FUND + BONUS, saves bonus tier, and emails', async () => {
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

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 1000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (PayPalClient.captureOrder as jest.Mock).mockResolvedValue({ status: 'COMPLETED' });
            (TransactionsService.markCompleted as jest.Mock).mockResolvedValue({ ...txn, status: 'completed' });

            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(10000);
            (FundingTierService.getTier as jest.Mock).mockReturnValue({ name: FundingTier.BUILDER, matchBonusCents: 5000 });
            mockUserRepository.update.mockResolvedValue(undefined as any);

            const userAfterUpdate = { ...user, matchBonusTier: null } as any;

            mockUserRepository.findOneByOrFail.mockResolvedValue(userAfterUpdate);
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue(null);

            (FundingLedgerService.recordEntry as jest.Mock).mockResolvedValue(undefined);
            mockUserRepository.save.mockResolvedValue({ ...userAfterUpdate, matchBonusTier: FundingTier.BUILDER });
            (mockEmailQueue.addStandardJob as jest.Mock).mockResolvedValue(undefined);

            await PayPalPaymentProvider.captureOrder('ORDER-123');

            expect(TransactionsService.findByPayPalOrderId).toHaveBeenCalledWith('ORDER-123');
            expect(PayPalClient.captureOrder).toHaveBeenCalledWith('ORDER-123');
            expect(TransactionsService.markCompleted).toHaveBeenCalledWith(txn, expect.anything());

            expect(FundingLedgerService.calculateTotalFunded).toHaveBeenCalledWith(user.id, expect.anything());
            expect(FundingTierService.getTier).toHaveBeenCalledWith(10000);

            expect(mockUserRepository.update).toHaveBeenCalledWith(user.id, {
                funded: true,
                totalFundedCents: 10000,
                fundingTier: FundingTier.BUILDER,
                fundedAt: new Date('2025-01-01T12:00:00.000Z'),
            });

            expect(mockUserRepository.findOneByOrFail).toHaveBeenCalledWith({ id: user.id });

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user: expect.anything(),
                type: 'FUND',
                amountCents: txn.amountCents,
                sourceTransaction: expect.anything(),
                fundingTierAtTime: undefined,
                metadata: expect.anything(),
            }), expect.anything());

            expect(FundingTierService.getTierByName).not.toHaveBeenCalled();
            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user: expect.anything(),
                type: 'BONUS',
                amountCents: 5000,
                sourceTransaction: expect.anything(),
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.anything(),
            }), expect.anything());

            expect(mockUserRepository.save).toHaveBeenCalledWith({ ...userAfterUpdate, matchBonusTier: FundingTier.BUILDER });

            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: user.email,
                templateId: config.SENDGRID.FUNDING_COMPLETED_EMAIL_TEMPLATE_ID,
                data: {
                    amount: '$10.00',
                    dashboard_link: `${config.FRONTEND_URL}/waitlist/dashboard`,
                    funding_tier: FundingTier.BUILDER,
                },
            });
        });

        it('should return early without side-effects when transaction is not pending', async () => {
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

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 1000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            const nonPending = { ...txn, status: 'completed' };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(nonPending);

            await PayPalPaymentProvider.captureOrder('ORDER-999');

            expect(PayPalClient.captureOrder).not.toHaveBeenCalled();
            expect(TransactionsService.markCompleted).not.toHaveBeenCalled();
            expect(FundingLedgerService.calculateTotalFunded).not.toHaveBeenCalled();
            expect(mockUserRepository.update).not.toHaveBeenCalled();
            expect(mockUserRepository.findOneByOrFail).not.toHaveBeenCalled();
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should upgrade from a lower existing bonus tier: records ADJUSTMENT then BONUS and saves user', async () => {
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

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 1000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (PayPalClient.captureOrder as jest.Mock).mockResolvedValue({ status: 'COMPLETED' });
            (TransactionsService.markCompleted as jest.Mock).mockResolvedValue({ ...txn, status: 'completed' });

            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(20000);
            (FundingTierService.getTier as jest.Mock).mockReturnValue({ name: FundingTier.INSIDER, matchBonusCents: 10000 });
            mockUserRepository.update.mockResolvedValue(undefined as any);

            const userWithOldBonus = { ...user, matchBonusTier: FundingTier.BUILDER } as any;

            mockUserRepository.findOneByOrFail.mockResolvedValue(userWithOldBonus);
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue({ name: FundingTier.BUILDER, matchBonusCents: 5000 });

            (FundingLedgerService.recordEntry as jest.Mock).mockResolvedValue(undefined);
            mockUserRepository.save.mockResolvedValue({ ...userWithOldBonus, matchBonusTier: FundingTier.INSIDER });
            (mockEmailQueue.addStandardJob as jest.Mock).mockResolvedValue(undefined);

            await PayPalPaymentProvider.captureOrder('ORDER-456');

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith({
                user: userWithOldBonus,
                type: 'ADJUSTMENT',
                amountCents: -5000,
                sourceTransaction: txn,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: {
                    reason: 'Revoked previous bonus match',
                    originalTier: FundingTier.BUILDER,
                },
            }, expect.anything());

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith({
                user: userWithOldBonus,
                type: 'BONUS',
                amountCents: 10000,
                sourceTransaction: txn,
                fundingTierAtTime: FundingTier.INSIDER,
                metadata: {
                    reason: 'Granted new bonus match',
                    triggeredByFundingAmount: txn.amountCents,
                },
            }, expect.anything());

            expect(mockUserRepository.save).toHaveBeenCalledWith({ ...userWithOldBonus, matchBonusTier: FundingTier.INSIDER });
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalled();
        });

        it('shuold not upgrade when current bonus tier is equal or higher: no ADJUSTMENT, no BONUS, no save', async () => {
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

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 1000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (PayPalClient.captureOrder as jest.Mock).mockResolvedValue({ status: 'COMPLETED' });
            (TransactionsService.markCompleted as jest.Mock).mockResolvedValue({ ...txn, status: 'completed' });

            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(15000);
            (FundingTierService.getTier as jest.Mock).mockReturnValue({ name: FundingTier.BUILDER, matchBonusCents: 5000 });
            mockUserRepository.update.mockResolvedValue(undefined as any);

            const userWithEqualOrHigher = { ...user, matchBonusTier: FundingTier.BUILDER } as any;

            mockUserRepository.findOneByOrFail.mockResolvedValue(userWithEqualOrHigher);
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue({ name: FundingTier.BUILDER, matchBonusCents: 5000 });

            (FundingLedgerService.recordEntry as jest.Mock).mockResolvedValue(undefined);
            (mockEmailQueue.addStandardJob as jest.Mock).mockResolvedValue(undefined);

            await PayPalPaymentProvider.captureOrder('ORDER-777');

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({ type: 'FUND' }), expect.anything());
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'ADJUSTMENT' }));
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'BONUS' }));
            expect(mockUserRepository.save).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalled();
        });

        it('should propagate errors (e.g., capture failure) and stops further processing', async () => {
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

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 1000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (PayPalClient.captureOrder as jest.Mock).mockRejectedValue(new Error('capture failed'));

            await expect(PayPalPaymentProvider.captureOrder('ORDER-err')).rejects.toThrow('capture failed');

            expect(TransactionsService.markCompleted).not.toHaveBeenCalled();
            expect(FundingLedgerService.calculateTotalFunded).not.toHaveBeenCalled();
            expect(mockUserRepository.update).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });
    });

    describe('handleWebhook', () => {
        it('should COMPLETE a matching pending transaction and update user record', async () => {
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

            const event = {
                event_type: 'PAYMENT.CAPTURE.COMPLETED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                    payer: { email_address: user.email },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (TransactionsService.markCompleted as jest.Mock).mockResolvedValue(undefined);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(3000);
            (FundingTierService.getTier as jest.Mock).mockReturnValue({ name: FundingTier.BUILDER, matchBonusCents: 5000 });
            mockUserRepository.update.mockResolvedValue({
                affected: 1,
                raw: {},
                generatedMaps: []
            } as UpdateResult);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue(null);
            (FundingLedgerService.recordEntry as jest.Mock).mockResolvedValue(undefined);

            await PayPalPaymentProvider.handleWebhook(req);

            expect(TransactionsService.findByPayPalOrderId).toHaveBeenCalledWith('ORDER-123');
            expect(TransactionsService.markCompleted).toHaveBeenCalledWith(txn, expect.anything());

            expect(mockUserRepository.update).toHaveBeenCalledWith(user.id, expect.objectContaining({
                funded: true,
                totalFundedCents: 3000,
                fundingTier: FundingTier.BUILDER,
                fundedAt: expect.any(Date),
            }));

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user: expect.anything(),
                type: 'FUND',
                amountCents: 2500,
                sourceTransaction: txn,
                fundingTierAtTime: undefined,
                metadata: { orderId: 'ORDER-123' },
            }), expect.anything());

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'BONUS',
                amountCents: 5000,
                sourceTransaction: txn,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.objectContaining({
                    reason: 'Granted new bonus match',
                    triggeredByFundingAmount: 2500,
                }),
            }), expect.anything());
        });

        it('should send the funding confirmation email', async () => {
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

            const event = {
                event_type: 'PAYMENT.CAPTURE.COMPLETED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                    payer: { email_address: user.email },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (TransactionsService.markCompleted as jest.Mock).mockResolvedValue(undefined);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(3000);
            (FundingTierService.getTier as jest.Mock).mockReturnValue({ name: FundingTier.BUILDER, matchBonusCents: 5000 });
            mockUserRepository.update.mockResolvedValue({
                affected: 1,
                raw: {},
                generatedMaps: []
            } as UpdateResult);

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue(undefined);

            await PayPalPaymentProvider.handleWebhook(req);

            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledTimes(1);
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: user.email,
                templateId: config.SENDGRID.FUNDING_COMPLETED_EMAIL_TEMPLATE_ID,
                data: expect.objectContaining({
                    amount: '$25.00',
                    dashboard_link: expect.stringContaining('/waitlist/dashboard'),
                    funding_tier: FundingTier.BUILDER,
                }),
            });
        });

        it('should return early if no matching pending transaction is found', async () => {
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

            const event = {
                event_type: 'PAYMENT.CAPTURE.COMPLETED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                    payer: { email_address: user.email },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);

            const result = await PayPalPaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });
            expect(TransactionsService.markCompleted).not.toHaveBeenCalled();
            expect(mockUserRepository.update).not.toHaveBeenCalled();
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should grant BONUS for upgraded tier when no previous bonus exists', async () => {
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

            const event = {
                event_type: 'PAYMENT.CAPTURE.COMPLETED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                    payer: { email_address: user.email },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (TransactionsService.markCompleted as jest.Mock).mockResolvedValue(undefined);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(10000);
            (FundingTierService.getTier as jest.Mock).mockReturnValue({ name: FundingTier.BUILDER, matchBonusCents: 5000 });
            mockUserRepository.update.mockResolvedValue({
                affected: 1,
                raw: {},
                generatedMaps: []
            } as UpdateResult);

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue(null);

            await PayPalPaymentProvider.handleWebhook(req);

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user: expect.anything(),
                type: 'BONUS',
                amountCents: 5000,
                sourceTransaction: expect.anything(),
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.anything(),
            }), expect.anything());

            expect(mockUserRepository.save).toHaveBeenCalledWith(expect.objectContaining({
                matchBonusTier: FundingTier.BUILDER,
            }));
        });

        it('should revoke previous bonus and grant new one if upgraded to higher tier', async () => {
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
                fundingTier: FundingTier.STARTER,
                matchBonusTier: FundingTier.STARTER,
                fundedAt: new Date(),
            };

            const event = {
                event_type: 'PAYMENT.CAPTURE.COMPLETED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                    payer: { email_address: user.email },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 3000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (TransactionsService.markCompleted as jest.Mock).mockResolvedValue(undefined);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(8000);
            (FundingTierService.getTier as jest.Mock).mockReturnValue({ name: FundingTier.BUILDER, matchBonusCents: 5000 });
            mockUserRepository.update.mockResolvedValue({
                affected: 1,
                raw: {},
                generatedMaps: []
            } as UpdateResult);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(500); // Mock Starter tier amount
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue({ name: FundingTier.STARTER, matchBonusCents: 500 });

            await PayPalPaymentProvider.handleWebhook(req);

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user: expect.anything(),
                type: 'ADJUSTMENT',
                amountCents: -500,
                fundingTierAtTime: FundingTier.STARTER,
                metadata: expect.anything(),
            }), expect.anything());

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user: expect.anything(),
                type: 'BONUS',
                amountCents: 5000,
                fundingTierAtTime: FundingTier.BUILDER,
                sourceTransaction: expect.anything(),
                metadata: expect.anything(),
            }), expect.anything());

            expect(mockUserRepository.save).toHaveBeenCalledWith(expect.objectContaining({
                matchBonusTier: FundingTier.BUILDER,
            }));
        });

        it('should not apply bonus if tier does not change', async () => {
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
                matchBonusTier: FundingTier.BUILDER,
                fundedAt: new Date(),
            };

            const event = {
                event_type: 'PAYMENT.CAPTURE.COMPLETED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                    payer: { email_address: user.email },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 1000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (TransactionsService.markCompleted as jest.Mock).mockResolvedValue(undefined);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(6000);
            (FundingTierService.getTier as jest.Mock).mockReturnValue({ name: FundingTier.BUILDER, matchBonusCents: 5000 });
            mockUserRepository.update.mockResolvedValue({
                affected: 1,
                raw: {},
                generatedMaps: []
            } as UpdateResult);

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue({ name: FundingTier.BUILDER, matchBonusCents: 5000 });

            await PayPalPaymentProvider.handleWebhook(req);

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({ type: 'FUND' }), expect.anything());
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'ADJUSTMENT' }));
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'BONUS' }));
            expect(mockUserRepository.save).not.toHaveBeenCalled();
        });

        it('should not grant bonus when new tier has no match bonus', async () => {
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

            const event = {
                event_type: 'PAYMENT.CAPTURE.COMPLETED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                    payer: { email_address: user.email },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 2000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (TransactionsService.markCompleted as jest.Mock).mockResolvedValue(undefined);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(2000);
            (FundingTierService.getTier as jest.Mock).mockReturnValue({ name: FundingTier.STARTER, matchBonusCents: 0 });
            mockUserRepository.update.mockResolvedValue({
                affected: 1,
                raw: {},
                generatedMaps: []
            } as UpdateResult);

            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue(undefined);

            await PayPalPaymentProvider.handleWebhook(req);

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                type: 'FUND',
                amountCents: 2000,
            }), expect.anything());
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'BONUS' }));
            expect(mockUserRepository.save).not.toHaveBeenCalled();
        });

        it('should return { received: true } and stop further processing if saving the transaction fails', async () => {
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

            const event = {
                event_type: 'PAYMENT.CAPTURE.COMPLETED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                    payer: { email_address: user.email },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (TransactionsService.markCompleted as jest.Mock).mockRejectedValue('Unknown error');

            const result = await PayPalPaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });
            expect(FundingLedgerService.calculateTotalFunded).not.toHaveBeenCalled();
            expect(mockUserRepository.update).not.toHaveBeenCalled();
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should mark the transaction as FAILED and send a failure email', async () => {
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

            const event = {
                event_type: 'PAYMENT.CAPTURE.DENIED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 1500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (TransactionsService.markFailed as jest.Mock).mockResolvedValue(undefined);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);

            const result = await PayPalPaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });

            expect(TransactionsService.markFailed).toHaveBeenCalledWith(expect.objectContaining({ id: txn.id }), expect.anything());

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'ADJUSTMENT',
                amountCents: 0,
                sourceTransaction: txn,
                metadata: expect.objectContaining({
                    reason: 'Payment denied',
                    orderId: 'ORDER-123',
                }),
            }), expect.anything());

            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: 'user@example.com',
                templateId: config.SENDGRID.FUNDING_FAILED_EMAIL_TEMPLATE_ID,
                data: {
                    amount: '$15.00',
                    retry_link: expect.stringContaining('/waitlist/fund'),
                },
            });
        });

        it('should return early if the transaction is not pending', async () => {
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

            const event = {
                event_type: 'PAYMENT.CAPTURE.DENIED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 1500,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);

            const result = await PayPalPaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });
            expect(TransactionsService.markFailed).not.toHaveBeenCalled();
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should mark the transaction as REFUNDED, update the user, and send an email', async () => {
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

            const event = {
                event_type: 'PAYMENT.CAPTURE.REFUNDED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (TransactionsService.markRefunded as jest.Mock).mockResolvedValue(undefined);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(3000);
            (FundingTierService.getTier as jest.Mock).mockReturnValue({ name: FundingTier.MOVER, matchBonusCents: 1500 });
            mockUserRepository.update.mockResolvedValue({
                affected: 1,
                raw: {},
                generatedMaps: []
            } as UpdateResult);

            const result = await PayPalPaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });

            expect(TransactionsService.markRefunded).toHaveBeenCalledWith(expect.objectContaining({ id: txn.id }), expect.anything());

            expect(mockUserRepository.update).toHaveBeenCalledWith(user.id, expect.objectContaining({
                totalFundedCents: 3000,
                funded: true,
                fundingTier: FundingTier.MOVER,
                fundedAt: expect.any(Date),
            }));

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user: expect.anything(),
                type: 'REFUND',
                amountCents: -2500,
                fundingTierAtTime: FundingTier.BUILDER,
                sourceTransaction: expect.anything(),
                metadata: expect.anything(),
            }), expect.anything());

            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: 'user@example.com',
                templateId: config.SENDGRID.FUNDING_REFUNDED_EMAIL_TEMPLATE_ID,
                data: {
                    amount: '$25.00',
                    updated_total: '$30.00',
                    funding_tier: FundingTier.MOVER,
                },
            });
        });

        it('should revoke previous bonus if refund causes downgrade in matchBonusTier', async () => {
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
                matchBonusTier: FundingTier.BUILDER,
                fundedAt: new Date(),
            };

            const event = {
                event_type: 'PAYMENT.CAPTURE.REFUNDED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 5000,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);
            (TransactionsService.markRefunded as jest.Mock).mockResolvedValue(undefined);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            // First calculation after refund (before bonus removal)
            (FundingLedgerService.calculateTotalFunded as jest.Mock)
                .mockResolvedValueOnce(3000)
                // Second calculation after bonus removal
                .mockResolvedValueOnce(2500);
            (FundingTierService.getTier as jest.Mock)
                .mockReturnValueOnce({ name: FundingTier.MOVER, matchBonusCents: 1500 })
                .mockReturnValueOnce({ name: FundingTier.MOVER, matchBonusCents: 1500 });
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue({ name: FundingTier.BUILDER, matchBonusCents: 5000 });
            mockUserRepository.update.mockResolvedValue({
                affected: 1,
                raw: {},
                generatedMaps: []
            } as UpdateResult);

            const result = await PayPalPaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user: expect.anything(),
                type: 'REFUND',
                amountCents: -5000,
                fundingTierAtTime: FundingTier.BUILDER,
                sourceTransaction: expect.anything(),
                metadata: expect.anything(),
            }), expect.anything());

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'ADJUSTMENT',
                amountCents: -5000,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.objectContaining({
                    reason: 'Revoked match bonus due to refund',
                    refundAmount: 5000,
                }),
            }), expect.anything());

            // Should recalculate total after removing bonus
            expect(FundingLedgerService.calculateTotalFunded).toHaveBeenCalledTimes(2);
            
            // Should update user twice: once after refund, once after bonus removal
            expect(mockUserRepository.update).toHaveBeenCalledTimes(2);
            expect(mockUserRepository.update).toHaveBeenLastCalledWith(user.id, expect.objectContaining({
                totalFundedCents: 2500,
                fundingTier: FundingTier.MOVER,
                funded: true,
                matchBonusTier: FundingTier.MOVER,
            }));
        });

        it('should return early if the transaction is not completed', async () => {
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

            const event = {
                event_type: 'PAYMENT.CAPTURE.REFUNDED',
                resource: {
                    supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                },
            };

            const req = { body: event } as any;

            const txn = {
                id: 'txn-id',
                user: user,
                amountCents: 5000,
                currency: 'USD',
                status: TransactionStatus.FAILED,
                method: 'paypal',
                metadata: { paypalOrderId: 'ORDER-123' },
                createdAt: new Date('2025-01-02'),
                updatedAt: new Date('2025-01-02'),
            };

            (TransactionsService.findByPayPalOrderId as jest.Mock).mockResolvedValue(txn);

            const result = await PayPalPaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });
            expect(TransactionsService.markRefunded).not.toHaveBeenCalled();
            expect(mockUserRepository.update).not.toHaveBeenCalled();
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should handle unknown event types gracefully', async () => {
            const req = { body: { event_type: 'UNKNOWN.TYPE', resource: {} } } as any;

            const result = await PayPalPaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });
            expect(TransactionsService.findByPayPalOrderId).not.toHaveBeenCalled();
            expect(mockUserRepository.update).not.toHaveBeenCalled();
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });
    });
});
