import { IFundingTier, FUNDING_TIERS } from './funding-tiers';

export class FundingTierService {
    /**
     * Determines the appropriate funding tier based on the given total amount in cents.
     * 
     * @param totalCents - The total amount in cents to evaluate.
     * 
     * @returns The matching `FundingTier` if found, otherwise `null`.
     */
    static getTier(totalCents: number): IFundingTier | null {
        return [...FUNDING_TIERS]
        .sort((a, b) => b.thresholdCents - a.thresholdCents)
        .find(tier => totalCents >= tier.thresholdCents) || null;
    }

    /**
     * Retrieves a funding tier by its name.
     * 
     * @param name - The name of the funding tier to retrieve.
     * 
     * @returns The `FundingTier` with the specified name if found, otherwise `null`.
     */
    static getTierByName(name: string): IFundingTier | null {
        return FUNDING_TIERS.find(tier => tier.name === name) || null;
    }

    /**
     * Retrieves all available funding tiers.
     * 
     * @returns An array of all `FundingTier` objects.
     */
    static getAllTiers(): IFundingTier[] {
        return FUNDING_TIERS.map(tier => ({ ...tier }));
    }
}
