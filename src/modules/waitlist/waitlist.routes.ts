import { Router } from 'express';

import { WaitlistController } from './waitlist.controller';
import { populateUser } from '../../common/middlewares/populate-user';
import { requireUser } from '../../common/middlewares/require-user';
import { validateGetLeaderboard } from '../../common/middlewares/validation';

const router = Router();

router.use(populateUser);
router.use(requireUser);

/**
 * @route GET /waitlist/summary
 * @desc Get waitlist summary for the authenticated user
 * @access Private
 */
router.get('/summary', WaitlistController.getWaitlistSummary);

/**
 * @route GET /waitlist/leaderboard
 * @desc Get top referrers leaderboard
 * @access Private
 */
router.get('/leaderboard',validateGetLeaderboard, WaitlistController.getLeaderboard);

export default router;
