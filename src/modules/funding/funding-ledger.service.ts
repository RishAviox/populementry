import { AppDataSource } from '../../lib/db';
import { EntityManager } from 'typeorm';
import { FundingLedgerEntry, LedgerEntryType } from './funding-ledger-entry.model';
import { FundingTransaction } from '../../shared/transactions/funding-transaction.model';
import { FundingTier } from '../../enums/funding/funding-tier.enum';
import { User } from '../user/user.model';
import logger from '../../common/logger';

export class FundingLedgerService {
    /**
     * Records a new ledger entry for a funding event.
     *
     * @param params - Entry parameters
     * 
     * @returns The saved ledger entry
     * 
     * @throws Error if the entry cannot be saved
     */
    static async recordEntry(params: {
        user: User;
        type: LedgerEntryType;
        amountCents: number;
        sourceTransaction?: FundingTransaction;
        fundingTierAtTime?: FundingTier;
        metadata?: Record<string, any>;
    }, transactionManager?: EntityManager): Promise<FundingLedgerEntry> {
        const repository = transactionManager
            ? transactionManager.getRepository(FundingLedgerEntry)
            : AppDataSource.getRepository(FundingLedgerEntry);

        const entry = repository.create({
            user: params.user,
            userId: params.user.id,
            type: params.type,
            amountCents: params.amountCents,
            sourceTransaction: params.sourceTransaction,
            sourceTransactionId: params.sourceTransaction?.id,
            fundingTierAtTime: params.fundingTierAtTime ?? null,
            metadata: params.metadata,
        });

        try {
            return await repository.save(entry);
        } catch (error) {
            logger.error(`Failed to save funding ledger entry: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to save funding ledger entry');
        }
    }

    /**
     * Retrieves all ledger entries for a given user, ordered chronologically.
     *
     * @param userId - The user’s ID
     * 
     * @returns An array of ledger entries
     */
    static async getLedgerForUser(userId: string, transactionManager?: EntityManager): Promise<FundingLedgerEntry[]> {
        const repository = transactionManager
            ? transactionManager.getRepository(FundingLedgerEntry)
            : AppDataSource.getRepository(FundingLedgerEntry);

        return repository.find({
            where: { userId },
            order: { createdAt: 'ASC' },
        });
    }

    /**
     * Calculates the user's current total funded amount based on the ledger.
     *
     * @param userId - The user's ID
     * 
     * @returns Sum of all funding-related entries
     * 
     * @throws Error if the calculation fails
     */
    static async calculateTotalFunded(userId: string, transactionManager?: EntityManager): Promise<number> {
        try {
            const entries = await this.getLedgerForUser(userId, transactionManager);

            return entries.reduce((sum, entry) => sum + Number(entry.amountCents), 0);
        } catch (error) {
            logger.error(`Failed to calculate total funded for user ${userId}: ${error}`);
            throw error instanceof Error ? error : new Error('Failed to calculate total funded amount');
        }
    }
}
