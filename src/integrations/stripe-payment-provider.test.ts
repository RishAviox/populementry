import { Repository, UpdateResult } from 'typeorm';
import { AppDataSource } from '../lib/db';
import { StripePaymentProvider } from './stripe-payment-provider';
import { StripeClient } from './stripe-client';
import { TransactionStatus } from '../enums/funding/transaction-status.enum';
import { FundingTier } from '../enums/funding/funding-tier.enum';
import { TransactionsService } from '../shared/transactions/transactions.service';
import { FundingLedgerService } from '../modules/funding/funding-ledger.service';
import { FundingTierService } from '../modules/funding/funding-tiers.service';
import { FundingTransaction } from '../shared/transactions/funding-transaction.model';
import { User } from '../modules/user/user.model';
import { EmailQueue } from '../jobs/email.queue';
import config from '../config/config';

jest.mock('../lib/db');
jest.mock('./stripe-client');
jest.mock('../shared/transactions/transactions.service');
jest.mock('../modules/funding/funding-ledger.service');
jest.mock('../modules/funding/funding-tiers.service');
jest.mock('../jobs/email.queue');

describe('StripePaymentProvider', () => {
    const mockFundingTransactionRepository = {
        create: jest.fn(),
        save: jest.fn(),
        find: jest.fn(),
        findOneBy: jest.fn(),
        findAndCount: jest.fn(),
    } as unknown as jest.Mocked<Repository<FundingTransaction>>;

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
        });

        (EmailQueue.getInstance as jest.Mock).mockReturnValue(mockEmailQueue);
    });

    afterAll(() => {
        jest.restoreAllMocks();
    });

    describe('startFunding', () => {
        it('should create a payment intent, persist the transaction, queue email, and return a client secret', async () => {
            const paymentIntent = { id: 'pi_abc123', client_secret: 'secret_abc123' } as any;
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
                matchBonusTier: null,
            };

            jest.spyOn(StripeClient, 'createPaymentIntent').mockResolvedValue(paymentIntent);
            jest.spyOn(TransactionsService, 'create').mockResolvedValue(undefined as any);
            (mockEmailQueue.addStandardJob as jest.Mock).mockResolvedValue(undefined);

            const result = await StripePaymentProvider.startFunding(user, 2500);

            expect(StripeClient.createPaymentIntent).toHaveBeenCalledWith(2500, {
                userId: user.id,
                email: user.email,
            });

            expect(TransactionsService.create).toHaveBeenCalledWith({
                user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
            });

            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledWith('send-email', {
                email: user.email,
                templateId: config.SENDGRID.FUNDING_STARTED_EMAIL_TEMPLATE_ID,
                data: {
                    amount: '$25.00',
                    dashboard_link: expect.stringContaining('/waitlist/dashboard'),
                },
            });

            expect(result).toEqual({ clientSecret: 'secret_abc123' });
        });

        it('should throw an error when there is a problem creating the payment intent and not create a transaction or queue email', async () => {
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
                matchBonusTier: null,
            };

            jest.spyOn(StripeClient, 'createPaymentIntent').mockRejectedValue(new Error('stripe down'));

            await expect(StripePaymentProvider.startFunding(user, 1500)).rejects.toThrow('stripe down');

            expect(TransactionsService.create).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should throw an error when persisting the transaction fails', async () => {
            const paymentIntent = { id: 'pi_db_fail', client_secret: 'sec_db_fail' } as any;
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
                matchBonusTier: null,
            };

            jest.spyOn(StripeClient, 'createPaymentIntent').mockResolvedValue(paymentIntent);
            jest.spyOn(TransactionsService, 'create').mockRejectedValue(new Error('Database error'));

            await expect(StripePaymentProvider.startFunding(user, 4200)).rejects.toThrow('Database error');

            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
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
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
                matchBonusTier: null,
            };

            jest.spyOn(StripeClient, 'createPaymentIntent').mockRejectedValue('Unknown error');

            await expect(StripePaymentProvider.startFunding(user, 1000)).rejects.toThrow('Unexpected error starting Stripe funding');

            expect(TransactionsService.create).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });
    });

    describe('handleWebhook', () => {
        it('should throw an error if the stripe-signature header is missing', async () => {
            const req = {
                headers: {},
                body: {},
            } as any;

            await expect(StripePaymentProvider.handleWebhook(req)).rejects.toThrow('Missing Stripe signature');

            expect(StripeClient.constructWebhookEvent).not.toHaveBeenCalled();
        });

        it('should throw an error if the signature is invalid', async () => {
            const req = {
                headers: { 'stripe-signature': 'invalid-signature' },
                body: Buffer.from('{}'),
            } as any;

            (StripeClient.constructWebhookEvent as jest.Mock).mockImplementation(() => {
                throw new Error('Invalid webhook signature');
            });

            await expect(StripePaymentProvider.handleWebhook(req)).rejects.toThrow('Invalid Stripe webhook signature');

            expect(StripeClient.constructWebhookEvent).toHaveBeenCalledWith(
                req.body,
                'invalid-signature'
            );
        });

        it('should COMPLETE a matching pending transaction and update user record', async () => {
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                matchBonusTier: null,
            };

            const event = {
                type: 'payment_intent.succeeded',
                data: {
                    object: {
                        id: 'pi_abc123',
                        metadata: { userId: user.id },
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
                createdAt: new Date(),
                updatedAt: new Date(),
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
                    status: TransactionStatus.COMPLETED,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_123' },
                    createdAt: new Date('2025-01-01'),
                    updatedAt: new Date('2025-01-01'),
                },
            ];

            const newTier = {
                name: FundingTier.BUILDER,
                thresholdCents: 5000,
                matchBonusCents: 5000,
                bonusFreeTrades: 100,
                inviteBeta: true,
                invitePrivateSale: false,
                inviteInvestorRound: false,
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);
            mockFundingTransactionRepository.find.mockResolvedValue(txns);
            mockFundingTransactionRepository.save.mockResolvedValue(txn);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(3000);
            mockUserRepository.update.mockResolvedValue({ affected: 1, raw: {}, generatedMaps: [] } as UpdateResult);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(newTier);

            await StripePaymentProvider.handleWebhook(req);

            expect(mockFundingTransactionRepository.save).toHaveBeenCalledWith(expect.objectContaining({
                id: txn.id,
                user: user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'stripe',
                metadata: expect.objectContaining({ stripePaymentIntentId: 'pi_abc123' }),
            }));

            expect(mockUserRepository.update).toHaveBeenCalledWith(user.id, expect.objectContaining({
                funded: true,
                totalFundedCents: 3000,
                fundingTier: FundingTier.BUILDER,
                fundedAt: expect.any(Date),
            }));

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'FUND',
                amountCents: 2500,
                sourceTransaction: txn,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.objectContaining({ paymentIntentId: 'pi_abc123' }),
            }));

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'BONUS',
                amountCents: 5000,
                sourceTransaction: txn,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.objectContaining({
                    reason: 'Granted new bonus match',
                    triggeredByFundingAmount: txn.amountCents,
                }),
            }));
        });

        it('should send a funding confirmation email', async () => {
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                matchBonusTier: null,
            };

            const event = {
                type: 'payment_intent.succeeded',
                data: {
                    object: {
                        id: 'pi_abc123',
                        metadata: { userId: user.id },
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const txns = [
                {
                    id: 'txn-2',
                    user,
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
                    user,
                    amountCents: 1000,
                    currency: 'USD',
                    status: TransactionStatus.COMPLETED,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_123' },
                    createdAt: new Date('2025-01-01'),
                    updatedAt: new Date('2025-01-01'),
                },
            ];

            const tier = {
                name: FundingTier.BUILDER,
                thresholdCents: 5000,
                matchBonusCents: 5000,
                bonusFreeTrades: 100,
                inviteBeta: true,
                invitePrivateSale: false,
                inviteInvestorRound: false,
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);
            mockFundingTransactionRepository.find.mockResolvedValue(txns);
            mockFundingTransactionRepository.save.mockResolvedValue(txn);
            mockUserRepository.update.mockResolvedValue({ affected: 1, raw: {}, generatedMaps: [] } as UpdateResult);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(tier);

            await StripePaymentProvider.handleWebhook(req);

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
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                matchBonusTier: null,
            };

            const event = {
                type: 'payment_intent.succeeded',
                data: {
                    object: {
                        id: 'pi_abc123',
                        metadata: { userId: user.id },
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);

            const result = await StripePaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });

            expect(mockFundingTransactionRepository.save).not.toHaveBeenCalled();
            expect(mockUserRepository.update).not.toHaveBeenCalled();
            expect(FundingLedgerService.recordEntry).toHaveBeenCalledTimes(0);
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledTimes(0);
        });

        it('should grant BONUS for upgraded tier when no previous bonus exists', async () => {
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                matchBonusTier: null,
            };

            const event = {
                type: 'payment_intent.succeeded',
                data: {
                    object: {
                        id: 'pi_abc123',
                        metadata: { userId: user.id },
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const txns = [
                {
                    id: 'txn-1',
                    user,
                    amountCents: 1000,
                    currency: 'USD',
                    status: TransactionStatus.COMPLETED,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_123' },
                    createdAt: new Date('2025-01-01'),
                    updatedAt: new Date('2025-01-01'),
                },
            ];

            const newTier = {
                name: FundingTier.BUILDER,
                thresholdCents: 5000,
                matchBonusCents: 5000,
                bonusFreeTrades: 100,
                inviteBeta: true,
                invitePrivateSale: false,
                inviteInvestorRound: false,
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);
            mockFundingTransactionRepository.find.mockResolvedValue(txns);
            mockFundingTransactionRepository.save.mockResolvedValue(txn);
            mockUserRepository.update.mockResolvedValue({ affected: 1, raw: {}, generatedMaps: [] } as UpdateResult);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(newTier);

            await StripePaymentProvider.handleWebhook(req);

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'FUND',
                amountCents: 2500,
                sourceTransaction: txn,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.objectContaining({
                    paymentIntentId: 'pi_abc123',
                }),
            }));

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'BONUS',
                amountCents: 5000,
                sourceTransaction: txn,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.objectContaining({
                    reason: 'Granted new bonus match',
                    triggeredByFundingAmount: txn.amountCents,
                }),
            }));

            expect(mockUserRepository.save).toHaveBeenCalledWith(expect.objectContaining({
                matchBonusTier: FundingTier.BUILDER,
            }));
        });

        it('should revoke previous bonus and grant new one if upgraded to higher tier', async () => {
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                matchBonusTier: FundingTier.STARTER,
            };

            const event = {
                type: 'payment_intent.succeeded',
                data: {
                    object: {
                        id: 'pi_abc123',
                        metadata: { userId: user.id },
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 3000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const txns = [
                {
                    id: 'txn-1',
                    user,
                    amountCents: 1000,
                    currency: 'USD',
                    status: TransactionStatus.COMPLETED,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_123' },
                    createdAt: new Date('2025-01-01'),
                    updatedAt: new Date('2025-01-01'),
                },
            ];

            const previousTier = {
                name: FundingTier.STARTER,
                thresholdCents: 1000,
                matchBonusCents: 1000,
                bonusFreeTrades: 25,
                inviteBeta: false,
                invitePrivateSale: false,
                inviteInvestorRound: false,
            };

            const newTier = {
                name: FundingTier.BUILDER,
                thresholdCents: 5000,
                matchBonusCents: 5000,
                bonusFreeTrades: 100,
                inviteBeta: true,
                invitePrivateSale: false,
                inviteInvestorRound: false,
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);
            mockFundingTransactionRepository.find.mockResolvedValue(txns);
            mockFundingTransactionRepository.save.mockResolvedValue(txn);
            mockUserRepository.update.mockResolvedValue({ affected: 1, raw: {}, generatedMaps: [] } as UpdateResult);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(newTier);
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue(previousTier);

            await StripePaymentProvider.handleWebhook(req);

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'FUND',
                amountCents: 3000,
                sourceTransaction: txn,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.objectContaining({ paymentIntentId: 'pi_abc123' }),
            }));

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'ADJUSTMENT',
                amountCents: -1000,
                fundingTierAtTime: FundingTier.STARTER,
                metadata: expect.objectContaining({
                    reason: 'Revoked previous bonus match',
                    originalTier: FundingTier.STARTER,
                }),
            }));

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'BONUS',
                amountCents: 5000,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.objectContaining({
                    reason: 'Granted new bonus match',
                    triggeredByFundingAmount: txn.amountCents,
                }),
            }));

            expect(mockUserRepository.save).toHaveBeenCalledWith(expect.objectContaining({
                matchBonusTier: FundingTier.BUILDER,
            }));
        });

        it('should not apply bonus if tier does not change', async () => {
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                totalFundedCents: 5000,
                fundingTier: FundingTier.BUILDER,
                fundedAt: new Date(),
                matchBonusTier: FundingTier.BUILDER,
            };

            const event = {
                type: 'payment_intent.succeeded',
                data: {
                    object: {
                        id: 'pi_abc123',
                        metadata: { userId: user.id },
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 1000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const txns = [
                {
                    id: 'txn-1',
                    user,
                    amountCents: 5000,
                    currency: 'USD',
                    status: TransactionStatus.COMPLETED,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_123' },
                    createdAt: new Date('2025-01-01'),
                    updatedAt: new Date('2025-01-01'),
                },
            ];

            const tier = {
                name: FundingTier.BUILDER,
                thresholdCents: 5000,
                matchBonusCents: 5000,
                bonusFreeTrades: 100,
                inviteBeta: true,
                invitePrivateSale: false,
                inviteInvestorRound: false,
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);
            mockFundingTransactionRepository.find.mockResolvedValue(txns);
            mockFundingTransactionRepository.save.mockResolvedValue(txn);
            mockUserRepository.update.mockResolvedValue({ affected: 1, raw: {}, generatedMaps: [] } as UpdateResult);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(tier);
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue(tier);

            await StripePaymentProvider.handleWebhook(req);

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'FUND',
                amountCents: 1000,
                sourceTransaction: txn,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.objectContaining({ paymentIntentId: 'pi_abc123' }),
            }));

            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'REFUND',
                amountCents: -5000,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.objectContaining({
                    reason: 'Revoked previous bonus match',
                    originalTier: FundingTier.BUILDER,
                }),
            }));

            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'BONUS',
                amountCents: 5000,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.objectContaining({
                    reason: 'Granted new bonus match',
                    triggeredByFundingAmount: txn.amountCents,
                }),
            }));

            expect(mockUserRepository.save).not.toHaveBeenCalledWith(expect.objectContaining({
                fundingTier: FundingTier.BUILDER,
                funded: true,
                totalFundedCents: 6000,
                fundedAt: expect.any(Date),
                matchBonusTier: FundingTier.BUILDER,
            }));
        });

        it('should not apply bonus if new tier has no match bonus', async () => {
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                matchBonusTier: null,
            };

            const event = {
                type: 'payment_intent.succeeded',
                data: {
                    object: {
                        id: 'pi_abc123',
                        metadata: { userId: user.id },
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 2000,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const txns: any[] = [];

            const newTier = {
                name: FundingTier.STARTER,
                thresholdCents: 1000,
                matchBonusCents: 0,
                bonusFreeTrades: 25,
                inviteBeta: false,
                invitePrivateSale: false,
                inviteInvestorRound: false,
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);
            mockFundingTransactionRepository.find.mockResolvedValue(txns);
            mockFundingTransactionRepository.save.mockResolvedValue(txn);
            mockUserRepository.update.mockResolvedValue({ affected: 1, raw: {}, generatedMaps: [] } as UpdateResult);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(newTier);
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue(undefined);

            await StripePaymentProvider.handleWebhook(req);

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                type: 'FUND',
                amountCents: 2000,
            }));

            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalledWith(expect.objectContaining({
                type: 'BONUS',
            }));

            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalledWith(expect.objectContaining({
                type: 'REFUND',
            }));

            expect(mockUserRepository.save).not.toHaveBeenCalledWith(expect.objectContaining({
                matchBonusTier: FundingTier.STARTER,
            }));
        });

        it('should return { received: true } and stop further processing if saving the transaction fails', async () => {
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                matchBonusTier: null,
            };

            const event = {
                type: 'payment_intent.succeeded',
                data: {
                    object: {
                        id: 'pi_abc123',
                        metadata: { userId: user.id },
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);
            mockFundingTransactionRepository.save.mockRejectedValue('Unknown error');

            const result = await StripePaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });

            expect(mockUserRepository.update).not.toHaveBeenCalled();
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });

        it('should mark the transaction as FAILED and send a failure email', async () => {
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                matchBonusTier: null,
            };

            const event = {
                type: 'payment_intent.payment_failed',
                data: {
                    object: {
                        id: 'pi_failed_123',
                        metadata: { userId: user.id },
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 1500,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_failed_123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);
            mockFundingTransactionRepository.save.mockResolvedValue(txn);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);

            const result = await StripePaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });

            expect(mockFundingTransactionRepository.save).toHaveBeenCalledTimes(1);
            expect(mockFundingTransactionRepository.save).toHaveBeenCalledWith(expect.objectContaining({
                status: TransactionStatus.FAILED,
            }));

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledTimes(1);
            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'ADJUSTMENT',
                amountCents: 0,
                sourceTransaction: txn,
                metadata: expect.objectContaining({
                    reason: 'Payment failed',
                    paymentIntentId: 'pi_failed_123',
                }),
            }));

            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledTimes(1);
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
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                matchBonusTier: null,
            };

            const event = {
                type: 'payment_intent.payment_failed',
                data: {
                    object: {
                        id: 'pi_failed_123',
                        metadata: { userId: user.id },
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);

            const result = await StripePaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });

            expect(mockFundingTransactionRepository.save).toHaveBeenCalledTimes(0);
            expect(FundingLedgerService.recordEntry).toHaveBeenCalledTimes(0);
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledTimes(0);
        });

        it('should mark the transaction as REFUNDED, update the user, and send an email', async () => {
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                matchBonusTier: null,
            };

            const event = {
                type: 'charge.refunded',
                data: {
                    object: {
                        id: 'ch_abc123',
                        payment_intent: 'pi_abc123',
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const txns = [
                {
                    id: 'txn-2',
                    user,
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
                    user,
                    amountCents: 1000,
                    currency: 'USD',
                    status: TransactionStatus.COMPLETED,
                    method: 'stripe',
                    metadata: { stripePaymentIntentId: 'pi_123' },
                    createdAt: new Date('2025-01-01'),
                    updatedAt: new Date('2025-01-01'),
                },
            ];

            const tier = {
                name: FundingTier.MOVER,
                thresholdCents: 2500,
                matchBonusCents: 1500,
                bonusFreeTrades: 50,
                inviteBeta: false,
                invitePrivateSale: false,
                inviteInvestorRound: false,
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);
            mockFundingTransactionRepository.find.mockResolvedValue(txns);
            mockFundingTransactionRepository.save.mockResolvedValue(txn);
            (FundingLedgerService.calculateTotalFunded as jest.Mock).mockResolvedValue(3000);
            mockUserRepository.update.mockResolvedValue({ affected: 1, raw: {}, generatedMaps: [] } as UpdateResult);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);
            (FundingTierService.getTier as jest.Mock).mockReturnValue(tier);

            const result = await StripePaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });

            expect(mockFundingTransactionRepository.save).toHaveBeenCalledTimes(1);
            expect(mockFundingTransactionRepository.save).toHaveBeenCalledWith(expect.objectContaining({
                status: TransactionStatus.REFUNDED,
            }));

            expect(mockUserRepository.update).toHaveBeenCalledTimes(1);
            expect(mockUserRepository.update).toHaveBeenCalledWith(user.id, expect.objectContaining({
                totalFundedCents: 3000,
                funded: true,
                fundingTier: FundingTier.MOVER,
                fundedAt: expect.any(Date),
            }));

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledTimes(1);
            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'REFUND',
                amountCents: -2500,
                sourceTransaction: txn,
                fundingTierAtTime: FundingTier.MOVER,
                metadata: expect.objectContaining({
                    paymentIntentId: 'pi_abc123',
                    chargeId: 'ch_abc123',
                }),
            }));

            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledTimes(1);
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
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                fundingTier: FundingTier.BUILDER,
                fundedAt: new Date(),
                matchBonusTier: FundingTier.BUILDER,
            };

            const event = {
                type: 'charge.refunded',
                data: {
                    object: {
                        id: 'ch_abc123',
                        payment_intent: 'pi_abc123',
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 5000,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            const newTier = {
                name: FundingTier.MOVER,
                thresholdCents: 2500,
                matchBonusCents: 1500,
                bonusFreeTrades: 50,
                inviteBeta: false,
                invitePrivateSale: false,
                inviteInvestorRound: false,
            };

            const previousTier = {
                name: FundingTier.BUILDER,
                thresholdCents: 5000,
                matchBonusCents: 5000,
                bonusFreeTrades: 100,
                inviteBeta: true,
                invitePrivateSale: false,
                inviteInvestorRound: false,
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);
            mockFundingTransactionRepository.save.mockResolvedValue(txn);
            // First calculation after refund (before bonus removal)
            (FundingLedgerService.calculateTotalFunded as jest.Mock)
                .mockResolvedValueOnce(3000)
                // Second calculation after bonus removal
                .mockResolvedValueOnce(2500); // 3000 - 5000 bonus = -2000, but we'll use 2500 for test
            (FundingTierService.getTier as jest.Mock)
                .mockReturnValueOnce(newTier) // First tier calculation
                .mockReturnValueOnce(newTier); // Second tier calculation after bonus removal
            (FundingTierService.getTierByName as jest.Mock).mockReturnValue(previousTier);
            mockUserRepository.update.mockResolvedValue({ affected: 1, raw: {}, generatedMaps: [] } as UpdateResult);
            mockUserRepository.findOneByOrFail.mockResolvedValue(user);

            const result = await StripePaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });

            expect(mockFundingTransactionRepository.save).toHaveBeenCalledWith(expect.objectContaining({
                status: TransactionStatus.REFUNDED,
            }));

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'REFUND',
                amountCents: -5000,
                sourceTransaction: txn,
                fundingTierAtTime: FundingTier.MOVER,
                metadata: expect.objectContaining({
                    paymentIntentId: 'pi_abc123',
                    chargeId: 'ch_abc123',
                }),
            }));

            expect(FundingLedgerService.recordEntry).toHaveBeenCalledWith(expect.objectContaining({
                user,
                type: 'ADJUSTMENT',
                amountCents: -5000,
                fundingTierAtTime: FundingTier.BUILDER,
                metadata: expect.objectContaining({
                    reason: 'Revoked match bonus due to refund',
                    refundAmount: txn.amountCents,
                }),
            }));

            // Should recalculate total after bonus removal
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
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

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
                matchBonusTier: null,
            };

            const event = {
                type: 'charge.refunded',
                data: {
                    object: {
                        id: 'ch_abc123',
                        payment_intent: 'pi_abc123',
                    },
                },
            };

            const txn = {
                id: 'txn-id',
                user,
                amountCents: 2500,
                currency: 'USD',
                status: TransactionStatus.FAILED,
                method: 'stripe',
                metadata: { stripePaymentIntentId: 'pi_abc123' },
                createdAt: new Date(),
                updatedAt: new Date(),
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);
            mockFundingTransactionRepository.findOneBy.mockResolvedValue(txn);

            const result = await StripePaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });

            expect(mockFundingTransactionRepository.save).toHaveBeenCalledTimes(0);
            expect(mockUserRepository.update).toHaveBeenCalledTimes(0);
            expect(FundingLedgerService.recordEntry).toHaveBeenCalledTimes(0);
            expect(mockEmailQueue.addStandardJob).toHaveBeenCalledTimes(0);
        });

        it('should handle unknown event types gracefully', async () => {
            const req = {
                headers: { 'stripe-signature': 'valid-signature' },
                body: Buffer.from('{}'),
            } as any;

            const event = {
                type: 'unknown.event.type',
                data: {
                    object: {},
                },
            };

            (StripeClient.constructWebhookEvent as jest.Mock).mockReturnValue(event);

            const result = await StripePaymentProvider.handleWebhook(req);

            expect(result).toEqual({ received: true });
            expect(mockFundingTransactionRepository.save).not.toHaveBeenCalled();
            expect(mockUserRepository.update).not.toHaveBeenCalled();
            expect(FundingLedgerService.recordEntry).not.toHaveBeenCalled();
            expect(mockEmailQueue.addStandardJob).not.toHaveBeenCalled();
        });
    });
});
