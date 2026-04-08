import { FundingTier } from '../../enums/funding/funding-tier.enum';

export interface UserIdentity {
    id: string;
    email: string;
    fundingTier?: FundingTier | null;
}
