import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    ManyToOne,
    JoinColumn,
    Index
} from 'typeorm';
import { User } from '../user/user.model';
import { FundingTransaction } from '../../shared/transactions/funding-transaction.model';
import { FundingTier } from '../../enums/funding/funding-tier.enum';

export type LedgerEntryType = 'FUND' | 'REFUND' | 'BONUS' | 'ADJUSTMENT';

@Entity('funding_ledger_entries')
export class FundingLedgerEntry {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @ManyToOne(() => User, { nullable: false })
    @JoinColumn({ name: 'user_id' })
    user!: User;

    @Index()
    @Column({ name: 'user_id' })
    userId!: string;

    @Column({ type: 'enum', enum: ['FUND', 'REFUND', 'BONUS', 'ADJUSTMENT'] })
    type!: LedgerEntryType;

    @Column({ type: 'bigint' })
    amountCents!: number;

    @ManyToOne(() => FundingTransaction, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'source_transaction_id' })
    sourceTransaction?: FundingTransaction;

    @Index()
    @Column({ name: 'source_transaction_id', nullable: true })
    sourceTransactionId?: string;

    @Column({ type: 'enum', enum: FundingTier, nullable: true})
    fundingTierAtTime?: FundingTier | null;

    @Column({ type: 'jsonb', nullable: true })
    metadata?: Record<string, any>;

    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
}
