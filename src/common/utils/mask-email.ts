/**
 * Masks the username part of an email address by showing only the first character, followed by three asterisks, and preserves the domain part.
 *
 * Examples:
 *   - 'jane.doe@example.com' => 'j***@example.com'
 *   - 'a@example.com'        => 'a***@example.com'
 *
 * @param email - The email address to mask.
 * 
 * @returns The masked email address.
 */
export function maskEmail(email: string): string {
    const [username, domain] = email.split('@');

    if (!username || !domain) return email;

    const maskedLocal = `${username[0]}***`;

    return `${maskedLocal}@${domain}`;
}
