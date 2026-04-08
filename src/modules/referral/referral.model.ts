import {
    Entity,
    PrimaryGeneratedColumn,
    CreateDateColumn,
    ManyToOne,
    Index
} from 'typeorm';

import { User } from '../user/user.model';

@Entity()
@Index(['referrer', 'referred'], { unique: true })
export class Referral {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Index()
    @ManyToOne(() => User, { onDelete: 'CASCADE' })
    referrer!: User;

    @Index()
    @ManyToOne(() => User, { onDelete: 'CASCADE' })
    referred!: User;

    @CreateDateColumn()
    createdAt!: Date;
}
