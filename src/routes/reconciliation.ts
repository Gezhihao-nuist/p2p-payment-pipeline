import { Router, Request, Response } from 'express';
import { ReconciliationService } from '../services/reconciliation';
import { authMiddleware } from '../middleware/auth';

const router = Router();

/**
 * POST /reconciliation/run
 * 执行对账
 */
router.post('/run', authMiddleware, (req: Request, res: Response) => {
  try {
    const { date, channel_records } = req.body;

    if (!date || !channel_records || !Array.isArray(channel_records)) {
      return res.status(400).json({
        error: 'Missing required fields: date, channel_records (array)'
      });
    }

    ReconciliationService.reconcile(date as string, channel_records).then(result => {
      res.json(result);
    }).catch(err => {
      res.status(500).json({ error: err.message });
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * GET /reconciliation/:date
 * 导出对账文件 (CSV)
 */
router.get('/:date', authMiddleware, (req: Request, res: Response) => {
  try {
    const csv = ReconciliationService.export(req.params.date as string);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="recon_${req.params.date as string}.csv"`);
    res.send(csv);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * GET /reconciliation/:date/gaps
 * 获取差异记录
 */
router.get('/:date/gaps', authMiddleware, (req: Request, res: Response) => {
  try {
    const gaps = ReconciliationService.getGaps(req.params.date as string);
    res.json({ date: req.params.date as string, count: gaps.length, gaps });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * POST /reconciliation/gaps/:gap_id/resolve
 * 解决差异
 */
router.post('/gaps/:gap_id/resolve', authMiddleware, (req: Request, res: Response) => {
  try {
    const { resolution } = req.body;
    if (!resolution) return res.status(400).json({ error: 'Missing: resolution' });
    const result = ReconciliationService.resolveGap(req.params.gap_id as string, resolution);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
