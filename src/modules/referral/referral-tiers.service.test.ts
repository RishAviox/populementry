import { ReferralTierService } from './referral-tiers.service';
import { REFERRAL_REWARD_TIERS } from './referral-tiers';

describe('ReferralTierService', () => {
    describe('getTierByPosition', () => {
        it('should return the Top Referrer tier for position 1', () => {
            const tier = ReferralTierService.getTierByPosition(1);

            expect(tier.name).toBe('Top Referrer');
        });

        it('should return the Top 10 tier for position 5', () => {
            const tier = ReferralTierService.getTierByPosition(5);

            expect(tier.name).toBe('Top 10');
        });

        it('should return the Top 100 tier for position 50', () => {
            const tier = ReferralTierService.getTierByPosition(50);

            expect(tier.name).toBe('Top 100');
        });

        it('should return the Top 200 tier for position 150', () => {
            const tier = ReferralTierService.getTierByPosition(150);

            expect(tier.name).toBe('Top 200');
        });

        it('should return the Top 1,000 tier for position 500', () => {
            const tier = ReferralTierService.getTierByPosition(500);

            expect(tier.name).toBe('Top 1,000');
        });

        it('should return the Participant tier for position 99999', () => {
            const tier = ReferralTierService.getTierByPosition(99999);

            expect(tier.name).toBe('Participant');
        });
    });

    describe('getAllTiers', () => {
        it('should return all referral tiers', () => {
            const allTiers = ReferralTierService.getAllTiers();

            expect(allTiers).toHaveLength(REFERRAL_REWARD_TIERS.length);
            expect(allTiers).toEqual(expect.arrayContaining(REFERRAL_REWARD_TIERS));
        });
    });

    describe('getTierByName', () => {
        it('should return the correct tier when given a valid name', () => {
            const tier = ReferralTierService.getTierByName('Top 1,000');

            expect(tier).toBeDefined();
            expect(tier?.maxPosition).toBe(1000);
        });

        it('should return null for an invalid tier name', () => {
            const tier = ReferralTierService.getTierByName('Astronaut Tier');

            expect(tier).toBeNull();
        });
    });

    describe('compareTiers', () => {
        it('should return -1 when tierA is less than tierB', () => {
            const result = ReferralTierService.compareTiers('Top 10', 'Top 100');
            expect(result).toBe(-1);
        });

        it('should return 1 when tierA is greater than tierB', () => {
            const result = ReferralTierService.compareTiers('Top 100', 'Top 10');
            expect(result).toBe(1);
        });

        it('should return 0 when both tiers are equal', () => {
            const result = ReferralTierService.compareTiers('Top 10', 'Top 10');
            expect(result).toBe(0);
        });
    });
});
