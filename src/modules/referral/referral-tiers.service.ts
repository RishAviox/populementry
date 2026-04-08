import { IReferralRewardTier, REFERRAL_REWARD_TIERS } from './referral-tiers';

export class ReferralTierService {
    /**
     * Returns the appropriate reward tier for a given waitlist position.
     *
     * @param position - The user's waitlist position.
     * 
     * @returns The matching `IReferralRewardTier`.
     */
    static getTierByPosition(position: number): IReferralRewardTier {
        return REFERRAL_REWARD_TIERS.find(tier => position <= tier.maxPosition)!;
    }

    /**
     * Retrieves all available referral reward tiers.
     *
     * @returns An array of all `IReferralRewardTier` objects.
     */
    static getAllTiers(): IReferralRewardTier[] {
        return [...REFERRAL_REWARD_TIERS];
    }

    /**
     * Finds a referral reward tier by name.
     *
     * @param name - The name of the tier (e.g., 'Top 10', 'Top 1,000').
     * 
     * @returns The matching `IReferralRewardTier` if found, otherwise `null`.
     */
    static getTierByName(name: string): IReferralRewardTier | null {
        return REFERRAL_REWARD_TIERS.find(tier => tier.name === name) || null;
    }

    /**
     * Compares two tiers.
     * Returns:
     *   -1 if tierA < tierB
     *    0 if equal
     *    1 if tierA > tierB
     */
    static compareTiers(tierA: string, tierB: string): number {
        const tiers = ReferralTierService.getAllTiers();
        const indexA = tiers.findIndex((t) => t.name === tierA);
        const indexB = tiers.findIndex((t) => t.name === tierB);
    
        return indexA < indexB ? -1 : indexA > indexB ? 1 : 0;
    }
}
