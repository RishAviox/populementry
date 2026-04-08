import { Router } from 'express';

import { UserController } from './user.controller';
import { populateUser } from '../../common/middlewares/populate-user';
import { requireUser } from '../../common/middlewares/require-user';
import {
    validateRegisterUser,
    validateConfirmRegistration,
    validateResendConfirmation,
    validateUpdateUserNames,
} from '../../common/middlewares/validation';

const router = Router();

 router.use(populateUser);
 
/**
 * @route POST /register
 * @desc Register a new user
 * @access Public
 */
router.post('/register', validateRegisterUser, UserController.register);

/**
 * @route GET /register/confirm
 * @desc Confirm user registration
 * @access Public
 */
router.get('/register/confirm', validateConfirmRegistration, UserController.confirmRegistration);

/**
 * @route POST /register/confirm/resend
 * @desc Resend confirmation email
 * @access Public
 */
router.post('/register/confirm/resend', validateResendConfirmation, UserController.resendConfirmationEmail);

/**
 * @route POST /update-names
 * @desc Update user names
 * @access Private
 */
router.post('/update-names', requireUser, validateUpdateUserNames, UserController.updateNames);

/**
 * @route POST /update-referral-code
 * @desc Update the user's referral code
 * @access Private
 */
router.post('/update-referral-code', requireUser, UserController.resetReferralCode);

/**
 * @route POST /resend-referral-link
 * @desc Resend referral link to the user
 * @access Private
 */
router.post('/resend-referral-link', requireUser, UserController.resendReferralLink);

export default router;
