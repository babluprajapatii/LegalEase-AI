import { Router } from 'express';
import {
  healthCheckHandler,
  livenessCheckHandler,
  metricsHandler,
  readinessCheckHandler,
} from '../handlers/observability';

const router = Router();

router.get('/', healthCheckHandler);
router.get('/live', livenessCheckHandler);
router.get('/ready', readinessCheckHandler);
router.get('/metrics', metricsHandler);

export default router;
