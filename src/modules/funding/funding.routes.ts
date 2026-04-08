import { Router } from 'express';

import { requireUser } from '../../common/middlewares/require-user';
import { populateUser } from '../../common/middlewares/populate-user';
import { FundingController } from './funding.controller';
import {
    validateGetFundingActivity,
    validateGetFundingTransactions,
    validateStartFunding
} from '../../common/middlewares/validation';

const router = Router();

router.use(populateUser);

/**
 * @route POST /funding/start
 * @desc Initiates the funding process for the current user.
 * @access Private
 */
router.post('/start', requireUser, validateStartFunding, FundingController.startFunding);

/**
 * @route POST /funding/stripe
 * @desc Handles Stripe webhook events for funding.
 * @access Private
 */
router.post('/webhooks/stripe', FundingController.handleStripeWebhook);

/**
 * @route POST /funding/verify-stripe
 * @desc Verifies a Stripe payment session and updates the user's funding status.
 * @access Private
 */
router.post('/verify-stripe', requireUser, FundingController.verifyStripe);

/**
 * @route POST /funding/paypal
 * @desc Handles PayPal webhook events for funding.
 * @access Private
 */
router.post('/webhooks/paypal', FundingController.handlePayPalWebhook);

/**
 * @route POST /funding/paypal/capture
 * @desc Captures a PayPal order after it has been approved.
 * @access Private
 */
router.post('/paypal/capture', FundingController.capturePayPalOrder);

/**
 * @route GET /funding/summary
 * @desc Retrieves a summary of the user's funding status, including current tier and funding progress.
 * @access Private
 */
router.get('/summary', requireUser, FundingController.getFundingSummary);

/**
 * @route GET /funding/transactions
 * @desc Retrieves a paginated list of funding transactions for the current user.
 * @access Private
 */
router.get('/transactions', requireUser, validateGetFundingTransactions, FundingController.getFundingTransactions);

/**
 * @route GET /funding/activity
 * @desc Retrieves a paginated list of global funding activity across the waitlist.
 * @access Private
 */
router.get('/activity', requireUser, validateGetFundingActivity, FundingController.getFundingActivity);

/**
 * @route GET /funding/tiers
 * @desc Retrieves all available funding tiers.
 * @access Public
 */
router.get('/tiers', FundingController.getFundingTiers);

/**
 * @route POST /funding/refund
 * @desc Refunds the user's full balance.
 * @access Private
 */
router.post('/refund', requireUser, FundingController.refund);

export default router;
