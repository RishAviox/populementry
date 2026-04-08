import crypto from 'crypto';
import config from '../../src/config/config';

export const generateToken = (): string => {
    return crypto.randomBytes(config.TOKEN_VALUE_BYTE_SIZE).toString('hex');
};
