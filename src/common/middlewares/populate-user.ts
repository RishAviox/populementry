import { Request, Response, NextFunction } from 'express';
import { TokenService } from '../../shared/token/token.service';

export async function populateUser(req: Request, res: Response, next: NextFunction) {
    const token = req.cookies?.access_token || (req.headers.authorization?.startsWith('Bearer ') && req.headers.authorization.split(' ')[1]);

    if (!token) {
        req.user = null;
        return next();
    }

    try {
        const user = await TokenService.validateToken(token, 'ACCESS');
        req.user = { id: user.id, email: user.email, fundingTier: user.fundingTier || null };
    } catch {
        req.user = null;
    }

    next();
}
