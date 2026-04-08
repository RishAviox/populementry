import { Request } from 'express';
import Stripe from 'stripe';

import { AppDataSource } from '../lib/db';
import { StripeClient } from './stripe-client';
import { User } from '../modules/user/user.model';
import { FundingTransaction } from '../shared/transactions/funding-transaction.model';
import { FundingLedgerService } from '../modules/funding/funding-ledger.service';
import { FundingTierService } from '../modules/funding/funding-tiers.service';
import { EmailQueue } from '../jobs/email.queue';
import { FundingTier } from '../enums/funding/funding-tier.enum';
import { TransactionStatus } from '../enums/funding/transaction-status.enum';
import { TransactionsService } from '../shared/transactions/transactions.service';
import { FundingLedgerEntry } from '../modules/funding/funding-ledger-entry.model';
import config from '../config/config';
import logger from '../common/logger';

export class StripePaymentProvider {
    /**
     * Starts a funding transaction by creating a Stripe Checkout Session.
     *
     * @param user - The user initiating the funding.
     * @param amountCents - The amount to fund in cents.
     *
     * @returns An object containing the Stripe checkout URL for redirect.
     *
     * @throws Error if the checkout session creation fails.
     */
    static async startFunding(user: User, amountCents: number): Promise<{ checkoutUrl: string }> {
        try {
            const successUrl = `${config.FRONTEND_URL}/funding/stripe/success?session_id={CHECKOUT_SESSION_ID}`;
            const cancelUrl = `${config.FRONTEND_URL}/funding/stripe/cancel`;

            const checkoutSession = await StripeClient.createCheckoutSession(
                amountCents,
                successUrl,
                cancelUrl,
                { userId: user.id, email: user.email }
            );

            await TransactionsService.create({
                user,
                amountCents,
                currency: 'USD',
                status: TransactionStatus.PENDING,
                method: 'stripe',
                metadata: { stripeCheckoutSessionId: checkoutSession.id },
            });

            await EmailQueue.getInstance().addStandardJob('send-email', {
                email: user.email,
                templateId: config.SENDGRID.FUNDING_STARTED_EMAIL_TEMPLATE_ID,
                data: {
                    amount: `$${(amountCents / 100).toFixed(2)}`,
                    dashboard_link: `${config.FRONTEND_URL}/waitlist/dashboard`,
                },
            });

            if (!checkoutSession.url) {
                logger.error(`Stripe Checkout Session created but URL is missing for session ${checkoutSession.id}`);
                throw new Error('Failed to get Stripe checkout URL');
            }

            logger.info(`Stripe Checkout Session created successfully: ${checkoutSession.id}, URL: ${checkoutSession.url}`);
            return { checkoutUrl: checkoutSession.url };
        } catch (error) {
            logger.error(`Failed to start Stripe funding for user ${user.id}: ${error}`);
            throw error instanceof Error ? error : new Error('Unexpected error starting Stripe funding');
        }
    }

    /**
     * Handles incoming Stripe webhook events.
     *
     * @param req - The Express request object containing the webhook payload.
     * 
     * @returns A response indicating the event was received successfully.
     * 
     * @throws Error if the signature is invalid or processing fails.
     */
    static async handleWebhook(req: Request): Promise<{ received: true }> {
        const sig = req.headers['stripe-signature'];

        if (!sig) {
            throw new Error('Missing Stripe signature');
        }

        let event: Stripe.Event;

        try {
            event = StripeClient.constructWebhookEvent(req.body as Buffer, sig as string);
        } catch (err) {
            logger.error(`Stripe webhook signature validation failed: ${err}`);
            throw new Error('Invalid Stripe webhook signature');
        }


        const fundingTransactionRepository = AppDataSource.getRepository(FundingTransaction);
        const userRepository = AppDataSource.getRepository(User);

        if (event.type === 'checkout.session.completed') {
            const session = event.data.object as Stripe.Checkout.Session;
            const sessionId = session.id;
            const userId = session.metadata?.userId;
            const paymentIntentId = session.payment_intent as string | undefined;
            const paymentStatus = session.payment_status;

            logger.info(`Received checkout.session.completed event for session ${sessionId}, payment_status: ${paymentStatus}, userId: ${userId}`);

            if (!userId) {
                logger.warn(`Checkout session ${sessionId} missing userId in metadata`);
                return { received: true };
            }

            if (paymentStatus !== 'paid') {
                logger.warn(`Checkout session ${sessionId} payment status is ${paymentStatus}, not processing`);
                return { received: true };
            }

            await this.processCompletedSession(session);
        }

        // Keep PaymentIntent handler for backward compatibility (if someone uses old flow)
        if (event.type === 'payment_intent.succeeded') {
            const paymentIntent = event.data.object as Stripe.PaymentIntent;
            const paymentIntentId = paymentIntent.id;
            const userId = paymentIntent.metadata.userId;

            try {
                const tx = await fundingTransactionRepository.findOneBy({
                    metadata: { stripePaymentIntentId: paymentIntentId },
                });

                if (!tx || tx.status !== TransactionStatus.PENDING) {
                    logger.warn(`No matching pending funding transaction found for PaymentIntent ${paymentIntentId}`);

                    return { received: true };
                }

                tx.status = TransactionStatus.COMPLETED;
                tx.completedAt = new Date();
                await fundingTransactionRepository.save(tx);

                const user = await userRepository.findOneByOrFail({ id: userId });

                // 2. Record Entry (we don't know tier yet)
                const ledgerEntry = await FundingLedgerService.recordEntry({
                    user: user,
                    type: 'FUND',
                    amountCents: tx.amountCents,
                    sourceTransaction: tx,
                    fundingTierAtTime: undefined,
                    metadata: { paymentIntentId: paymentIntentId },
                });

                // 3. Calculate Total
                const totalFunded = await FundingLedgerService.calculateTotalFunded(userId);
                const tier = FundingTierService.getTier(totalFunded);

                // 4. Update User
                await userRepository.update(userId, {
                    funded: true,
                    totalFundedCents: totalFunded,
                    fundingTier: tier ? (tier.name as FundingTier) : null,
                    fundedAt: new Date(),
                });

                // 5. Update Ledger Entry Tier
                if (tier) {
                    ledgerEntry.fundingTierAtTime = tier.name as FundingTier;
                    await AppDataSource.getRepository(FundingLedgerEntry).save(ledgerEntry);
                }

                logger.info(`Funding transaction completed for user ${userId}, total funded: ${totalFunded}`);

                const currentBonusTier = user.matchBonusTier
                    ? FundingTierService.getTierByName(user.matchBonusTier)
                    : null;

                const shouldUpgradeBonus =
                    !currentBonusTier || (tier && tier.matchBonusCents > currentBonusTier.matchBonusCents);

                if (shouldUpgradeBonus && tier?.matchBonusCents) {
                    if (currentBonusTier?.matchBonusCents) {
                        await FundingLedgerService.recordEntry({
                            user,
                            type: 'ADJUSTMENT',
                            amountCents: -currentBonusTier.matchBonusCents,
                            sourceTransaction: tx,
                            fundingTierAtTime: currentBonusTier.name as FundingTier,
                            metadata: {
                                reason: 'Revoked previous bonus match',
                                originalTier: currentBonusTier.name,
                            },
                        });
                    }

                    await FundingLedgerService.recordEntry({
                        user,
                        type: 'BONUS',
                        amountCents: tier.matchBonusCents,
                        sourceTransaction: tx,
                        fundingTierAtTime: tier.name as FundingTier,
                        metadata: {
                            reason: 'Granted new bonus match',
                            triggeredByFundingAmount: tx.amountCents,
                        },
                    });

                    user.matchBonusTier = tier.name;
                    await userRepository.save(user);
                }
                await EmailQueue.getInstance().addStandardJob('send-email', {
                    email: user.email,
                    templateId: config.SENDGRID.FUNDING_COMPLETED_EMAIL_TEMPLATE_ID,
                    data: {
                        amount: `$${(tx.amountCents / 100).toFixed(2)}`,
                        dashboard_link: `${config.FRONTEND_URL}/waitlist/dashboard`,
                        funding_tier: tier?.name || 'None',
                    },
                });
            } catch (error) {
                logger.error(`Error processing payment_intent.succeeded for ${paymentIntentId}: ${error}`);
            }
        }

        if (event.type === 'payment_intent.payment_failed') {
            const paymentIntent = event.data.object as Stripe.PaymentIntent;
            const paymentIntentId = paymentIntent.id;

            try {
                const tx = await fundingTransactionRepository.findOneBy({
                    metadata: { stripePaymentIntentId: paymentIntentId },
                });

                if (!tx || tx.status !== TransactionStatus.PENDING) {
                    logger.warn(`No matching pending transaction for failed PaymentIntent ${paymentIntentId}`);

                    return { received: true };
                }

                tx.status = TransactionStatus.FAILED;
                await fundingTransactionRepository.save(tx);

                logger.warn(`Marked transaction as FAILED for PaymentIntent ${paymentIntentId}`);

                const user = await userRepository.findOneByOrFail({ id: tx.user.id });

                await FundingLedgerService.recordEntry({
                    user,
                    type: 'ADJUSTMENT',
                    amountCents: 0,
                    sourceTransaction: tx,
                    metadata: { reason: 'Payment failed', paymentIntentId: paymentIntentId },
                });

                await EmailQueue.getInstance().addStandardJob('send-email', {
                    email: user.email,
                    templateId: config.SENDGRID.FUNDING_FAILED_EMAIL_TEMPLATE_ID,
                    data: {
                        amount: `$${(tx.amountCents / 100).toFixed(2)}`,
                        retry_link: `${config.FRONTEND_URL}/waitlist/fund`,
                    },
                });
            } catch (error) {
                logger.error(`Error handling failed PaymentIntent ${paymentIntentId}: ${error}`);
            }
        }

        if (event.type === 'charge.refunded') {
            const charge = event.data.object as Stripe.Charge;
            const paymentIntentId = charge.payment_intent as string;

            try {
                const tx = await fundingTransactionRepository.findOneBy({
                    metadata: { stripePaymentIntentId: paymentIntentId },
                });

                if (!tx || tx.status !== TransactionStatus.COMPLETED) {
                    logger.warn(`No matching completed transaction for refund on PaymentIntent ${paymentIntentId}`);
                    return { received: true };
                }

                tx.status = TransactionStatus.REFUNDED;
                await fundingTransactionRepository.save(tx);

                const userId = tx.user.id;
                const user = await userRepository.findOneByOrFail({ id: userId });

                const ledgerEntry = await FundingLedgerService.recordEntry({
                    user,
                    type: 'REFUND',
                    amountCents: -tx.amountCents,
                    sourceTransaction: tx,
                    fundingTierAtTime: undefined,
                    metadata: { paymentIntentId: paymentIntentId, chargeId: charge.id },
                });

                const totalFunded = await FundingLedgerService.calculateTotalFunded(userId);
                const tier = FundingTierService.getTier(totalFunded);

                await userRepository.update(userId, {
                    totalFundedCents: totalFunded,
                    fundingTier: tier ? (tier.name as FundingTier) : null,
                    funded: totalFunded > 0,
                    fundedAt: totalFunded > 0 ? new Date() : null,
                });

                if (tier) {
                    ledgerEntry.fundingTierAtTime = tier.name as FundingTier;
                    await AppDataSource.getRepository(FundingLedgerEntry).save(ledgerEntry);
                }

                logger.info(`Marked transaction as REFUNDED and updated user ${userId}, new total: ${totalFunded}`);

                const previousBonusTier = user.matchBonusTier
                    ? FundingTierService.getTierByName(user.matchBonusTier)
                    : null;

                const bonusShouldBeRevoked =
                    previousBonusTier && (!tier || previousBonusTier.matchBonusCents > tier.matchBonusCents);

                if (bonusShouldBeRevoked) {
                    // Check if ADJUSTMENT already exists (refundFullBalance might have created it)
                    const ledgerRepository = AppDataSource.getRepository(FundingLedgerEntry);
                    const existingAdjustment = await ledgerRepository.findOne({
                        where: {
                            userId: userId,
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
                            fundingTierAtTime: previousBonusTier.name as FundingTier,
                            metadata: {
                                reason: 'Revoked match bonus due to refund',
                                refundAmount: tx.amountCents,
                            },
                        });
                    } else {
                        logger.info(`ADJUSTMENT entry already exists for transaction ${tx.id}, webhook skipping duplicate`);
                    }

                    // Recalculate total after removing bonus
                    const updatedTotalFunded = await FundingLedgerService.calculateTotalFunded(userId);
                    const updatedTier = FundingTierService.getTier(updatedTotalFunded);

                    await userRepository.update(userId, {
                        totalFundedCents: updatedTotalFunded,
                        fundingTier: updatedTier ? (updatedTier.name as FundingTier) : null,
                        funded: updatedTotalFunded > 0,
                        matchBonusTier: updatedTier?.name || null,
                    });
                }

                await EmailQueue.getInstance().addStandardJob('send-email', {
                    email: user.email,
                    templateId: config.SENDGRID.FUNDING_REFUNDED_EMAIL_TEMPLATE_ID,
                    data: {
                        amount: `$${(tx.amountCents / 100).toFixed(2)}`,
                        updated_total: `$${(totalFunded / 100).toFixed(2)}`,
                        funding_tier: tier?.name || 'None',
                    },
                });
            } catch (error) {
                logger.error(`Error handling refund for charge ${charge.id}: ${error}`);
            }
        }

        return { received: true };
    }

    /**
     * Verifies a Stripe Checkout Session and completes the transaction if paid.
     * 
     * @param sessionId - The Stripe Checkout Session ID.
     * 
     * @returns True if verified and processed, false otherwise.
     */
    static async verifySession(sessionId: string): Promise<boolean> {
        try {
            const session = await StripeClient.getStripe().checkout.sessions.retrieve(sessionId);

            if (session.payment_status === 'paid') {
                await this.processCompletedSession(session);
                return true;
            }

            return false;
        } catch (error) {
            logger.error(`Error verifying session ${sessionId}: ${error}`);
            return false;
        }
    }

    /**
     * Processes a completed Stripe Checkout Session.
     */
    private static async processCompletedSession(session: Stripe.Checkout.Session): Promise<void> {
        const sessionId = session.id;
        const userId = session.metadata?.userId;
        const paymentIntentId = session.payment_intent as string | undefined;

        const result = await AppDataSource.transaction(async (transactionalEntityManager) => {
            const fundingTransactionRepository = transactionalEntityManager.getRepository(FundingTransaction);
            const userRepository = transactionalEntityManager.getRepository(User);
            const fundingLedgerRepository = transactionalEntityManager.getRepository(FundingLedgerEntry);

            // Check if we have already recorded this in the ledger (Idempotency Key)
            const existingLedgerEntry = await fundingLedgerRepository
                .createQueryBuilder('entry')
                .where("entry.metadata->>'checkoutSessionId' = :sessionId", { sessionId })
                .getOne();

            if (existingLedgerEntry) {
                logger.info(`Session ${sessionId} already processed in ledger. Skipping.`);
                return;
            }

            // Find the transaction
            let tx = await fundingTransactionRepository
                .createQueryBuilder('tx')
                .where("tx.metadata->>'stripeCheckoutSessionId' = :sessionId", { sessionId })
                .getOne();

            // Fallback search if not found by specific metadata key (legacy/robustness)
            if (!tx) {
                const candidates = await fundingTransactionRepository.find({
                    where: { method: 'stripe', status: TransactionStatus.PENDING } as any
                });
                tx = candidates.find(c => c.metadata?.stripeCheckoutSessionId === sessionId) || null;
            }

            // If still not found, check if it was already marked completed but ledger failed
            if (!tx) {
                const completedCandidates = await fundingTransactionRepository.find({
                    where: { method: 'stripe', status: TransactionStatus.COMPLETED } as any
                });
                tx = completedCandidates.find(c => c.metadata?.stripeCheckoutSessionId === sessionId) || null;
            }

            if (!tx) {
                logger.warn(`No matching funding transaction found for Checkout Session ${sessionId}.`);
                return;
            }

            // Update Transaction
            if (paymentIntentId && tx.metadata) {
                tx.metadata.stripePaymentIntentId = paymentIntentId;
            }
            tx.status = TransactionStatus.COMPLETED;
            tx.completedAt = new Date();
            await fundingTransactionRepository.save(tx);

            // User & Ledger Logic
            const user = await userRepository.findOneByOrFail({ id: userId });

            // Create Ledger Entry
            const ledgerEntry = fundingLedgerRepository.create({
                user: user,
                userId: user.id,
                type: 'FUND',
                amountCents: Number(tx.amountCents),
                sourceTransaction: tx,
                fundingTierAtTime: null, // Will update momentarily
                metadata: { checkoutSessionId: sessionId },
            });
            await fundingLedgerRepository.save(ledgerEntry);

            // Calculate Total (Now includes the mock-saved entry if we were doing this purely in SQL sum, 
            // but our service might use a separate repo instance. 
            // Better to use the transactional repo for calculation if possible, 
            // OR relying on the service knowing about the db state.
            // Since `FundingLedgerService.calculateTotalFunded` uses `AppDataSource.getRepository`, 
            // it might NOT see the uncommitted transaction data if isolation level is high.
            // Safe bet: Re-implement summation here using the transactional repo.
            const allEntries = await fundingLedgerRepository.find({ where: { userId: user.id } });
            const totalFunded = allEntries.reduce((sum, e) => sum + Number(e.amountCents), 0);

            const tier = FundingTierService.getTier(totalFunded);

            // Update User
            await userRepository.update(userId!, {
                funded: true,
                totalFundedCents: totalFunded,
                fundingTier: tier ? (tier.name as FundingTier) : null,
                fundedAt: new Date(),
            });

            // Update Ledger Tier
            if (tier) {
                ledgerEntry.fundingTierAtTime = tier.name as FundingTier;
                await fundingLedgerRepository.save(ledgerEntry);
            }

            // Bonus Logic
            const currentBonusTier = user.matchBonusTier
                ? FundingTierService.getTierByName(user.matchBonusTier)
                : null;

            const shouldUpgradeBonus =
                !currentBonusTier || (tier && tier.matchBonusCents > currentBonusTier.matchBonusCents);

            if (shouldUpgradeBonus && tier?.matchBonusCents) {
                // Revoke old
                if (currentBonusTier?.matchBonusCents) {
                    const adjustment = fundingLedgerRepository.create({
                        user,
                        userId: user.id,
                        type: 'ADJUSTMENT',
                        amountCents: -Number(currentBonusTier.matchBonusCents),
                        sourceTransaction: tx,
                        fundingTierAtTime: currentBonusTier.name as FundingTier,
                        metadata: {
                            reason: 'Revoked previous bonus match',
                            originalTier: currentBonusTier.name,
                        },
                    });
                    await fundingLedgerRepository.save(adjustment);
                }

                // Grant new
                const bonus = fundingLedgerRepository.create({
                    user,
                    userId: user.id,
                    type: 'BONUS',
                    amountCents: Number(tier.matchBonusCents),
                    sourceTransaction: tx,
                    fundingTierAtTime: tier.name as FundingTier,
                    metadata: {
                        reason: 'Granted new bonus match',
                        triggeredByFundingAmount: Number(tx.amountCents),
                    },
                });
                await fundingLedgerRepository.save(bonus);

                user.matchBonusTier = tier.name;
                await userRepository.save(user);
            }

            logger.info(`Successfully processed session ${sessionId}. Total funded: ${totalFunded}`);

            return {
                email: user.email,
                amountCents: tx.amountCents,
                totalFunded,
                tierName: tier?.name
            };
        });

        if (result) {
            await EmailQueue.getInstance().addStandardJob('send-email', {
                email: result.email,
                templateId: config.SENDGRID.FUNDING_COMPLETED_EMAIL_TEMPLATE_ID,
                data: {
                    amount: `$${(result.amountCents / 100).toFixed(2)}`,
                    total_funded: `$${(result.totalFunded / 100).toFixed(2)}`,
                    funding_tier: result.tierName || 'None',
                    dashboard_link: `${config.FRONTEND_URL}/waitlist/dashboard`,
                },
            });
        }
    }

    /**
     * Refunds a completed transaction.
     *
     * @param tx - The transaction to refund.
     * @throws Error if refund fails.
     */
    static async refundTransaction(tx: FundingTransaction): Promise<void> {
        let paymentIntentId = tx.metadata?.stripePaymentIntentId;

        if (!paymentIntentId && (tx.metadata?.stripeCheckoutSessionId || tx.metadata?.checkoutSessionId)) {
            const sessionId = tx.metadata?.stripeCheckoutSessionId || tx.metadata?.checkoutSessionId;
            try {
                const session = await StripeClient.getStripe().checkout.sessions.retrieve(sessionId);
                paymentIntentId = session.payment_intent as string;
            } catch (error) {
                logger.error(`Failed to retrieve session ${sessionId} for refund: ${error}`);
            }
        }

        if (!paymentIntentId) {
            throw new Error(`Cannot refund transaction ${tx.id}: Missing Stripe PaymentIntent ID`);
        }

        await StripeClient.refundPaymentIntent(paymentIntentId);
    }
}
