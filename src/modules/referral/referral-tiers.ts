export interface IReferralRewardTier {
    name: string;
    maxPosition: number;
    type: 'Stocks' | 'Trades';
    amount: number;
    duration: number | null; // Duration in years
    description?: string;
}

export const REFERRAL_REWARD_TIERS: IReferralRewardTier[] = [
    {
        name: 'Top Referrer',
        maxPosition: 1,
        type: 'Stocks',
        amount: 100000,
        duration: null,
        description: 'Top referrer receives 100,000 shares in Populemetry.',
    },
    {
        name: 'Top 10',
        maxPosition: 10,
        type: 'Stocks',
        amount: 10000,
        duration: null,
        description: 'Top 10 referrers receive 10,000 shares in Populemetry.',
    },
    {
        name: 'Top 100',
        maxPosition: 100,
        type: 'Trades',
        amount: Infinity,
        duration: null,
        description: 'Unlimited free trades forever.',
    },
    {
        name: 'Top 200',
        maxPosition: 200,
        type: 'Trades',
        amount: Infinity,
        duration: 1,
        description: 'Unlimited free trades for 1 year.',
    },
    {
        name: 'Top 1,000',
        maxPosition: 1000,
        type: 'Trades',
        amount: 1000,
        duration: null,
        description: '1,000 free trades at launch.',
    },
    {
        name: 'Participant',
        maxPosition: Infinity,
        type: 'Trades',
        amount: 10,
        duration: null,
        description: 'Everyone gets 10 free trades just for joining.',
    },
];
