import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    VersionColumn,
    CreateDateColumn,
    Index
} from 'typeorm';
import { FundingTier } from '../../enums/funding/funding-tier.enum';

@Entity('users')
export class User {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Index()
    @Column({ unique: true })
    email!: string;

    @Index()
    @Column({ unique: true })
    referralCode!: string;

    @Column({ nullable: true })
    FNAME?: string;

    @Column({ nullable: true})
    LNAME?: string;

    @Column({ default: 0 })
    referrals!: number;

    @CreateDateColumn()
    joinedAt!: Date;

    @Index()
    @Column({ type: 'bigint', default: 0 })
    priority!: number;

    @Column({ default: false })
    confirmed!: boolean;

    @Column({ default: 0 })
    lastMilestone!: number;

    @Column({ type: 'bigint', default: 0 })
    lastProgressEmailSent!: number;

    @Column({ default: false })
    funded!: boolean;

    @Column({ type: 'bigint', default: 0 })
    totalFundedCents!: number;

    @Column({ type: 'enum', enum: FundingTier, nullable: true })
    fundingTier!: FundingTier | null;
      
    @Column({ type: 'timestamp', nullable: true })
    fundedAt!: Date | null;

    @Column({ type: 'varchar', nullable: true })
    matchBonusTier?: string | null;

    @Column({ type: 'varchar', nullable: true })
    lastReferralTier?: string | null;

    @Column({ type: 'timestamp', nullable: true })
    lastReferralTierChange?: Date | null;

    @Column({ type: 'varchar', nullable: true })
    registeredWithReferralCode?: string | null;  // Stores the referrer's code used during registration
    
    @VersionColumn()
    version!: number;
}
