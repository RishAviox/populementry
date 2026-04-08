import { AppDataSource } from '../../lib/db';
import { EntityManager } from 'typeorm';
import { FundingTransaction } from './funding-transaction.model';
import { TransactionStatus } from '../../enums/funding/transaction-status.enum';
import { FundingTransactionNotFoundError } from '../../common/errors';
import logger from '../../common/logger';

export class TransactionsService {
    /**
     * Creates a new funding transaction.
     * 
     * @param transaction - Partial funding transaction data.
     * 
     * @returns The created funding transaction.
     * 
     * @throws Error if the transaction cannot be created.
     */
    static async create(transaction: Partial<FundingTransaction>): Promise<FundingTransaction> {
        try {
            const repository = AppDataSource.getRepository(FundingTransaction);
            const tx = repository.create(transaction);

            return await repository.save(tx);
        } catch (error) {
            logger.error(`Failed to create funding transaction: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to create funding transaction');
        }
    }

    /**
     * Finds a funding transaction by Stripe PaymentIntent ID.
     * 
     * @param intentId - The Stripe PaymentIntent ID to search for.
     * 
     * @returns The funding transaction if found, otherwise null.
     * 
     * @throws FundingTransactionNotFoundError if no transaction is found.
     * @throws Error if there is an issue querying the database.
     */
    static async findByStripePaymentIntentId(intentId: string): Promise<FundingTransaction> {
        try {
            const repository = AppDataSource.getRepository(FundingTransaction);
            const tx = await repository.findOne({
                where: { metadata: { stripePaymentIntentId: intentId } } as any,
                relations: { user: true },
            });

            if (!tx) {
                throw new FundingTransactionNotFoundError(`Funding transaction not found for Stripe PaymentIntent ID: ${intentId}`);
            }

            return tx;
        } catch (error) {
            logger.error(`Error finding transaction with Stripe PaymentIntent ID ${intentId}: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to find funding transaction by Stripe PaymentIntent ID');
        }
    }

    /**
     * Finds a funding transaction by PayPal Order ID.
     * 
     * @param orderId - The PayPal Order ID to search for.
     * 
     * @returns The funding transaction if found, otherwise null.
     * 
     * @throws FundingTransactionNotFoundError if no transaction is found.
     * @throws Error if there is an issue querying the database.
     */
    static async findByPayPalOrderId(orderId: string): Promise<FundingTransaction> {
        try {
            const repository = AppDataSource.getRepository(FundingTransaction);
            const tx = await repository.findOne({
                where: { metadata: { paypalOrderId: orderId } } as any,
                relations: { user: true },
            });

            if (!tx) {
                throw new FundingTransactionNotFoundError(`Funding transaction not found for PayPal Order ID: ${orderId}`);
            }

            return tx;
        } catch (error) {
            logger.error(`Error finding transaction with PayPal Order ID ${orderId}: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to find funding transaction by PayPal Order ID');
        }
    }

    /**
     * Saves an updated funding transaction.
     * 
     * @param transaction - The funding transaction to save.
     * 
     * @returns The saved funding transaction.
     * 
     * @throws Error if the transaction cannot be saved.
     */
    static async save(transaction: FundingTransaction, transactionManager?: EntityManager): Promise<FundingTransaction> {
        try {
            const repository = transactionManager
                ? transactionManager.getRepository(FundingTransaction)
                : AppDataSource.getRepository(FundingTransaction);

            return await repository.save(transaction);
        } catch (error) {
            logger.error(`Failed to save funding transaction ${transaction.id}: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to save funding transaction');
        }
    }

    /**
     * Marks a funding transaction as completed.
     * 
     * @param tx - The funding transaction to mark as completed.
     * 
     * @returns The updated funding transaction if successful.
     * 
     * @throws Error if the transaction is not in a pending state or cannot be marked as completed.
     */
    static async markCompleted(tx: FundingTransaction, transactionManager?: EntityManager): Promise<FundingTransaction> {
        if (tx.status !== TransactionStatus.PENDING) {
            const msg = `Cannot complete transaction ${tx.id} with status ${tx.status}`;

            logger.warn(msg);
            throw new Error(msg);
        }

        tx.status = TransactionStatus.COMPLETED;
        tx.completedAt = new Date();

        return this.save(tx, transactionManager);
    }

    /**
     * Marks a funding transaction as failed.
     * 
     * @param tx - The funding transaction to mark as failed.
     * 
     * @returns The updated funding transaction if successful.
     * 
     * @throws Error if the transaction is not in a pending state or cannot be marked as failed.
     */
    static async markFailed(tx: FundingTransaction, transactionManager?: EntityManager): Promise<FundingTransaction> {
        if (tx.status !== TransactionStatus.PENDING) {
            const msg = `Cannot mark transaction ${tx.id} as failed from status ${tx.status}`;

            logger.warn(msg);
            throw new Error(msg);
        }

        tx.status = TransactionStatus.FAILED;
        tx.failedAt = new Date();

        return this.save(tx, transactionManager);
    }

    /**
     * Marks a funding transaction as refunded.
     * 
     * @param tx - The funding transaction to mark as refunded.
     * 
     * @returns The updated funding transaction if successful.
     * 
     * @throws Error if the transaction is not in a completed state or cannot be marked as refunded.
     */
    static async markRefunded(tx: FundingTransaction, transactionManager?: EntityManager): Promise<FundingTransaction> {
        if (tx.status !== TransactionStatus.COMPLETED) {
            const msg = `Cannot refund transaction ${tx.id} with status ${tx.status}`;

            logger.warn(msg);
            throw new Error(msg);
        }

        tx.status = TransactionStatus.REFUNDED;
        tx.refundedAt = new Date();

        return this.save(tx, transactionManager);
    }
}
