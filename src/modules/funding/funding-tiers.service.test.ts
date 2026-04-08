import { FundingTierService } from './funding-tiers.service';
import { FUNDING_TIERS, IFundingTier } from './funding-tiers';

describe('FundingTierService', () => {
    describe('getFundingTier', () => {
        it('should return the highest matching tier for a given totalCents', () => {
            const tier = FundingTierService.getTier(500000);

            const expected = FUNDING_TIERS.find(t => t.name === 'backer');

            expect(tier).toEqual(expected);
        });

        it('should return the lowest tier when totalCents matches only the minimum threshold', () => {
            const tier = FundingTierService.getTier(5000);

            const expected = FUNDING_TIERS.find(t => t.name === 'starter');

            expect(tier).toEqual(expected);
        });

        it('should return null when totalCents is below all thresholds', () => {
            const tier = FundingTierService.getTier(0);

            expect(tier).toBeNull();
        });

        it('should return null when totalCents is not a number', () => {
            const tier = FundingTierService.getTier(NaN);

            expect(tier).toBeNull();
        });
    });

    describe('getFundingTierByName', () => {
        it('should return the correct tier by name', () => {
            const tier = FundingTierService.getTierByName('builder');

            const expected = FUNDING_TIERS.find(t => t.name === 'builder');

            expect(tier).toEqual(expected);
        });

        it('should return null for a non-existent tier name', () => {
            const tier = FundingTierService.getTierByName('non-existent');
            expect(tier).toBeNull();
        });
    });

    describe('getAllFundingTiers', () => {
        it('should return all defined tiers', () => {
            const tiers = FundingTierService.getAllTiers();

            expect(tiers).toEqual(FUNDING_TIERS);
            expect(tiers.length).toBe(FUNDING_TIERS.length);
        });

        it('should return a shallow copy of the tiers array', () => {
            const tiers = FundingTierService.getAllTiers();

            // Modify the result and ensure FUNDING_TIERS is unaffected
            tiers[0].name = 'tampered';            
            expect(FUNDING_TIERS[0].name).not.toBe('tampered');
        });
    });
});
