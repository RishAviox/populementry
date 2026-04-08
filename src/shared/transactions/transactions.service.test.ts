import { Repository } from 'typeorm';

import { AppDataSource } from '../../lib/db';
import { TransactionsService } from './transactions.service';
import { TransactionStatus } from '../../enums/funding/transaction-status.enum';
import { FundingTransactionNotFoundError } from '../../common/errors';
import { FundingTransaction } from './funding-transaction.model';

jest.mock('../../lib/db');

describe('TransactionsService', () => {
    const mockRepository = {
        create: jest.fn(),
        save: jest.fn(),
        findOne: jest.fn(),
    } as unknown as jest.Mocked<Repository<FundingTransaction>>;

    beforeEach(() => {
        jest.clearAllMocks();
        jest.resetAllMocks();

        (AppDataSource.getRepository as jest.Mock).mockImplementation((model) => {
            if (model === FundingTransaction) return mockRepository;
        });
    });

    afterAll(() => {
        jest.restoreAllMocks();
        jest.useRealTimers();
    });

    describe('create', () => {
        it('should successfully create and save a funding transaction', async () => {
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

            const txn = {
                id: 'tx_123',
                user: user,
                amountCents: 5000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            (mockRepository.create as jest.Mock).mockReturnValueOnce(txn);
            (mockRepository.save as jest.Mock).mockResolvedValueOnce(txn);

            const result = await TransactionsService.create(txn);

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.create).toHaveBeenCalledWith(txn);
            expect(mockRepository.save).toHaveBeenCalledWith(txn);
            expect(result).toEqual(txn);
        });

        it('should rethrow an Error instance when there is a database error', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const txn = {
                id: 'tx_123',
                user: user,
                amountCents: 1000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_err' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const error = new Error('Database error');

            (mockRepository.create as jest.Mock).mockReturnValueOnce(txn);
            (mockRepository.save as jest.Mock).mockRejectedValueOnce(error);

            await expect(TransactionsService.create(txn)).rejects.toThrow(error);

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.create).toHaveBeenCalledWith(txn);
            expect(mockRepository.save).toHaveBeenCalledWith(txn);
        });

        it('should throw an error when an unknown error occurs', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const txn = {
                id: 'tx_123',
                user: user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_str' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            (mockRepository.create as jest.Mock).mockReturnValueOnce(txn);
            (mockRepository.save as jest.Mock).mockRejectedValueOnce('Unknown error');

            await expect(TransactionsService.create(txn)).rejects.toThrow('Failed to create funding transaction');

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.create).toHaveBeenCalledWith(txn);
            expect(mockRepository.save).toHaveBeenCalledWith(txn);
        });
    });

    describe('findByStripePaymentIntentId', () => {
        it('should return a funding transaction for a valid Stripe PaymentIntent ID', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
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

            const txn = {
                id: 'tx_123',
                user: user as any,
                amountCents: 3000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe' as any,
                metadata: { stripePaymentIntentId: 'pi_123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            (mockRepository.findOne as jest.Mock).mockResolvedValueOnce(txn);

            const result = await TransactionsService.findByStripePaymentIntentId('pi_123');

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.findOne).toHaveBeenCalledWith({
                where: { metadata: { stripePaymentIntentId: 'pi_123' } },
                relations: { user: true },
            });
            expect(result).toEqual(txn);
        });

        it('should throw FundingTransactionNotFoundError when no transaction is found', async () => {
            (mockRepository.findOne as jest.Mock).mockResolvedValueOnce(null);

            await expect(TransactionsService.findByStripePaymentIntentId('pi_missing')).rejects.toThrow(FundingTransactionNotFoundError);

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.findOne).toHaveBeenCalledWith({
                where: { metadata: { stripePaymentIntentId: 'pi_missing' } },
                relations: { user: true },
            });
        });

        it('should rethrow an Error instance when there is a database error', async () => {
            const error = new Error('Database error');

            (mockRepository.findOne as jest.Mock).mockRejectedValueOnce(error);

            await expect(TransactionsService.findByStripePaymentIntentId('pi_err')).rejects.toThrow(error);

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.findOne).toHaveBeenCalledWith({
                where: { metadata: { stripePaymentIntentId: 'pi_err' } },
                relations: { user: true },
            });
        });

        it('should throw an error when an unknown error occurs', async () => {
            (mockRepository.findOne as jest.Mock).mockRejectedValueOnce('Unknown error');

            await expect(TransactionsService.findByStripePaymentIntentId('pi_str')).rejects.toThrow('Failed to find funding transaction by Stripe PaymentIntent ID');

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.findOne).toHaveBeenCalledWith({
                where: { metadata: { stripePaymentIntentId: 'pi_str' } },
                relations: { user: true },
            });
        });
    });

    describe('findByPayPalOrderId', () => {
        it('should return a funding transaction for a valid PayPal Order ID', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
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

            const txn = {
                id: 'tx_123',
                user: user,
                amountCents: 4200,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'PP-ORDER-123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            (mockRepository.findOne as jest.Mock).mockResolvedValueOnce(txn);

            const result = await TransactionsService.findByPayPalOrderId('PP-ORDER-123');

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.findOne).toHaveBeenCalledWith({
                where: { metadata: { paypalOrderId: 'PP-ORDER-123' } },
                relations: { user: true },
            });
            expect(result).toEqual(txn);
        });

        it('should throw FundingTransactionNotFoundError when no transaction is found', async () => {
            (mockRepository.findOne as jest.Mock).mockResolvedValueOnce(null);

            await expect(TransactionsService.findByPayPalOrderId('PP-MISSING')).rejects.toThrow(FundingTransactionNotFoundError);

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.findOne).toHaveBeenCalledWith({
                where: { metadata: { paypalOrderId: 'PP-MISSING' } },
                relations: { user: true },
            });
        });

        it('should rethrow an Error instance when there is a database error', async () => {
            const error = new Error('Database error');

            (mockRepository.findOne as jest.Mock).mockRejectedValueOnce(error);

            await expect(TransactionsService.findByPayPalOrderId('PP-ERR')).rejects.toThrow(error);

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.findOne).toHaveBeenCalledWith({
                where: { metadata: { paypalOrderId: 'PP-ERR' } },
                relations: { user: true },
            });
        });

        it('should throw an error when an unknown error occurs', async () => {
            (mockRepository.findOne as jest.Mock).mockRejectedValueOnce('Unknown error');

            await expect(TransactionsService.findByPayPalOrderId('PP-STR')).rejects.toThrow('Failed to find funding transaction by PayPal Order ID');

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.findOne).toHaveBeenCalledWith({
                where: { metadata: { paypalOrderId: 'PP-STR' } },
                relations: { user: true },
            });
        });
    });

    describe('save', () => {
        it('should persist and return the funding transaction', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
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

            const txn = {
                id: 'tx_123',
                user: user,
                amountCents: 7500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            (mockRepository.save as jest.Mock).mockResolvedValueOnce(txn);

            const result = await TransactionsService.save(txn);

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.save).toHaveBeenCalledWith(txn);
            expect(result).toEqual(txn);
        });

        it('should rethrow an Error instance when there is a database error', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const txn = {
                id: 'tx_123',
                user: user,
                amountCents: 1500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'PP-SAVE-200' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const error = new Error('Databse error');

            (mockRepository.save as jest.Mock).mockRejectedValueOnce(error);

            await expect(TransactionsService.save(txn)).rejects.toThrow(error);

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.save).toHaveBeenCalledWith(txn);
        });

        it('should throw an error when an unknown error occurs', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const txn = {
                id: 'tx_123',
                user: user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            (mockRepository.save as jest.Mock).mockRejectedValueOnce('Unknown error');

            await expect(TransactionsService.save(txn)).rejects.toThrow('Failed to save funding transaction');

            expect(AppDataSource.getRepository).toHaveBeenCalledWith(FundingTransaction);
            expect(mockRepository.save).toHaveBeenCalledWith(txn);
        });
    });

    describe('markCompleted', () => {
        it('should set status to COMPLETED, set completedAt, and persist', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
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

            const fixedNow = new Date('2025-01-01T00:00:00.000Z');
            jest.useFakeTimers().setSystemTime(fixedNow);

            const txn = {
                id: 'tx_123',
                user: user,
                amountCents: 5000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_123' },
                createdAt: new Date(),
                updatedAt: new Date(),
                completedAt: undefined,
            };

            const saved = { ...txn, status: TransactionStatus.COMPLETED, completedAt: fixedNow } as FundingTransaction;
            const saveSpy = jest.spyOn(TransactionsService, 'save').mockResolvedValueOnce(saved);
            const result = await TransactionsService.markCompleted(txn);

            expect(txn.status).toBe(TransactionStatus.COMPLETED);
            expect(txn.completedAt).toEqual(fixedNow);
            expect(saveSpy).toHaveBeenCalledWith(txn);
            expect(result).toEqual(saved);
        });

        it('should throw if status is not PENDING', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const txn = {
                id: 'tx_123',
                user: user,
                amountCents: 6000,
                currency: 'USD',
                status: TransactionStatus.FAILED,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const saveSpy = jest.spyOn(TransactionsService, 'save').mockResolvedValue(txn);

            await expect(TransactionsService.markCompleted(txn)).rejects.toThrow(`Cannot complete transaction ${txn.id} with status ${txn.status}`);

            expect(saveSpy).not.toHaveBeenCalled();
        });
    });

    describe('markFailed', () => {
        it('should set status to FAILED, set failedAt, and persist', async () => {
            const user = {
                id: 'user-id',
                email: 'newuser@example.com',
                referralCode: 'generated-referral-code',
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

            const fixedNow = new Date('2025-02-02T12:34:56.000Z');
            jest.useFakeTimers().setSystemTime(fixedNow);

            const txn = {
                id: 'tx_123',
                user: user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: 'PP-FAIL-100' },
                createdAt: new Date(),
                updatedAt: new Date(),
                failedAt: undefined,
            };

            const saved = { ...txn, status: TransactionStatus.FAILED, failedAt: fixedNow } as FundingTransaction;

            const saveSpy = jest.spyOn(TransactionsService, 'save').mockResolvedValueOnce(saved);

            const result = await TransactionsService.markFailed(txn);

            expect(txn.status).toBe(TransactionStatus.FAILED);
            expect(txn.failedAt).toEqual(fixedNow);
            expect(saveSpy).toHaveBeenCalledWith(txn);
            expect(result).toEqual(saved);
        });

        it('should throw if status is not PENDING', async () => {
            const user = {
                id: 'user-failed-2',
                email: 'failed2@example.com',
                referralCode: 'ref-failed-2',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const txn = {
                id: 'tx_failed_200',
                user: user,
                amountCents: 1800,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'paypal',
                metadata: { paypalOrderId: 'PP-FAIL-200' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const saveSpy = jest.spyOn(TransactionsService, 'save').mockResolvedValue(txn);

            await expect(TransactionsService.markFailed(txn)).rejects.toThrow(`Cannot mark transaction ${txn.id} as failed from status ${txn.status}`);

            expect(saveSpy).not.toHaveBeenCalled();
        });
    });

    describe('markRefunded', () => {
        it('should set status to REFUNDED, set refundedAt, and persist', async () => {
            const user = {
                id: 'user-refund-1',
                email: 'refund1@example.com',
                referralCode: 'ref-refund-1',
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

            const fixedNow = new Date('2025-03-03T08:00:00.000Z');
            jest.useFakeTimers().setSystemTime(fixedNow);

            const txn = {
                id: 'tx_refund_100',
                user: user,
                amountCents: 4200,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_refund_100' },
                createdAt: new Date(),
                updatedAt: new Date(),
                refundedAt: undefined,
            };

            const saved = { ...txn, status: TransactionStatus.REFUNDED, refundedAt: fixedNow } as FundingTransaction;

            const saveSpy = jest.spyOn(TransactionsService, 'save').mockResolvedValueOnce(saved);

            const result = await TransactionsService.markRefunded(txn);

            expect(txn.status).toBe(TransactionStatus.REFUNDED);
            expect(txn.refundedAt).toEqual(fixedNow);
            expect(saveSpy).toHaveBeenCalledWith(txn);
            expect(result).toEqual(saved);
        });

        it('should throw if status is not COMPLETED', async () => {
            const user = {
                id: 'user-refund-2',
                email: 'refund2@example.com',
                referralCode: 'ref-refund-2',
                referrals: 0,
                joinedAt: new Date(),
                priority: Date.now(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const txn = {
                id: 'tx_refund_200',
                user: user,
                amountCents: 900,
                currency: 'USD',
                status: TransactionStatus.PENDING, // invalid start state
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_refund_200' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const saveSpy = jest.spyOn(TransactionsService, 'save').mockResolvedValue(txn);

            await expect(TransactionsService.markRefunded(txn)).rejects.toThrow(`Cannot refund transaction ${txn.id} with status ${txn.status}`);

            expect(saveSpy).not.toHaveBeenCalled();
        });
    });
});
