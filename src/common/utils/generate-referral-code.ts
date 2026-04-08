/**
 * Generates a referral code using uppercase letters (A-Z) and numbers (0-9) to keep it simple and readable.
 * 
 * @returns A referral code.
 */
export const generateReferralCode = (length: number = 12): string => {
    if (length <= 0) {
        throw new Error('Length must be a positive integer');
    }

    const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let referralCode = '';

    for (let i = 0; i < length; i++) {
        const randomIndex = Math.floor(Math.random() * characters.length);
        referralCode += characters[randomIndex];
    }

    return referralCode;
};
