import { AppDataSource } from '../../src/lib/db';
import { User } from '../../src/modules/user/user.model';
import { Token } from '../../src/shared/token/token.model';
import { FundingTransaction } from '../../src/shared/transactions/funding-transaction.model';
import { TransactionStatus } from '../../src/enums/funding/transaction-status.enum';

export const seedUser = async (userData: Partial<User>, tokenValue?: string, type: 'CONFIRMATION' | 'ACCESS' | 'INVITE' = 'CONFIRMATION') => {
    const userRepository = AppDataSource.getRepository(User);
    const tokenRepository = AppDataSource.getRepository(Token);

    const user = userRepository.create(userData);
    await userRepository.save(user);

    if (tokenValue) {
        const token = tokenRepository.create({
            token: tokenValue,
            type,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            used: false,
            user,
        });
        await tokenRepository.save(token);
    }

    return user;
};

export const seedToken = async (
    tokenValue: string,
    type: 'CONFIRMATION' | 'ACCESS' | 'INVITE',
    emailOrUser: string | User,
    expiresInMinutes: number = 24 * 60,
    used: boolean = false
): Promise<Token> => {
    const tokenRepository = AppDataSource.getRepository(Token);
    const userRepository = AppDataSource.getRepository(User);

    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + expiresInMinutes);

    const tokenData: Partial<Token> = {
        token: tokenValue,
        type,
        expiresAt,
        used,
    };

    if (type === 'INVITE') {
        (tokenData as any).email = emailOrUser as string;
    } else {
        if (typeof emailOrUser === 'string') {
            const user = await userRepository.findOneBy({ email: emailOrUser });
            if (!user) {
                throw new Error(`User with email ${emailOrUser} not found.`);
            }

            tokenData.user = user;
        } else {
            tokenData.user = emailOrUser;
        }
    }

    const token = tokenRepository.create(tokenData);
    await tokenRepository.save(token);
    return token;
};

export type SeedTxnBase = {
    amountCents?: number;
    status?: TransactionStatus;
    createdAt?: Date;
    updatedAt?: Date;
};

export const seedPayPalTransaction = async (user: User, orderId: string, opts: SeedTxnBase = {}): Promise<FundingTransaction> => {
    const repo = AppDataSource.getRepository(FundingTransaction);
    const {
        amountCents = 2500,
        status = TransactionStatus.PENDING,
        createdAt = new Date(),
        updatedAt = new Date(),
    } = opts;

    const txn = repo.create({
        user,
        amountCents,
        currency: 'USD',
        status,
        method: 'paypal',
        metadata: { paypalOrderId: orderId },
        createdAt,
        updatedAt,
    });

    return repo.save(txn);
};

export const seedPendingPayPalTransaction = (user: User, orderId: string, amountCents = 2500) =>
    seedPayPalTransaction(user, orderId, { amountCents, status: TransactionStatus.PENDING });

export const seedCompletedPayPalTransaction = (user: User, orderId: string, amountCents = 2500) =>
    seedPayPalTransaction(user, orderId, { amountCents, status: TransactionStatus.COMPLETED });

export const seedStripeTransaction = async (user: User, paymentIntentId: string, opts: SeedTxnBase = {}): Promise<FundingTransaction> => {
    const repo = AppDataSource.getRepository(FundingTransaction);
    const {
        amountCents = 2500,
        status = TransactionStatus.PENDING,
        createdAt = new Date(),
        updatedAt = new Date(),
    } = opts;

    const txn = repo.create({
        user,
        amountCents,
        currency: 'USD',
        status,
        method: 'stripe',
        metadata: { stripePaymentIntentId: paymentIntentId },
        createdAt,
        updatedAt,
    });

    return repo.save(txn);
};

export const seedPendingStripeTransaction = (user: User, paymentIntentId: string, amountCents = 2500) =>
    seedStripeTransaction(user, paymentIntentId, { amountCents, status: TransactionStatus.PENDING });

export const seedCompletedStripeTransaction = (user: User, paymentIntentId: string, amountCents = 2500) =>
    seedStripeTransaction(user, paymentIntentId, { amountCents, status: TransactionStatus.COMPLETED });

export const clearFundingTransactions = async () => {
    const repo = AppDataSource.getRepository(FundingTransaction);
    await repo.delete({});
};
