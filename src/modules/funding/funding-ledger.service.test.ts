import { Repository } from 'typeorm';
import { FundingLedgerService } from './funding-ledger.service';
import { FundingLedgerEntry, LedgerEntryType } from './funding-ledger-entry.model';
import { FundingTier } from '../../enums/funding/funding-tier.enum';
import { TransactionStatus } from '../../enums/funding/transaction-status.enum';
import { AppDataSource } from '../../lib/db';

jest.mock('../../lib/db');

describe('FundingLedgerService', () => {
    const mockRepository = {
        create: jest.fn(),
        save: jest.fn(),
        find: jest.fn(),
    } as unknown as jest.Mocked<Repository<FundingLedgerEntry>>;

    beforeEach(() => {
        jest.clearAllMocks();
        (AppDataSource.getRepository as jest.Mock).mockReturnValue(mockRepository);
    });

    describe('recordEntry', () => {
        it('should create and save a funding ledger entry', async () => {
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
                id: 'txn-001',
                user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_test' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const entry = {
                id: 'entry-001',
                user,
                userId: user.id,
                type: 'FUND' as LedgerEntryType,
                amountCents: 2500,
                sourceTransaction: txn,
                sourceTransactionId: txn.id,
                fundingTierAtTime: FundingTier.STARTER,
                metadata: { reason: 'Initial deposit' },
                createdAt: new Date(),
            };

            mockRepository.create.mockReturnValue(entry);
            mockRepository.save.mockResolvedValue(entry);

            const result = await FundingLedgerService.recordEntry({
                user,
                type: 'FUND',
                amountCents: 2500,
                sourceTransaction: txn,
                fundingTierAtTime: FundingTier.STARTER,
                metadata: { reason: 'Initial deposit' },
            });

            expect(mockRepository.create).toHaveBeenCalledWith(expect.objectContaining({
                userId: user.id,
                type: 'FUND',
                amountCents: 2500,
                sourceTransactionId: txn.id,
                fundingTierAtTime: FundingTier.STARTER,
                metadata: { reason: 'Initial deposit' },
            }));

            expect(mockRepository.save).toHaveBeenCalledWith(entry);
            expect(result).toBe(entry);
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

            const txn = {
                id: 'txn-001',
                user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_test' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const entry = {
                id: 'entry-001',
                user,
                userId: user.id,
                type: 'FUND' as LedgerEntryType,
                amountCents: 2500,
                sourceTransaction: txn,
                sourceTransactionId: txn.id,
                fundingTierAtTime: FundingTier.STARTER,
                metadata: { reason: 'Initial deposit' },
                createdAt: new Date(),
            };

            mockRepository.create.mockReturnValue(entry);
            mockRepository.save.mockRejectedValue('Unknown error');
            
            await expect(
                FundingLedgerService.recordEntry({
                    user,
                    type: 'FUND',
                    amountCents: 2500,
                    sourceTransaction: txn,
                    fundingTierAtTime: FundingTier.STARTER,
                    metadata: { reason: 'Initial deposit' },
                })
            ).rejects.toThrow('Failed to save funding ledger entry');
            expect(mockRepository.save).toHaveBeenCalled();
        });
    });

    describe('getLedgerForUser', () => {
        it('should return all ledger entries for a user', async () => {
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

            const entries = [
                {
                    id: 'entry-1',
                    user,
                    userId: user.id,
                    type: 'FUND' as LedgerEntryType,
                    amountCents: 1500,
                    sourceTransaction: undefined,
                    sourceTransactionId: undefined,
                    fundingTierAtTime: FundingTier.STARTER,
                    metadata: undefined,
                    createdAt: new Date(),
                },
                {
                    id: 'entry-2',
                    user,
                    userId: user.id,
                    type: 'BONUS' as LedgerEntryType,
                    amountCents: 1000,
                    sourceTransaction: undefined,
                    sourceTransactionId: undefined,
                    fundingTierAtTime: FundingTier.STARTER,
                    metadata: undefined,
                    createdAt: new Date(),
                },
            ];

            mockRepository.find.mockResolvedValue(entries);

            const result = await FundingLedgerService.getLedgerForUser(user.id);

            expect(mockRepository.find).toHaveBeenCalledWith({
                where: { userId: user.id },
                order: { createdAt: 'ASC' },
            });

            expect(result).toEqual(entries);
        });
    });

    describe('calculateTotalFunded', () => {
        it('should return correct total based on ledger entries', async () => {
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

            const entries = [
                {
                    id: 'entry-1',
                    user,
                    userId: user.id,
                    type: 'FUND' as LedgerEntryType,
                    amountCents: 1000,
                    sourceTransaction: undefined,
                    sourceTransactionId: undefined,
                    fundingTierAtTime: null,
                    metadata: undefined,
                    createdAt: new Date(),
                },
                {
                    id: 'entry-2',
                    user,
                    userId: user.id,
                    type: 'BONUS' as LedgerEntryType,
                    amountCents: 2000,
                    sourceTransaction: undefined,
                    sourceTransactionId: undefined,
                    fundingTierAtTime: null,
                    metadata: undefined,
                    createdAt: new Date(),
                },
                {
                    id: 'entry-3',
                    user,
                    userId: user.id,
                    type: 'REFUND' as LedgerEntryType,
                    amountCents: -500,
                    sourceTransaction: undefined,
                    sourceTransactionId: undefined,
                    fundingTierAtTime: null,
                    metadata: undefined,
                    createdAt: new Date(),
                },
            ];

            jest.spyOn(FundingLedgerService, 'getLedgerForUser').mockResolvedValue(entries);

            const total = await FundingLedgerService.calculateTotalFunded(user.id);
            expect(total).toBe(2500);
        });

        it('should throw an error when an unknown error occurs', async () => {
            jest.spyOn(FundingLedgerService, 'getLedgerForUser').mockRejectedValue('Unknown error');

            await expect(FundingLedgerService.calculateTotalFunded('user-err')).rejects.toThrow('Failed to calculate total funded amount');
        });
    });
});
