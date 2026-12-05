import type { Request, Response } from 'express';
import * as service from './reports.service.js';
import * as ops from './operational.service.js';

const dateParam = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
};

const strParam = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;

export async function overview(req: Request, res: Response) {
  const data = await service.overview({
    from: dateParam(req.query.from),
    to: dateParam(req.query.to),
  });
  res.json({ ok: true, data });
}

/** Shared handler for the tour & transfer operational reports. */
async function operational(kind: ops.ReportKind, req: Request, res: Response) {
  const filters: ops.ReportFilters = {
    from: dateParam(req.query.from),
    to: dateParam(req.query.to),
    status: strParam(req.query.status),
    currency: strParam(req.query.currency),
    type: strParam(req.query.type),
    partner: strParam(req.query.partner),
    driver: strParam(req.query.driver),
    q: strParam(req.query.q),
  };

  const format = String(req.query.format || 'json').toLowerCase();
  const result = await ops.buildReport(kind, filters);
  const stem = ops.fileStem(kind);

  if (format === 'xlsx') {
    const buf = await ops.toXlsx(result);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${stem}.xlsx"`);
    res.send(buf);
    return;
  }

  if (format === 'csv') {
    const csv = ops.toCsv(result);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${stem}.csv"`);
    res.send(csv);
    return;
  }

  res.json({ ok: true, data: result });
}

export const tourReport = (req: Request, res: Response) => operational('tour', req, res);
export const transferReport = (req: Request, res: Response) => operational('transfer', req, res);
