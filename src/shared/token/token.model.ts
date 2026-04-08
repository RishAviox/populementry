import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    Index
} from 'typeorm';
import { User } from '../../modules/user/user.model';

@Entity()
export class Token {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Index()
    @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: true })
    user!: User | null;

    @Index()
    @Column({ unique: true, length: 64 })
    token!: string;

    @Index()
    @Column({ default: false })
    used!: boolean;

    @Index()
    @Column({ type: 'enum', enum: ['CONFIRMATION', 'ACCESS', 'INVITE'] })
    type!: 'CONFIRMATION' | 'ACCESS' | 'INVITE';

    @Column({ type: 'varchar', nullable: true })
    email!: string | null;    

    @CreateDateColumn()
    createdAt!: Date;

    @UpdateDateColumn()
    updatedAt!: Date;

    @Index()
    @Column()
    expiresAt!: Date;
}
