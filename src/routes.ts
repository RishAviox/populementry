import { Router } from 'express';
import authRoutes from './modules/auth/auth.routes';
import userRoutes from './modules/user/user.routes';
import fundingRoutes from './modules/funding/funding.routes';
import referralRoutes from './modules/referral/referral.routes';
import waitlistRoutes from './modules/waitlist/waitlist.routes';


const routes = Router();
//routes for the api
routes.use('/api/v1/auth', authRoutes)
routes.use('/api/v1/users', userRoutes);
routes.use('/api/v1/funding', fundingRoutes);
routes.use('/api/v1/referrals', referralRoutes);
routes.use('/api/v1/waitlist', waitlistRoutes);

export default routes;
