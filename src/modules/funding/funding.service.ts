import { Request } from 'express';
import { AppDataSource } from '../../lib/db';
import { User } from '../user/user.model';
import { FundingTierService } from './funding-tiers.service';
import { FundingLedgerService } from './funding-ledger.service';
import { StripePaymentProvider } from '../../integrations/stripe-payment-provider';
import { PayPalPaymentProvider } from '../../integrations/paypal-payment-provider';
import { FundingLedgerEntry } from './funding-ledger-entry.model';
import { TransactionStatus } from '../../enums/funding/transaction-status.enum';
import { FundingTier } from '../../enums/funding/funding-tier.enum';
import { FundingTransaction } from '../../shared/transactions/funding-transaction.model';
import logger from '../../common/logger';

export class FundingService {

    private static async getUser(userId: string): Promise<User> {
        return await AppDataSource.getRepository(User).findOneByOrFail({ id: userId });
    }

    static async startFunding(userId: string, amountCents: number, method: string = 'stripe') {
        const user = await this.getUser(userId);

        if (amountCents <= 0) {
            throw new Error('Amount must be positive');
        }

        if (method === 'stripe') {
            return await StripePaymentProvider.startFunding(user, amountCents);
        } else if (method === 'paypal') {
            return await PayPalPaymentProvider.startFunding(user, amountCents);
        } else {
            throw new Error(`Unsupported funding method: ${method}`);
        }
    }

    static async handleStripeWebhook(req: Request) {
        return await StripePaymentProvider.handleWebhook(req);
    }

    static async handlePayPalWebhook(req: Request) {
        return await PayPalPaymentProvider.handleWebhook(req);
    }

    static async capturePayPalOrder(orderId: string) {
        if (!orderId) {
            throw new Error('PayPal Order ID is required');
        }
        return await PayPalPaymentProvider.captureOrder(orderId);
    }

    static async getFundingSummary(userId: string) {
        const user = await this.getUser(userId);

        // Calculate total directly from ledger for real-time accuracy
        const totalFundedCents = await FundingLedgerService.calculateTotalFunded(userId);

        // Determine the current tier based on the calculated total (same logic as email notifications)
        const tier = FundingTierService.getTier(totalFundedCents);
        const accountTier = tier ? (tier.name as FundingTier) : null;
        const matchBonusCents = tier ? tier.matchBonusCents : 0;

        // Check if user status needs update based on calculation vs stored
        // Compare as strings to handle enum comparison correctly
        const storedTierString = user.fundingTier ? String(user.fundingTier) : null;
        const calculatedTierString = accountTier ? String(accountTier) : null;
        
        // Only update if there's a mismatch - don't fail if update fails, just log
        if (user.totalFundedCents !== totalFundedCents || storedTierString !== calculatedTierString) {
            logger.warn(`User ${userId} funding mismatch: stored ${user.totalFundedCents}/${user.fundingTier} vs ledger ${totalFundedCents}/${accountTier}. Updating user record.`);
            
            try {
                // Update user record to sync with ledger
                user.totalFundedCents = totalFundedCents;
                user.fundingTier = accountTier;
                user.funded = totalFundedCents > 0;
                // Only update fundedAt if it's null and user is now funded
                if (!user.fundedAt && totalFundedCents > 0) {
                    user.fundedAt = new Date();
                }
                await AppDataSource.getRepository(User).save(user);
            } catch (error) {
                // Don't fail the API call if update fails - just log and return calculated values
                logger.error(`Failed to sync user ${userId} funding data: ${error}`);
            }
        }

        // Get recent transactions for display
        // Get recent transactions for display

        const ledgerEntries = await FundingLedgerService.getLedgerForUser(userId);
        // Only take the last 5
        const recentTransactions = ledgerEntries
            .slice(-5)
            .reverse() // Most recent first
            .map(entry => ({
                id: entry.id,
                type: entry.type,
                amountCents: Number(entry.amountCents),
                date: entry.createdAt,
                status: 'completed', // Ledger entries are effectively completed transactions
                tier: entry.fundingTierAtTime
            }));

        return {
            funded: totalFundedCents > 0,
            totalFundedCents,
            accountTier,
            matchBonusCents,
            fundedAt: user.fundedAt,
            recentTransactions
        };
    }

    static async getFundingTransactions(userId: string, page: number = 1, limit: number = 10) {
        if (page < 1 || limit < 1) {
            throw new Error('Page and limit must be greater than zero');
        }

        const repository = AppDataSource.getRepository(FundingLedgerEntry);
        const [entries, total] = await repository.findAndCount({
            where: { userId },
            order: { createdAt: 'DESC' },
            skip: (page - 1) * limit,
            take: limit,
            relations: ['sourceTransaction']
        });

        return {
            items: entries,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit)
        };
    }

    static async getAllFundingActivity(limit: number = 10, before?: string, userId?: string) {
        if (limit < 1) {
            throw new Error('Limit must be greater than zero');
        }
        const repository = AppDataSource.getRepository(FundingLedgerEntry);
        const query = repository.createQueryBuilder('entry')
            .leftJoinAndSelect('entry.user', 'user')
            .orderBy('entry.createdAt', 'DESC')
            .take(limit);

        if (before) {
            query.andWhere('entry.createdAt < :before', { before });
        }

        if (userId) {
            query.andWhere('entry.userId = :userId', { userId });
        }

        query.andWhere('entry.type = :type', { type: 'FUND' });

        const activities = await query.getMany();

        const safeActivities = activities.map(entry => ({
            id: entry.id,
            amountCents: entry.amountCents,
            createdAt: entry.createdAt,
            user: {
                firstName: entry.user.FNAME || 'Anonymous',
                lastName: entry.user.LNAME || '',
                email: entry.user.email
            },
            tier: entry.fundingTierAtTime
        }));

        return { activities: safeActivities };
    }

    static async getFundingTiers() {
        return FundingTierService.getAllTiers();
    }

    static async verifyStripePayment(sessionId: string) {
        return await StripePaymentProvider.verifySession(sessionId);
    }

    static async refundFullBalance(userId: string) {
        const user = await this.getUser(userId);

        // Find all completed transactions
        const transactionRepo = AppDataSource.getRepository(FundingTransaction);
        const transactions = await transactionRepo.find({
            where: {
                user: { id: userId },
                status: TransactionStatus.COMPLETED
            }
        });

        if (transactions.length === 0) {
            return { message: 'No refundable transactions found' };
        }

        let refundCount = 0;
        let refundAmountCents = 0;

        for (const tx of transactions) {
            try {
                // Skip if already refunded (webhook might have processed it)
                if (tx.status === TransactionStatus.REFUNDED) {
                    logger.info(`Transaction ${tx.id} already refunded, skipping`);
                    continue;
                }

                // Initiate refund with payment provider (triggers webhook)
                if (tx.method === 'stripe') {
                    await StripePaymentProvider.refundTransaction(tx);
                } else if (tx.method === 'paypal') {
                    await PayPalPaymentProvider.refundTransaction(tx);
                } else {
                    logger.warn(`Unknown payment method ${tx.method} for transaction ${tx.id}`);
                    continue;
                }

                // Immediately record REFUND entry and update transaction status
                // This ensures immediate accuracy even if webhook is delayed
                // Webhooks will check if already refunded and skip to prevent duplicates
                tx.status = TransactionStatus.REFUNDED;
                tx.refundedAt = new Date();
                await transactionRepo.save(tx);

                // Record REFUND entry immediately
                await FundingLedgerService.recordEntry({
                    user,
                    type: 'REFUND',
                    amountCents: -tx.amountCents,
                    sourceTransaction: tx,
                    metadata: { reason: 'User requested full refund via refundFullBalance' }
                });

                refundCount++;
                refundAmountCents += tx.amountCents;

            } catch (error) {
                logger.error(`Failed to refund transaction ${tx.id}: ${error}`);
            }
        }

        // Recalculate total from ledger after all REFUND entries are created
        let totalFunded = await FundingLedgerService.calculateTotalFunded(userId);
        let tier = FundingTierService.getTier(totalFunded);
        
        // Only revoke bonuses if tier downgrades (webhooks will handle this, but we do it here for immediate accuracy)
        // Check if user had a bonus tier that's higher than current tier
        const previousBonusTier = user.matchBonusTier
            ? FundingTierService.getTierByName(user.matchBonusTier)
            : null;
        
        const bonusShouldBeRevoked =
            previousBonusTier && (!tier || previousBonusTier.matchBonusCents > tier.matchBonusCents);
        
        if (bonusShouldBeRevoked) {
            // Check if ADJUSTMENT already exists for any of the refunded transactions (webhook might have created it)
            const ledgerRepository = AppDataSource.getRepository(FundingLedgerEntry);
            const refundedTransactionIds = transactions
                .filter(tx => tx.status === TransactionStatus.REFUNDED)
                .map(tx => tx.id);
            
            const existingAdjustment = refundedTransactionIds.length > 0
                ? await ledgerRepository.findOne({
                    where: {
                        userId: userId,
                        type: 'ADJUSTMENT',
                        sourceTransactionId: refundedTransactionIds[0] // Check first refunded transaction
                    }
                })
                : null;
            
            if (!existingAdjustment) {
                // Create ADJUSTMENT entry for the first refunded transaction
                const firstRefundedTx = transactions.find(tx => tx.status === TransactionStatus.REFUNDED);
                if (firstRefundedTx) {
                    await FundingLedgerService.recordEntry({
                        user,
                        type: 'ADJUSTMENT',
                        amountCents: -previousBonusTier.matchBonusCents,
                        sourceTransaction: firstRefundedTx,
                        fundingTierAtTime: previousBonusTier.name as FundingTier,
                        metadata: {
                            reason: 'Revoked match bonus due to refund',
                            refundAmount: refundAmountCents,
                        },
                    });
                    
                    // Recalculate after bonus revocation
                    totalFunded = await FundingLedgerService.calculateTotalFunded(userId);
                    tier = FundingTierService.getTier(totalFunded);
                }
            }
        }

        // Update user stats based on calculated total
        user.totalFundedCents = totalFunded;
        user.funded = totalFunded > 0;
        user.fundingTier = tier ? (tier.name as FundingTier) : null;
        user.fundedAt = totalFunded > 0 ? user.fundedAt : null;
        user.matchBonusTier = tier?.name || null; // Set to current tier's bonus, or null if no tier

        await AppDataSource.getRepository(User).save(user);

        return {
            message: 'Refund process completed',
            refundCount,
            refundedAmountCents: refundAmountCents
        };
    }
}
