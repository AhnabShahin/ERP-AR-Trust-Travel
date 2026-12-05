import { Router } from 'express';
import * as controller from './reports.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/error.js';

export const reportsRouter = Router();

// All report routes require a valid token (financial data).
reportsRouter.use(authenticate);

reportsRouter.get('/overview', asyncHandler(controller.overview));

// Row-level operational reports (filter server-side; export CSV / XLSX).
reportsRouter.get('/tour', asyncHandler(controller.tourReport));
reportsRouter.get('/transfer', asyncHandler(controller.transferReport));
