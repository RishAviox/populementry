import { Router } from 'express';

import { AuthController } from './auth.controller';
import { validateRequestMagicLink, validateVerifyToken } from '../../common/middlewares/validation';

const router = Router();

/**
 * @route POST /auth/request-link
 * @desc Request a magic login link
 * @access Public
 */
router.post('/request-link', validateRequestMagicLink, AuthController.requestMagicLink);

/**
 * @route POST /auth/verify
 * @desc Verify a magic link token and receive a session token
 * @access Public
 */
router.post('/verify', validateVerifyToken, AuthController.verifyMagicLink);

/**
 * @route POST /auth/logout
 * @desc Logout the user and clear the session cookie
 * @access Public
 */
router.post('/logout', AuthController.logout);

export default router;
