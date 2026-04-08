import { maskEmail } from './mask-email';

describe('maskEmail', () => {
    it('should mask the username part of a valid email', () => {
        const email = 'jane.doe@example.com';
        const result = maskEmail(email);

        expect(result).toBe('j***@example.com');
    });

    it('should handle emails with a single character username', () => {
        const email = 'a@example.com';
        const result = maskEmail(email);

        expect(result).toBe('a***@example.com');
    });

    it('should return the original string if there is no "@" symbol', () => {
        const email = 'invalidemail.com';
        const result = maskEmail(email);

        expect(result).toBe(email);
    });

    it('should return the original string if the email is missing the domain part', () => {
        const email = 'username@';
        const result = maskEmail(email);

        expect(result).toBe(email);
    });

    it('should return the original string if the email is missing the username part', () => {
        const email = '@example.com';
        const result = maskEmail(email);

        expect(result).toBe(email);
    });

    it('should handle emails with special characters in the username', () => {
        const email = 'user.name+tag@example.com';
        const result = maskEmail(email);

        expect(result).toBe('u***@example.com');
    });

    it('should handle emails with numbers in the username', () => {
        const email = '12345@example.com';
        const result = maskEmail(email);

        expect(result).toBe('1***@example.com');
    });

    it('should handle emails with uppercase letters in the username', () => {
        const email = 'JohnDoe@example.com';
        const result = maskEmail(email);

        expect(result).toBe('J***@example.com');
    });

    it('should handle empty strings gracefully', () => {
        const email = '';
        const result = maskEmail(email);

        expect(result).toBe('');
    });
});
