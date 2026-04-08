import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    Index,
} from 'typeorm';
import { User } from '../../modules/user/user.model';
import { TransactionStatus } from '../../enums/funding/transaction-status.enum';

@Entity('funding_transactions')
export class FundingTransaction {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @ManyToOne(() => User, (user) => user.id, { onDelete: 'CASCADE' })
    user!: User;

    @Index()
    @Column({ type: 'int' })
    amountCents!: number;

    @Column({ type: 'varchar', default: 'USD' })
    currency!: string;

    @Index()
    @Column({ type: 'enum', enum: TransactionStatus, default: TransactionStatus.PENDING }) 
    status!: TransactionStatus ;

    @Column({ type: 'varchar' })
    method!: string;

    @Column({ type: 'jsonb', nullable: true })
    metadata?: Record<string, any>;

    @Column({ type: 'timestamp with time zone', nullable: true })
    completedAt?: Date;

    @Column({ type: 'timestamp with time zone', nullable: true })
    failedAt?: Date;

    @Column({ type: 'timestamp with time zone', nullable: true })
    refundedAt?: Date;

    @CreateDateColumn()
    createdAt!: Date;

    @UpdateDateColumn()
    updatedAt!: Date;
}
