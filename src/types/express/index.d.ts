import { UserIdentity } from '../../interfaces/user/user-identity';

declare global {
    namespace Express {
        interface Request {
            user?: UserIdentity | null;
        }
    }
}

export {};
