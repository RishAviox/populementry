import { generateReferralCode } from './generate-referral-code';

describe('generateReferralCode', () => {
    it('should generate a referral code of the default length (12 characters)', () => {
        const referralCode = generateReferralCode();
        expect(referralCode).toHaveLength(12);
    });

    it('should generate a referral code of the specified length', () => {
        const length = 16;
        const referralCode = generateReferralCode(length);
        expect(referralCode).toHaveLength(length);
    });

    it('should contain only uppercase letters and numbers', () => {
        const referralCode = generateReferralCode();
        const validCharacters = /^[A-Z0-9]+$/;
        expect(referralCode).toMatch(validCharacters);
    });

    it('should generate unique referral codes for multiple calls', () => {
        const codes = new Set();
        for (let i = 0; i < 1000; i++) {
            codes.add(generateReferralCode());
        }
        expect(codes.size).toBe(1000);
    });

    it('should generate a code even for a length of 1', () => {
        const referralCode = generateReferralCode(1);
        expect(referralCode).toHaveLength(1);
        expect(referralCode).toMatch(/^[A-Z0-9]$/);
    });

    it('should throw an error if a non-positive length is provided', () => {
        expect(() => generateReferralCode(0)).toThrow();
        expect(() => generateReferralCode(-5)).toThrow();
    });
});
