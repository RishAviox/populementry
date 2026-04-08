import { FundingTier } from '../../enums/funding/funding-tier.enum';

export interface IFundingTier {
    name: string;
    thresholdCents: number;
    matchBonusCents: number;
    bonusFreeTrades: number;
    inviteBeta?: boolean;
    invitePrivateSale?: boolean;
    inviteInvestorRound?: boolean;
}

export const FUNDING_TIERS: IFundingTier[] = [
  {
    name: FundingTier.STARTER,
    thresholdCents: 5000,
    matchBonusCents: 500,
    bonusFreeTrades: 25,
    inviteBeta: false,
    invitePrivateSale: false,
    inviteInvestorRound: false,
  },
  {
    name: FundingTier.MOVER,
    thresholdCents: 10000,
    matchBonusCents: 1500,
    bonusFreeTrades: 50,
    inviteBeta: false,
    invitePrivateSale: false,
    inviteInvestorRound: false,
  },
  {
    name: FundingTier.BUILDER,
    thresholdCents: 50000,
    matchBonusCents: 5000,
    bonusFreeTrades: 100,
    inviteBeta: true,
    invitePrivateSale: false,
    inviteInvestorRound: false,
  },
  {
    name: FundingTier.INSIDER,
    thresholdCents: 100000,
    matchBonusCents: 10000,
    bonusFreeTrades: 500,
    inviteBeta: true,
    invitePrivateSale: true,
    inviteInvestorRound: false,
},
  {
    name: FundingTier.BACKER,
    thresholdCents: 500000,
    matchBonusCents: 50000,
    bonusFreeTrades: 1000,
    inviteBeta: true,
    inviteInvestorRound: true,
    invitePrivateSale: true,
  },
];
