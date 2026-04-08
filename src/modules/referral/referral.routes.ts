import { Router } from 'express';

import { ReferralController } from './referral.controller';
import { populateUser } from '../../common/middlewares/populate-user';
import { requireUser } from '../../common/middlewares/require-user';
import {
    validateGetReferralSummary,
    validateGetReferralActivity,
    validateInviteRequest,
    validateInviteConfirm,
} from '../../common/middlewares/validation';

const router = Router();

router.use(populateUser);

/**
 * @route GET /referral/tiers
 * @desc Get all available referral tiers
 * @access Public
 */
router.get('/tiers', ReferralController.getReferralTiers);

/**
 * @route GET /referral/summary
 * @desc Get a summary of the user's referrals
 * @access Private
 */
router.get('/summary', requireUser, validateGetReferralSummary, ReferralController.getReferralSummary);

/**
 * @route GET /referral/activity
 * @desc Get a paginated list of global referral activity
 * @access Private
 */
router.get('/activity', requireUser, validateGetReferralActivity, ReferralController.getReferralActivity);

/**
 * @route GET /referral/invite
 * @desc Request an invite via email
 * @access Private
 */
router.post('/invite', requireUser, validateInviteRequest, ReferralController.requestInvite);

/**
 * @route GET /referral/invite/confirm
 * @desc Confirm an invite using a magic link
 * @access Public
 */
router.get('/invite/confirm', validateInviteConfirm, ReferralController.confirmInvite);

export default router;
