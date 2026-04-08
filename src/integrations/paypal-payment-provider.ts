import { Request } from 'express';
import { FundingTransaction } from '../shared/transactions/funding-transaction.model';

import { AppDataSource } from '../lib/db';
import { PayPalClient } from './paypal-client';
import { TransactionsService } from '../shared/transactions/transactions.service';
import { FundingLedgerService } from '../modules/funding/funding-ledger.service';
import { FundingLedgerEntry } from '../modules/funding/funding-ledger-entry.model';
import { FundingTierService } from '../modules/funding/funding-tiers.service';
import { User } from '../modules/user/user.model';
import { EmailQueue } from '../jobs/email.queue';
import { FundingTier } from '../enums/funding/funding-tier.enum';
import { TransactionStatus } from '../enums/funding/transaction-status.enum';
import config from '../config/config';
import logger from '../common/logger';

export class PayPalPaymentProvider {
    /**
     * Initiates a funding transaction via PayPal.
     *
     * @param user - The user initiating the funding.
     * @param amountCents - The amount to fund in cents.
     * 
     * @returns An object containing the PayPal approval URL.
     */
    static async startFunding(user: User, amountCents: number): Promise<{ approvalUrl: string }> {
        try {
            const { orderId, approvalUrl } = await PayPalClient.createOrder(amountCents);

            await TransactionsService.create({
                user,
                amountCents,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'paypal',
                metadata: { paypalOrderId: orderId },
            });

            await EmailQueue.getInstance().addStandardJob('send-email', {
                email: user.email,
                templateId: config.SENDGRID.FUNDING_STARTED_EMAIL_TEMPLATE_ID,
                data: {
                    amount: `$${(amountCents / 100).toFixed(2)}`,
                    dashboard_link: `${config.FRONTEND_URL}/waitlist/dashboard`,
                },
            });

            return { approvalUrl };
        } catch (error) {
            logger.error(`Failed to start PayPal funding for user ${user.id}: ${error}`);
            throw error instanceof Error ? error : new Error('Unexpected error starting PayPal funding');
        }
    }

    /**
     * Captures a PayPal order and processes the funding transaction.
     *
     * @param orderId - The PayPal Order ID to capture.
     * 
     * @throws Error if the order cannot be captured or if there are issues processing the transaction.
     */
    static async captureOrder(orderId: string): Promise<void> {
        await AppDataSource.manager.transaction(async (entityManager) => {
            const userRepository = entityManager.getRepository(User);

            try {
                const tx = await TransactionsService.findByPayPalOrderId(orderId);

                if (tx.status !== TransactionStatus.PENDING) {
                    logger.warn(`PayPal Order ${orderId} already processed (status: ${tx.status})`);
                    return;
                }

                // Verify we haven't already processed this as a ledger entry (idempotency)
                const existingLedgerEntry = await FundingLedgerService.getLedgerForUser(tx.user.id);
                const isDuplicate = existingLedgerEntry.some(entry => entry.metadata?.orderId === orderId);

                if (isDuplicate) {
                    logger.warn(`Funding ledger entry for PayPal order ${orderId} already exists. Skipping.`);
                    // Ensure transaction is marked completed if it wasn't
                    await TransactionsService.markCompleted(tx, entityManager);
                    return;
                }

                await PayPalClient.captureOrder(orderId);

                await TransactionsService.markCompleted(tx, entityManager);

                // 1. Record ledger entry FIRST
                await FundingLedgerService.recordEntry({
                    user: tx.user,
                    type: 'FUND',
                    amountCents: tx.amountCents,
                    sourceTransaction: tx,
                    fundingTierAtTime: undefined, // Will update after calculation
                    metadata: { orderId },
                }, entityManager);

                // 2. Calculate new total (includes the entry just added)
                const totalFunded = await FundingLedgerService.calculateTotalFunded(tx.user.id, entityManager);
                const tier = FundingTierService.getTier(totalFunded);

                // 3. Update User
                await userRepository.update(tx.user.id, {
                    funded: true,
                    totalFundedCents: totalFunded,
                    fundingTier: tier?.name as FundingTier ?? null,
                    fundedAt: new Date(),
                });

                // 4. Handle Bonus Logic
                const user = await userRepository.findOneByOrFail({ id: tx.user.id });
                const currentBonusTier = user.matchBonusTier
                    ? FundingTierService.getTierByName(user.matchBonusTier)
                    : null;

                const shouldUpgrade =
                    !currentBonusTier || (tier && tier.matchBonusCents > currentBonusTier.matchBonusCents);

                if (shouldUpgrade && tier?.matchBonusCents) {
                    if (currentBonusTier?.matchBonusCents) {
                        await FundingLedgerService.recordEntry({
                            user,
                            type: 'ADJUSTMENT',
                            amountCents: -currentBonusTier.matchBonusCents,
                            sourceTransaction: tx,
                            fundingTierAtTime: currentBonusTier.name as FundingTier ?? null,
                            metadata: {
                                reason: 'Revoked previous bonus match',
                                originalTier: currentBonusTier.name,
                            },
                        }, entityManager);
                    }

                    await FundingLedgerService.recordEntry({
                        user,
                        type: 'BONUS',
                        amountCents: tier.matchBonusCents,
                        sourceTransaction: tx,
                        fundingTierAtTime: tier?.name as FundingTier ?? null,
                        metadata: {
                            reason: 'Granted new bonus match',
                            triggeredByFundingAmount: tx.amountCents,
                        },
                    }, entityManager);

                    user.matchBonusTier = tier.name;
                    await userRepository.save(user);
                }

                // 5. Send Email (after transaction commits or if we want it part of success flow)
                // Note: We can't await this inside transaction easily without side effects if rollback happens.
                // ideally, we'd use a transactional queue. For now, we'll fire and forget or await it at the end.
                await EmailQueue.getInstance().addStandardJob('send-email', {
                    email: user.email,
                    templateId: config.SENDGRID.FUNDING_COMPLETED_EMAIL_TEMPLATE_ID,
                    data: {
                        amount: `$${(tx.amountCents / 100).toFixed(2)}`,
                        dashboard_link: `${config.FRONTEND_URL}/waitlist/dashboard`,
                        funding_tier: tier?.name ?? 'None',
                    },
                });

            } catch (error) {
                logger.error(`Error capturing PayPal Order ${orderId}:`, error);
                throw error instanceof Error ? error : new Error('Failed to capture PayPal order');
            }
        });
    }

    /**
     * Handles PayPal webhook events.
     *
     * @param req - The raw Express request (with headers and body).
     * 
     * @returns Confirmation of webhook receipt.
     */
    static async handleWebhook(req: Request): Promise<{ received: true }> {
        const event = req.body;
        const userRepository = AppDataSource.getRepository(User);

        if (event.event_type === 'PAYMENT.CAPTURE.COMPLETED') {
            const orderId = event.resource.supplementary_data?.related_ids?.order_id;
            const payerEmail = event.resource.payer.email_address;

            await AppDataSource.manager.transaction(async (entityManager) => {
                const userRepository = entityManager.getRepository(User);

                try {
                    const tx = await TransactionsService.findByPayPalOrderId(orderId);

                    if (!tx || tx.status !== TransactionStatus.PENDING) {
                        logger.warn(`No matching pending funding transaction found for PayPal Order ${orderId}`);
                        return { received: true };
                    }

                    // Idempotency check
                    const existingLedgerEntry = await FundingLedgerService.getLedgerForUser(tx.user.id);
                    const isDuplicate = existingLedgerEntry.some(entry => entry.metadata?.orderId === orderId);

                    if (isDuplicate) {
                        logger.warn(`Funding ledger entry for PayPal order ${orderId} already exists (webhook). Skipping.`);
                        await TransactionsService.markCompleted(tx, entityManager);
                        return { received: true };
                    }

                    await TransactionsService.markCompleted(tx, entityManager);

                    // 1. Record ledger entry FIRST
                    await FundingLedgerService.recordEntry({
                        user: tx.user,
                        type: 'FUND',
                        amountCents: tx.amountCents,
                        sourceTransaction: tx,
                        fundingTierAtTime: undefined,
                        metadata: { orderId },
                    }, entityManager);

                    // 2. Calculate Total
                    const totalFunded = await FundingLedgerService.calculateTotalFunded(tx.user.id, entityManager);
                    const tier = FundingTierService.getTier(totalFunded);

                    // 3. Update User
                    await userRepository.update(tx.user.id, {
                        funded: true,
                        totalFundedCents: totalFunded,
                        fundingTier: tier?.name as FundingTier ?? null,
                        fundedAt: new Date(),
                    });

                    const user = await userRepository.findOneByOrFail({ id: tx.user.id });

                    const currentBonusTier = user.matchBonusTier
                        ? FundingTierService.getTierByName(user.matchBonusTier)
                        : null;

                    const shouldUpgrade =
                        !currentBonusTier || (tier && tier.matchBonusCents > currentBonusTier.matchBonusCents);



                    if (shouldUpgrade && tier?.matchBonusCents) {
                        if (currentBonusTier?.matchBonusCents) {
                            await FundingLedgerService.recordEntry({
                                user,
                                type: 'ADJUSTMENT',
                                amountCents: -currentBonusTier.matchBonusCents,
                                sourceTransaction: tx,
                                fundingTierAtTime: currentBonusTier.name as FundingTier ?? null,
                                metadata: {
                                    reason: 'Revoked previous bonus match',
                                    originalTier: currentBonusTier.name,
                                },
                            }, entityManager);
                        }

                        await FundingLedgerService.recordEntry({
                            user,
                            type: 'BONUS',
                            amountCents: tier.matchBonusCents,
                            sourceTransaction: tx,
                            fundingTierAtTime: tier.name as FundingTier ?? null,
                            metadata: {
                                reason: 'Granted new bonus match',
                                triggeredByFundingAmount: tx.amountCents,
                            },
                        }, entityManager);

                        user.matchBonusTier = tier.name;
                        await userRepository.save(user);
                    }

                    await EmailQueue.getInstance().addStandardJob('send-email', {
                        email: user.email ?? payerEmail,
                        templateId: config.SENDGRID.FUNDING_COMPLETED_EMAIL_TEMPLATE_ID,
                        data: {
                            amount: `$${(tx.amountCents / 100).toFixed(2)}`,
                            dashboard_link: `${config.FRONTEND_URL}/waitlist/dashboard`,
                            funding_tier: tier?.name ?? 'None',
                        },
                    });
                } catch (err) {
                    logger.error(`Error processing PAYMENT.CAPTURE.COMPLETED for order ${orderId}:`, err);
                }
            });
        }

        if (event.event_type === 'PAYMENT.CAPTURE.DENIED') {
            const orderId = event.resource.supplementary_data?.related_ids?.order_id;

            await AppDataSource.manager.transaction(async (entityManager) => {
                const userRepository = entityManager.getRepository(User);
                try {
                    const tx = await TransactionsService.findByPayPalOrderId(orderId);

                    if (!tx || tx.status !== 'pending') {
                        logger.warn(`No matching pending transaction for denied PayPal Order ${orderId}`);
                        return { received: true };
                    }

                    await TransactionsService.markFailed(tx, entityManager);

                    const user = await userRepository.findOneByOrFail({ id: tx.user.id });

                    await FundingLedgerService.recordEntry({
                        user,
                        type: 'ADJUSTMENT',
                        amountCents: 0,
                        sourceTransaction: tx,
                        fundingTierAtTime: undefined,
                        metadata: { reason: 'Payment denied', orderId },
                    }, entityManager);

                    await EmailQueue.getInstance().addStandardJob('send-email', {
                        email: user.email,
                        templateId: config.SENDGRID.FUNDING_FAILED_EMAIL_TEMPLATE_ID,
                        data: {
                            amount: `$${(tx.amountCents / 100).toFixed(2)}`,
                            retry_link: `${config.FRONTEND_URL}/waitlist/fund`,
                        },
                    });
                } catch (err) {
                    logger.error(`Error handling denied PayPal Order ${orderId}:`, err);
                }
            });
        }

        if (event.event_type === 'PAYMENT.CAPTURE.REFUNDED') {
            const orderId = event.resource.supplementary_data?.related_ids?.order_id;

            await AppDataSource.manager.transaction(async (entityManager) => {
                const userRepository = entityManager.getRepository(User);
                try {
                    const tx = await TransactionsService.findByPayPalOrderId(orderId);

                    if (!tx || tx.status !== 'completed') {
                        logger.warn(`No matching completed transaction for refunded PayPal Order ${orderId}`);
                        return { received: true };
                    }

                    await TransactionsService.markRefunded(tx, entityManager);

                    const user = await userRepository.findOneByOrFail({ id: tx.user.id });

                    // 1. Record Refund Entry
                    await FundingLedgerService.recordEntry({
                        user,
                        type: 'REFUND',
                        amountCents: -tx.amountCents,
                        sourceTransaction: tx,
                        fundingTierAtTime: user.fundingTier ?? undefined, // Use current tier before refund
                        metadata: { orderId },
                    }, entityManager);

                    // 2. Calculate Total
                    const totalFunded = await FundingLedgerService.calculateTotalFunded(user.id, entityManager);
                    const tier = FundingTierService.getTier(totalFunded);

                    // 3. Update User
                    await userRepository.update(user.id, {
                        totalFundedCents: totalFunded,
                        fundingTier: tier?.name as FundingTier ?? null,
                        funded: totalFunded > 0,
                        fundedAt: totalFunded > 0 ? new Date() : null, // Should we reset fundedAt? Maybe keep original.
                    });

                    const previousBonusTier = user.matchBonusTier
                        ? FundingTierService.getTierByName(user.matchBonusTier)
                        : null;

                    const revokeBonus =
                        previousBonusTier && (!tier || previousBonusTier.matchBonusCents > tier.matchBonusCents);

                    if (revokeBonus) {
                        // Check if ADJUSTMENT already exists (refundFullBalance might have created it)
                        const ledgerRepository = entityManager.getRepository(FundingLedgerEntry);
                        const existingAdjustment = await ledgerRepository.findOne({
                            where: {
                                userId: tx.user.id,
                                sourceTransactionId: tx.id,
                                type: 'ADJUSTMENT'
                            }
                        });
                        
                        if (!existingAdjustment) {
                            await FundingLedgerService.recordEntry({
                                user,
                                type: 'ADJUSTMENT',
                                amountCents: -previousBonusTier.matchBonusCents,
                                sourceTransaction: tx,
                                fundingTierAtTime: previousBonusTier.name as FundingTier ?? null,
                                metadata: {
                                    reason: 'Revoked match bonus due to refund',
                                    refundAmount: tx.amountCents,
                                },
                            }, entityManager);
                        } else {
                            logger.info(`ADJUSTMENT entry already exists for transaction ${tx.id}, webhook skipping duplicate`);
                        }

                        // Recalculate total after removing bonus
                        const updatedTotalFunded = await FundingLedgerService.calculateTotalFunded(user.id, entityManager);
                        const updatedTier = FundingTierService.getTier(updatedTotalFunded);

                        await userRepository.update(user.id, {
                            totalFundedCents: updatedTotalFunded,
                            fundingTier: updatedTier?.name as FundingTier ?? null,
                            funded: updatedTotalFunded > 0,
                            matchBonusTier: updatedTier?.name ?? null,
                        });
                    }

                    await EmailQueue.getInstance().addStandardJob('send-email', {
                        email: user.email,
                        templateId: config.SENDGRID.FUNDING_REFUNDED_EMAIL_TEMPLATE_ID,
                        data: {
                            amount: `$${(tx.amountCents / 100).toFixed(2)}`,
                            updated_total: `$${(totalFunded / 100).toFixed(2)}`,
                            funding_tier: tier?.name ?? 'None',
                        },
                    });
                } catch (err) {
                    logger.error(`Error processing refund for PayPal Order ${orderId}:`, err);
                }
            });
        }

        return { received: true };
    }

    /**
     * Refunds a completed transaction.
     *
     * @param tx - The transaction to refund.
     * @throws Error if refund fails.
     */
    static async refundTransaction(tx: FundingTransaction): Promise<void> {
        // Handle various keys used for orderId
        const orderId = tx.metadata?.orderId || tx.metadata?.paypalOrderId;

        if (!orderId) {
            throw new Error(`Cannot refund transaction ${tx.id}: Missing PayPal Order ID`);
        }

        const orderDetails = await PayPalClient.getOrderDetails(orderId);
        const captureId = orderDetails?.purchase_units?.[0]?.payments?.captures?.[0]?.id;

        if (!captureId) {
            throw new Error(`Cannot refund transaction ${tx.id}: No capture ID found for order ${orderId}`);
        }

        await PayPalClient.refundPayment(captureId);
    }
}
